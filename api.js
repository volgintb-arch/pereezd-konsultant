// Версия без сервера (артефакт Claude или GitHub Pages): тот же набор функций, что в api.js.
// База знаний и законы лежат рядом в data/, поиск идёт в браузере. Отвечает Claude (возможность страницы «sample»)
// или, если страница открыта вне Claude, модель OpenRouter по ключу, который человек сам ввёл в настройках.
import { lookup, buildLaws, findLaws, getArticle, lawsBlock } from './search.js';
import { system, note, unknownLinks, unknownCases } from './prompt.js';
import { createLlm } from './llm.js';

export const KEY = 'orkey1', MODEL = 'ormodel1';
const own = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export const mode = () => sample ? 'claude' : own() ? 'key' : 'none';

let meta = null, sample = null;
const laws = new Map();
async function lawsOf(cc) {
  if (!laws.has(cc)) laws.set(cc, fetch(`data/laws-${cc}.json`).then((r) => r.ok ? r.json() : null).then((d) => d && buildLaws(d)).catch(() => null));
  return laws.get(cc);
}

export async function countries() {
  meta = await (await fetch('data/countries.json')).json();
  // Модель доступна, только если страница может спрашивать Claude. Ждём недолго: без ответа работаем поиском по базе.
  sample = await Promise.race([globalThis.claude?.use?.('sample') ?? null, new Promise((r) => setTimeout(() => r(null), 8000))]).catch(() => null);
  return { ...meta, ai: mode() !== 'none', mode: mode(), countries: meta.countries.map(({ body, ...c }) => c) };
}

export async function article(cc, doc, n) {
  const a = getArticle(await lawsOf(cc), doc, n);
  if (!a) throw new Error('Статья не найдена');
  return a;
}

// Оценки в тестовой версии никуда не отправляются.
export const feedback = async () => {};

export async function ask(body, onEvent, signal) {
  const c = meta.countries.find((x) => x.id === body.country);
  if (!c) throw new Error('Выберите страну из списка.');
  const question = String(body.question ?? '').trim().slice(0, 2000);
  if (!question) throw new Error('Напишите вопрос.');
  const history = (body.history ?? []).filter((m) => m.content);
  const sections = lookup(c, question);
  const found = findLaws(await lawsOf(c.id), [question, ...history.filter((m) => m.role === 'user').slice(-2).map((m) => m.content)].join('\n'), sections);
  onEvent({ session: 'local' });
  onEvent({ sources: { sections: sections.map((t) => t.match(/^## (.*)/)?.[1] ?? '').filter(Boolean), laws: found.map(({ text, ...m }) => m) } });

  if (mode() === 'none') {
    onEvent({ text: `**Режим без ИИ: показываю похожие разделы базы от ${c.checked}.**\n\n` + (sections.join('\n\n') || 'Ничего похожего не нашлось. Спросите другими словами.') });
    onEvent({ done: true });
    return {};
  }
  // Подсказка модели — как на сервере. Инструкции идут в первом сообщении: у sample нет отдельной роли system.
  const tag = note(c, { citizenship: body.citizenship, first: !history.length, style: body.style, lang: body.lang });
  const turns = [];
  for (const m of history.slice(-8)) {
    if (!turns.length && m.role !== 'user') continue;
    if (turns.at(-1)?.role === m.role) turns.at(-1).content += `\n\n${m.content}`; else turns.push({ role: m.role, content: m.content });
  }
  if (turns.at(-1)?.role === 'user') turns.push({ role: 'assistant', content: '…' });
  const now = { role: 'user', content: `${tag}${lawsBlock(found)}\n\n${question}` };
  const input = [...turns, now];
  if (sample) input[0] = { role: 'user', content: `<инструкции>\n${system(c)}\n</инструкции>\n\n${input[0].content}` };

  let sent = 0, text = '';
  if (!sample) {
    const llm = createLlm({ baseUrl: 'https://openrouter.ai/api/v1', model: (() => { try { return localStorage.getItem(MODEL) || 'qwen/qwen3.8-27b'; } catch { return 'qwen/qwen3.8-27b'; } })(), apiKey: own(), maxTokens: 4000 });
    const msgs = [{ role: 'system', content: system(c) }, ...turns, now];
    try {
      const r = await llm.chat(msgs, { signal, onText: (t) => onEvent({ text: t }) });
      text = r.text;
      if (!r.complete) onEvent({ text: '\n\n**Ответ получился неполным. Задайте вопрос поуже.**' });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new Error({ auth: 'Ключ OpenRouter не подошёл. Проверьте его в настройках.', money: 'На счёте OpenRouter закончились деньги.', busy: 'Сейчас много вопросов. Попробуйте через минуту.', model: 'Такой модели нет на OpenRouter. Проверьте название в настройках.' }[e?.kind] ?? 'Не получилось ответить. Попробуйте ещё раз.');
    }
  } else try {
    const r = await sample(input, { signal, cache: false, onText: ({ text: whole }) => { text = whole; if (whole.length > sent && !/^Thinking/.test(whole)) { onEvent({ text: whole.slice(sent) }); sent = whole.length; } } });
    text = r.text ?? text;
    if (text.length > sent) onEvent({ text: text.slice(sent) });
    if (r.truncated) onEvent({ text: '\n\n**Ответ получился неполным. Задайте вопрос поуже.**' });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error(e?.code === 'not_granted' ? 'Разрешите этой странице обращаться к Claude и спросите ещё раз.' : e?.code === 'rate_limited' ? 'Сейчас много вопросов. Попробуйте через минуту.' : 'Не получилось ответить. Попробуйте ещё раз.');
  }
  const known = c.body + '\n' + found.map((l) => `${l.url}\n${l.text}`).join('\n') + '\n' + question;
  const odd = unknownLinks(text, known), cases = unknownCases(text, known + '\n' + history.map((m) => m.content).join('\n'));
  if (odd.length) onEvent({ text: `\n\n**Осторожно:** этих ссылок нет в базе, они могут быть неверными: ${odd.join(' , ')}` });
  if (cases.length) onEvent({ text: `\n\n**Осторожно:** решений с такими датами нет в базе, не ссылайтесь на них: ${cases.join(', ')}` });
  onEvent({ done: true });
  return {};
}
