import { $, h, ic, btn, iconBtn, render, plain, toast, modal, ext, todayUtc, parseDay, dm, dmy, leftText, ago, download, copy, DAY } from './ui.js';
import * as S from './store.js';
import * as KG from './kg.js';
import * as API from './api.js';

// ---------- Состояние ----------
let data = null, country = null, page = 'home', chat = null, panel = null, stop = null, draft = '', paletteOpen = false;
const STYLE_NAMES = { normal: 'Обычно', short: 'Коротко', simple: 'Просто', lawyer: 'Для юриста' };
const LANG_NAMES = { auto: 'Язык вопроса', ru: 'Русский', en: 'English', uz: 'Oʻzbekcha', ky: 'Кыргызча', tg: 'Тоҷикӣ', kk: 'Қазақша', hy: 'Հայերեն', ka: 'ქართული' };
const kg = () => country?.id === 'kg';
const set = () => S.getSettings();
const prof = () => S.getProfile();
const byId = (id) => data.countries.find((c) => c.id === id);

// ---------- Разговоры ----------
function newChat() {
  stop?.abort(); KG.stopQuiz();
  chat = { id: S.uid(), title: '', country: country.id, cit: prof().cit, at: Date.now(), pinned: false, session: null, msgs: [] };
  return chat;
}
function saveChat() {
  if (!chat || !chat.msgs.some((m) => m.r === 'u')) return;
  chat.at = Date.now();
  if (!chat.title) chat.title = chat.msgs.find((m) => m.r === 'u').text.slice(0, 70);
  S.upsertChat({ ...chat, msgs: chat.msgs.map(({ node, wait, ...m }) => m) });
}
function openChat(id) {
  const c = S.getChat(id); if (!c) return;
  stop?.abort(); KG.stopQuiz();
  chat = { ...c, msgs: c.msgs.map((m) => ({ ...m, over: true })) };
  if (c.country !== country.id && byId(c.country)) { country = byId(c.country); S.setProfile({ country: country.id }); }
  go('chat');
}

// Вопрос к серверу. Ответ приходит потоком: session, sources, text, done или error.
async function ask(q, shown = q, opts = {}) {
  if (stop) return;
  if (!chat) newChat();
  KG.stopQuiz();
  const ctl = stop = new AbortController(), a = { r: 'a', text: '', wait: true, style: opts.style ?? set().style };
  chat.msgs.push({ r: 'u', text: shown, q }, a);
  page = 'chat'; draw();
  const body = (session, question) => ({ session, country: chat.country, citizenship: (kg() && KG.caseCit()) || chat.cit || '', question, style: a.style, lang: set().lang,
    history: chat.msgs.slice(0, -2).filter((m) => m.text).slice(-8).map((m) => ({ role: m.r === 'u' ? 'user' : 'assistant', content: (m.r === 'u' ? (m.q ?? m.text) : plain(m.text)).slice(0, 2000) })) });
  let finished = false;
  const on = (e) => {
    if (e.session) chat.session = e.session;
    if (e.sources) { a.sources = e.sources; paintSources(a); }
    if (e.text) { a.text += e.text; a.wait = false; paint(a); }
    if (e.error) throw new Error(e.error);
    if (e.done) finished = true;
  };
  try {
    const r = await API.ask(body(chat.session, q), on, ctl.signal);
    // Разговор на сервере живёт около 2 часов. Устарел: начинаем новый и коротко напоминаем контекст.
    if (r.stale) {
      chat.session = null;
      const prev = chat.msgs.slice(0, -2).filter((m) => m.text).slice(-4).map((m) => `${m.r === 'u' ? 'Вопрос' : 'Ответ'}: ${plain(m.text).slice(0, 600)}`).join('\n');
      await API.ask(body(null, prev ? `Продолжение разговора.\n${prev}\n\nНовый вопрос: ${q}` : q), on, ctl.signal);
    }
    if (!finished) throw new Error('Связь прервалась. Спросите ещё раз.');
  } catch (e) { a.err = ctl.signal.aborted ? 'Ответ остановлен.' : e instanceof TypeError ? 'Нет связи с сайтом. Спросите ещё раз.' : e.message; }
  finally {
    a.wait = false; a.over = true;
    if (stop === ctl) { stop = null; saveChat(); if (page === 'chat') draw(); }
  }
}
function paint(a) {
  if (!a.node?.isConnected) return;
  const v = $('view'), low = v.scrollHeight - v.scrollTop - v.clientHeight < 120;
  render(a.node, a.text); if (low && set().autoscroll) v.scrollTop = v.scrollHeight;
}
function paintSources(a) { if (a.srcNode?.isConnected) a.srcNode.replaceWith(a.srcNode = sourcesRow(a)); }

