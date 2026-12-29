// H5: чтение файла KPI на устройстве. Формат файла не закреплён, поэтому показатели ищутся по названиям,
// а найденные числа сотрудник проверяет перед сохранением.
window.H5_KPIS = [
  { id: 'sales', name: 'Sales', icon: '📈', re: /(^|[^a-z])sales|продаж/i },
  { id: 'visibility', name: 'Perfect visibility', icon: '🧊', re: /visib|визиб/i },
  { id: 'activation', name: 'Consumption activation', icon: '⚡', re: /activation|активац/i },
  { id: 'newbar', name: 'New bar coll', icon: '🍸', re: /new\s*bar|нов[а-яё]*\s+бар/i },
  { id: 'menu', name: 'Complete menu entry', icon: '📖', re: /menu|меню/i },
];

window.H5Import = (() => {
  const PLAN = /план|plan|цель|target|goal/i, FACT = /факт|fact|actual|result/i;
  const text = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  const kpiOf = v => { const s = text(v); return s && s.length <= 60 ? window.H5_KPIS.find(k => k.re.test(s))?.id : undefined; };
  // число или null; «85%» и «1 200» тоже числа
  const cell = v => {
    if (typeof v === 'number') return { n: v, pct: false };
    const s = text(v);
    return /^[\d\s.,\u00a0\u202f]*\d[\d\s.,\u00a0\u202f]*%?$/.test(s) ? { n: SalesImport.parseNum(s), pct: s.endsWith('%') } : null;
  };
  const make = (plan, fact) => {
    const list = [plan, fact].filter(Boolean);
    if (!list.length) return null;
    // Excel хранит 85% как 0,85
    const share = list.every(x => !x.pct && x.n <= 1) && list.some(x => x.n > 0 && x.n < 1);
    const val = x => (x ? Math.round(x.n * (share ? 100 : 1) * 100) / 100 : null);
    return { plan: val(plan), fact: val(fact), unit: share || list.some(x => x.pct) ? '%' : '' };
  };

  // rows — строки листа. Возвращает { sales: { plan, fact, unit }, … } только для найденного
  function parse(rows) {
    const out = {};
    // Показатели в столбцах: план и факт в строках ниже
    const h = rows.findIndex(r => new Set(r.map(kpiOf).filter(Boolean)).size >= 2);
    if (h >= 0) {
      const below = rows.slice(h + 1).filter(r => r.some(cell));
      const by = re => below.find(r => r.some(v => re.test(text(v))));
      const plan = by(PLAN) || (below.length === 1 ? below[0] : null), fact = by(FACT);
      rows[h].forEach((v, c) => {
        const id = kpiOf(v), x = id && !out[id] && make(plan && cell(plan[c]), fact && fact !== plan && cell(fact[c]));
        if (x) out[id] = x;
      });
      return out;
    }
    // Показатели в строках: план и факт в столбцах справа
    let planCol = -1, factCol = -1;
    for (const r of rows) {
      const c = r.findIndex(kpiOf);
      if (c < 0) {
        const p = r.findIndex(v => PLAN.test(text(v))), f = r.findIndex(v => FACT.test(text(v)));
        if (p >= 0 && text(r[p]).length <= 40) { planCol = p; factCol = f !== p ? f : -1; }
        continue;
      }
      const id = kpiOf(r[c]);
      if (out[id]) continue;
      const nums = r.slice(c + 1).map(cell).filter(Boolean);
      const x = planCol > c ? make(cell(r[planCol]), factCol > c && cell(r[factCol]))
        : nums.length <= 2 ? make(nums[0], nums[1]) : null; // столбцов много, а подписей нет: не угадываем
      if (x) out[id] = x;
    }
    return out;
  }

  // Месяц KPI, если в названии файла или в шапке назван ровно один месяц
  function monthOf(name, rows) {
    const inName = SalesImport.parseDate(name.replace(/\.[^.]+$/, '').replace(/_/g, ' '), true);
    if (inName) return inName.m;
    const found = new Set(rows.slice(0, 5).flat().map(v => text(v) && SalesImport.parseDate(text(v), true)).filter(Boolean).map(d => d.m));
    return found.size === 1 ? [...found][0] : null;
  }

  async function read(file) {
    const book = await SalesImport.open(file);
    let best = { kpi: {}, month: null };
    for (let i = 0; i < book.sheets.length; i++) {
      const rows = [];
      await book.rows(i, r => { rows.push(Array.from(r)); return rows.length < 300; });
      const kpi = parse(rows);
      if (Object.keys(kpi).length > Object.keys(best.kpi).length) best = { kpi, month: monthOf(file.name, rows) };
    }
    return best;
  }

  return { read, parse };
})();
