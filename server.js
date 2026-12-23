// Обычный Node.js сервер (для запуска на своём компьютере или VPS).
// На Netlify вместо него работает netlify/functions/api.mjs.
const http = require('http');
const fs = require('fs');
const path = require('path');

loadEnv(path.join(__dirname, '.env'));
const { handleApi, runReminders, runDigest } = require('./lib/core');

const PORT = Number(process.env.PORT || 3000);
const MAX_BODY = 45 * 1024 * 1024;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    try {
      const body = req.method === 'POST' ? await readBody(req, MAX_BODY) : undefined;
      const r = await handleApi(new Request('http://localhost' + req.url, {
        method: req.method, headers: req.headers, body,
      }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      return res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) {
      res.writeHead(413); return res.end('Слишком большой запрос');
    }
  }
  const rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Мини-апп запущен на порту ${PORT}`));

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

function loadEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

// Напоминания о проверке точек: раз в день в 9:00 по Ташкенту
let lastRemindDay = null;
setInterval(() => {
  const t = new Date(Date.now() + 5 * 3600 * 1000);
  const day = t.toISOString().slice(0, 10);
  if (t.getUTCHours() === 9 && lastRemindDay !== day) {
    lastRemindDay = day;
    runReminders().then(r => console.log('Напоминания:', r)).catch(e => console.error(e));
    runDigest().then(r => console.log('Сводка:', r)).catch(e => console.error(e));
  }
}, 10 * 60 * 1000);
