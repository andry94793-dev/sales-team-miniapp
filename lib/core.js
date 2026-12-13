// Общая логика API: работает и в server.js (обычный сервер), и в функции Netlify.
const crypto = require('crypto');
const { fillXlsx } = require('./xlsx');
const VISIBILITY_TEMPLATE_B64 = require('./template');

const env = k => (process.env[k] || '').trim().replace(/^['"]|['"]$/g, '');
// Токен чистим от пробелов, кавычек, переносов и лишнего «bot» / целой ссылки api.telegram.org
const TOKEN_RE = /\d{5,}:[A-Za-z0-9_-]{30,}/;
const rawToken = () => process.env.BOT_TOKEN || '';
const BOT_TOKEN = () => {
  const m = rawToken().replace(/\s+/g, '').match(TOKEN_RE);
  return m ? m[0] : env('BOT_TOKEN');
};
const GROUP_CHAT_ID = () => env('GROUP_CHAT_ID');
const API_BASE = () => env('TELEGRAM_API_BASE') || 'https://api.telegram.org';
const ALLOWED = () => env('ALLOWED_USER_IDS').split(',').map(s => s.trim()).filter(Boolean);
const INIT_DATA_TTL = 24 * 60 * 60; // секунд

async function handleApi(request) {
  const url = new URL(request.url);
  try {
    if (request.method === 'POST' && url.pathname === '/api/submit') return await handleSubmit(request);
    if (request.method === 'GET' && url.pathname === '/api/health') return await handleHealth();
    return json(404, { ok: false, error: 'Not found' });
  } catch (e) {
    console.error(e);
    return json(500, { ok: false, error: 'Ошибка сервера: ' + e.message });
  }
}

async function handleSubmit(request) {
  const form = await request.formData();

  const check = verifyInitData(String(form.get('initData') || ''));
  if (check.error) {
    console.warn('initData отклонён:', check.error);
    return json(401, { ok: false, error: check.error });
  }
  const user = check.user;
  const allowed = ALLOWED();
  if (allowed.length && !allowed.includes(String(user.id))) {
    return json(403, { ok: false, error: 'У вас нет доступа. Обратитесь к руководителю.' });
  }

  let report;
  try { report = JSON.parse(String(form.get('report') || '{}')); } catch { report = {}; }
  const files = form.getAll('files').filter(f => typeof f === 'object' && f.size > 0);
  const labels = form.getAll('fileLabels').map(String);

  const reportId = Date.now().toString(36).toUpperCase();
  await tg('sendMessage', { chat_id: GROUP_CHAT_ID(), text: buildMessage(report, user, reportId), parse_mode: 'HTML' });

  // Точка на карте (Go to Point)
  const loc = report.location;
  if (loc && Number.isFinite(+loc.lat) && Number.isFinite(+loc.lon)) {
    await tg('sendLocation', { chat_id: GROUP_CHAT_ID(), latitude: +loc.lat, longitude: +loc.lon });
  }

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
    const isPhoto = /^image\/(jpeg|png|webp)$/.test(f.type) && f.size < 10 * 1024 * 1024;
    const fd = new FormData();
    fd.append('chat_id', GROUP_CHAT_ID());
    fd.append('caption', `📎 ${esc(labels[i] || 'Файл')} · отчёт #${reportId}`);
    fd.append('parse_mode', 'HTML');
    fd.append(isPhoto ? 'photo' : 'document', f, f.name || 'file');
    await tg(isPhoto ? 'sendPhoto' : 'sendDocument', fd);
  }

  return json(200, { ok: true, reportId });
}

// Проверка настроек: открыть https://ваш-адрес/api/health
async function handleHealth() {
  const raw = rawToken(), t = BOT_TOKEN();
  const out = {
    botToken: !!t,
    tokenCheck: {
      length: t.length,
      looksValid: TOKEN_RE.test(t) && TOKEN_RE.exec(t)[0] === t,
      botIdStart: t.split(':')[0].slice(0, 4),
      ends: t.slice(-4),
      hadSpacesOrQuotes: /[\s'"]/.test(raw),
    },
    groupChatId: GROUP_CHAT_ID() || null,
  };
  try { const me = await tg('getMe', {}); out.bot = '@' + me.username; }
  catch (e) { out.botError = e.message; }
  if (GROUP_CHAT_ID()) {
    try { const c = await tg('getChat', { chat_id: GROUP_CHAT_ID() }); out.group = c.title; }
    catch (e) { out.groupError = e.message; }
  }
  return json(200, out);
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
  const now = tashkentNow();
  const cells = { B4: now };
  for (const [key, cell] of Object.entries(VISIBILITY_CELLS)) cells[cell] = String(fields[key] || '').slice(0, 300);
  return fillXlsx(Buffer.from(VISIBILITY_TEMPLATE_B64, 'base64'), cells);
}

// Время Ташкента (UTC+5, без перехода на летнее время). Считаем вручную,
// потому что на серверах Netlify настройки часовых поясов бывают нестандартными.
function tashkentNow() { return new Date(Date.now() + 5 * 3600 * 1000); }
function formatTashkent(d) {
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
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
    `🕒 ${formatTashkent(tashkentNow())}`,
    '',
  ];
  for (const [k, v] of Object.entries(r.fields || {})) {
    if (v !== '' && v != null) lines.push(`<b>${esc(k)}:</b> ${esc(v)}`);
  }
  return lines.join('\n').slice(0, 4000);
}

// Проверка подписи Telegram: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
function verifyInitData(initData) {
  if (!BOT_TOKEN()) return { error: 'На сервере не указан BOT_TOKEN' };
  if (!initData) return { error: 'Откройте приложение через кнопку бота в Telegram' };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { error: 'Откройте приложение через кнопку бота в Telegram' };
  params.delete('hash');
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN()).digest();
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

async function tg(method, payload) {
  const opts = payload instanceof FormData
    ? { method: 'POST', body: payload }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  const r = await fetch(`${API_BASE()}/bot${BOT_TOKEN()}/${method}`, opts);
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

module.exports = { handleApi };
