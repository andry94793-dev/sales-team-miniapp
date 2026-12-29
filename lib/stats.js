// Статистика посещений мини-аппа. Видит только владелец (OWNER_IDS) через команду /stats в боте.
//
// Каждое событие хранится отдельным ключом, все данные внутри самого ключа:
//   v/<дата по Ташкенту>/<время>.<случайно>.<ID пользователя>.<вид>.<данные>
//   вид: o — открытие приложения, s — экран (данные = имя экрана), r — отправленная заявка (данные = название в base64url)
// Так одновременные записи не мешают друг другу, а отчёт читается одним списком ключей без загрузки значений.
// Пользователи: u/<ID> → { name, username, firstSeen, lastSeen }.
// На Netlify — Netlify Blobs (хранилище «stats»), на своём сервере — файл data/stats.json.
const fs = require('fs');
const path = require('path');
const store = require('./store');

const onNetlify = () => !!(globalThis.Netlify || process.env.NETLIFY_BLOBS_CONTEXT);
async function blobs() {
  const { getStore } = await import('@netlify/blobs');
  return getStore('stats');
}
const FILE = path.join(process.cwd(), 'data', 'stats.json');
const readFile = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } };
function writeFile(all) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(all));
}

async function setKey(key, value) {
  if (onNetlify()) return (await blobs()).setJSON(key, value);
  const all = readFile(); all[key] = value; writeFile(all);
}
async function getKey(key) {
  if (onNetlify()) return (await blobs()).get(key, { type: 'json', consistency: 'strong' });
  return readFile()[key] ?? null;
}
async function listKeys(prefix) {
  if (onNetlify()) return (await (await blobs()).list({ prefix })).blobs.map(b => b.key);
  return Object.keys(readFile()).filter(k => k.startsWith(prefix));
}

// ---------- даты (по Ташкенту, UTC+5) ----------
const tashkent = (ms = Date.now()) => new Date(ms + 5 * 3600 * 1000);
const today = () => tashkent().toISOString().slice(0, 10);
const dayOf = iso => tashkent(Date.parse(iso)).toISOString().slice(0, 10);
const addDays = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const ru = d => { const [y, m, dd] = d.split('-'); return `${dd}.${m}.${y}`; };
const ruShort = d => { const [, m, dd] = d.split('-'); return `${dd}.${m}`; };
const validDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const monthEnd = d => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

const b64 = s => Buffer.from(String(s)).toString('base64url');
const unb64 = s => { try { return Buffer.from(s, 'base64url').toString('utf8'); } catch { return ''; } };
const userName = u => [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? '@' + u.username : String(u.id));

// ---------- запись ----------
let startChecked = false;
async function ensureStart() {
  if (startChecked) return;
  startChecked = true;
  if (!(await getKey('meta/start'))) await setKey('meta/start', { date: today(), at: new Date().toISOString() });
}

function eventKey(uid, kind, data = '') {
  const rnd = Math.random().toString(36).slice(2, 6);
  return `v/${today()}/${Date.now().toString(36)}.${rnd}.${uid}.${kind}.${data}`;
}

// Открытие приложения и/или просмотренные экраны (из /api/track)
async function track(user, { open, screens }) {
  const uid = String(user.id || '').replace(/\D/g, '');
  if (!uid) return;
  await ensureStart();
  const writes = [];
  if (open) {
    writes.push(setKey(eventKey(uid, 'o'), 1));
    const old = (await getKey('u/' + uid)) || {};
    writes.push(setKey('u/' + uid, { id: uid, name: userName(user), username: user.username || '',
      firstSeen: old.firstSeen || today(), lastSeen: today() }));
  }
  for (const s of (Array.isArray(screens) ? screens : []).slice(0, 30)) {
    if (/^[a-zA-Z]{1,30}$/.test(s)) writes.push(setKey(eventKey(uid, 's', s), 1));
  }
  await Promise.all(writes);
}

