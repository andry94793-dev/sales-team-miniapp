// Чтение большого файла продаж прямо на устройстве: потоково, без загрузки файла целиком на сервер.
// Поддерживает .xlsx и .csv. Результат — итоги по каждой точке за 12 месяцев выбранного года.
window.SalesImport = (() => {
  // base — поля только для файла 2025 года: какая это точка в продажах 2026 года
  const FIELDS = [
    { id: 'name', label: 'Название точки', required: true },
    { id: 'code', label: 'ID / код точки' },
    { id: 'legal', label: 'Юридическое название' },
    { id: 'address', label: 'Адрес / район' },
    { id: 'region', label: 'Регион' },
    { id: 'sku', label: 'SKU' },
    { id: 'channel', label: 'Канал (Хорека, розница…)' },
    { id: 'date', label: 'Дата или месяц', long: true },
    { id: 'year', label: 'Год (если отдельным столбцом)', long: true },
    { id: 'amount', label: 'Сумма продаж', long: true },
    { id: 'qty', label: 'Количество', long: true },
    { id: 'pairId', label: 'ID этой точки в 2026', base: true },
    { id: 'pairName', label: 'Название этой точки в 2026', base: true },
    { id: 'pairHow', label: 'Как найдена пара', base: true },
    { id: 'pairHint', label: 'Возможная пара', base: true },
  ];
  // Проверяются сверху вниз: сначала точные названия, потом похожие. Столбец достаётся только одному полю
  const GUESS = [
    ['sku', /^(sku|скю)$/],
    ['sku', /sku|скю|номенклатур|ассортимент|^товар|^продукт|product/],
    ['pairId', /^id 2026$/],
    ['pairName', /^название 2026$/],
    ['pairHow', /^способ$/],
    ['pairHint', /^возможная пара$/],
    ['legal', /^другие названия$/],
    ['code', /^(id|код|code)$|(^|[^a-zа-я])(id|код|code|номер|№)([^a-zа-я].*)?(точк|тт|outlet|клиент|customer|контрагент)|(outlet|customer|client|точк[аи]|клиента?)[ _]*(id|код|code)/],
    ['legal', /юр|legal|организац/],
    ['address', /адрес|add?ress/],
    ['region', /регион|region|^област|viloyat/],
    ['channel', /канал|channel|сегмент|segment|хорек|horeca|тип (точ|тт|клиент)/],
    ['year', /^(год|year)$/],
    ['date', /дата|date/],
    ['date', /месяц|month|период|period/],
    ['qty', /^su$/], // SU — продажи в пересчёте на банку 0,25
    ['qty', /^(кол-?во|количество|quantity|qty)/],
    ['qty', /кол-?во|колич|qty|quant|штук|^шт|кейс|case|объ[её]м|volume/],
    ['amount', /сумм|выруч|оборот|amount|revenue|^sum$/],
    ['amount', /sales|продаж|стоимост|value/],
    ['name', /point of sale|назван.*(точ|тт|клиент)|наимен/],
    ['name', /назван|точк|outlet|клиент|customer|контрагент|заказчик|магазин|заведен/],
    ['address', /район|город|city|district/],
  ];
  // в выгрузках встречается «Horeсa» с русской «с», поэтому похожие буквы считаются одинаковыми
  const HORECA = /[хh][оo][рr][еe][кcс][аa]|ho\.?re\.?ca|on[ -]?prem|онп|^onp$/i;
  const TOTAL = /^(общий итог|итого?|всего)(\s|:|$)|^(grand )?total\s*:?$/i;
  // Регионы в выгрузке записаны по-разному: районы Ташкента, «Термез», «Кибрай», «Other».
  // Приводим к паре [регион, район]; null — это не регион, а, скорее всего, название точки.
  // «Other» остаётся отдельной группой, туда же попадает пустой регион.
  const TASHKENT = [['мирабад', 'Мирабадский'], ['яккасарай', 'Яккасарайский'], ['юнусабад', 'Юнусабадский'], ['шайхантахур', 'Шайхантахурский'],
    ['чиланзар', 'Чиланзарский'], ['яшн[оа]б[оа]д', 'Яшнобадский'], ['мирзо[- ]улугбек', 'Мирзо-Улугбекский'], ['сергел', 'Сергелийский'],
    ['учтеп', 'Учтепинский'], ['алмазар', 'Алмазарский'], ['бектемир', 'Бектемирский'], ['янгиха[её]т', 'Янгихаётский']];
  const OBLAST = [['кибра', 'Кибрайский район'], ['бостанлы', 'Бостанлыкский район'], ['янгий?ю?у?л', 'Янгиюльский район'], ['алмалы', 'город Алмалык'], ['чирчи', 'город Чирчик'], ['ангрен', 'город Ангрен']];
  function place(v) {
    const s = clean(v), l = s.toLowerCase();
    if (/^$|^other$|^другие$|^\(?(пусто|blank)\)?$/.test(l)) return ['Other', ''];
    if (/^((г\.?|город) ?)?ташкент$/.test(l)) return ['город Ташкент', ''];
    if (/^термез$/.test(l)) return ['Сурхандарьинская область', ''];
    if (/^[а-яё-]+ область$/.test(l) || /^(республика )?каракалпакстан$/.test(l)) return [s, ''];
    const find = list => list.find(([re]) => new RegExp(`^((г\\.?|город) ?)?${re}[а-яё]*( район)?$`).test(l));
    let x = find(TASHKENT);
    if (x && / район$/.test(l)) return ['город Ташкент', x[1] + ' район'];
    x = find(OBLAST);
    return x ? ['Ташкентская область', x[1]] : null;
  }
  const placeOr = v => place(v) || [clean(v), ''];

  // Один продукт в выгрузке записан десятком способов: «Red Bull 0,25л.», «Напиток … 250ml», «БОНУС …»
  const EDITIONS = [[/sugar ?free/, 'Sugar Free'], [/water ?melon/, 'WaterMelon'], [/apricot/, 'Apricot Strawberry'], [/peach/, 'Peach Edition']];
  const SIZES = [[/0[.,]473|473/, '0,473 л'], [/0[.,]35|355|350/, '0,35 л'], [/0[.,]25|250/, '0,25 л']];
  function skuOf(v) {
    const s = clean(v).toLowerCase(), find = list => list.find(([re]) => re.test(s))?.[1];
    const edition = find(EDITIONS), size = find(SIZES);
    if (!edition && !size) return clean(v).slice(0, 60);
    return [edition, size || '0,25 л'].filter(Boolean).join(' ');
  }

  const MON = [/^(янв|январь|января|jan|january)$/, /^(фев|февр|февраль|февраля|feb|february)$/, /^(мар|март|марта|mar|march)$/,
    /^(апр|апрель|апреля|apr|april)$/, /^(май|мая|may)$/, /^(июн|июнь|июня|jun|june)$/, /^(июл|июль|июля|jul|july)$/,
    /^(авг|август|августа|aug|august)$/, /^(сен|сент|сентябрь|сентября|sep|sept|september)$/, /^(окт|октябрь|октября|oct|october)$/,
    /^(ноя|нояб|ноябрь|ноября|nov|november)$/, /^(дек|декабрь|декабря|dec|december)$/];

  // «Дата или месяц» → { y, m }, y может быть неизвестен
  function parseDate(v, header) {
    if (typeof v === 'number') {
      if (v > 30000 && v < 70000) { const d = new Date(Math.floor(v) * 864e5 + Date.UTC(1899, 11, 30)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; }
      if (Number.isInteger(v) && v >= 1 && v <= 12 && !header) return { m: v - 1 };
      if (Number.isInteger(v) && v > 200000 && v < 210000 && v % 100 >= 1 && v % 100 <= 12) return { y: Math.floor(v / 100), m: v % 100 - 1 };
      return null;
    }
    const s = String(v ?? '').trim().toLowerCase(); let x;
    if (!s) return null;
    if (/^\d+(\.0+)?$/.test(s)) return parseDate(+s, header);
    const ok = (y, m) => (m >= 1 && m <= 12 ? { y: +y < 100 ? 2000 + +y : +y, m: m - 1 } : null);
    if ((x = s.match(/^(\d{4})[-./](\d{1,2})(?!\d)/))) return ok(x[1], +x[2]);
    if ((x = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4}|\d{2})(?!\d)/))) return +x[2] > 12 ? ok(x[3], +x[1]) : ok(x[3], +x[2]);
    if ((x = s.match(/^(\d{1,2})[-./](\d{4})(?!\d)/))) return ok(x[2], +x[1]);
    const words = s.match(/[a-zа-яё]+/g) || [];
    const m = MON.findIndex(re => words.some(w => re.test(w)));
    if (m < 0) return null;
    const y = s.match(/(?:^|\D)(20\d{2})(?!\d)/) || s.match(/[a-zа-я][ .'’-]*(\d{2})(?!\d)/);
    return { y: y ? (+y[1] < 100 ? 2000 + +y[1] : +y[1]) : undefined, m };
  }

  function parseNum(v) {
    if (typeof v === 'number') return v;
    let s = String(v ?? '').replace(/[\s\u00a0\u202f']/g, '');
    if (!s) return 0;
    const neg = /^\(.*\)$/.test(s);
    s = s.replace(/[^\d.,-]/g, '');
    const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if ((s.match(/,/g) || []).length > 1) s = s.replace(/,/g, '');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    else s = s.replace(',', '.');
    const n = parseFloat(s) || 0;
    return neg ? -n : n;
  }

  // ---------- XLSX ----------
  const xmlText = s => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|amp|quot|apos));/gi, (_, h, d, n) =>
    (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[n.toLowerCase()]));
  const attr = (s, n) => { const m = s.match(new RegExp(`(?:^|\\s)${n}="([^"]*)"`)); return m ? xmlText(m[1]) : null; };
  const inner = s => (s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').match(/<t(?:\s[^>]*)?>[\s\S]*?<\/t>/g) || []).map(t => xmlText(t.replace(/<[^>]*>/g, ''))).join('');

  async function zipEntries(file) {
    const from = Math.max(0, file.size - 65557);
    const tail = new DataView(await file.slice(from).arrayBuffer());
    let e = tail.byteLength - 22;
    while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error(`«${file.name}» не похож на Excel .xlsx. Откройте его в Excel и сохраните как «Книга Excel (.xlsx)».`);
    const count = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), off = tail.getUint32(e + 16, true);
    if (off === 0xffffffff) throw new Error('Файл слишком большой для чтения. Сохраните лист как CSV.');
    const cd = new DataView(await file.slice(off, off + size).arrayBuffer());
    const out = new Map(); let p = 0;
    for (let i = 0; i < count; i++) {
      const n = cd.getUint16(p + 28, true);
      const name = new TextDecoder().decode(new Uint8Array(cd.buffer, p + 46, n));
      out.set(name, { method: cd.getUint16(p + 10, true), csize: cd.getUint32(p + 20, true), size: cd.getUint32(p + 24, true), off: cd.getUint32(p + 42, true) });
      p += 46 + n + cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
    }
    return out;
  }
  async function entryStream(file, en) {
    const h = new DataView(await file.slice(en.off, en.off + 30).arrayBuffer());
    const start = en.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const raw = file.slice(start, start + en.csize).stream();
    if (en.method === 0) return raw;
    let ds;
    try { ds = new DecompressionStream('deflate-raw'); }
    catch { throw new Error('Этот телефон не умеет читать большие Excel-файлы. Откройте приложение в Telegram на компьютере или обновите телефон.'); }
    return raw.pipeThrough(ds);
  }
  // Режет поток текста на куски, заканчивающиеся тегом end; onPart возвращает false, чтобы остановиться
  async function eachPart(stream, end, onPart) {
    const reader = stream.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      buf += done ? dec.decode() : dec.decode(value, { stream: true });
      let pos = 0, i;
      while ((i = buf.indexOf(end, pos)) >= 0) {
        if (onPart(buf.slice(pos, i)) === false) { reader.cancel().catch(() => {}); return; }
        pos = i + end.length;
      }
      buf = buf.slice(pos);
      if (done) return;
    }
  }
  const colIndex = ref => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };

  // Поля сводной таблицы и списки их значений; вычисленные Excel поля (databaseField="0") в строках не записаны
  function pivotFields(xml) {
    return (xml.match(/<cacheField\s[\s\S]*?(?:<\/cacheField>|\/>(?=\s*(?:<cacheField\s|<\/cacheFields>)))/g) || []).flatMap(f => {
      const head = f.slice(0, f.indexOf('>'));
      if (attr(head, 'databaseField') === '0') return [];
      const items = [], body = f.match(/<sharedItems(?:\s[^>]*[^/])?>([\s\S]*?)<\/sharedItems>/)?.[1] || '';
      const re = /<([snmdbe])(?:\s([^>]*?))?(?:\/>|>[\s\S]*?<\/\1>)/g; let m;
      while ((m = re.exec(body))) { const v = attr(m[2] || '', 'v'); items.push(m[1] === 'm' || m[1] === 'e' || v === null ? undefined : m[1] === 'n' ? +v : v); }
      return [{ name: attr(head, 'name') || '', items }];
    });
  }

  async function openXlsx(file) {
    const zip = await zipEntries(file);
    const text = async name => (zip.has(name) ? new Response(await entryStream(file, zip.get(name))).text() : '');
    if (zip.has('xl/workbook.bin')) throw new Error('Это файл .xlsb. Откройте его в Excel и сохраните как «Книга Excel (.xlsx)».');
    const rels = {};
    for (const t of (await text('xl/_rels/workbook.xml.rels')).match(/<Relationship\s[^>]*>/g) || []) rels[attr(t, 'Id')] = attr(t, 'Target');
    const sheets = [];
    for (const t of (await text('xl/workbook.xml')).match(/<sheet\s[^>]*>/g) || []) {
      const target = rels[attr(t, 'r:id')] || '';
      const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
      if (zip.has(path)) sheets.push({ name: attr(t, 'name'), path, size: zip.get(path).size });
    }
    if (!sheets.length) throw new Error(`В файле «${file.name}» не нашлось листов.`);
    let strings = null;
    const loadStrings = async () => {
      if (strings) return;
      strings = [];
      if (zip.has('xl/sharedStrings.xml')) await eachPart(await entryStream(file, zip.get('xl/sharedStrings.xml')), '</si>', p => { strings.push(inner(p.slice(p.lastIndexOf('<si')))); });
    };
    const rows = async (i, onRow) => {
      await loadStrings();
      await eachPart(await entryStream(file, zip.get(sheets[i].path)), '</row>', part => {
        const at = part.lastIndexOf('<row');
        const row = []; let next = 0;
        const re = /<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g; let m;
        re.lastIndex = Math.max(0, at);
        while ((m = re.exec(part))) {
          const a = m[1] || '', ref = attr(a, 'r'), col = ref ? colIndex(ref) : next;
          next = col + 1;
          if (!m[2]) continue;
          const t = attr(a, 't');
          if (t === 'inlineStr') { row[col] = inner(m[2]); continue; }
          const v = m[2].match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
          if (!v || t === 'e') continue;
          row[col] = t === 's' ? strings[+v[1]] ?? '' : t === 'str' || t === 'd' ? xmlText(v[1]) : +v[1];
        }
        return onRow(row);
      });
    };
    // Под сводной таблицей Excel хранит исходные строки, в них есть ID и SKU, даже если на листе их не видно
    for (const name of zip.keys()) {
      const n = name.match(/^xl\/pivotCache\/pivotCacheRecords(\d*)\.xml$/);
      if (!n) continue;
      const fields = pivotFields(await text(`xl/pivotCache/pivotCacheDefinition${n[1]}.xml`));
      const names = fields.map(f => f.name.trim().toLowerCase());
      if (!names.includes('point of sale') || !names.some(x => x === 'su' || x === 'sum') || !names.includes('id outlet')) continue;
      sheets.push({ name: 'Все строки под сводной таблицей', path: name, size: Infinity, fields });
      break;
    }
    const pivotRows = async (sheet, onRow) => {
      if (onRow(sheet.fields.map(f => f.name)) === false) return;
      await eachPart(await entryStream(file, zip.get(sheet.path)), '</r>', part => {
        const at = part.lastIndexOf('<r>'), row = []; let col = 0, m;
        const re = /<([xsndbme])(?:\s([^>]*?))?\/?>/g;
        re.lastIndex = at < 0 ? 0 : at + 3;
        while ((m = re.exec(part))) {
          const v = attr(m[2] || '', 'v'), c = col++;
          if (m[1] === 'm' || m[1] === 'e' || v === null) continue;
          row[c] = m[1] === 'x' ? sheet.fields[c]?.items[+v] : m[1] === 'n' ? +v : v;
        }
        return onRow(row);
      });
    };
    const read = rows;
    return { file: file.name, size: file.size, sheets, rows: (i, onRow) => (sheets[i].fields ? pivotRows(sheets[i], onRow) : read(i, onRow)), main: sheets.reduce((b, s, i) => (s.size > sheets[b].size ? i : b), 0) };
  }

  // ---------- CSV ----------
  async function openCsv(file) {
    const head = new Uint8Array(await file.slice(0, 200000).arrayBuffer());
    // кусок мог обрезать букву посередине, поэтому последние байты не проверяем
    let enc = 'utf-8';
    if (head[0] === 0xff && head[1] === 0xfe) enc = 'utf-16le';
    else try { new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true }); } catch { enc = 'windows-1251'; }
    const sample = new TextDecoder(enc).decode(head).split(/\r?\n/).slice(0, 20).join('\n');
    const sep = [';', '\t', ',', '|'].map(c => [c, sample.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = async (_, onRow) => {
      const reader = file.stream().getReader(), dec = new TextDecoder(enc);
      if (sep === '\t') {
        // скопировано из Excel: кавычки в названиях («"LUX" MCHJ») — обычные буквы, а не обёртка ячейки
        const unwrap = c => (/^"[^"]*(""[^"]*)*"$/.test(c) ? c.slice(1, -1).replace(/""/g, '"') : c);
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          buf += done ? dec.decode() : dec.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = done ? '' : lines.pop();
          for (const l of lines) if (l && onRow(l.split(sep).map(unwrap)) === false) { reader.cancel().catch(() => {}); return; }
          if (done) return;
        }
      }
      let row = [], cell = '', quoted = false, wasQuote = false;
      const endRow = () => { row.push(cell); const r = row; row = []; cell = ''; return onRow(r); };
      for (;;) {
        const { done, value } = await reader.read();
        const text = done ? dec.decode() : dec.decode(value, { stream: true });
        for (const c of text) {
          if (wasQuote) { wasQuote = false; if (c === '"') { cell += '"'; continue; } quoted = false; }
          if (quoted) { if (c === '"') wasQuote = true; else cell += c; }
          else if (c === '"' && cell === '') quoted = true;
          else if (c === sep) { row.push(cell); cell = ''; }
          else if (c === '\n') { if (endRow() === false) { reader.cancel().catch(() => {}); return; } }
          else if (c !== '\r') cell += c;
        }
        if (done) { if (cell || row.length) endRow(); return; }
      }
    };
    return { file: file.name, size: file.size, sheets: [{ name: file.name }], rows, main: 0 };
  }

  async function open(file) {
    if (/\.xls$/i.test(file.name)) throw new Error('Старый формат .xls. Откройте файл в Excel и сохраните как «Книга Excel (.xlsx)».');
    return /\.(csv|txt)$/i.test(file.name) ? openCsv(file) : openXlsx(file);
  }

  // ---------- Шапка таблицы ----------
  const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  function guess(headers, year) {
    const map = {}, months = [];
    const free = new Map();
    // сводная таблица Excel: месяцы подписаны просто числами 1…12
    const bare = headers.map(h => (/^(0?[1-9]|1[0-2])$/.test(h) ? +h : 0));
    const numbered = new Set(bare.filter(Boolean)).size >= 2 && headers.some(h => /[a-zа-я]/i.test(h));
    headers.forEach((h, col) => {
      if (!h) return;
      if (numbered && bare[col]) return months.push({ col, m: bare[col] - 1, key: 'amount' });
      const d = parseDate(h, true);
      if (!d) free.set(col, h.toLowerCase());
      // месяц отдельным столбцом; месяцы других лет не нужны
      else if (!d.y || d.y === year) months.push({ col, m: d.m, key: /кол-?во|колич|qty|quant|шт/.test(h.toLowerCase()) ? 'qty' : 'amount' });
    });
    for (const [id, re] of GUESS) {
      if (map[id] !== undefined) continue;
      for (const [col, h] of free) if (re.test(h)) { map[id] = col; free.delete(col); break; }
    }
    return { map, months };
  }
  async function preview(book, sheet, year = 2026) {
    const rows = [];
    await book.rows(sheet, r => { rows.push(Array.from(r, clean)); return rows.length < 40; });
    let best = null;
    rows.forEach((headers, i) => {
      const g = guess(headers, year), score = Object.keys(g.map).length + g.months.length;
      if (!best || score > best.score) best = { ...g, headers, i, score };
    });
    if (!best || !best.score) throw new Error('Не нашёл строку с названиями столбцов. Проверьте, что выбран нужный лист.');
    // над сводной таблицей написано, что в ней посчитано: «Сумма по полю SU»
    for (const r of rows.slice(0, best.i)) for (const c of r) {
      const m = /^(?:сумма по полю|количество по полю|sum of|count of)\s+(.+)$/i.exec(c);
      if (m && best.months.length >= 2 && !best.unit) {
        const key = /^(sum|сумма|amount|выручка)$/i.test(m[1]) ? 'amount' : 'qty';
        best.unit = { key, label: key === 'amount' ? 'Сумма, сум' : m[1] };
        best.months.forEach(x => { x.key = key; });
      }
    }
    return best;
  }

  // Сводная таблица, где регион и точки стоят в одном столбце. Бывает два вида:
  // «точка, под ней её регионы» и «регион, под ним его точки». Строка-итог не должна посчитаться дважды.
  function splitRegions(rows) {
    const known = rows.map(r => !!place(r.name));
    if (known.filter(Boolean).length < 2) return null;
    const outlets = rows.length - known.filter(Boolean).length;
    const followed = rows.filter((r, i) => !known[i] && known[i + 1]).length;
    const out = [];
    if (followed > outlets / 2) {
      // точка сверху: регионы под ней в сумме дают её итог
      for (let i = 0; i < rows.length;) {
        let sum = 0, j = i + 1;
        while (j < rows.length && (j === i + 1 || Math.abs(sum - rows[i].total) > 0.05)) {
          if (j > i + 1 && !known[j]) break;
          sum += rows[j].total;
          out.push({ ...rows[j], r: rows[i].r, region: rows[j].name });
          j++;
        }
        i = j;
      }
    } else {
      let region = '';
      rows.forEach((r, i) => { if (known[i]) region = r.name; else out.push({ ...r, region }); });
    }
    return out;
  }

  // Сводная, где в одном столбце друг под другом стоят точка, регион, ID и SKU в любом порядке.
  // Каждый уровень повторяет те же продажи, поэтому складываются только строки самого нижнего
  const isSku = name => /red ?bull|sugar ?free|water ?melon|apricot|peach edition/i.test(name) && /\d|free|melon|apricot|edition/i.test(name) && !/mchj|мчж|ооо|ooo/i.test(name)
    || /^0[.,](25|35|473) ?(л|l)\.?$/i.test(name);
  const kind = name => (/^\d{5,12}$/.test(name) ? 'code' : isSku(name) ? 'sku' : place(name) ? 'region' : 'name');
  function splitNested(rows) {
    const kinds = rows.map(r => kind(r.name));
    if (kinds.filter(k => k === 'sku' || k === 'code').length < 2) return splitRegions(rows);
    // порядок уровней виден по первым строкам: каждый следующий уровень стоит сразу под предыдущим
    const order = [];
    for (const k of kinds) { if (order.includes(k)) break; order.push(k); }
    if (!order.includes('name')) return null;
    const at = {}, out = []; let level = -1;
    rows.forEach((r, i) => {
      // под строкой не самого нижнего уровня всегда идёт следующий уровень, даже если точка названа как город
      level = level + 1 < order.length ? level + 1 : Math.max(0, order.indexOf(kinds[i]));
      at[order[level]] = r;
      if (level === order.length - 1) out.push({ ...r, r: at.name.r, region: at.region?.name, sku: at.sku?.name, code: at.code?.name });
    });
    return out;
  }

  // ---------- Подсчёт ----------
  async function aggregate(books, { sheet, pre, map, year = 2026, onProgress }) {
    const wide = pre.months.length >= 2;
    if (map.name === undefined) throw new Error('Выберите столбец с названием точки.');
    if (!wide && map.date === undefined) throw new Error('Выберите столбец с датой или месяцем.');
    if (!wide && map.amount === undefined && map.qty === undefined) throw new Error('Выберите столбец с суммой или количеством.');
    const has = k => (wide ? pre.months.some(m => m.key === k) : map[k] !== undefined);
    const skuKey = has('qty') ? 'qty' : 'amount';
    const out = new Map(), channels = new Map(), notes = [];
    let mismatch = false, grand = null; // «Общий итог» из файла, чтобы сверить
    let read = 0, noDate = 0, otherYear = 0, noName = 0;

    const nameOf = Object.fromEntries(Object.entries(map).map(([f, c]) => [f, pre.headers[c]]));
    const same = books.find((x, i) => books.findIndex(y => y.file === x.file && y.size === x.size) !== i);
    if (same) throw new Error(`Файл «${same.file}» выбран дважды, продажи посчитались бы два раза. Выберите его один раз.`);
    const filled = Array(12).fill(null); // какой файл дал продажи за месяц
    for (let b = 0; b < books.length; b++) {
      const book = books[b];
      const list = sheet === '*' ? book.sheets.map((_, i) => i) : [b === 0 ? sheet : book.main];
      for (const s of list) {
        const where = `«${book.file}»${book.sheets.length > 1 ? `, лист «${book.sheets[s].name}»` : ''}`;
        let cur = pre, cols = map;
        if (b !== 0 || s !== (sheet === '*' ? book.main : sheet)) {
          // другой файл или лист: ищем те же столбцы по названиям
          try { cur = await preview(book, s, year); } catch { notes.push(`${where}: нет таблицы, пропущено`); continue; }
          cols = {}; let missing = null;
          for (const [f, h] of Object.entries(nameOf)) { cols[f] = cur.headers.indexOf(h); if (cols[f] < 0) missing = h; }
          if (missing || (wide && cur.months.length < 1)) {
            if (sheet === '*') { notes.push(`${where}: другие столбцы, пропущено`); continue; }
            throw new Error(`В файле ${where} нет столбца «${missing || 'месяцы'}».`);
          }
        }
        let i = -1;
        const add = (r, vals, where, { sku, code: ownCode } = {}) => { // where: [регион, район] или null
          const [region, district] = where || ['', ''];
          const get = f => (cols[f] === undefined ? '' : clean(r[cols[f]]));
          const name = get('name'), code = ownCode ?? get('code');
          if (!vals.some(v => v[2])) return;
          if (!name && !code) { noName++; return; }
          const channel = get('channel');
          channels.set(channel, (channels.get(channel) || 0) + 1);
          const legal = get('legal'), address = /^(другие|other)$/i.test(get('address')) ? '' : get('address');
          const id = (code || (name + '|' + (legal || address)).toLowerCase());
          const key = [channel, id, region, district].join('\u0000');
          let o = out.get(key);
          if (!o) out.set(key, o = { id, code, region, district, names: new Set(), legals: new Set(), address, pair: ['pairId', 'pairName', 'pairHow', 'pairHint'].map(get), amount: Array(12).fill(0), qty: Array(12).fill(0), sku: {}, channel });
          if (name) o.names.add(name);
          if (legal) o.legals.add(legal);
          if (address) o.address = address;
          for (const [k, m, v] of vals) o[k][m] += v;
          if (cols.sku !== undefined || sku) {
            const s = o.sku[skuOf(sku ?? r[cols.sku]) || 'SKU не указан'] ||= Array(12).fill(0);
            for (const [k, m, v] of vals) if (k === skuKey) s[m] += v;
          }
        };
        const flat = []; // строки таблицы «точки × месяцы» с отдельными столбцами региона или SKU
        const pivot = []; // строки сводной таблицы без отдельного столбца региона
        await book.rows(s, r => {
          if (++i <= cur.i) return;
          if (++read % 20000 === 0) onProgress?.(read);
          if (!r.length) return;
          const first = clean(r.find(x => x !== undefined)), name = cols.name === undefined ? '' : clean(r[cols.name]);
          const total = TOTAL.test(first) || TOTAL.test(name) || (cols.code !== undefined && TOTAL.test(clean(r[cols.code])));
          const subtotal = Object.values(cols).some(c => /\s(итог|total)$/i.test(clean(r[c])));
          if (wide) {
            const vals = cur.months.map(m => [m.key, m.m, parseNum(r[m.col])]);
            const sum = vals.reduce((x, v) => x + v[2], 0);
            if (total) { grand = (grand || 0) + sum; return; }
            if (subtotal) return; // «Самаркандская область Итог»
            vals.forEach(v => { if (v[2] && !filled[v[1]]?.includes(b)) (filled[v[1]] ||= []).push(b); });
            if (cols.region === undefined && cols.sku === undefined) return void pivot.push({ r, vals, name, total: sum });
            flat.push({ r, vals });
            return;
          }
          if (total) return;
          const d = parseDate(r[cols.date]);
          const y = cols.year !== undefined ? parseNum(r[cols.year]) : d?.y;
          const av = cols.amount === undefined ? 0 : parseNum(r[cols.amount]), qv = cols.qty === undefined ? 0 : parseNum(r[cols.qty]);
          if (!av && !qv) return;
          if (!d) { noDate++; return; }
          if (y && y !== year) { otherYear++; return; }
          add(r, [['amount', d.m, av], ['qty', d.m, qv]], cols.region === undefined ? null : placeOr(r[cols.region]));
        });
        const nested = splitNested(pivot);
        // регионов в столбце точки нет, зато есть отдельный столбец ID: это обычная таблица или сводная с полями в разных столбцах
        if (!nested && cols.code !== undefined) flat.push(...pivot);
        else for (const x of nested || pivot) add(x.r, x.vals, x.region === undefined ? null : placeOr(x.region), x);
        // Сводная с полями в разных столбцах: повторяющиеся подписи пустые, а в виде «структуры» над строками
        // группы стоит ещё и её итог. Тогда в строке с первой подписью последняя всегда пустая
        const labels = ['name', 'code', 'region', 'sku'].map(f => cols[f]).filter(c => c !== undefined).sort((a, b) => a - b);
        const first = labels[0], deepest = labels[labels.length - 1], has1 = (r, c) => c !== undefined && !!clean(r[c]);
        const outline = labels.length > 1 && flat.some(x => has1(x.r, deepest)) && flat.every(x => !has1(x.r, first) || !has1(x.r, deepest));
        const info = ['name', 'legal', 'address', 'channel'].map(f => cols[f]).filter(c => c !== undefined);
        const last = {};
        for (const { r, vals } of flat) {
          const leaf = !outline || has1(r, deepest);
          if (!has1(r, cols.name) && deepest !== cols.name) {
            // строка продолжает точку из строки выше; свой ID, если он есть, остаётся
            for (const c of info) if (!has1(r, c)) r[c] = last[c];
            if (cols.code !== undefined && cols.code !== deepest && !has1(r, cols.code)) r[cols.code] = last[cols.code];
          } else if (outline && cols.code !== undefined && cols.code !== deepest && !has1(r, cols.code)) r[cols.code] = last[cols.code];
          for (const c of [cols.region, cols.sku]) if (c !== undefined && c !== deepest && !has1(r, c)) r[c] = last[c];
          for (const c of [...info, ...labels]) if (has1(r, c)) last[c] = r[c];
          if (leaf) add(r, vals, cols.region === undefined ? null : placeOr(clean(r[cols.region]) || last[cols.region]));
        }
      }
    }
    const twice = filled.findIndex(x => x?.length > 1);
    if (twice >= 0) throw new Error(`В выбранных файлах повторяется один и тот же месяц (${twice + 1}): ${filled[twice].map(x => `«${books[x].file}»`).join(' и ')}. Продажи сложились бы вместе. Загружайте файлы за разные годы по одному.`);
    onProgress?.(read);
    if (!out.size && otherYear) throw new Error(`В этом файле продажи за другой год, а здесь загружается ${year}. Выберите другой файл.`);
    if (!out.size) throw new Error(`Не нашёл продаж за ${year} год. Проверьте выбранные столбцы.`);
    const n = x => x.toLocaleString('ru-RU');
    if (map.channel === undefined && !wide) notes.push('Столбец канала не выбран: в загрузку попадут все точки из файла, не только Хорека.');
    if (grand !== null) {
      let got = 0;
      for (const o of out.values()) for (const k of ['amount', 'qty']) for (const v of o[k]) got += v;
      mismatch = Math.abs(got - grand) > 1;
      if (mismatch) notes.push(`Не сходится: «Общий итог» в файле ${n(Math.round(grand))}, а посчитано ${n(Math.round(got))}. Не загружайте и проверьте файл.`);
    }
    if (![...out.values()].some(o => o.region)) notes.push('Региона в файле нет: разбивки по регионам не будет.');
    if (![...out.values()].some(o => Object.keys(o.sku).length)) notes.push('Столбца SKU в файле нет: продаж по SKU не будет.');
    if (![...out.values()].some(o => o.code)) notes.push('Столбца ID в файле нет: ID точек не будет, точки различаются по названию.');
    if (year === 2025 && ![...out.values()].some(o => o.pair[0] || o.pair[1])) notes.push('В файле нет найденных пар старых и новых ID: если они не загружались раньше, точки двух лет соединятся только по ID и одинаковому названию.');
    if (otherYear) notes.push(`Строк за другие годы (не вошли): ${n(otherYear)}`);
    if (noDate) notes.push(`Строк без понятной даты (не вошли): ${n(noDate)}`);
    if (noName) notes.push(`Строк без названия точки (не вошли): ${n(noName)}`);
    return { out, notes, mismatch, hasChannel: map.channel !== undefined,
      metrics: { amount: has('amount') ? 'Сумма, сум' : null, qty: has('qty') ? (wide ? pre.unit?.key === 'qty' && pre.unit.label : /^su$/i.test(nameOf.qty) && 'SU') || 'Кол-во, шт' : null },
      channels: [...channels].map(([name, count]) => ({ name, count, horeca: HORECA.test(name) })).sort((a, b) => b.count - a.count) };
  }

  // У одной точки в выгрузке бывает несколько названий (юр. лицо и «вывеска (юр. лицо)»).
  // Показываем самое полное, остальные оставляем рядом, чтобы поиск находил точку по любому из них
  function titles(names, legals) {
    const seen = new Set(), list = [];
    const long = (a, b) => b.length - a.length;
    for (const n of [...[...names].sort(long), ...[...legals].sort(long)]) {
      const k = n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (!seen.has(k)) { seen.add(k); list.push(n); }
    }
    return { name: list[0] || '', legal: list.slice(1, 4).join(' / ') };
  }

  // Строки для сервера: [id, название, юр. лицо и другие названия, адрес, суммы[12], количества[12], регион, район, № точки,
  // и для 2025 года: ID, названия точки в 2026 году, способ и возможная пара, продажи по SKU].
  // Если точка есть в нескольких регионах, у неё несколько строк с одним № точки
  function collect(agg, picked) {
    const addSku = (to, from) => { for (const [k, v] of Object.entries(from)) { const t = to[k] ||= Array(12).fill(0); v.forEach((x, m) => { t[m] += x; }); } };
    const outlets = new Map(), parts = new Map(), r2 = x => Math.round(x * 100) / 100;
    for (const o of agg.out.values()) {
      if (picked && !picked.has(o.channel)) continue;
      let t = outlets.get(o.id);
      if (!t) outlets.set(o.id, t = { no: outlets.size, code: o.code, names: new Set(), legals: new Set(), address: '', pair: o.pair });
      for (const n of o.names) t.names.add(n);
      for (const n of o.legals) t.legals.add(n);
      t.address ||= o.address;
      const key = [o.id, o.region, o.district].join('\u0000'), p = parts.get(key);
      if (!p) { const sku = {}; addSku(sku, o.sku); parts.set(key, { t, region: o.region, district: o.district, amount: [...o.amount], qty: [...o.qty], sku }); continue; }
      addSku(p.sku, o.sku);
      for (let m = 0; m < 12; m++) { p.amount[m] += o.amount[m]; p.qty[m] += o.qty[m]; }
    }
    for (const t of outlets.values()) Object.assign(t, titles(t.names, t.legals));
    return [...parts.values()].map(({ t, region, district, amount, qty, sku }) => [t.code, t.name || t.code, t.legal, t.address,
      agg.metrics.amount ? amount.map(r2) : null, agg.metrics.qty ? qty.map(r2) : null, region, district, t.no, ...t.pair,
      Object.fromEntries(Object.entries(sku).map(([k, v]) => [k, v.map(r2)]))]);
  }
  const outletCount = rows => new Set(rows.map(r => r[8])).size;

  return { FIELDS, open, preview, aggregate, collect, outletCount, parseDate, parseNum };
})();
