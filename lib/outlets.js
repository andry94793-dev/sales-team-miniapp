// «Проверка точек»: точки из Go to Point проверяются раз в 14 дней.
const store = require('./store');

const CHECK_EVERY_DAYS = 14;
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

async function saveFromGoToPoint({ fields, date, location }, user, appUrl) {
  const start = validDate(date) ? date : today();
  const key = `o-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const outlet = {
    key,
    outletId: fields['ID Outlets'] || '',
    name: fields['Название точки'] || '',
    legal: fields['Юридическое название'] || '',
    location: location || null,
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
  await store.put(key, outlet);
  return outlet;
}

function status(o, now = today()) {
  const left = daysBetween(now, o.nextCheck);
  return { daysLeft: left, state: left > 0 ? 'ok' : left === 0 ? 'today' : 'overdue' };
}

async function listForUser(userId) {
  const list = (await store.all('o-')).filter(o => String(o.userId) === String(userId));
  return list
    .map(o => ({ ...o, ...status(o) }))
    .sort((a, b) => a.nextCheck.localeCompare(b.nextCheck));
}

async function markChecked(key, user, comment) {
  const o = await store.get(key);
  if (!o) return { error: 'Точка не найдена' };
  if (String(o.userId) !== String(user.id)) return { error: 'Эту точку проверяет другой сотрудник' };
  const now = today();
  o.checks = [...(o.checks || []), { date: now, by: user.id, comment: comment || '' }].slice(-50);
  o.lastCheck = now;
  o.nextCheck = addDays(now, CHECK_EVERY_DAYS);
  o.lastReminded = null;
  await store.put(key, o);
  return { outlet: o };
}

// Для ежедневной рассылки: какие точки пора напомнить
async function dueForReminder() {
  const now = today();
  return (await store.all('o-')).filter(o =>
    o.nextCheck <= now && (!o.lastReminded || daysBetween(o.lastReminded, now) >= REMIND_AGAIN_DAYS));
}

async function markReminded(o) {
  o.lastReminded = today();
  await store.put(o.key, o);
}

module.exports = { saveFromGoToPoint, listForUser, markChecked, dueForReminder, markReminded, status, ru, today };
