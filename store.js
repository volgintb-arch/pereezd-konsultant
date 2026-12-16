// Всё, что человек настроил и сохранил, хранится только в этом браузере (localStorage).
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const DEFAULTS = {
  theme: 'system', accent: 'teal', font: 'm', density: 'cozy', width: 'normal',
  style: 'normal', lang: 'auto', sources: true, enterSends: true, autoscroll: true, shareQuestions: false,
  nav: { deadlines: true, notes: true, docs: true }, sideOpen: true, panelWidth: 420, onboarded: false,
};
export const ACCENTS = { teal: ['#14566e', '#7cc3dc'], blue: ['#2457c5', '#8fb4ff'], violet: ['#6a3fb5', '#c4a8ff'], green: ['#1f6b43', '#86d4a6'], amber: ['#8a4b0f', '#f2b872'], rose: ['#a3324f', '#ff9fb6'] };

let settings = { ...DEFAULTS, ...read('settings2', {}) };
settings.nav = { ...DEFAULTS.nav, ...settings.nav };
// Перенос со старой версии сайта: тема, страна, гражданство.
const old = (() => { try { return { theme: localStorage.getItem('theme'), country: localStorage.getItem('country'), cit: localStorage.getItem('cit') }; } catch { return {}; } })();
if (!read('settings2', null) && old.theme === 'dark') settings.theme = 'dark';

export const getSettings = () => settings;
export function setSetting(k, v) { settings = { ...settings, [k]: v }; write('settings2', settings); apply(); return settings; }

// Профиль: страна, гражданство, цель. Нужен, чтобы ответ учитывал гражданство.
let profile = { country: old.country || 'kg', cit: old.cit || '', purpose: '', entry: '', ...read('profile2', {}) };
export const getProfile = () => profile;
export function setProfile(p) { profile = { ...profile, ...p }; write('profile2', profile); try { localStorage.setItem('country', profile.country); localStorage.setItem('cit', profile.cit); } catch {} return profile; }

// Разговоры: [{id, title, country, cit, pinned, at, msgs:[{r,text,sources,rating}]}]. Храним до 100 последних.
let chats = read('chats2', []);
const saveChats = () => { chats = chats.sort((a, b) => b.at - a.at).slice(0, 100); if (!write('chats2', chats)) { chats = chats.slice(0, 30); write('chats2', chats); } };
export const getChats = () => chats;
export const getChat = (id) => chats.find((c) => c.id === id);
export function upsertChat(c) { const i = chats.findIndex((x) => x.id === c.id); if (i >= 0) chats[i] = c; else chats.unshift(c); saveChats(); return c; }
export function removeChat(id) { const c = getChat(id); chats = chats.filter((x) => x.id !== id); saveChats(); return c; }
export function restoreChat(c) { chats.push(c); saveChats(); }

// Заметки: сохранённые ответы и избранные вопросы.
let notes = read('notes2', []);
export const getNotes = () => notes;
export function addNote(n) { notes.unshift({ id: uid(), at: Date.now(), ...n }); write('notes2', notes); }
export function removeNote(id) { const n = notes.find((x) => x.id === id); notes = notes.filter((x) => x.id !== id); write('notes2', notes); return n; }
export function restoreNote(n) { notes.push(n); notes.sort((a, b) => b.at - a.at); write('notes2', notes); }

// Свои сроки для любой страны: [{id, title, date:'YYYY-MM-DD', country, note, done}].
let deadlines = read('deadlines2', []);
export const getDeadlines = () => deadlines;
export function saveDeadline(d) { const i = deadlines.findIndex((x) => x.id === d.id); if (i >= 0) deadlines[i] = d; else deadlines.push({ id: uid(), done: false, ...d }); write('deadlines2', deadlines); }
export function removeDeadline(id) { const d = deadlines.find((x) => x.id === id); deadlines = deadlines.filter((x) => x.id !== id); write('deadlines2', deadlines); return d; }

// Выгрузка и загрузка всех данных одним файлом.
export const KEYS = ['settings2', 'profile2', 'chats2', 'notes2', 'deadlines2', 'plan1', 'fine1'];
export const exportAll = () => JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, read(k, null)])), null, 1);
export function importAll(text) {
  const v = JSON.parse(text); if (!v || typeof v !== 'object') throw new Error('Это не файл с данными консультанта.');
  for (const k of KEYS) if (Object.hasOwn(v, k) && v[k] !== null) write(k, v[k]);
}
export function wipeAll() { for (const k of [...KEYS, 'theme', 'country', 'cit', 'orkey1', 'ormodel1']) try { localStorage.removeItem(k); } catch {} }

// Применяем внешний вид к странице.
export function apply() {
  const r = document.documentElement, s = settings;
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  r.dataset.theme = dark ? 'dark' : '';
  const [light, night] = ACCENTS[s.accent] ?? ACCENTS.teal;
  r.style.setProperty('--accent', dark ? night : light);
  r.dataset.font = s.font; r.dataset.density = s.density; r.dataset.width = s.width;
  r.style.setProperty('--panel-w', `${Math.min(720, Math.max(320, s.panelWidth))}px`);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => settings.theme === 'system' && apply());
apply();
