// «Проверка точек»: точки из Go to Point проверяются раз в 14 дней.
const store = require('./store');

const CHECK_EVERY_DAYS = 14;

// Скидки за запросы Go to Point (должны совпадать с goToPointOffers в public/config.js)
const OFFERS = {
  key3: { name: 'KEY3', discount: 2 },
  fridge: { name: 'Холодильник', discount: 2 },
  posm: { name: 'POSM', discount: 2 },
  combo: { name: 'Комбо / коктейли', discount: 4 },
};
// Вопросы при проверке «что в наличии»
const PRESENCE = [
  { id: 'key3', name: 'KEY3' },
  { id: 'fridge', name: 'Холодильник на месте' },
  { id: 'cocktail', name: 'Коктейль' },
  { id: 'combo', name: 'Комбо на месте' },
  { id: 'posm', name: 'POSM на месте' },
];

// Скидка по результатам проверки: пропавший пункт снимает свою скидку.
// Комбо/коктейли (−4%): есть и то и другое — 4%, что-то одно — 2%, ничего — 0%.
function recalcDiscount(offerIds, p) {
  const lines = [];
  let total = 0;
  for (const id of offerIds) {
    const o = OFFERS[id]; if (!o) continue;
    let got = o.discount;
    if (id === 'combo') got = (p.combo ? 2 : 0) + (p.cocktail ? 2 : 0);
    else if (!p[id]) got = 0;
    total += got;
    lines.push({ id, name: o.name, was: o.discount, now: got });
  }
  return { total, lines };
}
const REMIND_AGAIN_DAYS = 3; // если просрочено, напоминать снова через 3 дня

// Даты храним строкой YYYY-MM-DD по Ташкенту (UTC+5)
function today() { return new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10); }
function addDays(d, n) {
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10);
}
function daysBetween(a, b) {
  const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}
function ru(d) { const [y, m, dd] = d.split('-'); return `${dd}.${m}.${y}`; }
function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s)); }

async function saveFromGoToPoint({ fields, date, location, offers: offerIds }, user, appUrl) {
  const start = validDate(date) ? date : today();
  const key = `o-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const outlet = {
    key,
    outletId: fields['ID Outlets'] || '',
    name: fields['Название точки'] || '',
    legal: fields['Юридическое название'] || '',
    location: location || null,
    offers: (Array.isArray(offerIds) ? offerIds : []).filter(id => OFFERS[id]),
    userId: user.id,
    userName: [user.first_name, user.last_name].filter(Boolean).join(' '),
    username: user.username || '',
    date: start,
    nextCheck: addDays(start, CHECK_EVERY_DAYS),
    lastCheck: null,
    lastReminded: null,
    checks: [],
    appUrl,
    createdAt: new Date().toISOString(),
  };
  outlet.discount = outlet.offers.reduce((a, id) => a + OFFERS[id].discount, 0);
  outlet.currentDiscount = outlet.discount;
  await store.put(key, outlet);
  return outlet;
}

function status(o, now = today()) {
  const left = daysBetween(now, o.nextCheck);
  return { daysLeft: left, state: left > 0 ? 'ok' : left === 0 ? 'today' : 'overdue' };
}

async function listForUser(userId) {
  const list = (await store.all('o-')).filter(o => !o.removed && String(o.userId) === String(userId));
  return list
    .map(o => ({ ...o, ...status(o) }))
    .sort((a, b) => a.nextCheck.localeCompare(b.nextCheck));
}

async function markChecked(key, user, comment, presence) {
  const o = await store.get(key);
  if (!o) return { error: 'Точка не найдена' };
  if (String(o.userId) !== String(user.id)) return { error: 'Эту точку проверяет другой сотрудник' };
  const p = {};
  for (const q of PRESENCE) {
    if (typeof presence?.[q.id] !== 'boolean') return { error: `Ответьте: ${q.name}` };
    p[q.id] = presence[q.id];
  }
  const before = o.currentDiscount ?? o.discount ?? 0;
  const calc = recalcDiscount(o.offers || [], p);
  o.currentDiscount = calc.total;
  const now = today();
  o.checks = [...(o.checks || []), { date: now, by: user.id, comment: comment || '', presence: p, discount: calc.total }].slice(-50);
  o.lastCheck = now;
  o.nextCheck = addDays(now, CHECK_EVERY_DAYS);
  o.lastReminded = null;
  await store.put(key, o);
  return { outlet: o, presence: p, before, calc };
}

// «Удалить из VIP»: точка пропадает из списка и напоминаний (запись остаётся в истории)
async function removeFromVip(key, user) {
  const o = await store.get(key);
  if (!o || o.removed) return { error: 'Точка не найдена' };
  if (String(o.userId) !== String(user.id)) return { error: 'Эту точку ведёт другой сотрудник' };
  o.removed = { date: today(), by: user.id };
  await store.put(key, o);
  return { outlet: o };
}

// Для ежедневной рассылки: какие точки пора напомнить
async function dueForReminder() {
  const now = today();
  return (await store.all('o-')).filter(o => !o.removed &&
    o.nextCheck <= now && (!o.lastReminded || daysBetween(o.lastReminded, now) >= REMIND_AGAIN_DAYS));
}

async function markReminded(o) {
  o.lastReminded = today();
  await store.put(o.key, o);
}

module.exports = { PRESENCE, OFFERS, saveFromGoToPoint, listForUser, markChecked, removeFromVip, dueForReminder, markReminded, status, ru, today };
