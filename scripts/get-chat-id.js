// Показывает ID групп, где бот видел сообщения.
// 1) Добавьте бота в группу. 2) Напишите в группе любое сообщение. 3) npm run chat-id
const fs = require('fs'); const path = require('path');
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) for (const l of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const token = process.env.BOT_TOKEN;
if (!token) { console.error('Укажите BOT_TOKEN в .env'); process.exit(1); }
fetch(`https://api.telegram.org/bot${token}/getUpdates`).then(r => r.json()).then(j => {
  const chats = new Map();
  for (const u of j.result || []) {
    const c = (u.message || u.my_chat_member || u.channel_post || {}).chat;
    if (c && c.type !== 'private') chats.set(c.id, c.title);
  }
  if (!chats.size) console.log('Групп не найдено. Напишите сообщение в группе, где есть бот, и повторите.');
  for (const [id, title] of chats) console.log(`${title}: ${id}`);
});
