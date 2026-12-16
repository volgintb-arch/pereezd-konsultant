// Инструменты для Кыргызстана: план по миграции, сроки по штрафу, опрос «Мой случай», черновики документов.
// Сроки считает код (rules.js, fines.js), а не модель.
import { fineDeadlines, KINDS, FINE_SOURCE } from './fines.js';
import { deadlines, parseDay, today, COUNTRIES, SOURCES } from './rules.js';
import { h, ic, btn, ext, toast, dm, dmy, days, download } from './ui.js';

const KEY = 'plan1';
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v.cit === 'string' ? { ...v, done: v.done ?? {} } : null; } catch { return null; } };
let me = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {} };
let fine = (() => { try { const v = JSON.parse(localStorage.getItem('fine1')); return v && KINDS.includes(v.kind) ? v : null; } catch { return null; } })();
const saveFine = () => { try { localStorage.setItem('fine1', JSON.stringify(fine)); } catch {} };
const EMPTY = { court: '', who: '', body: '', num: '', date: '', got: '', why: '', late: '' };
let cmp = { ...EMPTY }, doc = { host: '', guest: '', addr: '', date: '' };
let ctx = null;

export const initKg = (c) => { ctx = c; };
export const hasCase = () => Boolean(me || fine);
export const caseCit = () => me?.cit ?? '';
export const dl = () => me && deadlines(me.cit, me.entry, today());
export const fineRows = () => (fine && fineDeadlines(fine.kind, fine.date, today())) || [];
export function wipe() { me = null; fine = null; cmp = { ...EMPTY }; doc = { host: '', guest: '', addr: '', date: '' }; try { localStorage.removeItem(KEY); localStorage.removeItem('fine1'); } catch {} }

const sources = () => SOURCES.flatMap(([t, u], i) => [i ? ', ' : '', ext(u, t, 'src')]);
export function ribbon() {
  const d = dl(); if (!d) return null;
  const onStay = (me.done.register || d.register === null) && d.stay !== null;
  const end = onStay ? d.stay : d.register; if (end === null || (me.done.register && d.stay === null)) return null;
  const left = onStay ? d.stayLeft : d.left, total = Math.max(d.reg ?? 0, d.stay === null ? 0 : COUNTRIES[me.cit].stay), bar = h('i');
  bar.style.width = `${Math.min(100, d.day / total * 100)}%`;
  const mark = d.reg && d.reg < total ? h('u') : null; if (mark) mark.style.left = `${d.reg / total * 100}%`;
  const say = left > 0 ? `Осталось: ${days(left)}` : left === 0 ? 'Последний день сегодня' : 'Срок прошёл';
  return h('button', { type: 'button', class: 'due', onclick: () => ctx.go('dates') },
    h('span', { class: 'row' }, h('b', {}, onStay ? `Без основания можно быть до ${dm(end)}` : `Регистрация до ${dm(end)}`), h('span', { class: left < 0 ? 'bad' : 'warn' }, say)),
    h('div', { class: 'bar' }, bar, mark), h('div', { class: 'marks' }, h('span', {}, `Въезд ${dm(d.entry)}`), h('span', { class: 'r' }, `${total}-й день, ${dm(d.entry + (total - 1) * 864e5)}`)));
}
export const FT = { appeal: ['Подать жалобу в суд', 'Районный или городской суд, ст. 547'], pay: ['Заплатить штраф', 'Если не обжалуете, ст. 563'], appeal2: ['Подать апелляцию', '10 дней со дня решения, ст. 554'] };
const leftText = (n) => n > 0 ? `Осталось: ${days(n)}` : n === 0 ? 'Последний день сегодня' : 'Срок прошёл';
// Сроки для общего списка «Мои сроки»: из плана и из штрафа.
export function autoDeadlines() {
  const out = [], d = dl();
  if (d?.register != null && !me.done.register) out.push({ title: 'Регистрация (Кыргызстан)', t: d.register, auto: true });
  if (d?.stay != null) out.push({ title: 'Предел пребывания без основания (Кыргызстан)', t: d.stay, auto: true });
  for (const r of fineRows()) out.push({ title: `${FT[r.id][0]} (Кыргызстан)`, t: r.last, auto: true });
  return out;
}

