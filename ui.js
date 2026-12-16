// Общие помощники интерфейса. Страница собирается узлами, без innerHTML: чужой текст не может стать кодом.
export const $ = (id) => document.getElementById(id);

export function h(tag, p = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n[k] = v; else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return n;
}

const P = {
  plus: 'M12 5v14M5 12h14', plan: 'M5 6l1.5 1.5L9 5M12 6.5h8M5 12l1.5 1.5L9 11M12 12.5h8M5 18l1.5 1.5L9 17M12 18.5h8',
  doc: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', up: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M8 8h8v8H8z', x: 'M6 6l12 12M18 6L6 18', menu: 'M4 7h16M4 12h16M4 17h16',
  gear: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4-4', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  copy: 'M9 9h10v11H9zM5 15V4h10', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  up1: 'M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1 2 3l-1 4h6c1 0 2 1 1.7 2l-1.7 6c-.3 1-1 2-2 2H7', down1: 'M17 13V4h3v9zM17 13l-4 8c-1.5 0-2.5-1-2-3l1-4H6c-1 0-2-1-1.7-2L6 6c.3-1 1-2 2-2h9',
  book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14', side: 'M4 5h16v14H4zM15 5v14', left: 'M4 5h16v14H4zM9 5v14',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', note: 'M5 4h14v12l-4 4H5zM15 20v-4h4', share: 'M12 15V3M8 7l4-4 4 4M5 13v7h14v-7',
  clock: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2', bell: 'M6 16V11a6 6 0 1112 0v5l2 2H4zM10 20a2 2 0 004 0',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8zM4 20c1-4 5-6 8-6s7 2 8 6', globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  down: 'M12 5v14M6 13l6 6 6-6', check: 'M5 12l5 5 9-10', more: 'M6 12h.01M12 12h.01M18 12h.01', kbd: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6',
};
export function ic(name) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), d = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); d.setAttribute('d', P[name] ?? P.more); s.append(d); return s;
}
export const ext = (url, text, cls) => h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer' }, text);
export const btn = (text, onclick, cls = 'btn', extra = {}) => h('button', { type: 'button', class: cls, onclick, ...extra }, text);
export const iconBtn = (name, label, onclick, extra = {}) => h('button', { type: 'button', class: 'ic', 'aria-label': label, title: label, onclick, ...extra }, ic(name));

// Простая разметка ответа: заголовки, списки, **жирный**, ссылки.
function inline(node, s) {
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s\])<>,;]+)/g; let last = 0;
  for (const m of s.matchAll(re)) { node.append(s.slice(last, m.index), m[1] ? h('strong', {}, m[1]) : ext(m[3] || m[4], m[2] || m[4])); last = m.index + m[0].length; }
  node.append(s.slice(last));
}
export function render(node, md) {
  node.replaceChildren(); let list = null;
  for (const line of String(md).split('\n')) {
    const t = line.match(/^#{1,4} (.+)/), li = line.match(/^\s*(?:([-*•])|(\d+)[.)]) (.+)/);
    if (li) {
      const tag = li[1] ? 'UL' : 'OL';
      if (list?.tagName !== tag) { list = h(tag, li[2] ? { start: li[2] } : {}); node.append(list); }
      const n = h('li'); inline(n, li[3]); list.append(n); continue;
    }
    if (!line.trim()) continue;
    list = null; const n = h(t ? 'h3' : 'p'); inline(n, t ? t[1] : line); node.append(n);
  }
}
// Текст ответа без разметки: для копирования и заметок.
export const plain = (md) => String(md).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)');

let timer;
export function toast(t, action) {
  const el = $('toast'); el.replaceChildren(h('span', {}, t), action && btn(action.label, () => { el.hidden = true; action.run(); }, 'link'));
  el.hidden = false; clearTimeout(timer); timer = setTimeout(() => { el.hidden = true; }, action ? 6000 : 3000);
}

// Окно поверх страницы: Esc и клик мимо закрывают, фокус возвращается назад.
export function modal(title, body, { wide = false, onclose } = {}) {
  const back = document.activeElement, shade = h('div', { class: 'modal-shade' });
  const close = () => { shade.remove(); removeEventListener('keydown', key, true); back?.focus?.(); onclose?.(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const box = h('div', { class: `modal ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'modal-top' }, h('b', {}, title), h('span', { class: 'sp' }), iconBtn('x', 'Закрыть', close)), h('div', { class: 'modal-body' }, body));
  shade.onclick = (e) => { if (e.target === shade) close(); };
  shade.append(box); document.body.append(shade); addEventListener('keydown', key, true);
  setTimeout(() => box.querySelector('input, select, textarea, button:not(.ic)')?.focus(), 0);
  return close;
}

// Даты: всё считаем в UTC-днях, чтобы не сбивал часовой пояс браузера.
export const DAY = 864e5;
export const todayUtc = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
export const parseDay = (s) => { const t = /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(s) : NaN; return Number.isNaN(t) ? null : t; };
export const dm = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const dmy = (t) => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/\s?г\.$/, '');
export function days(n) { const a = Math.abs(n) % 10, b = Math.abs(n) % 100; return `${n} ${a === 1 && b !== 11 ? 'день' : a > 1 && a < 5 && (b < 11 || b > 14) ? 'дня' : 'дней'}`; }
export const leftText = (n) => n > 0 ? `осталось ${days(n)}` : n === 0 ? 'последний день сегодня' : `срок прошёл ${days(-n)} назад`;
export const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'только что' : m < 60 ? `${m} мин назад` : m < 1440 ? `${Math.round(m / 60)} ч назад` : new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }); };

// В тестовой версии-артефакте скачивание запрещено рамкой страницы: там копируем текст в буфер обмена.
export function download(name, text, type = 'text/plain;charset=utf-8') {
  if (globalThis.claude) { navigator.clipboard?.writeText(text).then(() => toast(`Текст файла «${name}» скопирован: в тестовой версии скачивание недоступно`), () => toast('Скачивание и копирование недоступны в тестовой версии')); return; }
  const url = URL.createObjectURL(new Blob([text], { type }));
  h('a', { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Скопировано'); } catch { toast('Браузер не разрешил копирование'); }
}
