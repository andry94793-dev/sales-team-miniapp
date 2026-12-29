// H5: личные KPI сотрудника (5 показателей). Раздел Musketeer team, по паролю раздела.
// Каждый видит только свой дашборд: KPI хранятся по Telegram ID того, кто загрузил файл.
// Факт продаж не вводится, а считается из Sales 2026 по точкам, закреплённым за сотрудником.
const store = require('./store');
const sales = require('./sales');

const KPIS = ['sales', 'visibility', 'activation', 'newbar', 'menu']; // те же id в H5_KPIS (public/h5.js)
const kpiKey = userId => `h5/kpi-${userId}`;
// Закреплённые точки: { ids: ['ID Outlet', …] }. Пока записи нет, продажи в дашборде не показываются.
const idsKey = userId => `h5/ids-${userId}`;

const MAX = 1e13;
const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const valid = v => v === null || (Number.isFinite(v) && v >= 0 && v <= MAX);
const norm = id => String(id ?? '').trim().toLowerCase();

// Продажи по закреплённым точкам за период KPI (month: 0..11 или null — весь год)
async function salesFact(userId, month) {
  const mine = new Set(((await store.get(idsKey(userId)))?.ids || []).map(norm).filter(Boolean));
  const { meta, rows } = await sales.load();
  // план и факт в одном показателе: SU, а если его нет в файле продаж, то сумма
  const metric = meta?.metrics.qty ? 'qty' : 'amount', unit = meta?.metrics[metric] || '';
  if (!mine.size) return { state: 'noids', unit };
  if (!meta) return { state: 'nosales', unit };
  const found = new Set();
  let fact = 0;
  for (const r of rows) {
    if (!mine.has(norm(r.id))) continue;
    found.add(norm(r.id));
    fact += month === null ? (r[metric] || []).reduce((a, b) => a + b, 0) : r[metric]?.[month] || 0;
  }
  return { state: 'ok', unit, fact: Math.round(fact * 100) / 100, outlets: mine.size, found: found.size, updatedAt: meta.updatedAt };
}

async function view(user) {
  const saved = await store.get(kpiKey(user.id));
  return { year: sales.YEAR, saved, sales: await salesFact(user.id, saved?.month ?? null) };
}

async function save(user, b) {
  const month = b.month ?? null;
  if (month !== null && !(Number.isInteger(month) && month >= 0 && month < 12)) return { error: 'Неверный период' };
  const kpi = {};
  for (const id of KPIS) {
    const x = b.kpi?.[id] || {}, plan = num(x.plan), fact = id === 'sales' ? null : num(x.fact);
    if (!valid(plan) || !valid(fact)) return { error: 'План и факт должны быть числами не меньше нуля' };
    kpi[id] = { plan, fact, unit: x.unit === '%' && id !== 'sales' ? '%' : '' };
  }
  if (!KPIS.some(id => kpi[id].plan !== null)) return { error: 'Заполните план хотя бы по одному показателю' };
  await store.put(kpiKey(user.id), { kpi, month, file: String(b.file || '').trim().slice(0, 200), updatedAt: new Date().toISOString() });
  return view(user);
}

const handle = (user, body) => (body.action === 'save' ? save(user, body) : view(user));

module.exports = { handle };
