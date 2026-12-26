// Сравнение продаж Хореки 2025 и 2026 года. Дистрибьютор сменился, поэтому у одной точки
// в разные годы могут быть разные ID: точки соединяются по ID, по парам из файла 2025 года и по названию.
// Считается на сервере при каждом новом файле 2026 года, готовых групп в хранилище нет.
const sales = require('./sales');

const PAGE = 30, OTHER = 'Other';
// Смена дистрибьютора в 2026 году (месяцы с нуля): старые ID переставали покупать в апреле–октябре, новые появлялись в мае–ноябре
const OLD_STOP = [3, 9], NEW_START = [4, 10];
const zero = () => Array(12).fill(0);
const split = s => String(s || '').split('|').map(x => x.trim()).filter(Boolean);
const uniq = a => [...new Set(a.filter(Boolean))];

// Одинаковые названия в разной записи: регистр, кириллица и латиница, «ООО», «дубликат»
const FORMS = new Set(['ооо', 'ooo', 'ип', 'чп', 'mchj', 'мчж', 'xk', 'хк', 'сп', 'llc', 'дубликат'].flatMap(sales.tokens));
function nameKey(name) {
  const t = sales.tokens(name), core = t.filter(x => !FORMS.has(x)).join('');
  return core.length >= 3 ? core : t.join('');
}

// Соединяет строки двух лет в точки. metric — 'qty' или 'amount'
function join(base, cur, metric) {
  const skuSum = rows => { const o = {}; for (const r of rows) for (const [k, v] of Object.entries(r.sku || {})) { const t = o[k] ||= zero(); v.forEach((x, m) => { t[m] += x; }); } return o; };
  const nodes = [...base.rows.map(r => ({ r, y: 0 })), ...cur.rows.map(r => ({ r, y: 1 }))];
  const areas = [new Map(), new Map()]; // настоящие регионы точки, без Other
  [base, cur].forEach((d, y) => d.parts.forEach(p => {
    if (!areas[y].has(p.no)) areas[y].set(p.no, new Map());
    const v = (p[metric] || []).reduce((a, b) => a + b, 0), m = areas[y].get(p.no);
    if (p.region && p.region !== OTHER) m.set(p.region, (m.get(p.region) || 0) + v);
  }));
  const parent = nodes.map((_, i) => i), how = nodes.map(() => new Set());
  const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const link = (i, j, why) => {
    const a = find(i), b = find(j);
    if (a === b) return;
    parent[b] = a; how[b].forEach(x => how[a].add(x)); how[a].add(why);
  };
  const group = (list, key) => {
    const m = new Map();
    for (const i of list) { const k = key(nodes[i].r); if (k) m.has(k) ? m.get(k).push(i) : m.set(k, [i]); }
    return m;
  };
  const old = [...base.rows.keys()], now = [...cur.rows.keys()].map(i => i + base.rows.length);
  const id26 = group(now, r => r.id), name26 = group(now, r => nameKey(r.name));

  for (const i of old) {
    const { r } = nodes[i], why = r.pairHow === 'similar' ? 'similar' : r.pairHow === 'id' ? 'id' : 'name';
    for (const j of id26.get(r.id) || []) link(i, j, 'id');
    const pairs = split(r.pairIds).flatMap(x => id26.get(x) || []);
    // в файле 2026 года ID может не быть, тогда пара ищется по названию
    for (const j of pairs.length ? pairs : split(r.pairNames).flatMap(n => name26.get(nameKey(n)) || [])) link(i, j, why);
  }
  // одинаковое название и нет противоречия по региону
  const near = (i, j) => {
    const a = areas[nodes[i].y].get(nodes[i].r.no), b = areas[nodes[j].y].get(nodes[j].r.no);
    return !a?.size || !b?.size || [...a.keys()].some(x => b.has(x));
  };
  for (const list of group([...old, ...now], r => nameKey(r.name)).values()) {
    for (let x = 1; x < list.length; x++) for (let y = 0; y < x; y++) if (near(list[x], list[y])) link(list[y], list[x], 'name');
  }

  const sets = new Map();
  nodes.forEach((n, i) => { const k = find(i); sets.has(k) ? sets.get(k).push(n) : sets.set(k, [n]); });
  return [...sets].map(([k, list], no) => {
    const years = [zero(), zero()], names = [[], []], ids = [[], []], area = new Map();
    const size = n => (n.r[metric] || []).reduce((a, b) => a + b, 0);
    for (const n of list.sort((a, b) => size(b) - size(a))) {
      (n.r[metric] || []).forEach((v, m) => { years[n.y][m] += v; });
      names[n.y].push(n.r.name); ids[n.y].push(n.r.id);
      for (const [a, v] of areas[n.y].get(n.r.no) || []) area.set(a, (area.get(a) || 0) + v);
    }
    const all = uniq([...names[1], ...names[0]]), title = all[0] || ids.flat()[0] || '';
    const old = uniq(names[0]).filter(n => nameKey(n) !== nameKey(title));
    const [i25, i26] = ids.map(uniq);
    const hint = list.map(n => n.r.pairHint).find(Boolean) || '';
    const tName = uniq(all.flatMap(sales.tokens));
    return { no, rows26: names[1].length, hint, name: title, old: old.slice(0, 3), ids25: i25, ids26: i26, ids: uniq([...i25, ...i26]),
      // весь объём точки относится к одному, её основному региону, даже если часть строк записана как Other
      region: [...area].sort((a, b) => b[1] - a[1])[0]?.[0] || (base.regions.length || cur.regions.length ? OTHER : ''),
      y25: years[0], y26: years[1], sku25: skuSum(list.filter(n => !n.y).map(n => n.r)), sku26: skuSum(list.filter(n => n.y).map(n => n.r)), how: !names[0].length || !names[1].length ? 'none' : ['similar', 'name', 'id'].find(x => how[k].has(x)),
      sum: years[1].reduce((a, b) => a + b, 0) || years[0].reduce((a, b) => a + b, 0),
      tName, tLegal: uniq(list.flatMap(n => n.r.tLegal)), tAddr: uniq(list.flatMap(n => n.r.tAddr)), joined: sales.tokens(title).join('') };
  });
}

