// Сервер мини-аппа: отдаёт страницы и пересылает отчёты в группу Telegram.
// Без внешних зависимостей, нужен Node.js 18+.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ExcelJS = require('exceljs');

loadEnv(path.join(__dirname, '.env'));

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim().replace(/^['"]|['"]$/g, '');
const GROUP_CHAT_ID = (process.env.GROUP_CHAT_ID || '').trim();
const PORT = Number(process.env.PORT || 3000);
const API_BASE = process.env.TELEGRAM_API_BASE || 'https://api.telegram.org';
const ALLOWED = (process.env.ALLOWED_USER_IDS || '')
  .split(',').map(s => s.trim()).filter(Boolean);
const MAX_BODY = 45 * 1024 * 1024; // у Telegram лимит 50 МБ на файл
const INIT_DATA_TTL = 24 * 60 * 60; // секунд

if (!BOT_TOKEN || !GROUP_CHAT_ID) {
  console.warn('⚠️  Заполните BOT_TOKEN и GROUP_CHAT_ID в файле .env');
}

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/api/submit') return await handleSubmit(req, res);
    if (req.method === 'GET' && url.pathname === '/api/health') return await handleHealth(res);
    if (req.method === 'GET') return serveStatic(url.pathname, res);
    send(res, 405, { ok: false, error: 'Метод не поддерживается' });
  } catch (e) {
    console.error(e);
    send(res, 500, { ok: false, error: 'Ошибка сервера' });
  }
});

server.listen(PORT, () => console.log(`Мини-апп запущен на порту ${PORT}`));

function serveStatic(pathname, res) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handleSubmit(req, res) {
  const len = Number(req.headers['content-length'] || 0);
  if (len > MAX_BODY) return send(res, 413, { ok: false, error: 'Файлы слишком большие' });

  // Node 18+ умеет разбирать multipart через стандартный Request
  const body = await readBody(req, MAX_BODY);
  const form = await new Request('http://local/', {
    method: 'POST', headers: { 'content-type': req.headers['content-type'] || '' }, body,
  }).formData();

  const check = verifyInitData(String(form.get('initData') || ''));
  if (check.error) {
    console.warn('initData отклонён:', check.error);
    return send(res, 401, { ok: false, error: check.error });
  }
  const user = check.user;
  if (ALLOWED.length && !ALLOWED.includes(String(user.id))) {
    return send(res, 403, { ok: false, error: 'У вас нет доступа. Обратитесь к руководителю.' });
  }

  let report;
  try { report = JSON.parse(String(form.get('report') || '{}')); } catch { report = {}; }
  const files = form.getAll('files').filter(f => typeof f === 'object' && f.size > 0);
  const labels = form.getAll('fileLabels').map(String);

  const reportId = Date.now().toString(36).toUpperCase();
  const text = buildMessage(report, user, reportId);
  await tg('sendMessage', { chat_id: GROUP_CHAT_ID, text, parse_mode: 'HTML' });

  // Анкета Visibility: заполняем Excel-шаблон и отправляем файлом
  if (report.doc === 'visibility') {
    const buf = await fillVisibilityTemplate(report.fields || {});
    const name = safeName(report.fields?.['Название точки'] || 'zapros') + '.xlsx';
    files.unshift(new File([buf], name, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }));
    labels.unshift('Запрос на POS оборудование');
  }

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const caption = `📎 ${esc(labels[i] || 'Файл')} · отчёт #${reportId}`;
    const isPhoto = /^image\/(jpeg|png|webp)$/.test(f.type) && f.size < 10 * 1024 * 1024;
    const fd = new FormData();
    fd.append('chat_id', GROUP_CHAT_ID);
    fd.append('caption', caption);
    fd.append('parse_mode', 'HTML');
    fd.append(isPhoto ? 'photo' : 'document', f, f.name || 'file');
    await tg(isPhoto ? 'sendPhoto' : 'sendDocument', fd);
  }

  send(res, 200, { ok: true, reportId });
}

// Ячейки шаблона templates/visibility.xlsx
const VISIBILITY_CELLS = {
  'Ф.И.О.': 'C5',
  'Название точки': 'D6',
  'Юридическое название': 'D7',
  'Модель холодильника': 'C8',
  'Условия размещения': 'C9',
  'Район': 'C10',
  'Торговый агент или страйкер': 'C11',
};

async function fillVisibilityTemplate(fields) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(path.join(__dirname, 'templates', 'visibility.xlsx'));
  const ws = wb.worksheets[0];
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: process.env.TZ || 'Asia/Tashkent' }));
  const d = ws.getCell('B4');
  d.value = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  d.numFmt = 'dd.mm.yyyy';
  for (const [key, cell] of Object.entries(VISIBILITY_CELLS)) {
    if (fields[key]) ws.getCell(cell).value = String(fields[key]).slice(0, 300);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function safeName(s) {
  return String(s).trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '').slice(0, 60) || 'file';
}

function buildMessage(r, user, id) {
  const who = [user.first_name, user.last_name].filter(Boolean).join(' ');
  const uname = user.username ? ` (@${user.username})` : '';
  const lines = [
    `<b>${esc(r.title || 'Отчёт')}</b>  #${id}`,
    `👤 ${esc(who)}${esc(uname)}`,
    `🕒 ${new Date().toLocaleString('ru-RU', { timeZone: process.env.TZ || 'Asia/Tashkent' })}`,
    '',
  ];
  for (const [k, v] of Object.entries(r.fields || {})) {
    if (v !== '' && v != null) lines.push(`<b>${esc(k)}:</b> ${esc(v)}`);
  }
  return lines.join('\n').slice(0, 4000);
}

// Проверка подписи Telegram: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
function verifyInitData(initData) {
  if (!BOT_TOKEN) return { error: 'На сервере не указан BOT_TOKEN' };
  if (!initData) return { error: 'Откройте приложение через кнопку бота в Telegram' };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { error: 'Откройте приложение через кнопку бота в Telegram' };
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (calc.length !== hash.length ||
      !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) {
    return { error: 'Приложение открыто через другого бота. BOT_TOKEN на сервере должен быть от того бота, в котором открыто приложение.' };
  }
  const authDate = Number(params.get('auth_date') || 0);
  if (Date.now() / 1000 - authDate > INIT_DATA_TTL) {
    return { error: 'Сессия устарела. Закройте и снова откройте приложение.' };
  }
  try { return { user: JSON.parse(params.get('user') || 'null') || {} }; }
  catch { return { error: 'Не удалось прочитать данные пользователя' }; }
}

// Проверка настроек: открыть https://ваш-адрес/api/health
async function handleHealth(res) {
  const out = { botToken: !!BOT_TOKEN, groupChatId: GROUP_CHAT_ID || null };
  try { const me = await tg('getMe', {}); out.bot = '@' + me.username; }
  catch (e) { out.botError = e.message; }
  if (GROUP_CHAT_ID) {
    try { const c = await tg('getChat', { chat_id: GROUP_CHAT_ID }); out.group = c.title; }
    catch (e) { out.groupError = e.message; }
  }
  send(res, 200, out);
}

async function tg(method, payload) {
  const opts = payload instanceof FormData
    ? { method: 'POST', body: payload }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  const r = await fetch(`${API_BASE}/bot${BOT_TOKEN}/${method}`, opts);
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, code, data) {
  const isObj = typeof data === 'object';
  res.writeHead(code, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8' });
  res.end(isObj ? JSON.stringify(data) : data);
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
