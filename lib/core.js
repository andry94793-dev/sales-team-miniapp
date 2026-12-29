// Общая логика API: работает и в server.js (обычный сервер), и в функции Netlify.
const crypto = require('crypto');
const { fillXlsx } = require('./xlsx');
const VISIBILITY_TEMPLATE_B64 = require('./template');
const REMOVAL_TEMPLATE_B64 = require('./template-removal');
const REPAIR_TEMPLATE_B64 = require('./template-repair');
const outlets = require('./outlets');
const events = require('./events');
const stats = require('./stats');
const sales = require('./sales');
const salesCompare = require('./sales-compare');
const sampling = require('./sampling');
const h5 = require('./h5');

const env = k => (process.env[k] || '').trim().replace(/^['"]|['"]$/g, '');
// Токен чистим от пробелов, кавычек, переносов и лишнего «bot» / целой ссылки api.telegram.org
const TOKEN_RE = /\d{5,}:[A-Za-z0-9_-]{30,}/;
const rawToken = () => process.env.BOT_TOKEN || '';
const BOT_TOKEN = () => {
  const m = rawToken().replace(/\s+/g, '').match(TOKEN_RE);
  return m ? m[0] : env('BOT_TOKEN');
};
const migrated = id => (id && MIGRATED[String(id)]) || id;
const GROUP_CHAT_ID = () => migrated(env('GROUP_CHAT_ID'));
// Отдельная группа для VIP PROGRAMM (Go to Point и проверки точек). Не задана → основная группа.
const VIP_CHAT_ID = () => migrated(env('VIP_CHAT_ID')) || GROUP_CHAT_ID();
// Отдельная группа для броней оборудования Event. Не задана → основная группа.
const EVENT_CHAT_ID = () => migrated(env('EVENT_CHAT_ID')) || GROUP_CHAT_ID();
// Отдельная группа для заявок на ремонт холодильников. Не задана → основная группа.
const REPAIR_CHAT_ID = () => migrated(env('REPAIR_CHAT_ID')) || GROUP_CHAT_ID();
const API_BASE = () => env('TELEGRAM_API_BASE') || 'https://api.telegram.org';
const ALLOWED = () => env('ALLOWED_USER_IDS').split(',').map(s => s.trim()).filter(Boolean);
// Владельцы бота: только они видят статистику (/stats). Telegram ID через запятую.
const OWNERS = () => env('OWNER_IDS').split(',').map(s => s.trim()).filter(Boolean);
const isOwner = id => OWNERS().includes(String(id));
const INIT_DATA_TTL = 24 * 60 * 60; // секунд

async function handleApi(request) {
  const url = new URL(request.url);
  try {
    if (request.method === 'POST' && url.pathname === '/api/submit') return await handleSubmit(request);
    if (request.method === 'GET' && url.pathname === '/api/health') return await handleHealth(request);
    if (request.method === 'POST' && url.pathname === '/api/my-outlets') return await handleMyOutlets(request);
    if (request.method === 'POST' && url.pathname === '/api/check') return await handleCheck(request);
    if (request.method === 'POST' && url.pathname === '/api/remove-outlet') return await handleRemoveOutlet(request);
    if (request.method === 'POST' && url.pathname === '/api/event-get') return await handleEventGet(request);
    if (request.method === 'POST' && url.pathname === '/api/event-update') return await handleEventUpdate(request);
    if (request.method === 'POST' && url.pathname === '/api/event-cancel') return await handleEventCancel(request);
    if (request.method === 'POST' && url.pathname === '/api/event-overview') return await handleEventOverview(request);
    if (request.method === 'POST' && url.pathname === '/api/event-availability') return await handleEventAvailability(request);
    if (request.method === 'POST' && url.pathname === '/api/telegram') return await handleTelegramUpdate(request);
    if (request.method === 'POST' && url.pathname === '/api/sales') return await handleSales(request, sales.query);
    if (request.method === 'POST' && url.pathname === '/api/sales-compare') return await handleSales(request, salesCompare.query);
    if (request.method === 'POST' && url.pathname === '/api/sales-upload') return await handleSales(request, sales.upload);
    if (request.method === 'POST' && url.pathname === '/api/sampling') return await handleSales(request, sampling.handle);
    if (request.method === 'POST' && url.pathname === '/api/h5') return await handleSales(request, h5.handle);
    if (request.method === 'POST' && url.pathname === '/api/unlock') return await handleUnlock(request);
    if (request.method === 'POST' && url.pathname === '/api/track') return await handleTrack(request);
    return json(404, { ok: false, error: 'Not found' });
  } catch (e) {
    console.error(e);
    return json(500, { ok: false, error: 'Ошибка сервера: ' + e.message });
  }
}

// Проверка пользователя Telegram: возвращает { user } или { response } с ошибкой
function authorize(initData) {
  const check = verifyInitData(String(initData || ''));
  if (check.error) {
    console.warn('initData отклонён:', check.error);
    return { response: json(401, { ok: false, error: check.error }) };
  }
  const allowed = ALLOWED();
  if (allowed.length && !allowed.includes(String(check.user.id))) {
    return { response: json(403, { ok: false, error: 'У вас нет доступа. Обратитесь к руководителю.' }) };
  }
  return { user: check.user };
}

async function handleSubmit(request) {
  const form = await request.formData();
  const auth = authorize(form.get('initData'));
  if (auth.response) return auth.response;
  const user = auth.user;

  let report;
  try { report = JSON.parse(String(form.get('report') || '{}')); } catch { report = {}; }
  if (/MUSKETEER/i.test(report.title || '') && !tokenOk(user.id, String(form.get('sectionToken') || ''))) {
    return json(403, { ok: false, error: 'Нужен пароль раздела Musketeer team' });
  }
  const files = form.getAll('files').filter(f => typeof f === 'object' && f.size > 0);
  const labels = form.getAll('fileLabels').map(String);

  const reportId = Date.now().toString(36).toUpperCase();

  // Event: бронь оборудования с проверкой занятости по датам
  let bookingKey = null;
  if (report.eventBooking) {
    const eb = report.eventBooking;
    const res = await events.book(eb, user, report.fields?.['Название мероприятия'], report.fields?.['Отдел']);
    if (res.error) return json(409, { ok: false, error: res.error });
    const b = res.booking; bookingKey = b.key;
    const { 'Отдел': dept, ...rest } = report.fields || {};
    report.fields = {
      ...(dept ? { 'Отдел': dept } : {}),
      'Монтаж': events.ruDT(b.start),
      'Демонтаж': events.ruDT(b.end),
      'Оборудование': '\n' + b.items.map(i => `${i.name} × ${i.qty.toLocaleString('ru-RU')}`).join('\n'),
      ...rest,
    };
  }

  // Go to Point: запоминаем точку для проверок раз в 2 недели
  if (report.goToPoint) {
    const o = await outlets.saveFromGoToPoint(report, user, new URL(request.url).origin);
    report.fields = { ...report.fields, 'Следующая проверка': outlets.ru(o.nextCheck) };
  }

  // Go to Point → группа VIP; брони Event → группа Event; Visibility и остальное → основная группа
  const chatId = report.goToPoint ? VIP_CHAT_ID() : report.eventBooking ? EVENT_CHAT_ID() : report.repair ? REPAIR_CHAT_ID() : GROUP_CHAT_ID();
  // Точка на карте: кнопка «Открыть в Яндекс Картах» под сообщением.
  // Метку Telegram (sendLocation) не шлём: телефон открывает её в Google Картах.
  const loc = report.location;
  const hasLoc = loc && Number.isFinite(+loc.lat) && Number.isFinite(+loc.lon);
  try {
    const kb = [];
    if (hasLoc) kb.push([{ text: '📍 Открыть в Яндекс Картах', url: `https://yandex.uz/maps/?pt=${+loc.lon},${+loc.lat}&z=17&l=map` }]);
    if (bookingKey) kb.push([{ text: '✅ Принято в работу', callback_data: 'acc:' + bookingKey }]);
    await tg('sendMessage', { chat_id: chatId, text: buildMessage(report, user, reportId), parse_mode: 'HTML',
      ...(kb.length ? { reply_markup: { inline_keyboard: kb } } : {}) });
  } catch (e) {
    // Заявка не дошла до группы — не держим оборудование занятым
    if (bookingKey) await events.cancel(bookingKey, user, true).catch(() => {});
    throw e;
  }

  // Анкета Visibility: заполняем Excel-шаблон и отправляем файлом
  // Снятие холодильника: тот же бланк, но «Запрос на СНЯТИЕ POS оборудования»
  if (report.doc === 'visibility' || report.doc === 'removal') {
    const removal = report.doc === 'removal';
    const buf = await fillVisibilityTemplate(report.fields || {}, removal ? REMOVAL_TEMPLATE_B64 : VISIBILITY_TEMPLATE_B64);
    const name = (removal ? 'snyatie_' : '') + safeName(report.fields?.['Название точки'] || 'zapros') + '.xlsx';
    files.unshift(new File([buf], name, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }));
    labels.unshift(removal ? 'Запрос на снятие POS оборудования' : 'Запрос на POS оборудование');
  }

  // Ремонт холодильника: бланк «Заявка на ремонт» (строка 5 таблицы)
  if (report.repair) {
    const cells = { A5: reportId };
    for (const [key, cell] of Object.entries(REPAIR_CELLS)) cells[cell] = String(report.fields?.[key] || '').slice(0, 500);
    const buf = fillXlsx(Buffer.from(REPAIR_TEMPLATE_B64, 'base64'), cells);
    files.unshift(new File([buf], 'remont_' + safeName(report.fields?.['Название точки'] || 'zayavka') + '.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }));
    labels.unshift('Заявка на ремонт оборудования');
  }

  for (let i = 0; i < files.length; i++) await sendFile(files[i], labels[i], reportId, chatId);

  await stats.trackReport(user, report.title).catch(e => console.warn('stats:', e.message));
  return json(200, { ok: true, reportId });
}

// Учёт посещений: открытие приложения и просмотренные разделы
async function handleTrack(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  await stats.track(auth.user, { open: !!body.open, screens: body.screens });
  return json(200, { ok: true });
}

// /stats в личке с ботом: отчёт о посещениях, только для владельцев
async function sendStats(chatId, period, editMessageId) {
  const r = await stats.report(period);
  const payload = { chat_id: chatId, text: r.text, parse_mode: 'HTML', reply_markup: stats.keyboard(r) };
  if (editMessageId) return tg('editMessageText', { ...payload, message_id: editMessageId }).catch(e => {
    if (!/not modified/i.test(e.message)) throw e;
  });
  return tg('sendMessage', payload);
}

// Еженедельная сводка владельцам: по понедельникам за прошлую неделю (из netlify/functions/remind.mjs)
async function runDigest() {
  const now = stats.today();
  if (new Date(now).getUTCDay() !== 1 || !OWNERS().length) return { sent: 0 };
  const period = { from: stats.addDays(now, -7), to: stats.addDays(now, -1) };
  let sent = 0;
  for (const id of OWNERS()) {
    try { await sendStats(id, period); sent++; } catch (e) { console.warn('Сводка не доставлена', id, e.message); }
  }
  return { sent };
}

async function sendFile(f, label, reportId, chatId = GROUP_CHAT_ID()) {
  const isPhoto = /^image\/(jpeg|png|webp)$/.test(f.type) && f.size < 10 * 1024 * 1024;
  const fd = new FormData();
  fd.append('chat_id', chatId);
  fd.append('caption', `📎 ${esc(label || 'Файл')} · отчёт #${reportId}`);
  fd.append('parse_mode', 'HTML');
  fd.append(isPhoto ? 'photo' : 'document', f, f.name || 'file');
  await tg(isPhoto ? 'sendPhoto' : 'sendDocument', fd);
}

// ---------- Пароль на раздел Musketeer team ----------
// Пароль: переменная окружения MUSKETEER_PASSWORD (Netlify → Environment variables),
// если её нет — пароль по умолчанию (в коде хранится только его хеш).
const DEFAULT_MUSK_HASH = '2926a2731f4b312c08982cacf8061eb14bf65c1a87cc5d70e864e079c6220731';
const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const muskHash = () => (env('MUSKETEER_PASSWORD') ? sha(env('MUSKETEER_PASSWORD')) : DEFAULT_MUSK_HASH);
const sectionToken = (userId) =>
  crypto.createHmac('sha256', 'musketeer:' + BOT_TOKEN()).update(String(userId) + ':' + muskHash()).digest('hex').slice(0, 32);
const tokenOk = (userId, token) => token === sectionToken(userId);

async function handleUnlock(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const uid = auth.user.id;
  if (body.token) return json(200, { ok: tokenOk(uid, body.token) });
  const a = Buffer.from(sha(String(body.password || '').trim()), 'hex'), b = Buffer.from(muskHash(), 'hex');
  if (!crypto.timingSafeEqual(a, b)) return json(403, { ok: false, error: 'Неверный пароль' });
  return json(200, { ok: true, token: sectionToken(uid) });
}

// Sales 2026, Sampling и H5. Всегда нужен пароль раздела Musketeer.
async function handleSales(request, action) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  if (!tokenOk(auth.user.id, String(body.sectionToken || ''))) return json(403, { ok: false, error: 'Нужен пароль раздела Musketeer team' });
  const res = await action(auth.user, body);
  return res.error ? json(400, { ok: false, error: res.error }) : json(200, { ok: true, ...res });
}

// Список точек сотрудника для вкладки «Проверка точек»
async function handleMyOutlets(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const list = await outlets.listForUser(auth.user.id);
  return json(200, { ok: true, outlets: list.map(o => ({
    key: o.key, outletId: o.outletId, name: o.name, legal: o.legal,
    nextCheck: o.nextCheck, lastCheck: o.lastCheck, daysLeft: o.daysLeft, state: o.state,
    offers: o.offers || [], discount: o.discount || 0, currentDiscount: o.currentDiscount ?? o.discount ?? 0,
  })) });
}

// Отметка проверки точки: фото + комментарий уходят в группу
async function handleCheck(request) {
  const form = await request.formData();
  const auth = authorize(form.get('initData'));
  if (auth.response) return auth.response;
  const user = auth.user;
  const files = form.getAll('files').filter(f => typeof f === 'object' && f.size > 0);
  if (!files.length) return json(400, { ok: false, error: 'Добавьте фото с точки' });
  const comment = String(form.get('comment') || '').slice(0, 1000);

  let presence = {};
  try { presence = JSON.parse(String(form.get('presence') || '{}')); } catch {}
  const res = await outlets.markChecked(String(form.get('key') || ''), user, comment, presence);
  if (res.error) return json(400, { ok: false, error: res.error });
  const o = res.outlet;

  const reportId = Date.now().toString(36).toUpperCase();
  const fields = {
    'ID Outlets': o.outletId, 'Название точки': o.name, 'Юридическое название': o.legal,
    'Дата проверки': outlets.ru(o.lastCheck), 'Следующая проверка': outlets.ru(o.nextCheck),
  };
  for (const q of outlets.PRESENCE) fields[q.name] = res.presence[q.id] ? '✅ да' : '❌ нет';
  if ((o.offers || []).length) {
    const lost = res.calc.lines.filter(l => l.now < l.was).map(l => `${l.name} (−${l.was}% → ${l.now ? '−' + l.now + '%' : 'снята'})`);
    fields['Скидка точки'] = res.before === res.calc.total
      ? `−${res.calc.total}% (без изменений)`
      : `было −${res.before}% → стало −${res.calc.total}%`;
    if (lost.length) fields['Скидка снижена за'] = lost.join(', ');
  }
  if (comment) fields['Комментарий'] = comment;
  await tg('sendMessage', { chat_id: VIP_CHAT_ID(), parse_mode: 'HTML',
    text: buildMessage({ title: '✅ VIP PROGRAMM · Проверка точки', fields }, user, reportId) });
  for (const f of files) await sendFile(f, 'Фото с точки', reportId, VIP_CHAT_ID());
  return json(200, { ok: true, reportId, nextCheck: o.nextCheck, discount: res.calc.total });
}

// Event: анонсы и статистика по отделам
const EVENT_DEPTS = ['ONP', 'Marketing'];
async function handleEventOverview(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  return json(200, { ok: true, ...(await events.overview(EVENT_DEPTS)) });
}

// Event: одна бронь для редактирования
async function handleEventGet(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const res = await events.getForEdit(body.key, body.start, body.end);
  if (res.error) return json(400, { ok: false, error: res.error });
  return json(200, { ok: true, booking: res.booking, items: res.items });
}

// Event: изменение оборудования, сообщение в группу Event
async function handleEventUpdate(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const res = await events.updateItems(body.key, body.items, auth.user, body.start, body.end);
  if (res.error) return json(400, { ok: false, error: res.error });
  const b = res.booking;
  const fmt = n => n.toLocaleString('ru-RU');
  await tg('sendMessage', { chat_id: EVENT_CHAT_ID(), parse_mode: 'HTML',
    text: buildMessage({ title: res.changes.length ? '✏️ EVENT · Мероприятие изменено' : '🕒 EVENT · Изменено время', fields: {
      'Название мероприятия': b.title || '—', 'Отдел': b.dept || '—',
      'Монтаж': res.time && res.time.wasStart !== b.start ? `${events.ruDT(res.time.wasStart)} → ${events.ruDT(b.start)}` : events.ruDT(b.start),
      'Демонтаж': res.time && res.time.wasEnd !== b.end ? `${events.ruDT(res.time.wasEnd)} → ${events.ruDT(b.end)}` : events.ruDT(b.end),
      ...(res.changes.length ? { 'Изменения оборудования': '\n' + res.changes.map(c => c.was === 0 ? `+ ${c.name}: ${fmt(c.now)}` : c.now === 0 ? `− ${c.name}: убрано (было ${fmt(c.was)})` : `${c.name}: ${fmt(c.was)} → ${fmt(c.now)}`).join('\n') } : {}),
      'Итого оборудование': '\n' + b.items.map(i => `${i.name} × ${fmt(i.qty)}`).join('\n'),
    } }, auth.user, Date.now().toString(36).toUpperCase()) });
  return json(200, { ok: true });
}

// Event: отмена мероприятия, сообщение в группу Event
async function handleEventCancel(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const res = await events.cancel(body.key, auth.user);
  if (res.error) return json(400, { ok: false, error: res.error });
  const b = res.booking;
  await tg('sendMessage', { chat_id: EVENT_CHAT_ID(), parse_mode: 'HTML',
    text: buildMessage({ title: '❌ EVENT · Мероприятие отменено', fields: {
      'Название мероприятия': b.title || '—', 'Отдел': b.dept || '—',
      'Монтаж': events.ruDT(b.start), 'Демонтаж': events.ruDT(b.end),
      'Освобождено': '\n' + (b.items || []).map(i => `${i.name} × ${i.qty.toLocaleString('ru-RU')}`).join('\n'),
      'Бронировал': b.userName || '—',
    } }, auth.user, Date.now().toString(36).toUpperCase()) });
  return json(200, { ok: true });
}

// Event: сколько оборудования свободно на даты мероприятия
async function handleEventAvailability(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const res = await events.availability(String(body.start || ''), String(body.end || ''));
  if (res.error) return json(400, { ok: false, error: res.error });
  return json(200, { ok: true, items: res.items });
}

// «Удалить из VIP»: убираем точку из проверок и сообщаем в группу VIP
async function handleRemoveOutlet(request) {
  const body = await request.json().catch(() => ({}));
  const auth = authorize(body.initData);
  if (auth.response) return auth.response;
  const res = await outlets.removeFromVip(String(body.key || ''), auth.user);
  if (res.error) return json(400, { ok: false, error: res.error });
  const o = res.outlet;
  const reportId = Date.now().toString(36).toUpperCase();
  await tg('sendMessage', { chat_id: VIP_CHAT_ID(), parse_mode: 'HTML',
    text: buildMessage({ title: '🗑 VIP PROGRAMM · Точка удалена из VIP', fields: {
      'ID Outlets': o.outletId, 'Название точки': o.name, 'Юридическое название': o.legal,
      'Добавлена': outlets.ru(o.date), 'Скидка была': `−${o.currentDiscount ?? o.discount ?? 0}%`,
    } }, auth.user, reportId) });
  return json(200, { ok: true });
}

// Ежедневная рассылка напоминаний (вызывается из netlify/functions/remind.mjs)
async function runReminders() {
  const due = await outlets.dueForReminder();
  let sent = 0, failed = 0;
  for (const o of due) {
    const st = outlets.status(o);
    const when = st.state === 'today' ? 'сегодня' : `просрочена на ${-st.daysLeft} дн.`;
    const text = `🔔 Пора проверить точку <b>${esc(o.name)}</b>${o.outletId ? ` (ID ${esc(o.outletId)})` : ''}.\n` +
      `Плановая проверка: ${outlets.ru(o.nextCheck)} (${when})\n\n` +
      'Нажмите кнопку ниже, сделайте фото с точки и отметьте проверку.';
    try {
      await tg('sendMessage', {
        chat_id: o.userId, text, parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: '📷 Проверить точку', web_app: { url: `${o.appUrl}/#check=${o.key}` } }]] },
      });
      sent++;
    } catch (e) {
      failed++;
      console.warn('Напоминание не доставлено', o.userId, e.message);
      await tg('sendMessage', { chat_id: VIP_CHAT_ID(), parse_mode: 'HTML',
        text: `⚠️ Не удалось напомнить ${esc(o.userName)}${o.username ? ' (@' + esc(o.username) + ')' : ''} о проверке точки <b>${esc(o.name)}</b>: сотрудник не нажал «Start» в боте.` }).catch(() => {});
    }
    await outlets.markReminded(o);
  }
  return { due: due.length, sent, failed };
}