// Отправленная заявка (из /api/submit)
async function trackReport(user, title) {
  const uid = String(user.id || '').replace(/\D/g, '');
  if (!uid) return;
  await ensureStart();
  await setKey(eventKey(uid, 'r', b64(String(title || 'Отчёт').slice(0, 80))), 1);
}

// ---------- периоды ----------
// Понимает: today/сегодня, yesterday/вчера, week/неделя (с понедельника), month/месяц (с 1-го числа),
// 30/7 (последние N дней), «11.2026» (месяц), «05.12.2026» (день), «01.12.2026 15.12.2026», «01.12 15.12».
function parsePeriod(text) {
  const t = String(text || '').trim().toLowerCase();
  const now = today();
  if (!t || /^(today|day|сегодня|день)$/.test(t)) return { from: now, to: now };
  if (/^(yesterday|вчера)$/.test(t)) { const d = addDays(now, -1); return { from: d, to: d }; }
  if (/^(week|неделя)$/.test(t)) { const wd = (new Date(now).getUTCDay() + 6) % 7; return { from: addDays(now, -wd), to: now }; }
  if (/^(month|месяц)$/.test(t)) return { from: now.slice(0, 8) + '01', to: now };
  if (/^(all|всё|все)$/.test(t)) return { from: '2020-01-01', to: now, all: true };
  if (/^\d{1,3}$/.test(t)) { const n = Math.max(1, Math.min(366, +t)); return { from: addDays(now, -(n - 1)), to: now }; }
  const mm = t.match(/^(\d{1,2})[./-](\d{4})$/);
  if (mm) { const from = `${mm[2]}-${mm[1].padStart(2, '0')}-01`; if (validDay(from)) return { from, to: monthEnd(from) }; }
  const dates = [...t.matchAll(/(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?/g)].map(m => {
    const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : now.slice(0, 4);
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  });
  if (dates.length && dates.every(validDay)) {
    const [a, b = dates[0]] = dates;
    return a <= b ? { from: a, to: b } : { from: b, to: a };
  }
  return null;
}

// Соседний период той же длины (для кнопок ◀ ▶). Целый месяц → соседний месяц.
function shift({ from, to }, dir) {
  if (from.endsWith('-01') && (to === monthEnd(from) || to === today()) && to.slice(0, 7) === from.slice(0, 7)) {
    const [y, m] = from.split('-').map(Number);
    const f = new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10);
    return { from: f, to: monthEnd(f) };
  }
  // Неделя с понедельника → соседняя полная неделя
  if (new Date(from).getUTCDay() === 1 && daysBetween(from, to) <= 6) {
    const f = addDays(from, dir * 7);
    return { from: f, to: addDays(f, 6) };
  }
  const len = daysBetween(from, to) + 1;
  return { from: addDays(from, dir * len), to: addDays(to, dir * len) };
}

// ---------- отчёт ----------
const SCREEN_NAMES = {
  home: 'Главный экран', vip: 'VIP PROGRAMM', fridges: 'Visibility · холодильники', removalForm: 'Снятие холодильника', repairForm: 'Ремонт холодильника',
  visForm: 'Анкета Visibility', goToPoint: 'Go to Point', checks: 'Проверка точек', checkForm: 'Форма проверки точки',
  event: 'Events & Festivals', eventOverview: 'Афиша Event', eventDetail: 'Карточка мероприятия', eventBook: 'Бронь оборудования',
  eventEquip: 'Выбор оборудования', eventDept: 'Выбор отдела', eventBookForm: 'Анкета брони', university: 'University Execution',
  cocktails: 'Cocktail Book', posm: 'POSM', posmEquip: 'POSM · оборудование', posmForm: 'Анкета POSM',
  sales: 'Sales 2026', salesOutlet: 'Sales 2026 · точка', salesImport: 'Sales 2026 · загрузка',
  sampling: 'Sampling', samplingForm: 'Sampling · запись', samplingEvents: 'Sampling · эвенты', samplingEvent: 'Sampling · эвент', samplingOp: 'Sampling · карточка записи',
  h5: 'H5 · KPI', h5Import: 'H5 · загрузка KPI',
  muskLock: 'Musketeer · пароль', musketeer: 'Musketeer team', sap: 'SAP', success: 'Заявка отправлена',
};

