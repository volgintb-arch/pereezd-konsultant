// Сроки по постановлению о штрафе: Кодекс КР о правонарушениях № 128, ст. 547, 554, 563.
// Закон не говорит, входит ли день вручения. Считаем его первым: так срок выходит раньше, а не позже.
import { DAY, parseDay } from './rules.js';
export const FINE_SOURCE = ['Кодекс о правонарушениях', 'https://cbd.minjust.gov.kg/112306/edition/62228/ru'];
export const KINDS = ['Вручили постановление о штрафе', 'Составили протокол', 'Районный суд отказал по жалобе', 'Задержали или назначили арест'];
export function fineDeadlines(kind, date, now) {
  const start = parseDay(date);
  if (start === null || start > now) return null;
  const row = (id, n) => ({ id, last: start + (n - 1) * DAY, left: Math.round((start + (n - 1) * DAY - now) / DAY) });
  if (kind === KINDS[0]) return [row('appeal', 10), row('pay', 30)];
  if (kind === KINDS[2]) return [row('appeal2', 10)]; // со дня вынесения
  return []; // протокол ещё не постановление; при аресте ждать нельзя
}