const total = (a, months) => months.reduce((x, m) => x + a[m], 0);

// Группа точки. Продажи хранятся по месяцам, поэтому «пропала» — нет покупок в двух последних месяцах с данными.
// «Новая» — в 2025 году не покупала совсем. Если точка исчезла или появилась как раз при смене дистрибьютора
// и пара не нашлась, это, скорее всего, смена ID: такие точки в отдельных группах 'oldid' и 'newid'
const within = (m, [from, to]) => m >= from && m <= to;
function category(e, months, lastMonth) {
  if (!e.y25.some(v => v > 0)) return within(e.y26.findIndex(v => v > 0), NEW_START) ? 'newid' : 'new';
  const last = e.y26.findLastIndex(v => v > 0);
  if (last <= lastMonth - 2) return e.rows26 === 1 && within(last, OLD_STOP) ? 'oldid' : 'lost';
  const d = total(e.y26, months) - total(e.y25, months);
  return d > 0.005 ? 'up' : d < -0.005 ? 'down' : 'same';
}

let cache = { key: null };
async function load() {
  const [base, cur] = await Promise.all([sales.load(sales.BASE_YEAR), sales.load()]);
  if (!base.meta || !cur.meta) return { missing: !cur.meta ? sales.YEAR : sales.BASE_YEAR };
  const metric = ['qty', 'amount'].find(k => base.meta.metrics[k] && cur.meta.metrics[k]);
  if (!metric) return { mismatch: true };
  const key = base.meta.uploadId + cur.meta.uploadId;
  if (cache.key !== key) {
    const list = join(base, cur, metric);
    const byMonth = zero().map((_, m) => list.reduce((a, e) => a + e.y26[m], 0));
    const lastMonth = Math.max(0, byMonth.findLastIndex(v => v > 0));
    // файл загружен в том же месяце — месяц ещё не закончился (время Ташкента)
    const at = new Date(Date.parse(cur.meta.updatedAt) + 5 * 36e5);
    const partial = at.getUTCFullYear() === sales.YEAR && at.getUTCMonth() === lastMonth;
    const year = k => list.reduce((a, e) => a + e[k].reduce((x, y) => x + y, 0), 0);
    // SKU в порядке продаж 2026 года; hasSku — за какие годы они есть в файлах
    const skus = new Map();
    for (const e of list) for (const o of [e.sku25, e.sku26]) for (const [k, v] of Object.entries(o)) skus.set(k, (skus.get(k) || 0) + v.reduce((a, b) => a + b, 0));
    const hasSku = ['sku25', 'sku26'].map(k => list.some(e => Object.keys(e[k]).length));
    cache = { sameFile: Math.abs(year('y25') - year('y26')) < 1, skus: [...skus].sort((a, b) => b[1] - a[1]).map(x => x[0]), hasSku, key, list, lastMonth, partial, metric, unit: cur.meta.metrics[metric], unit25: base.meta.metrics[metric], updatedAt: cur.meta.updatedAt };
  }
  return cache;
}

// Последний месяц с покупкой: [год, месяц]
function lastSale(e) {
  for (const [y, a] of [[sales.YEAR, e.y26], [sales.BASE_YEAR, e.y25]]) {
    const m = a.findLastIndex(v => v > 0);
    if (m >= 0) return [y, m];
  }
  return null;
}
const view = (e, months, cat) => ({ sku25: e.sku25, sku26: e.sku26, no: e.no, name: e.name, old: e.old, ids25: e.ids25, ids26: e.ids26, region: e.region,
  y25: e.y25, y26: e.y26, last: lastSale(e), hint: e.hint, how: e.how, cat, s25: total(e.y25, months), s26: total(e.y26, months) });
