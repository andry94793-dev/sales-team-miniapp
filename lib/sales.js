// Sales 2026: продажи по точкам Хореки. Раздел Musketeer team, только по паролю раздела.
// Продажи 2025 года загружаются один раз тем же способом и нужны для сравнения (lib/sales-compare.js).
// Сами цифры лежат в закрытом хранилище (lib/store.js), НЕ в репозитории и не в public/.
const store = require('./store');

const YEAR = 2026;
const BASE_YEAR = 2025;
const metaKey = year => `sales-${year}/meta`;
const partKey = (year, id, n) => `sales-${year}/part-${id}-${n}`;
const MAX_PARTS = 300, MAX_ROWS = 3000, PAGE = 40;

const owners = () => (process.env.OWNER_IDS || '').replace(/['"]/g, '').split(',').map(s => s.trim()).filter(Boolean);
const isOwner = id => owners().includes(String(id));

// ---------- Умный поиск ----------
// Название приводится к «звучанию» латиницей: «Сплетни» = «SPLETNI», «Кафе» = «Cafe».
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 's', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i',
  ь: '', э: 'e', ю: 'iu', я: 'ia', ў: 'o', қ: 'k', ғ: 'g', ҳ: 'h' };
function canonToken(t) {
  return t.replace(/[а-яёўқғҳ]/g, c => CYR[c] ?? c)
    .replace(/zh/g, 'j').replace(/kh/g, 'h').replace(/ph/g, 'f').replace(/ts/g, 's').replace(/ck/g, 'k')
    .replace(/c(?=[eiy])/g, 's').replace(/c(?!h)/g, 'k').replace(/q/g, 'k').replace(/w/g, 'v').replace(/x/g, 'ks')
    .replace(/oo/g, 'u').replace(/ee/g, 'i').replace(/ou/g, 'au').replace(/y/g, 'i').replace(/ge$/, 'j').replace(/z/g, 's').replace(/se$/, 's')
    .replace(/(.)\1+/g, '$1');
}
function tokens(s) {
  const clean = String(s || '').toLowerCase().normalize('NFC').replace(/['’‘`ʻʼ]/g, '');
  return (clean.match(/[\p{L}\p{N}]+/gu) || []).map(canonToken).filter(Boolean);
}
// Частые слова почти не влияют на поиск: «бар Сплетни» ищет «Сплетни», а не все бары
const COMMON = new Set(['бар', 'bar', 'кафе', 'cafe', 'ресторан', 'restaurant', 'restoran', 'клуб', 'club', 'паб', 'pub', 'lounge',
  'лаунж', 'ооо', 'ooo', 'ип', 'чп', 'mchj', 'мчж', 'xk', 'хк', 'сп', 'ук', 'llc', 'the', 'and', 'и', 'дубликат'].map(canonToken));

// Расстояние между словами с учётом перестановки букв; prefix — лучшее совпадение с началом слова
function distance(a, b) {
  let pp = null, p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1);
    }
    pp = p; p = c;
  }
  return { full: p[b.length], prefix: Math.min(...p) };
}
function wordScore(q, w) {
  if (q === w) return 1;
  if (w.startsWith(q)) return 0.95;
  if (q.length >= 3 && w.includes(q)) return 0.85;
  if (/\d/.test(q) || q.length < 3) return 0; // цифры и короткие слова — только точно
  const allowed = q.length <= 3 ? 0 : q.length <= 6 ? 1 : q.length <= 9 ? 2 : 3;
  if (w.length < q.length - allowed) return 0;
  const d = distance(q, w);
  if (d.full <= allowed) return 0.8 - 0.07 * d.full;
  // опечатка в начале слова: первая буква должна совпасть, иначе слишком много лишнего
  if (d.prefix <= allowed && q[0] === w[0]) return 0.75 - 0.08 * d.prefix;
  return 0;
}