// ---------- Сам бот: только кнопка мини-аппа и напоминания ----------
const webhookSecret = () => crypto.createHmac('sha256', 'webhook').update(BOT_TOKEN()).digest('hex').slice(0, 40);

// Одноразовая настройка: /api/health?setup=1
// Убирает старые команды (/export и т.п.), ставит кнопку «Открыть» и вебхук,
// который на любое сообщение убирает старые кнопки «Добавить точку / Мои точки».
async function setupBot(origin) {
  const done = [];
  for (const scope of [undefined, { type: 'all_private_chats' }, { type: 'all_group_chats' }]) {
    await tg('deleteMyCommands', scope ? { scope } : {}); done.push('commands:' + (scope?.type || 'default'));
  }
  // Команда /stats видна только владельцам
  for (const id of OWNERS()) {
    await tg('setMyCommands', { scope: { type: 'chat', chat_id: id },
      commands: [{ command: 'stats', description: 'Статистика посещений' }] }).catch(e => done.push('stats:' + e.message));
    done.push('statsCommand:' + id);
  }
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Открыть', web_app: { url: origin + '/' } } });
  done.push('menuButton');
  await tg('setWebhook', { url: origin + '/api/telegram', secret_token: webhookSecret(),
    allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
  done.push('webhook');
  return done;
}

async function handleTelegramUpdate(request) {
  if (request.headers.get('x-telegram-bot-api-secret-token') !== webhookSecret()) return json(403, { ok: false });
  const u = await request.json().catch(() => ({}));
  if (u.callback_query) { await handleCallback(u.callback_query).catch(e => console.warn(e.message)); return json(200, { ok: true }); }
  const m = u.message;
  // В любой группе с ботом: команда /chatid отвечает ID этой группы (для настройки групп в Netlify)
  if (m && m.chat?.type !== 'private' && /^\/chatid(@\w+)?\b/i.test(m.text || '')) {
    await tg('sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML',
      text: `ID этой группы: <code>${m.chat.id}</code>` }).catch(e => console.warn(e.message));
    return json(200, { ok: true });
  }
  // /stats — только владельцу. Остальным бот отвечает как на обычное сообщение.
  const statsCmd = m && m.chat?.type === 'private' && (m.text || '').match(/^\/stats(?:@\w+)?\s*(.*)$/i);
  if (statsCmd && isOwner(m.from?.id)) {
    const period = stats.parsePeriod(statsCmd[1]);
    if (!period) await tg('sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML', text: 'Не понял период.\n\n' + stats.HELP }).catch(e => console.warn(e.message));
    else {
      await sendStats(m.chat.id, period).catch(e => console.warn(e.message));
      if (!statsCmd[1]) await tg('sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML', text: stats.HELP }).catch(() => {});
    }
    return json(200, { ok: true });
  }
  if (statsCmd && !OWNERS().length) {
    await tg('sendMessage', { chat_id: m.chat.id, parse_mode: 'HTML',
      text: `Статистика ещё не настроена. Ваш Telegram ID: <code>${m.from.id}</code>\n` +
        'Если вы владелец, добавьте в Netlify переменную OWNER_IDS с этим ID и сделайте новый деплой.' }).catch(() => {});
    return json(200, { ok: true });
  }
  if (m && m.chat?.type === 'private') {
    await tg('sendMessage', { chat_id: m.chat.id,
      text: 'Все функции теперь в мини-приложении. Нажмите кнопку «Открыть» слева от строки ввода 👇',
      reply_markup: { remove_keyboard: true } }).catch(e => console.warn(e.message));
  }
  return json(200, { ok: true });
}