const range = n => Array.from({ length: n }, (_, i) => i);

// period: 'done' — только законченные месяцы, 'year' — весь год, 0..11 — один месяц
async function query(user, { period, region, cat, q, sort, limit, similar, sku }) {
  const d = await load(), canUpload = sales.isOwner(user.id);
  if (d.missing || d.mismatch) return { ...d, canUpload };
  if (d.sameFile) return { sameFile: true, canUpload };
  const { lastMonth, partial } = d;
  // выбран SKU — всё ниже, включая группы, считается только по нему
  const list = !d.skus.includes(sku) ? d.list : d.list.filter(e => e.sku25[sku] || e.sku26[sku])
    .map(e => ({ ...e, y25: e.sku25[sku] || zero(), y26: e.sku26[sku] || zero() }));
  const months = Number.isInteger(period) && period >= 0 && period < 12 ? [period]
    : period === 'year' || !partial || !lastMonth ? range(12) : range(lastMonth);

  // «Возможно, это та же точка»: для исчезнувшей ищем среди новых, для новой среди исчезнувших
  if (Number.isInteger(similar)) {
    const e = list.find(x => x.no === similar);
    if (!e) return { items: [] };
    const gone = ['lost', 'oldid'], fresh = ['new', 'newid'], own = category(e, months, lastMonth);
    const want = gone.includes(own) ? fresh : fresh.includes(own) ? gone : [];
    const pool = list.filter(x => want.includes(category(x, months, lastMonth)) && (x.region === e.region || x.region === OTHER || e.region === OTHER));
    // «клуб», «бар» и формы собственности ничего не говорят о сходстве
    const rare = e.name.split(/[^\p{L}\p{N}]+/u).filter(w => sales.tokens(w).some(t => t.length > 2 && !sales.COMMON.has(t) && !FORMS.has(t))).join(' ');
    return { items: sales.search(pool, rare).filter(x => x.score >= 0.75).slice(0, 3).map(x => view(x.r, months, category(x.r, months, lastMonth))) };
  }

  const areas = new Map();
  for (const e of list) {
    if (!e.region) continue;
    const g = areas.get(e.region) || { name: e.region, s25: 0, s26: 0 };
    g.s25 += total(e.y25, months); g.s26 += total(e.y26, months); areas.set(e.region, g);
  }
  const scope = list.filter(e => !region || e.region === region).map(e => ({ e, cat: category(e, months, lastMonth), s25: total(e.y25, months), s26: total(e.y26, months) }));
  const cats = Object.fromEntries(['lost', 'down', 'up', 'new', 'oldid', 'newid', 'same'].map(c => [c, { n: 0, d: 0 }]));
  const y25 = zero(), y26 = zero(), n25 = zero(), n26 = zero();
  for (const x of scope) {
    cats[x.cat].n++; cats[x.cat].d += x.s26 - x.s25;
    for (let m = 0; m < 12; m++) {
      y25[m] += x.e.y25[m]; y26[m] += x.e.y26[m];
      if (x.e.y25[m] > 0) n25[m]++;
      if (x.e.y26[m] > 0) n26[m]++;
    }
  }
  const bySku = d.skus.map(name => { const r = { name, s25: 0, s26: 0 };
    for (const e of d.list) if (!region || e.region === region) { r.s25 += total(e.sku25[name] || zero(), months); r.s26 += total(e.sku26[name] || zero(), months); }
    return r; }).filter(r => r.s25 || r.s26);
  const text = String(q || '').slice(0, 100).trim();
  let found;
  if (text) {
    const byNo = new Map(scope.map(x => [x.e.no, x]));
    found = sales.search(scope.map(x => x.e), text).map(x => byNo.get(x.r.no));
  } else {
    const by = { s25: x => x.s25, s26: x => x.s26 }[sort]
      // пропавшая могла в 2026 году сначала купить больше: важнее её размер, а не разница
      || (['lost', 'oldid'].includes(cat) ? x => Math.max(x.s25, x.s26) : x => Math.abs(x.s26 - x.s25));
    found = scope.filter(x => x.cat === cat).sort((a, b) => by(b) - by(a));
  }
  const take = Math.min(Math.max(PAGE, Number(limit) || 0), 600);
  return { canUpload, unit: d.unit, unit25: d.unit25, unitMismatch: d.unit !== d.unit25, updatedAt: d.updatedAt, lastMonth, partial, months,
    y25, y26, active25: total(n25, months) / months.length, active26: total(n26, months) / months.length,
    skus: d.skus, bySku, hasSku: d.hasSku,
    regions: [...areas.values()].sort((a, b) => b.s26 - a.s26), cats,
    total: found.length, items: found.slice(0, take).map(x => view(x.e, months, x.cat)) };
}

module.exports = { query, join, category };
