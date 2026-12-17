// Поиск по базе знаний и по статьям законов. Чистые функции: работают и на сервере, и в браузере.
const BUDGET = 16000, PER_ARTICLE = 4000, MAX_ARTICLES = 8;
const lawStems = (s) => (s.toLowerCase().match(/[а-яё]{4,}/g) ?? []).map((w) => w.slice(0, 6));
const russian = (t) => (t.match(/[а-яё]/gi)?.length ?? 0) > t.length * 0.3;

// Поиск по словам для режима без ключа: возвращает самые похожие разделы.
const stems = (s) => (s.toLowerCase().match(/[a-zа-яё]{3,}/g) ?? []).filter((w) => !/^(как|что|где|когда|или|для|если|мне|это|при|нужно)$/.test(w)).map((w) => w.slice(0, 5));
export function lookup(country, question) {
  const sections = country.body.split(/^(?=## )/m).filter((t) => t.startsWith('## '))
    .map((text) => ({ text, words: new Set(stems(text)), head: new Set(stems(text.match(/^.*/)[0])) }));
  // Редкое слово важнее частого: «продлить» говорит больше, чем «регистрация».
  const weight = (w) => Math.log(1 + sections.length / (sections.filter((s) => s.words.has(w)).length || 1));
  const q = [...new Set(stems(question))].map((w) => [w, weight(w)]);
  return sections.map((s) => ({ ...s, score: q.reduce((n, [w, k]) => n + (s.words.has(w) ? k : 0) + (s.head.has(w) ? 2 * k : 0), 0) }))
    .filter((s) => s.score).sort((a, b) => b.score - a.score).slice(0, 3).map((s) => s.text.trim());
}

// Указатель по документам { id: {id, title, url, mark, fetched, alias, main, articles} }.
export function buildLaws(docs) {
  const all = Object.values(docs);
  if (!all.length) return null;
  // Главный документ (кодекс о нарушениях): отмечен main, иначе тот, где больше статей.
  const main = all.find((d) => d.main) ?? all.reduce((a, b) => (Object.keys(b.articles).length > Object.keys(a.articles).length ? b : a));
  // Указатель для поиска по словам: только русские статьи.
  const items = [];
  for (const d of all) for (const [n, a] of Object.entries(d.articles)) if (russian(a.text.slice(0, 2000))) items.push({ d, n, words: new Set(lawStems(a.title + ' ' + a.text.slice(0, 3000))) });
  const df = new Map();
  for (const it of items) for (const w of it.words) df.set(w, (df.get(w) ?? 0) + 1);
  return { docs, main, items, df };
}

// «ст. 547», «статья 30.3», «ст. 6-2 Закона», «ст. 124.4 ч. 6», «ст. 13¹». Возвращает [номер, слово после номера].
const REF = /(?:ст\.|стать[яиейюёь]+|article|art\.|artykuł|madde|član|§§?)\s*(\d+[a-z]?(?:[.-]\d+)*)(?:\s*(?:ч\.|часть|п\.|abs\.|ust\.)\s*[\d, ]+)?(?:\s+([А-ЯЁA-Z][А-ЯЁа-яёA-Za-z]*))?/gi;
const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9' };
const supToDash = (t) => t.replace(/(\d)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, d, x) => `${d}-${[...x].map((c) => SUP[c]).join('')}`);
const roots = (t) => (t.toLowerCase().match(/[a-zа-яё№0-9]+/gi) ?? []).map((w) => w.slice(0, 5));
// Псевдоним «Закона о трудовой» совпадает с «Закон о трудовой миграции»: сравниваем по основам слов.
const aliasScore = (ctx, a) => { const want = roots(a), have = new Set(roots(ctx)); return want.length && want.every((w) => have.has(w)) ? want.length : 0; };
function refs(laws, raw) {
  const out = [], text = supToDash(raw);
  for (const m of text.matchAll(REF)) {
    // Название документа ищем в слове после номера («ст. 48 Закона») и в начале скобки или фразы перед ним
    // («Закон о трудовой миграции, ст. 13¹», «ПКАП ст. 87»). Побеждает самый длинный подходящий псевдоним.
    const after = (m[2] ?? '').toLowerCase();
    const head = text.slice(Math.max(0, m.index - 80), m.index), cut = Math.max(head.lastIndexOf('('), head.lastIndexOf(';'), head.lastIndexOf('. '));
    const before = head.slice(cut + 1).toLowerCase();
    let doc = null, best = 0;
    for (const d of Object.values(laws.docs)) for (const a of d.alias) {
      const sc = Math.max(after && roots(a)[0] === roots(after)[0] && roots(a).length === 1 ? 1 : 0, aliasScore(before, a));
      if (sc > best) { best = sc; doc = d; }
    }
    // Названо другое, неизвестное нам «закон/постановление/указ»: не подставляем главный кодекс, иначе подтянется чужая статья.
    const other = /^(закон|постановлен|указ|правил|приказ|положен|порядк|регламент|кодекс)/i.test(after) || /(закон|постановлени|указ|правил|приказ|кодекс)/i.test(before);
    doc ??= other ? null : laws.main;
    if (!doc) continue;
    const n = m[1].replace(/\.$/, '');
    if (doc.articles[n]) out.push({ d: doc, n });
  }
  return out;
}

export function findLaws(laws, question, sections = []) {
  if (!laws) return [];
  const picked = new Map(), add = ({ d, n }) => { const k = `${d.id}:${n}`; if (!picked.has(k)) picked.set(k, { d, n }); };
  refs(laws, question).forEach(add);
  for (const s of sections) refs(laws, s).slice(0, 6).forEach(add);
  // Поиск по словам (BM25 без длины).
  const q = [...new Set(lawStems(question))];
  if (q.length) {
    const N = laws.items.length;
    laws.items.map((it) => ({ it, score: q.reduce((sum, w) => sum + (it.words.has(w) ? Math.log(1 + N / (laws.df.get(w) ?? N)) : 0), 0) }))
      .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4).forEach((x) => add(x.it));
  }
  const out = []; let size = 0;
  for (const { d, n } of picked.values()) {
    if (out.length >= MAX_ARTICLES) break;
    const a = d.articles[n], text = a.text.length > PER_ARTICLE ? a.text.slice(0, PER_ARTICLE) + '\n[…статья обрезана]' : a.text;
    if (size + text.length > BUDGET) continue;
    size += text.length;
    out.push({ docId: d.id, doc: d.title, url: d.url, mark: d.mark, fetched: d.fetched, n, title: a.title ?? '', text: text.trim() });
  }
  return out;
}

// Одна статья целиком: для панели «Источники» на сайте.
export function getArticle(laws, docId, n) {
  const d = laws && Object.hasOwn(laws.docs, docId) ? laws.docs[docId] : null;
  const a = d && Object.hasOwn(d.articles, n) ? d.articles[n] : null;
  return a ? { docId: d.id, doc: d.title, url: d.url, mark: d.mark, fetched: d.fetched, n, title: a.title ?? '', text: a.text.trim() } : null;
}

// Ссылку показываем модели читаемой: длинные «%D7%97…» она переписывает с ошибками.
const readable = (u) => { try { return decodeURI(u); } catch { return u; } };
export function lawsBlock(found) {
  if (!found.length) return '';
  return `\n\n<законы пояснение="Полные тексты статей, подобранные к вопросу. Текст на дату загрузки. Используй, чтобы ответить точнее и сослаться на статью. Если статья расходится с базой выше или с её датой, скажи об этом и посоветуй проверить действующую редакцию.">\n`
    + found.map((f) => `<статья документ="${f.doc}" номер="${f.n}" источник="${f.mark} ${readable(f.url)}" загружено="${f.fetched}">\n${f.text}\n</статья>`).join('\n')
    + '\n</законы>';
}