const TIPS = [
  ['Попросите материалы дела и снимите копии.', 'Проверьте давность: для человека обычно 6 месяцев со дня нарушения.', 'На часть дорожных штрафов есть скидка 70%, если заплатить за 30 дней. Останется ли она при жалобе, в законе прямо не сказано.'],
  ['Напишите в протоколе объяснения и замечания.', 'Заберите свой экземпляр и узнайте, когда рассмотрят дело.', 'Срок жалобы пойдёт, когда вручат постановление.'],
  ['Решение апелляции окончательно.', 'Штраф платят за 15 дней со дня получения уведомления об отказе по жалобе. Как этот срок связан с апелляцией, спросите юриста.'],
  ['Срочно свяжитесь с адвокатом.', 'Обычное задержание: до 3 часов. Если возможен арест, в исключительных случаях до 48 часов.', 'Жалобу на арест суд рассматривает не позже 48 часов.'],
];
function finePlan() {
  const rows = fineRows(), k = KINDS.indexOf(fine.kind);
  const tips = [fine.cam === 'С камеры' && 'Можно ещё подать ходатайство в орган, тоже за 10 дней. Не ждите ответа: продлит ли это срок суда, неизвестно.', ...TIPS[k]].filter(Boolean);
  return [h('h3', {}, fine.kind), rows.some((r) => r.left < 0 && r.id === 'appeal') && h('p', { class: 'note' }, 'По нашему подсчёту срок жалобы прошёл. Спросите юриста: при уважительной причине суд может его восстановить.'),
    rows.some((r) => r.left < 0 && r.id === 'appeal2') && h('p', { class: 'note' }, 'По нашему подсчёту срок апелляции прошёл. Срочно спросите юриста.'),
    rows.length > 0 && h('div', { class: 'list' }, rows.map((r) => h('div', { class: 'item' }, h('span', {}, h('b', {}, FT[r.id][0]), h('br'), h('small', {}, FT[r.id][1])), h('span', { class: r.left < 0 ? 'bad' : '' }, `До ${dmy(r.last)}`, h('br'), h('small', {}, leftText(r.left)))))),
    h('ul', {}, tips.map((t) => h('li', {}, t))), k === 0 && h('p', { class: 'gap' }, btn('Подготовить жалобу', () => ctx.panel('cmp'))),
    h('p', { class: 'soft gap' }, rows.length > 0 && 'Закон не уточняет, входит ли первый день и что с выходными. Мы считаем первый день, чтобы вы не опоздали. ', 'Источник: ', ext(FINE_SOURCE[1], FINE_SOURCE[0], 'src'), '. Юрист не проверял.')];
}
export const anyPlan = () => [fine && h('section', {}, finePlan()), (me || !fine) && h('section', { class: 'gap' }, fine && h('h3', {}, 'Миграция'), plan())];
const BASE = { 'Работать по найму': 'работу', 'Открыть ИП': 'ИП', Учиться: 'учёбу' };
function plan() {
  if (!me) return [h('p', {}, 'Плана пока нет. Ответьте на несколько вопросов, и он появится здесь.'), h('p', { class: 'gap' }, btn('Начать разбор', () => startCase()))];
  const d = dl();
  if (!d) return [h('p', {}, `Для вас (${me.cit}) в базе нет надёжного срока. Узнайте его в органе регистрации как можно скорее.`), h('p', { class: 'gap' }, btn('Пройти разбор заново', () => startCase()))];
  const base = BASE[me.purpose];
  const list = [
    ['owner', 'Договориться с принимающей стороной', 'Заявление подаёт она. Нужен и документ на жильё.', d.owner, true],
    ['register', 'Зарегистрироваться', d.register === null ? 'Точного срока для вашей страны в базе нет. Спросите орган регистрации сейчас.' : 'Онлайн на ereg.e-gov.kg или в любом органе регистрации.', d.register],
    !base && d.residence !== null && ['residence', 'Подать на временный ВНЖ, если останетесь дольше 60 дней', 'Так надо, если цель частная: не работа, не учёба и не бизнес.', d.residence],
    d.stay !== null && ['choose', base ? `Подготовить документы: ${base}` : 'Выбрать основание жить дольше', base ? 'Узнайте список документов в ведомстве.' : 'Сравните работу, ИП, учёбу и ВНЖ.', d.choose],
    d.stay !== null ? ['stay', 'Получить основание или выехать', `Прошлые поездки за ${d.period} дней уменьшают этот срок.`, d.stay] : ['stay', 'Узнать, сколько дней можно находиться', 'Для вашей страны этот срок в базе не подтверждён. Регистрация его не увеличивает.', null],
  ].filter(Boolean);
  return [ribbon(), !me.done.register && d.left !== null && d.left < 0 && h('p', { class: 'note gap' }, 'Срок регистрации прошёл. Обратитесь в орган регистрации и к местному юристу сейчас.'),
    d.stayLeft !== null && d.stayLeft < 0 && h('p', { class: 'note gap' }, 'Срок пребывания прошёл. Если другого основания нет, срочно обратитесь к местному юристу.'),
    list.map(([k, title, text, t, paper]) => h('div', { class: `step ${me.done[k] ? 'done' : ''}` },
      h('input', { type: 'checkbox', 'aria-label': title, checked: !!me.done[k], onchange: (e) => { me.done[k] = e.target.checked; save(); ctx.draw(); } }),
      h('div', {}, h('h3', {}, title), h('p', { class: 'soft' }, text), t !== null && h('b', {}, `До ${dm(t)}`), paper && h('div', { class: 'acts' }, btn('Подготовить черновик', () => ctx.panel('doc'), ''))))),
    h('p', { class: 'soft gap' }, 'Сроки: ', ...sources(), '. День въезда считаем первым. Даты подготовки советует программа. Юрист план не проверял.')];
}