function monthsIn(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  const end = to.slice(0, 7);
  for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; out.push(k); if (k >= end) break; m++; if (m > 12) { m = 1; y++; } }
  return out;
}

async function collect(from, to) {
  const keys = [];
  for (const mon of monthsIn(from, to)) keys.push(...await listKeys('v/' + mon));
  const ev = [];
  for (const k of keys) {
    const [, day, rest] = k.split('/');
    if (!day || day < from || day > to) continue;
    const [, , uid, kind, data = ''] = rest.split('.');
    ev.push({ day, uid, kind, data });
  }
  return ev;
}

// Данные, которые приложение хранило и раньше: Go to Point, проверки точек, брони Event
async function legacy(from, to) {
  const inRange = d => d && d >= from && d <= to;
  const [outlets, bookings] = await Promise.all([store.all('o-'), store.all('b-')]);
  const people = new Set();
  let points = 0, checks = 0, events = 0;
  for (const o of outlets) {
    if (o.createdAt && inRange(dayOf(o.createdAt))) { points++; people.add(String(o.userId)); }
    for (const c of o.checks || []) if (inRange(c.date)) { checks++; people.add(String(c.by)); }
  }
  for (const b of bookings) if (b.createdAt && inRange(dayOf(b.createdAt))) { events++; people.add(String(b.userId)); }
  return { points, checks, events, people: people.size };
}

const top = (map, n) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const bar = (v, max) => '▇'.repeat(Math.max(v ? 1 : 0, Math.round((v / (max || 1)) * 8)));