// Кнопка «✅ Принято в работу» под заявкой Event в группе
async function handleCallback(q) {
  const data = String(q.data || '');
  const answer = (text, alert) => tg('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: !!alert }).catch(() => {});
  if (data.startsWith('st:')) {
    if (!isOwner(q.from?.id)) return answer('Нет доступа', true);
    const period = stats.periodFromCallback(data);
    if (!period) return answer('');
    await sendStats(q.message.chat.id, period, q.message.message_id);
    return answer('');
  }
  if (!data.startsWith('acc:')) return answer('');
  const res = await events.accept(data.slice(4), q.from);
  if (res.error) return answer(res.error, true);
  const a = res.booking.accepted;
  const m = q.message;
  if (m) {
    // оставляем кнопку карты, вместо «Принято в работу» — кто и когда принял
    const kb = (m.reply_markup?.inline_keyboard || []).filter(row => !row.some(b => String(b.callback_data || '').startsWith('acc:')));
    kb.push([{ text: `✅ Принял(а): ${a.name}`, callback_data: 'noop' }]);
    await tg('editMessageReplyMarkup', { chat_id: m.chat.id, message_id: m.message_id, reply_markup: { inline_keyboard: kb } }).catch(() => {});
    await tg('sendMessage', { chat_id: m.chat.id, reply_to_message_id: m.message_id, parse_mode: 'HTML',
      text: `✅ <b>${esc(a.name)}</b> принял(а) в работу «${esc(res.booking.title || 'Мероприятие')}» · ${formatTashkent(tashkentNow())}` }).catch(() => {});
  }
  return answer('Принято в работу ✅');
}

// Проверка настроек: открыть https://ваш-адрес/api/health
async function handleHealth(request) {
  const raw = rawToken(), t = BOT_TOKEN();
  const out = {
    version: '2026-12-29a',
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
  out.eventChatId = env('EVENT_CHAT_ID') || '(не задан, Event идёт в основную группу)';
  if (env('EVENT_CHAT_ID')) {
    try { const c = await tg('getChat', { chat_id: env('EVENT_CHAT_ID') }); out.eventGroup = c.title; if (String(c.id) !== env('EVENT_CHAT_ID')) out.eventChatIdNew = `Поставьте EVENT_CHAT_ID = ${c.id}`; }
    catch (e) { out.eventGroupError = e.message; }
  }
  out.statsOwners = OWNERS().length ? OWNERS().length + ' владелец(ев)' : '(не задан OWNER_IDS: /stats выключен)';
  out.repairChatId = env('REPAIR_CHAT_ID') || '(не задан, ремонт идёт в основную группу)';
  if (env('REPAIR_CHAT_ID')) {
    try { const c = await tg('getChat', { chat_id: env('REPAIR_CHAT_ID') }); out.repairGroup = c.title; if (String(c.id) !== env('REPAIR_CHAT_ID')) out.repairChatIdNew = `Поставьте REPAIR_CHAT_ID = ${c.id}`; }
    catch (e) { out.repairGroupError = e.message; }
  }
  out.vipChatId = env('VIP_CHAT_ID') || '(не задан, VIP идёт в основную группу)';
  if (env('VIP_CHAT_ID')) {
    try { const c = await tg('getChat', { chat_id: env('VIP_CHAT_ID') }); out.vipGroup = c.title; if (String(c.id) !== env('VIP_CHAT_ID')) out.vipChatIdNew = `Поставьте VIP_CHAT_ID = ${c.id}`; }
    catch (e) { out.vipGroupError = e.message; }
  }
  if (request && new URL(request.url).searchParams.get('setup')) {
    try { out.setup = await setupBot(new URL(request.url).origin); }
    catch (e) { out.setupError = e.message; }
  }
  try { const w = await tg('getWebhookInfo', {}); out.webhook = w.url ? 'on' : 'off'; } catch {}
  // /api/health?groups=1 — группы, где бот недавно видел сообщения (чтобы узнать ID новой группы)
  if (request && new URL(request.url).searchParams.get('groups')) {
    try {
      const ups = await tg('getUpdates', {});
      const seen = {};
      for (const u of ups || []) {
        const c = (u.message || u.my_chat_member || u.channel_post || {}).chat;
        if (c && c.type !== 'private') seen[c.title] = c.id;
      }
      out.groupsSeen = Object.keys(seen).length ? seen : 'Напишите любое сообщение в новой группе с ботом и обновите страницу';
    } catch (e) { out.groupsSeenError = /webhook/i.test(e.message) ? 'Включён вебхук: ID группы смотрите в сообщениях бота' : e.message; }
  }
  return json(200, out);
}

// Колонки бланка templates/repair.xlsx (A5 = номер заявки)
const REPAIR_CELLS = {
  'Владелец оборудования': 'B5',
  'Название точки': 'C5',
  'Область': 'D5',
  'Город, населенный пункт': 'E5',
  'Адрес': 'F5',
  'Контактное лицо': 'G5',
  'Телефон': 'H5',
  'Модель холодильника': 'I5',
  'Завод-изготовитель': 'J5',
  'Заводской номер': 'K5',
  'Инвентарный номер': 'L5',
  'Месяц, год изготовления': 'M5',
  'Бренд/Логотип': 'N5',
  'Характер поломки': 'O5',
  'Дополнительная информация': 'P5',
  'Срочность': 'Q5',
  'Гарантия': 'R5',
};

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

async function fillVisibilityTemplate(fields, templateB64 = VISIBILITY_TEMPLATE_B64) {
  const now = tashkentNow();
  const cells = { B4: now };
  for (const [key, cell] of Object.entries(VISIBILITY_CELLS)) cells[cell] = String(fields[key] || '').slice(0, 300);
  return fillXlsx(Buffer.from(templateB64, 'base64'), cells);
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
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, __migrated: undefined }) };
  const r = await fetch(`${API_BASE()}/bot${BOT_TOKEN()}/${method}`, opts);
  const j = await r.json().catch(() => ({}));
  // Группа превратилась в супергруппу (новый ID): повторяем отправку на новый ID
  const newId = j.parameters?.migrate_to_chat_id;
  if (!j.ok && newId && !payload.__migrated) {
    const old = payload instanceof FormData ? payload.get('chat_id') : payload.chat_id;
    MIGRATED[String(old)] = String(newId);
    console.warn(`Группа ${old} стала супергруппой ${newId}: обновите переменную в Netlify`);
    if (payload instanceof FormData) { payload.set('chat_id', String(newId)); payload.__migrated = true; return tg(method, payload); }
    return tg(method, { ...payload, chat_id: newId, __migrated: true });
  }
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}
// Старый ID группы → новый (после превращения в супергруппу), пока живёт функция
const MIGRATED = {};

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

module.exports = { handleApi, runReminders, runDigest };
