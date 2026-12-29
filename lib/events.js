// Event: оборудование для бронирования и учёт занятости по датам.
// Бронь занимает оборудование на даты мероприятия (включительно); после окончания оно снова свободно.
const store = require('./store');

// stock — сколько всего есть на складе. id не менять: по ним хранятся брони.
const EQUIPMENT = [
  { id: 'e1', name: 'Paper cup', stock: 30000 },
  { id: 'e2', name: 'Разделительные стойки', stock: 12 },
  { id: 'e3', name: 'Mega cooler 2', stock: 8 },
  { id: 'e4', name: 'DJ desk', stock: 5 },
  { id: 'e5', name: 'DJ desk XL', stock: 2 },
  { id: 'e6', name: 'Small fire bar 2', stock: 1 },
  { id: 'e7', name: 'Small fire bar 1', stock: 1 },
  { id: 'e8', name: 'Live music bar (новый)', stock: 1, isNew: true },
  { id: 'e32', name: 'Live music bar (старый)', stock: 1 },
  { id: 'e9', name: 'Back bar unit', stock: 1 },
  { id: 'e10', name: 'Peach station', stock: 3 },
  { id: 'e11', name: 'Metal table', stock: 25 },
  { id: 'e12', name: 'The rack', stock: 3 },
  { id: 'e13', name: 'The event rack', stock: 6 },
  { id: 'e14', name: 'Dipo stand', stock: 4 },
  { id: 'e15', name: 'Baby cooler 2020', stock: 15 },
  { id: 'e16', name: 'Branded cooler medium', stock: 15 },
  { id: 'e17', name: 'DJ cooler', stock: 2 },
  { id: 'e18', name: 'Can cooler', stock: 8 },
  { id: 'e19', name: 'BIG Neon LOGO ONP', stock: 1 },
  { id: 'e20', name: 'Bar mat big', stock: 10 },
  { id: 'e21', name: 'DIPO S5', stock: 3 },
  { id: 'e22', name: 'DIPO S4', stock: 10 },
  { id: 'e23', name: 'Удлинители', stock: 12 },
  { id: 'e24', name: 'Звук комплект', stock: 1 },
  { id: 'e25', name: 'Pioneer DJ 3000', stock: 1 },
  { id: 'e26', name: 'Катушка', stock: 1 },
  { id: 'e27', name: 'Wavebreaker bar', stock: 1 },
  { id: 'e28', name: 'ICE TANK', stock: 2 },
  { id: 'e29', name: 'LED Neon Sign', stock: 6 },
  { id: 'e30', name: 'Event parasol blue 3x4', stock: 10 },
  { id: 'e31', name: 'WIG WAM', stock: 2 },
];

// Время монтажа/демонтажа: строка 'YYYY-MM-DDTHH:MM' (по Ташкенту). Старые брони только с датой
// считаются с 00:00 дня монтажа до 23:59 дня демонтажа.
const norm = (s, endOfDay) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s + (endOfDay ? 'T23:59' : 'T00:00') : String(s || '').slice(0, 16);
const validDT = s => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) && !isNaN(Date.parse(s + ':00Z'));
// Пересекаются, если одна бронь начинается раньше, чем кончается другая (стык «демонтаж → монтаж» допустим)
const overlaps = (b, start, end) => !b.cancelled && norm(b.start) < end && norm(b.end, true) > start;
const ruDT = s => { const [d, t] = s.split('T'); const [y, m, dd] = d.split('-'); return `${dd}.${m}.${y} ${t}`; };

// «Другое»: позиция, вписанная вручную, без учёта склада. null — не «Другое», false — нет названия.
function otherItem(it) {
  if (it?.id !== 'other') return null;
  const qty = parseInt(it.qty, 10) || 0;
  if (qty <= 0) return null;
  const name = String(it.name || '').trim().slice(0, 100);
  return name ? { id: 'other', name: `Другое: ${name.replace(/^Другое:\s*/i, '')}`, custom: true, qty } : false;
}