// ---------- Сообщения ----------
function sourcesRow(m) {
  const s = m.sources; if (!set().sources || !s || (!s.laws?.length && !s.sections?.length)) return h('div', { hidden: true });
  return h('div', { class: 'srcs', 'aria-label': 'Источники ответа' },
    h('span', { class: 'srcs-l' }, ic('book'), 'Основано на'),
    (s.laws ?? []).slice(0, 8).map((l) => h('button', { type: 'button', class: 'chip-s', title: `${l.doc}${l.title ? `: ${l.title}` : ''}`, onclick: () => openArticle(chat.country, l) }, `ст. ${l.n}`, h('small', {}, short(l.doc)))),
    (s.sections ?? []).slice(0, 3).map((t) => h('span', { class: 'chip-s sec', title: 'Раздел базы знаний' }, t)));
}
const short = (t) => { const m = String(t).match(/^(Кодекс|Закон|Административно|Положение|Порядок|Постановление)\S*/); return String(t).length > 28 ? (m ? `${String(t).slice(0, 26)}…` : `${String(t).slice(0, 26)}…`) : t; };
function actions(m, i) {
  const q = [...chat.msgs.slice(0, i)].reverse().find((x) => x.r === 'u');
  const rate = (r) => () => {
    m.rating = m.rating === r ? 0 : r; saveChat(); draw();
    if (!m.rating) return;
    const fb = (reason = '') => API.feedback({ country: chat.country, rating: r, style: m.style, reason, length: m.text.length, share: set().shareQuestions, question: q?.q ?? q?.text ?? '' });
    if (r === 1) { fb(); toast('Спасибо! Это помогает улучшать базу.'); return; }
    const close = modal('Что не так с ответом?', h('div', { class: 'opts' }, ['Ошибка в фактах', 'Устарело', 'Непонятно', 'Нет ответа на мой вопрос', 'Другое'].map((t) => btn(t, () => { fb(t); close(); toast('Спасибо, учтём.'); }, 'opt'))));
  };
  return h('div', { class: 'acts' },
    iconBtn('copy', 'Скопировать', () => copy(plain(m.text))),
    iconBtn('star', 'Сохранить в заметки', () => { S.addNote({ kind: 'answer', country: chat.country, q: q?.text ?? '', text: m.text, sources: m.sources }); toast('Сохранено в заметки', { label: 'Открыть', run: () => go('notes') }); draw(); }),
    iconBtn('up1', 'Полезно', rate(1), { 'aria-pressed': String(m.rating === 1), class: `ic ${m.rating === 1 ? 'on' : ''}` }),
    iconBtn('down1', 'Не помогло', rate(-1), { 'aria-pressed': String(m.rating === -1), class: `ic ${m.rating === -1 ? 'on' : ''}` }),
    data.ai && h('span', { class: 'acts-sep' }),
    data.ai && btn('Проще', () => ask('Объясни предыдущий ответ проще.', 'Объясни проще', { style: 'simple' }), 'chip-a'),
    data.ai && btn('Подробнее со статьями', () => ask('Расскажи подробнее, со статьями закона.', 'Подробнее со статьями', { style: 'lawyer' }), 'chip-a'),
    q && i === chat.msgs.length - 1 && btn('Спросить ещё раз', () => { chat.msgs.splice(-2, 2); ask(q.q ?? q.text, q.text); }, 'chip-a'));
}
function bubble(m, i) {
  if (m.r === 'u') return h('div', { class: 'msg u' }, h('div', {}, m.text));
  m.node = h('div', { class: 'md' }); render(m.node, m.text);
  m.srcNode = sourcesRow(m);
  return h('div', { class: 'msg a' }, m.node, m.wait && h('div', { class: 'typing', 'aria-label': 'Думаю' }, h('i'), h('i'), h('i')),
    m.err && h('p', { class: 'note' }, m.err), m.srcNode, KG.cards(m), m.over && m.text && actions(m, i));
}