async function report(period) {
  let { from, to } = period;
  const now = today();
  if (to > now) to = now;
  const start = (await getKey('meta/start'))?.date || null;
  if (period.all && start) from = start;
  const [ev, old] = await Promise.all([collect(from, to), legacy(from, to)]);

  const opens = ev.filter(e => e.kind === 'o');
  const users = new Set(opens.map(e => e.uid));
  const perUser = {}, perScreen = {}, perReport = {}, perDayOpens = {}, perDayUsers = {};
  for (const e of opens) {
    perUser[e.uid] = (perUser[e.uid] || 0) + 1;
    perDayOpens[e.day] = (perDayOpens[e.day] || 0) + 1;
    (perDayUsers[e.day] ||= new Set()).add(e.uid);
  }
  for (const e of ev) {
    if (e.kind === 's' && e.data !== 'home' && e.data !== 'success') perScreen[e.data] = (perScreen[e.data] || 0) + 1;
    if (e.kind === 'r') perReport[unb64(e.data)] = (perReport[unb64(e.data)] || 0) + 1;
  }
  const reports = ev.filter(e => e.kind === 'r').length;
  const profiles = Object.fromEntries(await Promise.all([...users].map(async id => [id, (await getKey('u/' + id)) || {}])));
  const newUsers = [...users].filter(id => profiles[id].firstSeen && profiles[id].firstSeen >= from && profiles[id].firstSeen <= to).length;

  const L = [];
  L.push(`📊 <b>Статистика мини-аппа</b>`);
  L.push(from === to ? `📅 ${ru(from)}` : `📅 ${ru(from)} – ${ru(to)}`);
  if (!start || from < start) {
    L.push(start ? `<i>Открытия считаются с ${ru(start)}. За более ранние дни есть только сохранённые записи ниже.</i>`
      : '<i>Учёт открытий ещё не начался: данные появятся после первого открытия приложения.</i>');
  }
  L.push('');
  L.push(`👥 Пользователей: <b>${users.size}</b>${newUsers ? ` (новых: ${newUsers})` : ''}`);
  L.push(`📲 Открытий приложения: <b>${opens.length}</b>`);
  if (users.size) L.push(`↗️ В среднем на человека: ${(opens.length / users.size).toFixed(1)}`);
  L.push(`📨 Отправлено заявок: <b>${reports}</b>`);

  const days = daysBetween(from, to) + 1;
  if (opens.length && days > 1) {
    L.push('', '<b>По дням</b>');
    let rows = [];
    if (days <= 31) {
      for (let d = from; d <= to; d = addDays(d, 1)) rows.push([ruShort(d), perDayOpens[d] || 0, perDayUsers[d]?.size || 0]);
    } else {
      // длинный период — по месяцам
      for (const mon of monthsIn(from, to)) {
        const ds = Object.keys(perDayOpens).filter(d => d.startsWith(mon));
        const u = new Set(ds.flatMap(d => [...perDayUsers[d]]));
        rows.push([mon.split('-').reverse().join('.'), ds.reduce((a, d) => a + perDayOpens[d], 0), u.size]);
      }
      L[L.length - 1] = '<b>По месяцам</b>';
    }
    const max = Math.max(...rows.map(r => r[1]));
    for (const [label, o, u] of rows) L.push(`<code>${label}</code> ${bar(o, max)} ${o} откр. · ${u} чел.`);
  }

  if (Object.keys(perScreen).length) {
    L.push('', '<b>Популярные разделы</b>');
    for (const [s, n] of top(perScreen, 8)) L.push(`• ${esc(SCREEN_NAMES[s] || s)}: ${n}`);
  }
  if (Object.keys(perReport).length) {
    L.push('', '<b>Заявки по видам</b>');
    for (const [t, n] of top(perReport, 8)) L.push(`• ${esc(t)}: ${n}`);
  }
  if (users.size) {
    L.push('', '<b>Самые активные</b>');
    top(perUser, 10).forEach(([id, n], i) => {
      const p = profiles[id];
      L.push(`${i + 1}. ${esc(p.name || id)}${p.username ? ' @' + esc(p.username) : ''}: ${n} откр.`);
    });
  }

  L.push('', '<b>Из сохранённых записей</b> <i>(есть и за прошлые периоды)</i>');
  L.push(`📍 Go to Point: ${old.points} · ✅ Проверки точек: ${old.checks} · 🎉 Брони Event: ${old.events}`);
  L.push(`Сотрудников с такими действиями: ${old.people}`);
  return { text: L.join('\n').slice(0, 4000), from, to };
}

// Кнопки под отчётом. Данные кнопки: st:<с>:<по> (даты без дефисов, чтобы влезть в 64 байта)
const pack = d => d.replace(/-/g, '');
const unpack = s => /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null;
function keyboard({ from, to }) {
  const btn = (text, p) => ({ text, callback_data: `st:${pack(p.from)}:${pack(p.to)}` });
  const prev = shift({ from, to }, -1), next = shift({ from, to }, 1);
  const row3 = [btn('◀ Раньше', prev)];
  if (next.from <= today()) row3.push(btn('Позже ▶', next));
  return { inline_keyboard: [
    [btn('Сегодня', parsePeriod('today')), btn('Вчера', parsePeriod('yesterday'))],
    [btn('Неделя', parsePeriod('week')), btn('Месяц', parsePeriod('month')), btn('30 дней', parsePeriod('30'))],
    row3,
  ] };
}
function periodFromCallback(data) {
  const [, a, b] = String(data).split(':');
  const from = unpack(a), to = unpack(b);
  return from && to && validDay(from) && validDay(to) ? { from, to } : null;
}

const HELP = 'Период можно указать после команды:\n' +
  '<code>/stats</code> — сегодня\n<code>/stats неделя</code>, <code>/stats месяц</code>, <code>/stats 30</code> — последние 30 дней\n' +
  '<code>/stats 11.2026</code> — ноябрь\n<code>/stats 01.12.2026 15.12.2026</code> — свои даты\n<code>/stats всё</code> — за всё время';

module.exports = { track, trackReport, parsePeriod, report, keyboard, periodFromCallback, shift, today, addDays, HELP };