async function bookedBetween(start, end, excludeKey) {
  const used = {};
  for (const b of await store.all('b-')) {
    if (b.key === excludeKey || !overlaps(b, start, end)) continue;
    for (const it of b.items || []) used[it.id] = (used[it.id] || 0) + it.qty;
  }
  return used;
}

async function availability(start, end, excludeKey) {
  start = norm(start); end = norm(end, true);
  if (!validDT(start) || !validDT(end)) return { error: 'Укажите дату и время монтажа и демонтажа' };
  if (end <= start) return { error: 'Демонтаж должен быть позже монтажа' };
  const used = await bookedBetween(start, end, excludeKey);
  return { items: EQUIPMENT.map(e => ({ ...e, booked: used[e.id] || 0, available: Math.max(0, e.stock - (used[e.id] || 0)) })) };
}

// Проверяет остатки и сохраняет бронь. items: [{ id, qty }]
async function book({ start, end, items }, user, title, dept) {
  const av = await availability(start, end);
  if (av.error) return av;
  start = norm(start); end = norm(end, true);
  const byId = Object.fromEntries(av.items.map(e => [e.id, e]));
  const clean = [];
  for (const it of Array.isArray(items) ? items : []) {
    const custom = otherItem(it);
    if (custom === false) return { error: 'Впишите название для «Другое»' };
    if (custom) { clean.push(custom); continue; }
    const e = byId[it.id]; const qty = parseInt(it.qty, 10) || 0;
    if (!e || qty <= 0) continue;
    if (qty > e.available) return { error: `${e.name}: на это время свободно только ${e.available} шт.` };
    clean.push({ id: e.id, name: e.name, qty });
  }
  if (!clean.length) return { error: 'Выберите оборудование' };
  const key = `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const booking = { key, start, end, items: clean, title: title || '', dept: dept || '', userId: user.id,
    userName: [user.first_name, user.last_name].filter(Boolean).join(' '), createdAt: new Date().toISOString() };
  await store.put(key, booking);
  return { booking };
}

// Для экрана Event: анонсы ближайших мероприятий и сколько проведено по отделам (по месяцам)
const nowTashkent = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 16);
async function overview(depts) {
  const now = nowTashkent();
  const all = (await store.all('b-')).filter(b => !b.cancelled);
  const upcoming = all.filter(b => norm(b.end, true) >= now)
    .sort((a, b) => norm(a.start).localeCompare(norm(b.start))).slice(0, 10)
    .map(b => ({ key: b.key, title: b.title || 'Мероприятие', start: norm(b.start), end: norm(b.end, true), dept: b.dept || '', userName: b.userName || '', accepted: b.accepted?.name || '' }));
  // последние 6 месяцев, включая текущий
  const months = [];
  const [y0, m0] = now.slice(0, 7).split('-').map(Number);
  for (let i = 5; i >= 0; i--) { const d = new Date(Date.UTC(y0, m0 - 1 - i, 1)); months.push(d.toISOString().slice(0, 7)); }
  const stats = depts.map(name => {
    const held = all.filter(b => b.dept === name && norm(b.end, true) < now);
    return { dept: name, total: held.length,
      upcoming: all.filter(b => b.dept === name && norm(b.end, true) >= now).length,
      months: months.map(m => ({ month: m, count: held.filter(b => norm(b.end, true).startsWith(m)).length })) };
  });
  return { upcoming, stats };
}

// Названия уже начавшихся мероприятий за последние 60 дней: подсказки для списания в Sampling
async function recentTitles() {
  const now = nowTashkent(), from = new Date(Date.parse(now + ':00Z') - 60 * 86400000).toISOString().slice(0, 16);
  const seen = new Set();
  return (await store.all('b-')).filter(b => !b.cancelled && b.title && norm(b.start) <= now && norm(b.end, true) >= from)
    .sort((a, b) => norm(b.start).localeCompare(norm(a.start)))
    .filter(b => !seen.has(b.title) && seen.add(b.title)).slice(0, 10)
    .map(b => ({ title: b.title, date: norm(b.start).slice(0, 10) }));
}

// Одна бронь для экрана редактирования: что выбрано и сколько свободно (без учёта самой брони)
// start/end — если монтаж/демонтаж меняют: остатки считаются на новое время
async function getForEdit(key, start, end) {
  const b = await store.get(String(key || ''));
  if (!b || !String(b.key || '').startsWith('b-') || b.cancelled) return { error: 'Мероприятие не найдено или уже отменено' };
  const av = await availability(start || b.start, end || b.end, b.key);
  if (av.error) return av;
  return { booking: { ...b, start: norm(b.start), end: norm(b.end, true) }, items: av.items };
}

// Изменение оборудования в брони. Возвращает список изменений «было → стало».
async function updateItems(key, items, user, start, end) {
  const g = await getForEdit(key, start, end);
  if (g.error) return g;
  const b = await store.get(g.booking.key);
  const newStart = start ? norm(start) : norm(b.start), newEnd = end ? norm(end, true) : norm(b.end, true);
  const timeChanged = newStart !== norm(b.start) || newEnd !== norm(b.end, true);
  const byId = Object.fromEntries(g.items.map(e => [e.id, e]));
  const clean = [];
  for (const it of Array.isArray(items) ? items : []) {
    const custom = otherItem(it);
    if (custom === false) return { error: 'Впишите название для «Другое»' };
    if (custom) { clean.push(custom); continue; }
    const e = byId[it.id]; const qty = parseInt(it.qty, 10) || 0;
    if (!e || qty <= 0) continue;
    if (qty > e.available) return { error: `${e.name}: на это время свободно только ${e.available} шт.` };
    clean.push({ id: e.id, name: e.name, qty });
  }
  if (!clean.length) return { error: 'Оставьте хотя бы одну позицию или отмените мероприятие' };
  const was = Object.fromEntries((b.items || []).map(i => [i.id, i]));
  const now = Object.fromEntries(clean.map(i => [i.id, i]));
  const changes = [];
  for (const id of new Set([...Object.keys(was), ...Object.keys(now)])) {
    const a = was[id]?.qty || 0, c = now[id]?.qty || 0;
    if (a !== c) changes.push({ name: (now[id] || was[id]).name, was: a, now: c });
  }
  if (!changes.length && !timeChanged) return { error: 'Ничего не изменилось' };
  const time = timeChanged ? { wasStart: norm(b.start), wasEnd: norm(b.end, true), start: newStart, end: newEnd } : null;
  b.items = clean; b.start = newStart; b.end = newEnd;
  b.edits = [...(b.edits || []), { at: new Date().toISOString(), by: user.id, changes, time }].slice(-20);
  await store.put(b.key, b);
  return { booking: b, changes, time };
}

// «Принято в работу» из группы: кто первым нажал, тот и ответственный
async function accept(key, from) {
  const b = await store.get(String(key || ''));
  if (!b || !String(b.key || '').startsWith('b-')) return { error: 'Мероприятие не найдено' };
  if (b.cancelled) return { error: 'Мероприятие уже отменено' };
  if (b.accepted) return { error: `Уже принято: ${b.accepted.name}` };
  const name = [from?.first_name, from?.last_name].filter(Boolean).join(' ') || (from?.username ? '@' + from.username : 'сотрудник');
  b.accepted = { by: from?.id, name, username: from?.username || '', at: new Date().toISOString() };
  await store.put(b.key, b);
  return { booking: b };
}

// Отмена мероприятия: бронь остаётся в истории с отметкой cancelled, оборудование освобождается
async function cancel(key, user, system) {
  const b = await store.get(String(key || ''));
  if (!b || !String(b.key || '').startsWith('b-') || b.cancelled) return { error: 'Мероприятие не найдено или уже отменено' };
  if (!system && String(b.userId) !== String(user.id)) return { error: `Отменить может только тот, кто создал мероприятие${b.userName ? ` (${b.userName})` : ''}` };
  b.cancelled = { at: new Date().toISOString(), by: user.id, byName: [user.first_name, user.last_name].filter(Boolean).join(' ') };
  await store.put(b.key, b);
  return { booking: b };
}

module.exports = { EQUIPMENT, availability, book, overview, cancel, accept, getForEdit, updateItems, ruDT, recentTitles };