const FIELDS = [['tName', 1], ['tLegal', 0.85], ['tAddr', 0.7]];
function search(rows, query) {
  const qs = tokens(query);
  if (!qs.length) return [];
  const joined = qs.join('');
  const rawId = String(query).trim().toLowerCase();
  const weights = qs.map(q => (COMMON.has(q) ? 0.25 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const memo = qs.map(() => new Map());
  const out = [];
  for (const r of rows) {
    let score = 0;
    for (let i = 0; i < qs.length; i++) {
      let best = 0;
      for (const [f, k] of FIELDS) {
        for (const w of r[f]) {
          let s = memo[i].get(w);
          if (s === undefined) memo[i].set(w, s = wordScore(qs[i], w));
          if (s * k > best) best = s * k;
        }
      }
      score += best * weights[i];
    }
    score /= total;
    // слитно и раздельно: «lemonfit» = «Lemon Fit»
    if (joined.length >= 4 && r.joined.includes(joined)) score = Math.max(score, 0.9);
    for (const x of r.ids || [r.id]) {
      const id = x.toLowerCase();
      if (id && id === rawId) score = 2;
      else if (rawId.length >= 3 && id.startsWith(rawId)) score = Math.max(score, 0.96);
    }
    if (score >= 0.4) out.push({ r, score });
  }
  // совпала только половина слов — показываем, лишь когда ничего лучше нет
  const good = out.filter(x => x.score >= 0.55);
  return (good.length ? good : out).sort((a, b) => b.score - a.score || b.r.sum - a.r.sum);
}

// ---------- Данные ----------
const sum = a => (a || []).reduce((x, y) => x + y, 0);
const addSku = (a, b) => (a && b ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map(k => [k, add(a[k], b[k])])) : a || b);
const add = (a, b) => (a && b ? a.map((v, m) => v + b[m]) : a || b);
// Строка хранилища — продажи точки в одном регионе. Одна точка может быть в нескольких регионах
// (например, «Other» и район Ташкента), поэтому строки с одинаковым no собираются в одну точку.
// pairIds, pairNames, pairHow и pairHint есть только в файле 2025 года: та же точка в продажах 2026 года.
const toPart = ([id, name, legal, address, amount, qty, region = '', district = '', no, pairIds = '', pairNames = '', pairHow = '', pairHint = '', sku = null], i) =>
  ({ no: no ?? i, id, name, legal, address, region, district, amount, qty, pairIds, pairNames, pairHow, pairHint, sku });
function merge(parts) {
  const map = new Map();
  for (const p of parts) {
    const place = p.district || p.region, o = map.get(p.no);
    if (!o) map.set(p.no, { ...p, places: new Set(place ? [place] : []) });
    else { o.amount = add(o.amount, p.amount); o.qty = add(o.qty, p.qty); o.sku = addSku(o.sku, p.sku); if (place) o.places.add(place); }
  }
  return [...map.values()].map(o => {
    const tName = tokens(o.name);
    return { ...o, place: [...o.places].join(', '), tName, tLegal: tokens(o.legal), tAddr: tokens(o.address),
      joined: tName.join(''), sum: sum(o.amount) || sum(o.qty) };
  });
}
const indexRow = (row, i = 0) => merge([toPart(row, i)])[0];

// Итоги по регионам: сколько точек и продажи по месяцам, внутри региона — то же по районам
function group(parts, field) {
  const map = new Map();
  for (const p of parts) {
    let g = map.get(p[field]);
    if (!g) map.set(p[field], g = { name: p[field], nos: new Set(), amount: null, qty: null, list: [] });
    g.nos.add(p.no); g.list.push(p);
    g.amount = add(g.amount, p.amount); g.qty = add(g.qty, p.qty);
  }
  return [...map.values()].map(({ nos, ...g }) => ({ ...g, count: nos.size }));
}
function byRegion(parts) {
  return group(parts.filter(p => p.region), 'region').map(({ list, ...g }) => ({ ...g,
    districts: list.some(p => p.district) ? group(list, 'district').map(({ list: _, ...d }) => d) : [] }));
}

const cache = {};
async function load(year = YEAR) {
  const meta = await store.get(metaKey(year));
  if (!meta) return { meta: null };
  if (cache[year]?.id !== meta.uploadId) {
    const chunks = await Promise.all(Array.from({ length: meta.parts }, (_, n) => store.get(partKey(year, meta.uploadId, n))));
    if (chunks.some(p => !p)) throw new Error('данные продаж обновляются, попробуйте через минуту');
    const parts = chunks.flat().map(toPart);
    cache[year] = { id: meta.uploadId, parts, rows: merge(parts), regions: byRegion(parts) };
  }
  return { meta, ...cache[year] };
}

const view = r => ({ id: r.id, name: r.name, legal: r.legal, address: r.address, place: r.place, amount: r.amount, qty: r.qty, sku: r.sku });

// month: 0..11 или null (весь год); metric: 'amount' | 'qty'
async function query(user, { q, month, metric, region, district }) {
  const { meta, rows: all, parts, regions } = await load();
  const access = { canUpload: isOwner(user.id), ...(owners().length ? {} : { setupId: user.id }) };
  if (!meta) return { empty: true, ...access };
  const info = { count: all.length, total: { amount: sum(all.map(r => sum(r.amount))), qty: sum(all.map(r => sum(r.qty))) }, metrics: meta.metrics, updatedAt: meta.updatedAt, regions };
  const rows = region ? merge(parts.filter(p => p.region === region && (district == null || p.district === district))) : all;
  const text = String(q || '').slice(0, 100);
  if (text.trim()) {
    const found = search(rows, text);
    return { ...access, info, total: found.length,
      items: found.slice(0, PAGE).map(({ r, score }) => ({ ...view(r), near: score < 0.8 })) };
  }
  // в файле может быть только один показатель, например SU
  let key = metric === 'qty' ? 'qty' : 'amount';
  if (!meta.metrics[key]) key = key === 'qty' ? 'amount' : 'qty';
  const m = Number.isInteger(month) && month >= 0 && month < 12 ? month : null;
  const val = r => (m === null ? sum(r[key]) : r[key]?.[m] || 0);
  const top = rows.map(r => ({ r, v: val(r) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 20);
  return { ...access, info, total: rows.length, items: top.map(x => view(x.r)) };
}

// ---------- Загрузка (только владелец) ----------
const str = (v, n) => String(v ?? '').trim().slice(0, n);
const months = a => (Array.isArray(a) && a.length === 12 ? a.map(v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)) : null);

const skus = o => {
  const list = Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 60).map(([k, v]) => [str(k, 60), months(v)]).filter(([k, v]) => k && v);
  return list.length ? Object.fromEntries(list) : null;
};
const totalOf = rows => rows.reduce((a, r) => a + (sum(r.qty) || sum(r.amount)), 0);

// Файл разбирается на телефоне/компьютере, сюда приходят готовые итоги по точкам частями.
// Новые данные становятся видны только после commit, до этого работают старые.
async function upload(user, b) {
  if (!isOwner(user.id)) return { error: 'Загружать продажи может только владелец (OWNER_IDS)' };
  const year = b.year === BASE_YEAR ? BASE_YEAR : YEAR;
  const id = String(b.uploadId || '');
  if (!/^[a-z0-9]{6,24}$/.test(id)) return { error: 'Неверный номер загрузки' };
  if (!b.commit) {
    if (!Number.isInteger(b.part) || b.part < 0 || b.part >= MAX_PARTS) return { error: 'Неверная часть загрузки' };
    if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > MAX_ROWS) return { error: 'Пустая или слишком большая часть' };
    const rows = b.rows.map(r => [str(r[0], 60), str(r[1], 200), str(r[2], 200), str(r[3], 300), months(r[4]), months(r[5]), str(r[6], 80), str(r[7], 80), Number.isInteger(r[8]) ? r[8] : undefined,
      ...(year === BASE_YEAR ? [str(r[9], 600), str(r[10], 1500), str(r[11], 20), str(r[12], 200)] : ['', '', '', '']), skus(r[13])]);
    if (rows.some(r => (!r[1] && !r[0]) || (!r[4] && !r[5]))) return { error: 'В данных есть точка без названия или без продаж' };
    await store.put(partKey(year, id, b.part), rows);
    return { ok: true };
  }
  if (!Number.isInteger(b.parts) || b.parts < 1 || b.parts > MAX_PARTS) return { error: 'Неверное число частей' };
  const parts = await Promise.all(Array.from({ length: b.parts }, (_, n) => store.get(partKey(year, id, n))));
  if (parts.some(p => !p)) return { error: 'Загрузились не все части. Повторите загрузку.' };
  const list = merge(parts.flat().map(toPart)), count = list.length;
  // тот же файл по ошибке выбран для другого года (у файла 2025 года с парами год известен точно)
  const other = year === YEAR ? BASE_YEAR : YEAR;
  if (!list.some(r => r.pairIds || r.pairNames) && Math.abs(totalOf(list) - totalOf((await load(other)).rows || [])) < 1)
    return { error: `Эти же продажи уже загружены как ${other} год. Проверьте, тот ли файл выбран.` };
  // новый файл 2025 года без найденных пар: берём пары из прежней загрузки по ID
  if (year === BASE_YEAR && !list.some(r => r.pairIds || r.pairNames)) {
    const known = new Map(((await load(year).catch(() => ({}))).rows || []).filter(r => r.id && (r.pairIds || r.pairNames || r.pairHint)).map(r => [r.id, r]));
    if (known.size) await Promise.all(parts.map((rows, n) => store.put(partKey(year, id, n), rows.map(r => {
      const k = known.get(r[0]), x = [...r];
      if (k) [x[9], x[10], x[11], x[12]] = [k.pairIds, k.pairNames, k.pairHow, k.pairHint];
      return x;
    }))));
  }
  await store.put(metaKey(year), { uploadId: id, parts: b.parts, count, updatedAt: new Date().toISOString(), by: user.id,
    metrics: { amount: str(b.metrics?.amount, 60) || null, qty: str(b.metrics?.qty, 60) || null } });
  // старые части больше не нужны
  const keep = new Set([metaKey(year), ...Array.from({ length: b.parts }, (_, n) => partKey(year, id, n))]);
  for (const k of await store.keys(`sales-${year}/`)) if (!keep.has(k)) await store.del(k).catch(() => {});
  return { ok: true, count };
}

module.exports = { YEAR, BASE_YEAR, query, upload, load, search, tokens, COMMON, indexRow, isOwner };