// Опрос «Мой случай» внутри разговора.
const TOPIC = ['topic', 'Что у вас случилось?', ['Штраф, протокол или арест', 'Миграция и регистрация']];
const FQ = [['kind', 'Что уже произошло?', KINDS], ['cam', 'Откуда штраф?', ['С камеры', 'Не с камеры']], ['date', 'Когда вам вручили постановление?']];
const MQ = [['cit', 'Какое у вас гражданство?', [...Object.keys(COUNTRIES), 'Другая страна']], ['entry', 'Когда вы въехали в Кыргызстан в последний раз?'], ['purpose', 'Зачем вы приехали?', ['Работать по найму', 'Открыть ИП', 'Учиться', 'Пока не решил(а)']], ['home', 'Где вы живёте?', ['Снимаю жильё', 'У родственников', 'В гостинице', 'Своё жильё']]];
let quiz = null;
export const inQuiz = () => Boolean(quiz);
export function startCase(text) {
  const chat = ctx.newChat();
  quiz = { step: 0, a: {}, qs: [TOPIC], text: typeof text === 'string' ? text : '' };
  if (quiz.text) chat.msgs.push({ r: 'u', text: quiz.text });
  chat.msgs.push({ r: 'a', text: 'Задам несколько коротких вопросов и составлю план. Не пишите номера паспортов.' });
  ctx.go('chat');
}
export function question() {
  if (!quiz) return null;
  const [k, text, opts] = quiz.qs[quiz.step];
  let body;
  if (opts) body = opts.map((o) => btn(o, () => reply(k, o, o), 'opt'));
  else {
    const max = new Date(today()).toISOString().slice(0, 10), inp = h('input', { class: 't', type: 'date', 'aria-label': text, max });
    body = [inp, btn('Продолжить', () => { const t = parseDay(inp.value); if (t === null || t > today()) return toast('Выберите день не позже сегодняшнего'); reply(k, inp.value, dmy(t)); })];
  }
  if (k === 'cit') {
    const other = h('input', { class: 't', maxlength: 60, placeholder: 'Название страны', 'aria-label': 'Название страны', hidden: true }), next = btn('Продолжить', () => other.value.trim() ? reply(k, other.value.trim(), other.value.trim()) : other.focus()); next.hidden = true;
    body.pop(); body.push(btn('Другая страна', () => { other.hidden = next.hidden = false; other.focus(); }, 'opt'), other, next);
  }
  return h('div', { class: 'q' }, h('small', {}, `Вопрос ${quiz.step + 1}`), h('h3', {}, text), body);
}
function reply(k, v, shown) {
  const msgs = ctx.chat().msgs;
  quiz.a[k] = v; msgs.push({ r: 'a', text: `**${quiz.qs[quiz.step][1]}**` }, { r: 'u', text: shown });
  if (k === 'topic') quiz.qs = [TOPIC, ...(v === TOPIC[2][0] ? FQ : MQ)];
  if (k === 'kind') quiz.qs = [TOPIC, FQ[0], ...(v === KINDS[0] ? FQ.slice(1) : v === KINDS[2] ? [['date', 'Когда суд вынес решение?']] : [])];
  if (++quiz.step < quiz.qs.length) { ctx.saveChat(); return ctx.draw(); }
  if (quiz.a.kind) return fineDone();
  const text = quiz.text; delete quiz.a.topic; me = { ...quiz.a, done: {} }; quiz = null; save();
  msgs.push({ r: 'a', cards: 'plan', text: dl() ? 'План готов. Сама регистрация не увеличивает срок пребывания.' : 'В базе нет надёжного срока для вашей страны. Узнайте его в миграционной службе как можно скорее.' });
  ctx.saveChat(); if (dl() && innerWidth > 1100) ctx.panel('plan'); ctx.draw();
  if (ctx.ai()) ctx.ask(`${text ? `${text}\n` : ''}Мой случай: въезд ${me.entry}, цель: ${me.purpose}, жильё: ${me.home}. Какие у меня законные варианты и с чего начать?`, text ? undefined : 'Какие у меня варианты?');
}
function fineDone() {
  const text = quiz.text; fine = { kind: quiz.a.kind, cam: quiz.a.cam ?? '', date: quiz.a.date ?? '' }; quiz = null; saveFine();
  ctx.chat().msgs.push({ r: 'a', cards: 'fine', text: fine.kind === KINDS[3] ? '**Срочно свяжитесь с адвокатом.** Что важно знать, написано в плане.' : 'План готов.' });
  ctx.saveChat(); if (innerWidth > 1100) ctx.panel('plan'); ctx.draw();
  if (ctx.ai()) ctx.ask(`${text ? `${text}\n` : ''}Мой случай: ${fine.kind}. ${fine.cam}${fine.date ? `. Дата: ${fine.date}` : ''}. Что делать и какая есть судебная практика?`, text ? undefined : 'Что делать?');
}
export const stopQuiz = () => { quiz = null; };
// Карточки под сообщением: план и черновики.
export function cards(m) {
  const card = (k, i, t, s) => h('button', { type: 'button', class: 'art', onclick: () => ctx.panel(k) }, ic(i), h('div', {}, h('b', {}, t), h('br'), h('small', {}, s)), h('span', {}, 'Открыть'));
  if (m.cards === 'fine' && fine) return [card('plan', 'plan', 'Ваш план', 'Шаги и сроки'), fine.kind === KINDS[0] && card('cmp', 'doc', 'Жалоба на постановление', 'Черновик')];
  if (m.cards === 'plan' && me) return [dl() && card('plan', 'plan', 'Ваш план', 'Шаги и сроки'), card('doc', 'doc', 'Ходатайство принимающей стороны', 'Черновик, 4 поля')];
  return null;
}