// ---------- Поле ввода ----------
const SLASH = () => [
  ['/новый', 'Новый разговор', () => { newChat(); go('home'); }], ['/сроки', 'Мои сроки', () => go('deadlines')], ['/заметки', 'Заметки', () => go('notes')],
  ['/документы', 'Документы', () => go('docs')], ['/настройки', 'Настройки', () => go('settings')], ['/команды', 'Все команды (Ctrl+K)', () => palette()],
  ...country.questions.map((q) => [q, 'Частый вопрос', () => ask(q)]),
];
function composer() {
  const txt = h('textarea', { id: 'txt', 'aria-label': 'Сообщение', maxlength: 2000, rows: 1, placeholder: kg() ? 'Спросите о штрафе, протоколе или миграции' : `Спросите о переезде, ВНЖ, работе или штрафах ${country.in}` });
  const pop = h('div', { class: 'pop', hidden: true, role: 'listbox' });
  const grow = () => { txt.style.height = 'auto'; txt.style.height = `${Math.min(txt.scrollHeight, 220)}px`; };
  let sel = 0, items = [];
  const showSlash = () => {
    const v = txt.value; if (!v.startsWith('/')) { pop.hidden = true; return; }
    items = SLASH().filter(([k, t]) => k.toLowerCase().includes(v.slice(1).toLowerCase()) || t.toLowerCase().includes(v.slice(1).toLowerCase())).slice(0, 8);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    pop.replaceChildren(...items.map(([k, t, run], j) => h('button', { type: 'button', class: `pop-i ${j === sel ? 'sel' : ''}`, role: 'option', onclick: () => { draft = ''; txt.value = ''; pop.hidden = true; run(); } }, h('b', {}, k), h('small', {}, t))));
    pop.hidden = !items.length;
  };
  txt.value = draft; txt.oninput = () => { draft = txt.value; grow(); showSlash(); };
  txt.onkeydown = (e) => {
    if (!pop.hidden && ['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; showSlash(); return; }
    if (!pop.hidden && e.key === 'Enter') { e.preventDefault(); const it = items[sel]; draft = ''; txt.value = ''; pop.hidden = true; it?.[2](); return; }
    if (!pop.hidden && e.key === 'Escape') { pop.hidden = true; return; }
    const sendKey = set().enterSends ? e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey : e.key === 'Enter' && (e.ctrlKey || e.metaKey);
    if (sendKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  };
  const styleSel = h('select', { class: 'mini', 'aria-label': 'Стиль ответа', title: 'Стиль ответа', onchange: (e) => { S.setSetting('style', e.target.value); } }, Object.entries(STYLE_NAMES).map(([k, t]) => h('option', { value: k, selected: k === set().style }, t)));
  const langSel = h('select', { class: 'mini', 'aria-label': 'Язык ответа', title: 'Язык ответа', onchange: (e) => { S.setSetting('lang', e.target.value); } }, Object.entries(LANG_NAMES).map(([k, t]) => h('option', { value: k, selected: k === set().lang }, t)));
  const form = h('form', { class: 'composer' }, pop, txt, h('div', { class: 'tools' },
    data.ai ? [styleSel, langSel] : h('small', { class: 'soft no-ai' }, 'ИИ не подключён: покажу разделы базы и статьи законов'),
    kg() && btn('Мой случай', () => KG.startCase(draft.trim() || undefined), 'chip-a'),
    h('span', { class: 'sp' }), h('small', { class: 'hint' }, set().enterSends ? 'Enter — отправить' : 'Ctrl+Enter — отправить'),
    stop ? h('button', { type: 'button', class: 'ic send', 'aria-label': 'Остановить', onclick: () => stop.abort() }, ic('stop')) : h('button', { class: 'ic send', 'aria-label': 'Отправить' }, ic('up'))));
  form.onsubmit = (e) => { e.preventDefault(); const t = draft.trim(); if (!t || stop) return; draft = ''; ask(t); };
  setTimeout(grow, 0);
  return form;
}

// ---------- Боковая панель справа: источники, план, черновики ----------
async function openArticle(cc, l) {
  openPanel({ kind: 'article', title: `ст. ${l.n} · ${l.doc}`, loading: true });
  try {
    const a = await API.article(cc, l.docId, l.n); if (panel?.kind === 'article') { panel = { kind: 'article', title: `ст. ${a.n} · ${a.doc}`, art: a }; drawPanel(); }
  } catch { if (panel?.kind === 'article') { panel = { kind: 'article', title: 'Статья', err: 'Текст статьи сейчас недоступен на сервере.' }; drawPanel(); } }
}
function openPanel(p) { panel = typeof p === 'string' ? { kind: p } : p; drawPanel(); }
const PANEL_TITLES = { plan: 'Ваш план', cmp: 'Жалоба на штраф', doc: 'Ходатайство', profile: 'Моё дело' };
function drawPanel() {
  const el = $('panel'); document.body.classList.toggle('with-panel', Boolean(panel)); el.hidden = !panel; if (!panel) return el.replaceChildren();
  let body;
  if (panel.kind === 'article') {
    const a = panel.art;
    body = panel.loading ? h('p', { class: 'soft' }, 'Загружаю статью…') : panel.err ? h('p', { class: 'note' }, panel.err) : [
      h('p', { class: 'meta' }, h('span', { class: `badge ${a.mark === 'ОФИЦ' ? 'ok' : 'warn'}` }, a.mark === 'ОФИЦ' ? 'Официальный текст' : 'Неофициальный источник'), ` · загружено ${a.fetched}`),
      h('pre', { class: 'law' }, a.text),
      h('p', { class: 'gap' }, ext(a.url, 'Открыть источник', 'btn sec'), ' ', btn('Скопировать', () => copy(a.text), 'btn sec')),
      h('p', { class: 'soft gap' }, 'Текст на дату загрузки. Перед важным шагом сверьте действующую редакцию.')];
  } else if (panel.kind === 'plan') body = KG.anyPlan();
  else if (panel.kind === 'cmp') body = KG.cmpPanel();
  else if (panel.kind === 'doc') body = KG.docPanel();
  else if (panel.kind === 'profile') body = profileForm(() => openPanel(null));
  const grip = h('div', { class: 'grip', title: 'Потяните, чтобы изменить ширину', 'aria-hidden': 'true' });
  grip.onpointerdown = (e) => {
    grip.setPointerCapture(e.pointerId);
    grip.onpointermove = (m) => { const w = Math.min(720, Math.max(320, innerWidth - m.clientX)); document.documentElement.style.setProperty('--panel-w', `${w}px`); };
    grip.onpointerup = (u) => { grip.onpointermove = null; S.setSetting('panelWidth', Math.round(innerWidth - u.clientX)); };
  };
  el.replaceChildren(grip, h('div', { class: 'top' }, h('b', {}, panel.title ?? PANEL_TITLES[panel.kind] ?? ''), h('span', { class: 'sp' }), iconBtn('x', 'Закрыть панель', () => openPanel(null))), h('div', { class: 'body' }, body));
}

// ---------- Профиль ----------
function profileForm(done) {
  const p = { ...prof() };
  const cs = h('select', { class: 't', onchange: (e) => { p.country = e.target.value; } }, data.countries.map((c) => h('option', { value: c.id, selected: c.id === p.country }, `${c.flag} ${c.name}`)));
  const gs = h('select', { class: 't', onchange: (e) => { p.cit = e.target.value; } }, h('option', { value: '' }, 'Не указано'), data.citizenships.map((n) => h('option', { value: n, selected: n === p.cit }, n)));
  const purpose = h('select', { class: 't', onchange: (e) => { p.purpose = e.target.value; } }, ['', 'Работа', 'Своё дело', 'Удалённая работа', 'Учёба', 'Семья', 'Пока не решил(а)'].map((t) => h('option', { value: t, selected: t === p.purpose }, t || 'Не указано')));
  return h('div', {}, h('p', { class: 'soft' }, 'От страны и гражданства зависят сроки, визы и пути ВНЖ. Данные хранятся только в этом браузере.'),
    h('label', { class: 'f' }, 'Страна, куда переезжаете или где живёте', cs), h('label', { class: 'f' }, 'Гражданство', gs), h('label', { class: 'f' }, 'Цель', purpose),
    btn('Сохранить', () => { S.setProfile(p); country = byId(p.country) ?? country; newChat(); done?.(); go('home'); toast('Сохранено'); }));
}

// ---------- Страницы ----------
function allDeadlines() {
  const t0 = todayUtc();
  const mine = S.getDeadlines().map((d) => ({ ...d, t: parseDay(d.date) })).filter((d) => d.t !== null);
  const auto = kg() || prof().country === 'kg' ? KG.autoDeadlines() : [];
  return [...mine, ...auto].map((d) => ({ ...d, left: Math.round((d.t - t0) / DAY) })).sort((a, b) => (a.done - b.done) || a.t - b.t);
}
const urgency = (d) => d.done ? 'done' : d.left < 0 ? 'bad' : d.left <= 7 ? 'warn' : '';
function deadlineRow(d) {
  return h('div', { class: `dl ${urgency(d)}` },
    !d.auto && h('input', { type: 'checkbox', 'aria-label': 'Сделано', checked: d.done, onchange: (e) => { S.saveDeadline({ ...S.getDeadlines().find((x) => x.id === d.id), done: e.target.checked }); draw(); } }),
    h('div', { class: 'dl-main' }, h('b', {}, d.title), h('small', {}, `${dmy(d.t)} · ${d.done ? 'сделано' : leftText(d.left)}${d.country ? ` · ${byId(d.country)?.name ?? ''}` : ''}${d.auto ? ' · из плана' : ''}`), d.note && h('small', { class: 'soft' }, d.note)),
    !d.auto && iconBtn('edit', 'Изменить', () => deadlineForm(S.getDeadlines().find((x) => x.id === d.id))),
    !d.auto && iconBtn('trash', 'Удалить', () => { const x = S.removeDeadline(d.id); draw(); toast('Срок удалён', { label: 'Вернуть', run: () => { S.saveDeadline(x); draw(); } }); }));
}
const PRESETS = ['Конец срока без визы', 'Регистрация', 'Подать на ВНЖ', 'Продлить ВНЖ', 'Жалоба на штраф', 'Оплатить штраф', 'Патент: платёж', 'Окончание паспорта'];
function deadlineForm(d = null) {
  const v = d ? { ...d } : { title: '', date: '', country: country.id, note: '' };
  const title = h('input', { class: 't', maxlength: 120, value: v.title, list: 'presets', placeholder: 'Например: продлить ВНЖ' });
  const date = h('input', { class: 't', type: 'date', value: v.date });
  const cs = h('select', { class: 't' }, data.countries.map((c) => h('option', { value: c.id, selected: c.id === v.country }, `${c.flag} ${c.name}`)));
  const note = h('textarea', { class: 't', rows: 2, maxlength: 300 }); note.value = v.note ?? '';
  const close = modal(d ? 'Изменить срок' : 'Новый срок', h('div', {},
    h('datalist', { id: 'presets' }, PRESETS.map((p) => h('option', { value: p }))),
    h('div', { class: 'chips' }, PRESETS.slice(0, 6).map((p) => btn(p, () => { title.value = p; }, 'chip'))),
    h('label', { class: 'f' }, 'Что сделать', title), h('label', { class: 'f' }, 'До какого дня', date), h('label', { class: 'f' }, 'Страна', cs), h('label', { class: 'f' }, 'Заметка', note),
    btn('Сохранить', () => {
      if (!title.value.trim() || parseDay(date.value) === null) return toast('Укажите, что сделать, и дату');
      S.saveDeadline({ ...v, title: title.value.trim(), date: date.value, country: cs.value, note: note.value.trim() }); close(); go('deadlines');
    })));
}
function ics(list) {
  const esc = (s) => String(s).replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const d8 = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//consultant//ru', ...list.flatMap((d) => ['BEGIN:VEVENT', `UID:${d.id ?? d8(d.t) + Math.random().toString(36).slice(2)}@consultant`, `DTSTAMP:${d8(Date.now())}T000000Z`, `DTSTART;VALUE=DATE:${d8(d.t)}`, `SUMMARY:${esc(d.title)}`, `DESCRIPTION:${esc(d.note ?? '')}`,
    'BEGIN:VALARM', 'TRIGGER:-P3D', 'ACTION:DISPLAY', `DESCRIPTION:${esc(d.title)}`, 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
}

const PAGES = {
  home() {
    const dls = allDeadlines().filter((d) => !d.done).slice(0, 3), recent = S.getChats().slice(0, 4);
    const favs = S.getNotes().filter((n) => n.kind === 'question' && n.country === country.id).slice(0, 4);
    return [h('div', { class: 'col home' },
      h('div', { class: 'hello' }, h('h1', {}, `С чем помочь ${country.in}?`), h('p', { class: 'soft' }, prof().cit ? `Гражданство: ${prof().cit}. ` : 'Укажите гражданство, чтобы ответы были точнее. ', btn(prof().cit ? 'Изменить' : 'Указать', () => openPanel('profile'), 'link'))),
      composer(),
      h('div', { class: 'starts' }, [...favs.map((n) => n.q), ...country.questions].slice(0, 6).map((q) => btn(q, () => ask(q), 'chip'))),
      kg() && KG.ribbon(), kg() && KG.fineRows().filter((r) => r.id !== 'pay').map((r) => h('button', { type: 'button', class: 'due', onclick: () => go('dates') }, h('span', { class: 'row' }, h('b', {}, `${KG.FT[r.id][0]} до ${dm(r.last)}`), h('span', { class: r.left < 0 ? 'bad' : 'warn' }, leftText(r.left))))),
      h('div', { class: 'cards' },
        h('section', { class: 'card' }, h('div', { class: 'card-t' }, ic('clock'), h('b', {}, 'Ближайшие сроки'), h('span', { class: 'sp' }), btn('Все', () => go('deadlines'), 'link')),
          dls.length ? dls.map(deadlineRow) : h('p', { class: 'soft' }, 'Добавьте свои даты: конец срока без визы, продление ВНЖ, жалобу на штраф. ', btn('Добавить срок', () => deadlineForm(), 'link'))),
        h('section', { class: 'card' }, h('div', { class: 'card-t' }, ic('note'), h('b', {}, 'Недавние разговоры'), h('span', { class: 'sp' }), btn('Команды · Ctrl+K', () => palette(), 'link')),
          recent.length ? recent.map((c) => h('button', { type: 'button', class: 'rc', onclick: () => openChat(c.id) }, h('span', {}, byId(c.country)?.flag ?? ''), h('span', { class: 'rc-t' }, c.title), h('small', {}, ago(c.at)))) : h('p', { class: 'soft' }, 'Здесь появятся ваши разговоры. Они хранятся только в этом браузере.'))),
      h('p', { class: 'fine soft' }, `Вы говорите с ИИ. Это справка, а не юридическая помощь. База ${country.flag} ${country.name} от ${country.checked.split('-').reverse().join('.')}.`))];
  },
  chat: () => [h('div', { class: 'col chat' }, chat?.msgs.map(bubble), KG.question())],
  deadlines() {
    const list = allDeadlines();
    return [h('div', { class: 'col' }, h('div', { class: 'page-t' }, h('h2', {}, 'Мои сроки'), h('span', { class: 'sp' }), list.length > 0 && btn('В календарь (.ics)', () => download('sroki.ics', ics(list.filter((d) => !d.done)), 'text/calendar;charset=utf-8'), 'btn sec'), btn('Добавить', () => deadlineForm())),
      h('p', { class: 'soft' }, 'Сроки хранятся в этом браузере. Выгрузка .ics добавит их в календарь телефона с напоминанием за 3 дня.'),
      list.length ? h('div', { class: 'dls' }, list.map(deadlineRow)) : h('div', { class: 'empty' }, ic('cal'), h('p', {}, 'Сроков пока нет.'), btn('Добавить первый срок', () => deadlineForm())))];
  },
  notes() {
    const box = h('div', { class: 'notes' }), q = h('input', { class: 't', type: 'search', placeholder: 'Поиск по заметкам', 'aria-label': 'Поиск по заметкам' });
    const fill = () => {
      const s = q.value.toLowerCase(), list = S.getNotes().filter((n) => !s || `${n.q} ${n.text}`.toLowerCase().includes(s));
      box.replaceChildren(...(list.length ? list.map((n) => {
        const md = h('div', { class: 'md' }); if (n.kind === 'answer') render(md, n.text);
        return h('article', { class: 'note-c' }, h('div', { class: 'card-t' }, h('span', {}, byId(n.country)?.flag ?? ''), h('b', {}, n.q || 'Ответ'), h('span', { class: 'sp' }), h('small', { class: 'soft' }, ago(n.at))),
          n.kind === 'answer' ? md : h('p', { class: 'soft' }, 'Избранный вопрос'),
          h('div', { class: 'acts' }, n.q && btn('Спросить снова', () => { if (byId(n.country)) country = byId(n.country); newChat(); ask(n.q); }, 'chip-a'), n.kind === 'answer' && iconBtn('copy', 'Скопировать', () => copy(plain(n.text))),
            iconBtn('trash', 'Удалить', () => { const x = S.removeNote(n.id); fill(); toast('Заметка удалена', { label: 'Вернуть', run: () => { S.restoreNote(x); fill(); } }); })));
      }) : [h('div', { class: 'empty' }, ic('star'), h('p', {}, s ? 'Ничего не нашлось.' : 'Сохраняйте полезные ответы звёздочкой под ответом.'))]));
    };
    q.oninput = fill; fill();
    const addQ = h('input', { class: 't', placeholder: 'Вопрос, который задаёте часто', maxlength: 200 });
    return [h('div', { class: 'col' }, h('div', { class: 'page-t' }, h('h2', {}, 'Заметки'), h('span', { class: 'sp' }),
      S.getNotes().length > 0 && btn('Скачать (.md)', () => download('zametki.md', S.getNotes().map((n) => `## ${n.q || 'Ответ'}\n\n${n.text ?? ''}\n`).join('\n')), 'btn sec')),
      h('form', { class: 'row-f', onsubmit: (e) => { e.preventDefault(); if (!addQ.value.trim()) return; S.addNote({ kind: 'question', country: country.id, q: addQ.value.trim() }); addQ.value = ''; fill(); toast('Вопрос добавлен на главную'); } }, addQ, h('button', { class: 'btn sec' }, 'В избранное')),
      q, box)];
  },
  docs() {
    const ask2 = (t) => { newChat(); ask(t); };
    return [h('div', { class: 'col' }, h('div', { class: 'page-t' }, h('h2', {}, 'Документы')),
      h('div', { class: 'list' },
        kg() && KG.docsList().map((d) => h('button', { type: 'button', class: 'item', onclick: () => openPanel(d.id) }, h('span', {}, h('b', {}, d.title), h('br'), h('small', {}, `${d.sub}. Черновик, юрист не проверял`)), h('span', {}, 'Открыть'))),
        [['Образец жалобы на штраф', `Дай образец жалобы на постановление о штрафе ${country.in} по закону этой страны, с полями для заполнения.`],
          ['Образец жалобы на отказ в ВНЖ', `Дай образец жалобы на отказ в ВНЖ ${country.in}: куда подавать, срок и текст с полями.`],
          ['Список документов на ВНЖ', `Какие документы нужны на ВНЖ ${country.in} для гражданина ${prof().cit || 'моей страны'}?`]].map(([t, q]) => h('button', { type: 'button', class: 'item', onclick: () => ask2(q) }, h('span', {}, h('b', {}, t), h('br'), h('small', {}, `${country.flag} ${country.name}. Ответ по базе страны`)), h('span', {}, 'Спросить')))))];
  },
  plan: () => [h('div', { class: 'col' }, KG.anyPlan())],
  dates() {
    const d = KG.dl(); if (!d) return [h('div', { class: 'col' }, KG.anyPlan())];
    return [h('div', { class: 'col' }, KG.ribbon(), h('div', { class: 'gap' }, KG.anyPlan()))];
  },
  settings() {
    const seg = (key, opts) => h('div', { class: 'seg', role: 'radiogroup' }, opts.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(set()[key] === v), class: set()[key] === v ? 'on' : '', onclick: () => { S.setSetting(key, v); draw(); } }, t)));
    const tog = (key, t, sub) => h('label', { class: 'set-row' }, h('span', {}, h('b', {}, t), sub && h('small', {}, sub)), h('input', { type: 'checkbox', class: 'sw', checked: set()[key], onchange: (e) => { S.setSetting(key, e.target.checked); draw(); } }));
    const navTog = (key, t) => h('label', { class: 'set-row' }, h('span', {}, h('b', {}, t)), h('input', { type: 'checkbox', class: 'sw', checked: set().nav[key], onchange: (e) => { S.setSetting('nav', { ...set().nav, [key]: e.target.checked }); draw(); } }));
    const row = (t, ctl, sub) => h('div', { class: 'set-row' }, h('span', {}, h('b', {}, t), sub && h('small', {}, sub)), ctl);
    const file = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async (e) => { try { S.importAll(await e.target.files[0].text()); toast('Данные загружены'); setTimeout(() => location.reload(), 600); } catch (err) { toast(err.message || 'Не получилось прочитать файл'); } } });
    return [h('div', { class: 'col settings' }, h('div', { class: 'page-t' }, h('h2', {}, 'Настройки')),
      h('section', {}, h('h3', {}, 'Внешний вид'),
        row('Тема', seg('theme', [['system', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']])),
        row('Цвет', h('div', { class: 'swatches' }, Object.entries(S.ACCENTS).map(([k, [c]]) => { const b = h('button', { type: 'button', class: `sw-c ${set().accent === k ? 'on' : ''}`, 'aria-label': k, onclick: () => { S.setSetting('accent', k); draw(); } }); b.style.background = c; return b; }))),
        row('Размер текста', seg('font', [['s', 'Мельче'], ['m', 'Обычный'], ['l', 'Крупнее'], ['xl', 'Крупный']])),
        row('Плотность', seg('density', [['cozy', 'Просторно'], ['compact', 'Компактно']])),
        row('Ширина текста', seg('width', [['normal', 'Обычная'], ['wide', 'Широкая']]))),
      h('section', {}, h('h3', {}, 'Ответы'),
        row('Стиль по умолчанию', seg('style', Object.entries(STYLE_NAMES)), 'Можно менять у поля ввода'),
        row('Язык ответа', h('select', { class: 't narrow', onchange: (e) => S.setSetting('lang', e.target.value) }, Object.entries(LANG_NAMES).map(([k, t]) => h('option', { value: k, selected: k === set().lang }, t)))),
        tog('sources', 'Показывать источники', 'Статьи законов и разделы базы под ответом'),
        tog('autoscroll', 'Прокручивать к новому тексту'),
        tog('enterSends', 'Enter отправляет', 'Выключите, чтобы отправлять по Ctrl+Enter'),
        tog('shareQuestions', 'Делиться вопросом при оценке', 'Помогает улучшать базу. Без оценки ничего не отправляется')),
      data.mode && data.mode !== 'claude' && aiForm(),
      h('section', {}, h('h3', {}, 'Меню'), navTog('deadlines', 'Мои сроки'), navTog('notes', 'Заметки'), navTog('docs', 'Документы')),
      h('section', {}, h('h3', {}, 'Профиль'), profileForm()),
      h('section', {}, h('h3', {}, 'Клавиши'), h('div', { class: 'keys' }, [['Ctrl+K', 'Команды и поиск'], ['Ctrl+Shift+O', 'Новый разговор'], ['Ctrl+B', 'Скрыть или показать меню'], ['Ctrl+.', 'Закрыть боковую панель'], ['/', 'Перейти к полю ввода'], ['/ в начале', 'Быстрые команды'], ['Esc', 'Закрыть окно']].map(([k, t]) => h('div', {}, h('kbd', {}, k), h('span', {}, t))))),
      h('section', {}, h('h3', {}, 'Данные'), h('p', { class: 'soft' }, 'Разговоры, заметки, сроки и настройки хранятся только в этом браузере.'),
        h('div', { class: 'acts' }, btn('Скачать мои данные', () => download('konsultant-dannye.json', S.exportAll(), 'application/json'), 'btn sec'), btn('Загрузить из файла', () => file.click(), 'btn sec'), file,
          btn('Удалить всё', (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно удалить всё?'; return; } stop?.abort(); S.wipeAll(); KG.wipe(); location.reload(); }, 'btn sec bad'))))];
  },
};
const TITLES = { home: '', chat: '', deadlines: 'Мои сроки', notes: 'Заметки', docs: 'Документы', plan: 'Мой план', dates: 'Сроки', settings: 'Настройки' };

// ---------- Меню слева ----------
function chatItem(c, query) {
  const act = chat?.id === c.id && page === 'chat';
  return h('div', { class: `ci ${act ? 'on' : ''}` },
    h('button', { type: 'button', class: 'ci-b', 'aria-current': act ? 'page' : null, onclick: () => openChat(c.id), title: c.title }, h('span', { class: 'flag' }, byId(c.country)?.flag ?? ''), h('span', { class: 'ci-t' }, c.title)),
    h('span', { class: 'ci-a' },
      iconBtn('pin', c.pinned ? 'Открепить' : 'Закрепить', () => { S.upsertChat({ ...c, pinned: !c.pinned }); drawSide(query); }, { class: `ic sm ${c.pinned ? 'on' : ''}` }),
      iconBtn('edit', 'Переименовать', () => renameChat(c), { class: 'ic sm' }),
      iconBtn('trash', 'Удалить', () => { const x = S.removeChat(c.id); if (chat?.id === c.id) { chat = null; page = 'home'; } draw(); toast('Разговор удалён', { label: 'Вернуть', run: () => { S.restoreChat(x); draw(); } }); }, { class: 'ic sm' })));
}
// Версия без сервера вне Claude: человек может подключить свою модель через ключ OpenRouter. Ключ остаётся в этом браузере.
function aiForm() {
  const get = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const key = h('input', { class: 't', type: 'password', autocomplete: 'off', placeholder: 'sk-or-…', value: get('orkey1'), 'aria-label': 'Ключ OpenRouter' });
  const model = h('input', { class: 't', placeholder: 'qwen/qwen3.8-27b', value: get('ormodel1'), 'aria-label': 'Модель' });
  const save = () => { try { for (const [k, v] of [['orkey1', key.value.trim()], ['ormodel1', model.value.trim()]]) v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} toast('Сохранено'); setTimeout(() => location.reload(), 500); };
  return h('section', {}, h('h3', {}, 'Модель ИИ'),
    h('p', { class: 'soft' }, data.mode === 'key' ? 'Подключена ваша модель через OpenRouter.' : 'Сейчас ИИ не подключён: ответы — разделы базы и статьи законов. Чтобы получать ответы модели, вставьте свой ключ OpenRouter (openrouter.ai/keys). Ключ хранится только в этом браузере и уходит только на openrouter.ai.'),
    h('div', { class: 'set-row' }, h('span', {}, h('b', {}, 'Ключ OpenRouter')), key),
    h('div', { class: 'set-row' }, h('span', {}, h('b', {}, 'Модель'), h('small', {}, 'Пусто — qwen/qwen3.8-27b')), model),
    h('div', { class: 'acts' }, btn('Сохранить', save, 'btn sec')));
}
function renameChat(c) {
  const inp = h('input', { class: 't', maxlength: 80, value: c.title, 'aria-label': 'Название разговора' });
  const done = () => { const t = inp.value.trim(); if (t) { S.upsertChat({ ...c, title: t }); if (chat?.id === c.id) chat.title = t; draw(); } close(); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') done(); };
  const close = modal('Переименовать разговор', h('div', {}, inp, h('p', { class: 'gap' }, btn('Сохранить', done))));
}
function drawSide(query = $('side')?.querySelector('.s-search')?.value ?? '') {
  const q = query.toLowerCase(), all = S.getChats().filter((c) => !q || `${c.title} ${c.msgs.map((m) => m.text).join(' ')}`.toLowerCase().includes(q));
  const t0 = todayUtc(), groups = [['Закреплённые', all.filter((c) => c.pinned)], ['Сегодня', all.filter((c) => !c.pinned && c.at >= t0)], ['Ранее', all.filter((c) => !c.pinned && c.at < t0)]];
  const urgent = allDeadlines().filter((d) => !d.done && d.left <= 7).length;
  const nav = (p, i, t, badge) => h('button', { type: 'button', class: 'nav', 'aria-current': page === p ? 'page' : null, onclick: () => go(p) }, ic(i), h('span', {}, t), badge ? h('span', { class: 'badge warn' }, String(badge)) : null);
  const search = h('input', { class: 's-search', type: 'search', placeholder: 'Поиск по разговорам', 'aria-label': 'Поиск по разговорам', value: query });
  search.oninput = () => { drawSide(search.value); const s = $('side').querySelector('.s-search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); };
  $('side').replaceChildren(
    h('div', { class: 'brand' }, h('span', { class: 'logo' }, ic('bolt')), h('b', {}, 'Консультант'), h('span', { class: 'sp' }), iconBtn('left', 'Скрыть меню (Ctrl+B)', () => toggleSide(false))),
    btn([ic('plus'), 'Новый разговор'], () => { newChat(); go('home'); setTimeout(() => $('txt')?.focus(), 0); }, 'btn new'),
    search,
    h('div', { class: 'chats' }, groups.filter(([, l]) => l.length).map(([t, l]) => [h('div', { class: 'recent' }, t), l.slice(0, 40).map((c) => chatItem(c, query))]),
      !all.length && h('p', { class: 'soft side-empty' }, q ? 'Ничего не нашлось' : 'Разговоров пока нет')),
    h('div', { class: 'side-nav' },
      set().nav.deadlines && nav('deadlines', 'clock', 'Мои сроки', urgent),
      set().nav.notes && nav('notes', 'star', 'Заметки'),
      set().nav.docs && nav('docs', 'doc', 'Документы'),
      kg() && nav('plan', 'plan', 'Мой план'),
      h('button', { type: 'button', class: 'nav me', onclick: () => openPanel('profile') }, h('span', { class: 'flag' }, country.flag), h('span', {}, `${country.name}${prof().cit ? ` · ${prof().cit}` : ''}`)),
      nav('settings', 'gear', 'Настройки')));
}
function toggleSide(open = !set().sideOpen) { S.setSetting('sideOpen', open); document.body.classList.toggle('side-closed', !open); if (innerWidth <= 1000) menu(open); }

// ---------- Шапка ----------
function drawTop() {
  const title = page === 'chat' ? (chat?.title || 'Новый разговор') : TITLES[page];
  const cs = h('select', { class: 'pick', id: 'country', 'aria-label': 'Страна', onchange: (e) => { country = byId(e.target.value) ?? country; S.setProfile({ country: country.id }); newChat(); go('home'); } }, data.countries.map((c) => h('option', { value: c.id, selected: c.id === country.id }, `${c.flag} ${c.name}`)));
  const gs = h('select', { class: 'pick', id: 'cit', 'aria-label': 'Гражданство', onchange: (e) => { S.setProfile({ cit: e.target.value }); newChat(); go('home'); } }, h('option', { value: '' }, 'Гражданство'), data.citizenships.map((n) => h('option', { value: n, selected: n === prof().cit }, n)));
  $('top').replaceChildren(...[
    iconBtn('menu', 'Меню', () => toggleSide(true), { class: 'ic show-closed' }),
    h('b', { class: 'title', title }, title),
    h('span', { class: 'sp' }), cs, gs,
    page === 'chat' && chat?.msgs.length > 0 && iconBtn('down', 'Скачать разговор', () => download(`razgovor-${new Date().toISOString().slice(0, 10)}.md`, chat.msgs.map((m) => m.r === 'u' ? `**Вопрос:** ${m.text}` : m.text).join('\n\n'))),
    iconBtn('search', 'Команды и поиск (Ctrl+K)', () => palette()),
    !data.ai && h('small', { id: 'mode', class: 'mode-b', title: 'Модель не подключена: ответы — разделы базы и статьи законов' }, 'Без ИИ')].filter(Boolean));
}

// ---------- Командная палитра ----------
function palette() {
  if (paletteOpen) return; paletteOpen = true;
  const cmds = [
    ['Новый разговор', 'plus', () => { newChat(); go('home'); }],
    ['Мои сроки', 'clock', () => go('deadlines')], ['Добавить срок', 'cal', () => deadlineForm()], ['Заметки', 'star', () => go('notes')], ['Документы', 'doc', () => go('docs')], ['Настройки', 'gear', () => go('settings')],
    ['Моё дело: страна и гражданство', 'user', () => openPanel('profile')],
    ...(kg() ? [['Мой случай (Кыргызстан)', 'plan', () => KG.startCase()], ['Мой план', 'plan', () => go('plan')]] : []),
    ...Object.entries(STYLE_NAMES).map(([k, t]) => [`Стиль ответа: ${t}`, 'sparkle', () => { S.setSetting('style', k); draw(); toast(`Стиль: ${t}`); }]),
    ['Тема: светлая', 'gear', () => { S.setSetting('theme', 'light'); draw(); }], ['Тема: тёмная', 'gear', () => { S.setSetting('theme', 'dark'); draw(); }], ['Тема: как в системе', 'gear', () => { S.setSetting('theme', 'system'); draw(); }],
    ...data.countries.map((c) => [`Страна: ${c.flag} ${c.name}`, 'globe', () => { country = c; S.setProfile({ country: c.id }); newChat(); go('home'); }]),
    ...data.citizenships.map((n) => [`Гражданство: ${n}`, 'user', () => { S.setProfile({ cit: n }); newChat(); go('home'); }]),
    ...S.getChats().slice(0, 50).map((c) => [`Разговор: ${c.title}`, 'note', () => openChat(c.id)]),
    ...country.questions.map((q) => [`Спросить: ${q}`, 'bolt', () => { newChat(); ask(q); }]),
  ];
  const inp = h('input', { class: 't pal-in', placeholder: 'Команда, страна, разговор или вопрос…', 'aria-label': 'Поиск команды' }), list = h('div', { class: 'pal-l', role: 'listbox' });
  let sel = 0, shown = [];
  const run = (c) => { close(); c[2](); };
  const fill = () => {
    const q = inp.value.trim().toLowerCase();
    shown = cmds.filter(([t]) => !q || q.split(/\s+/).every((w) => t.toLowerCase().includes(w))).slice(0, 12);
    if (q && !shown.length) shown = [[`Спросить: ${inp.value.trim()}`, 'bolt', () => { newChat(); ask(inp.value.trim()); }]];
    sel = Math.min(sel, shown.length - 1);
    list.replaceChildren(...shown.map((c, i) => h('button', { type: 'button', role: 'option', class: `pal-i ${i === sel ? 'sel' : ''}`, onclick: () => run(c) }, ic(c[1]), h('span', {}, c[0]))));
  };
  inp.oninput = () => { sel = 0; fill(); };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length; fill(); list.children[sel]?.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter' && shown[sel]) { e.preventDefault(); run(shown[sel]); }
  };
  fill();
  const close = modal('Команды', h('div', {}, inp, list, h('p', { class: 'soft pal-h' }, '↑↓ выбрать · Enter выполнить · Esc закрыть')), { onclose: () => { paletteOpen = false; } });
}

// ---------- Первый запуск ----------
function onboarding() {
  const p = { ...prof() }, st = { style: set().style };
  const cs = h('select', { class: 't', onchange: (e) => { p.country = e.target.value; } }, data.countries.map((c) => h('option', { value: c.id, selected: c.id === p.country }, `${c.flag} ${c.name}`)));
  const gs = h('select', { class: 't', onchange: (e) => { p.cit = e.target.value; } }, h('option', { value: '' }, 'Не скажу'), data.citizenships.map((n) => h('option', { value: n, selected: n === p.cit }, n)));
  const styles = h('div', { class: 'seg' }, Object.entries(STYLE_NAMES).map(([k, t]) => h('button', { type: 'button', class: k === st.style ? 'on' : '', onclick: (e) => { st.style = k; for (const b of styles.children) b.classList.toggle('on', b === e.currentTarget); } }, t)));
  const close = modal('Добро пожаловать', h('div', { class: 'onb' },
    h('p', {}, 'Я ИИ-помощник для тех, кто переезжает: въезд и сроки, регистрация, ВНЖ, работа, штрафы и как обжаловать. Отвечаю по своей базе законов и показываю источники.'),
    h('p', { class: 'soft' }, 'Это справка, а не юридическая помощь. Не присылайте номера паспортов. Ваши разговоры хранятся только в этом браузере.'),
    h('label', { class: 'f' }, 'Куда переезжаете или где живёте', cs), h('label', { class: 'f' }, 'Ваше гражданство', gs), h('div', { class: 'f' }, 'Как отвечать', styles),
    btn('Начать', () => { S.setProfile(p); S.setSetting('style', st.style); S.setSetting('onboarded', true); country = byId(p.country) ?? country; newChat(); close(); go('home'); })),
  { onclose: () => S.setSetting('onboarded', true) });
}

// ---------- Отрисовка и переходы ----------
function draw() {
  drawSide(); drawTop();
  const v = $('view'), keep = v.scrollTop;
  v.replaceChildren(...PAGES[page]());
  $('foot').replaceChildren(...(page === 'chat' ? [h('div', { class: 'col' }, composer(), h('p', {}, `Это справка ИИ, а не юрист. База ${country.flag} ${country.name} от ${country.checked.split('-').reverse().join('.')}.`))] : []));
  v.scrollTop = page === 'chat' ? v.scrollHeight : keep;
  document.title = page === 'chat' && chat?.title ? `${chat.title} — Консультант` : 'Консультант по переезду и праву';
  if (panel) drawPanel();
}
function go(p) {
  if (p === 'home' && chat?.msgs.length) newChat();
  page = Object.hasOwn(PAGES, p) ? p : 'home';
  if (innerWidth <= 1000) menu(false);
  draw(); $('view').scrollTop = p === 'chat' ? $('view').scrollHeight : 0;
}
function menu(o) { $('side').classList.toggle('open', o); $('shade').hidden = !o; }
$('shade').onclick = () => menu(false);

addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); }
  else if (mod && e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); newChat(); go('home'); $('txt')?.focus(); }
  else if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggleSide(); }
  else if (mod && e.key === '.') { e.preventDefault(); openPanel(null); }
  else if (e.key === '/' && !typing && !document.querySelector('.modal')) { e.preventDefault(); $('txt')?.focus(); }
  else if (e.key === 'Escape' && !document.querySelector('.modal')) { menu(false); if (panel) openPanel(null); }
});

// ---------- Запуск ----------
KG.initKg({ chat: () => chat, newChat, saveChat, ask, draw, go, panel: openPanel, ai: () => data.ai });
try {
  data = await API.countries();
  data.citizenships ??= [];
  country = byId(prof().country) ?? byId('kg') ?? data.countries[0];
  document.body.classList.toggle('side-closed', !set().sideOpen && innerWidth > 1000);
  newChat(); draw();
  if (!set().onboarded) onboarding();
} catch (e) { console.error(e); $('view').replaceChildren(h('p', { class: 'note' }, 'Сайт не загрузился. Обновите страницу.')); }
