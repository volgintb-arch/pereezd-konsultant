// Сроки для Кыргызстана. Источники официальные:
// постановление № 600 от 04.09.2026, приложение 2 (сколько дней можно без регистрации) и
// положение № 541 в редакции от 07.09.2026, пункты 10 и 13 (сколько дней можно находиться).
// День въезда считается первым: № 541, пункт 10.
export const DAY = 864e5;
export const SOURCES = [['постановление № 600', 'https://cbd.minjust.gov.kg/7-57819/edition/58392/ru'], ['положение № 541', 'https://cbd.minjust.gov.kg/160476/edition/58632/ru']];
// reg: последний день без регистрации. stay из period: предел пребывания.
// null: в прочитанных актах нет однозначного срока, поэтому программа его не называет.
const EAEU = { reg: 30, stay: 90, period: 180, visaFree60: true };
export const COUNTRIES = {
  Россия: EAEU, Беларусь: EAEU, Казахстан: EAEU, Армения: EAEU,
  Узбекистан: { reg: null, stay: 60, period: 120 },
  Таджикистан: { reg: 60, stay: null, visaFree60: true },
  Грузия: { reg: 90, stay: null, visaFree60: true },
  Азербайджан: { reg: 15, stay: null, visaFree60: true },
  Молдова: { reg: null, stay: 90, period: 180, visaFree60: true },
  Украина: { reg: 90, stay: 90, period: 180 },
  Туркменистан: { reg: 10, stay: null },
};
export const parseDay = (s) => { const t = /^\d{4}-\d\d-\d\d$/.test(s) ? Date.parse(s) : NaN; return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s) ? t : null; };
// Сегодняшний день в Бишкеке (UTC+6), а не на компьютере человека.
export const today = (now = Date.now()) => Math.floor((now + 6 * 36e5) / DAY) * DAY;
export function deadlines(citizenship, entry, now) {
  const start = parseDay(entry), rule = Object.hasOwn(COUNTRIES, citizenship) ? COUNTRIES[citizenship] : null;
  if (!rule || start === null || start > now) return null;
  const nth = (n) => (n ? start + (n - 1) * DAY : null), left = (t) => (t === null ? null : Math.round((t - now) / DAY));
  const register = nth(rule.reg), stay = nth(rule.stay);
  return { ...rule, entry: start, day: Math.round((now - start) / DAY) + 1, register, stay,
    owner: nth(rule.reg && Math.ceil(rule.reg * 0.73)), choose: nth(rule.stay && Math.round(rule.stay * 2 / 3)), residence: rule.visaFree60 ? nth(60) : null,
    left: left(register), stayLeft: left(stay) };
}
export const days = (n) => { const a = n % 10, b = n % 100; return `${n} ${a === 1 && b !== 11 ? 'день' : a > 1 && a < 5 && (b < 11 || b > 14) ? 'дня' : 'дней'}`; };