// Черновики документов.
const lines = () => [`В орган регистрации`, `от ${doc.host}`, '', 'Ходатайство', '', `Прошу зарегистрировать ${doc.guest} по адресу: ${doc.addr}.`, `Срок: до ${parseDay(doc.date) ? dmy(parseDay(doc.date)) : ''}`, '', 'Подпись ____________'];
export function docPanel() {
  const full = () => Object.values(doc).every((v) => v.trim()) && parseDay(doc.date) !== null;
  const paper = h('div', { class: 'paper' }), dlb = btn('Скачать черновик', () => download('hodataystvo-chernovik.txt', '﻿ЧЕРНОВИК. Юрист не проверял.\r\n\r\n' + lines().join('\r\n')));
  const upd = () => {
    const v = (x, t) => x.trim() ? x : h('mark', {}, t), t = parseDay(doc.date);
    paper.replaceChildren(h('p', { class: 'right' }, 'В орган регистрации', h('br'), 'от ', v(doc.host, 'кто принимает')), h('h3', {}, 'Ходатайство'),
      h('p', {}, 'Прошу зарегистрировать ', v(doc.guest, 'кого регистрируют'), ' по адресу: ', v(doc.addr, 'адрес'), '.'), h('p', {}, 'Срок: до ', t === null ? h('mark', {}, 'дата') : dmy(t)), h('p', {}, 'Подпись ____________'));
    dlb.disabled = !full();
  };
  const f = (k, label, type) => { const i = h('input', { class: 't', type, maxlength: 200, autocomplete: 'off' }); i.value = doc[k]; i.oninput = () => { doc[k] = i.value; upd(); }; return h('label', { class: 'f' }, label, i); };
  upd();
  return [h('p', { class: 'note' }, 'Черновик. Юрист его не проверял, официальный бланк может отличаться. Данные остаются на вашем устройстве.'), h('div', { class: 'gap' }, f('host', 'Кто принимает', 'text'), f('guest', 'Кого регистрируют', 'text'), f('addr', 'Адрес', 'text'), f('date', 'До какого дня', 'date')), paper, dlb];
}
// Жалоба на постановление: ст. 547 и 551. Поля не сохраняются.
function cmpLines() {
  const d = (x) => parseDay(x) === null ? '____________' : dmy(parseDay(x)), v = (x) => x.trim() || '____________';
  return [`В ${v(cmp.court)}`, `от ${v(cmp.who)}`, '', 'Жалоба на постановление по делу о правонарушении', '', `Орган: ${v(cmp.body)}. Постановление № ${v(cmp.num)} от ${d(cmp.date)}. Копия вручена: ${d(cmp.got)}.`, `Я не согласен (не согласна), потому что: ${v(cmp.why)}`, '',
    ...(cmp.late.trim() ? [`Срок пропущен по уважительной причине: ${cmp.late.trim()}. Документы прилагаю. Прошу восстановить срок на основании статьи 547 Кодекса Кыргызской Республики о правонарушениях.`, ''] : []),
    'На основании статей 547 и 551 Кодекса Кыргызской Республики о правонарушениях прошу отменить постановление и прекратить производство по делу.', '', 'Приложения: копия постановления, копии доказательств.', '', 'Дата ____________   Подпись ____________'];
}
export function cmpPanel() {
  const need = ['court', 'who', 'body', 'num', 'why'], paper = h('div', { class: 'paper' }), warn = h('p', { class: 'note', hidden: true });
  const dlb = btn('Скачать черновик', () => download('zhaloba-chernovik.txt', '﻿ЧЕРНОВИК. Юрист не проверял.\r\n\r\n' + cmpLines().join('\r\n')));
  const upd = () => {
    paper.replaceChildren(...cmpLines().filter(Boolean).map((t) => h('p', {}, t)));
    const a = parseDay(cmp.date), b = parseDay(cmp.got), wrong = (b !== null && b > today()) || (a !== null && (a > today() || (b !== null && b < a))), r = fineDeadlines(KINDS[0], cmp.got, today());
    warn.hidden = !(wrong || (r && r[0].left < 0 && !cmp.late.trim()));
    warn.textContent = wrong ? 'Проверьте даты: копию не могли вручить раньше постановления или в будущем.' : 'Похоже, 10 дней прошли. Напишите уважительную причину и приложите документы.';
    dlb.disabled = wrong || a === null || b === null || need.some((k) => !cmp[k].trim());
  };
  const f = (k, label, type) => { const i = type === 'area' ? h('textarea', { class: 't', maxlength: 1500, rows: 4 }) : h('input', { class: 't', type: type ?? 'text', maxlength: 200, autocomplete: 'off' }); i.value = cmp[k]; i.oninput = () => { cmp[k] = i.value; upd(); }; return h('label', { class: 'f' }, label, i); };
  upd();
  return [h('p', { class: 'note' }, 'Черновик. Юрист его не проверял. Данные остаются на вашем устройстве и не сохраняются.'), h('div', { class: 'gap' }, f('court', 'В какой суд'), f('who', 'От кого: имя и адрес'), f('body', 'Кто вынес постановление'), f('num', 'Номер постановления'), f('date', 'Дата постановления', 'date'), f('got', 'Когда вручили', 'date'), f('why', 'Почему не согласны', 'area'), f('late', 'Если опоздали: причина')), warn, paper, dlb];
}
export const docsList = () => [
  { id: 'cmp', title: 'Жалоба на постановление о штрафе', sub: 'Кыргызстан, ст. 547 и 551 КоП' },
  { id: 'doc', title: 'Ходатайство принимающей стороны', sub: 'Кыргызстан, регистрация иностранца' },
];
