// Sampling: остаток Red Bull Energy Drink, приход и списания на эвенты. Раздел Musketeer team, по паролю раздела.
// Весь журнал лежит в одном ключе и меняется через store.update (с проверкой версии):
// две одновременные записи не затирают друг друга и не могут увести остаток в минус.
const store = require('./store');
const events = require('./events');

const START_BALANCE = 1440; // остаток на начало учёта, банок
const KEY = 'sampling/ledger';
const MAX_QTY = 100000;

const owners = () => (process.env.OWNER_IDS || '').replace(/['"]/g, '').split(',').map(s => s.trim()).filter(Boolean);
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const userName = u => text([u.first_name, u.last_name].filter(Boolean).join(' ') || (u.username ? '@' + u.username : ''), 100);
const validDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const today = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10); // по Ташкенту
const fmt = n => n.toLocaleString('ru-RU');

const active = ops => ops.filter(o => !o.cancelled);
const sum = (ops, type) => active(ops).reduce((a, o) => a + (o.type === type ? o.qty : 0), 0);
const balanceOf = ops => START_BALANCE + sum(ops, 'in') - sum(ops, 'out');

function view(ledger, user) {
  const ops = ledger?.ops || [];
  const canCancel = o => String(o.userId) === String(user.id) || owners().includes(String(user.id));
  return {
    start: START_BALANCE, balance: balanceOf(ops), totalIn: sum(ops, 'in'), totalOut: sum(ops, 'out'),
    ops: active(ops).sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at))
      .map(({ userId, ...o }) => ({ ...o, canCancel: canCancel({ userId }) })),
  };
}

// Меняет журнал. fn возвращает { error } или ничего.
async function change(user, fn) {
  let error = null;
  const ledger = await store.update(KEY, old => {
    const next = { ops: [...(old?.ops || [])] };
    error = fn(next)?.error || null;
    return error ? null : next;
  });
  return error ? { error } : view(ledger, user);
}

// Приход (type 'in') или списание на эвент (type 'out')
function record(user, body, type) {
  const qty = /^\d+$/.test(String(body.qty ?? '').trim()) ? Number(body.qty) : 0;
  if (qty < 1 || qty > MAX_QTY) return { error: 'Укажите количество банок целым числом' };
  const date = String(body.date || '');
  if (!validDay(date)) return { error: 'Укажите дату' };
  if (date > today()) return { error: 'Дата не может быть в будущем' };
  const id = String(body.id || '');
  if (!/^[\w-]{8,40}$/.test(id)) return { error: 'Обновите приложение и попробуйте ещё раз' };
  const op = { id, type, qty, date, comment: text(body.comment, 300), userId: user.id, userName: userName(user), at: new Date().toISOString() };
  if (type === 'out') {
    op.event = text(body.event, 120);
    op.responsible = text(body.responsible, 100);
    if (!op.event) return { error: 'Укажите название эвента' };
    if (!op.responsible) return { error: 'Укажите ответственного' };
  }
  return change(user, ledger => {
    if (ledger.ops.some(o => o.id === id)) return; // повторная отправка той же записи
    const left = balanceOf(ledger.ops);
    if (type === 'out' && qty > left) return { error: `На остатке только ${fmt(left)} банок` };
    ledger.ops.push(op);
  });
}

// Отмена ошибочной записи: она остаётся в журнале с отметкой cancelled, остаток пересчитывается
function cancel(user, id) {
  return change(user, ledger => {
    const i = ledger.ops.findIndex(o => o.id === String(id || '') && !o.cancelled);
    if (i < 0) return { error: 'Запись не найдена или уже отменена' };
    const op = ledger.ops[i];
    if (String(op.userId) !== String(user.id) && !owners().includes(String(user.id))) {
      return { error: `Отменить может только тот, кто сделал запись${op.userName ? ` (${op.userName})` : ''}` };
    }
    if (op.type === 'in' && balanceOf(ledger.ops) < op.qty) return { error: 'Этот приход уже частично потрачен, отменить его нельзя' };
    ledger.ops[i] = { ...op, cancelled: { at: new Date().toISOString(), by: user.id, byName: userName(user) } };
  });
}

async function handle(user, body) {
  if (body.action === 'in' || body.action === 'out') return record(user, body, body.action);
  if (body.action === 'cancel') return cancel(user, body.id);
  if (body.action === 'booked') return { events: await events.recentTitles() }; // подсказки названий из броней Event
  return view(await store.get(KEY), user);
}

module.exports = { handle };
