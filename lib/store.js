// Хранилище точек для «Проверки точек».
// На Netlify — Netlify Blobs, на своём сервере — файл data/outlets.json.
const fs = require('fs');
const path = require('path');

const onNetlify = () => !!(globalThis.Netlify || process.env.NETLIFY_BLOBS_CONTEXT);

async function blobStore() {
  const { getStore } = await import('@netlify/blobs');
  return getStore('outlets');
}

const FILE = path.join(process.cwd(), 'data', 'outlets.json');
function readFile() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}
function writeFile(all) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(all, null, 2));
}

async function put(key, value) {
  if (onNetlify()) return (await blobStore()).setJSON(key, value);
  const all = readFile(); all[key] = value; writeFile(all);
}

async function get(key) {
  if (onNetlify()) return (await blobStore()).get(key, { type: 'json', consistency: 'strong' });
  return readFile()[key] || null;
}

async function all(prefix = '') {
  if (onNetlify()) {
    const store = await blobStore();
    const { blobs } = await store.list({ prefix });
    const out = [];
    for (const b of blobs) {
      const v = await store.get(b.key, { type: 'json', consistency: 'strong' });
      if (v) out.push(v);
    }
    return out;
  }
  return Object.entries(readFile()).filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
}

async function keys(prefix) {
  if (onNetlify()) return (await (await blobStore()).list({ prefix })).blobs.map(b => b.key);
  return Object.keys(readFile()).filter(k => k.startsWith(prefix));
}

async function del(key) {
  if (onNetlify()) return (await blobStore()).delete(key);
  const all = readFile(); delete all[key]; writeFile(all);
}

module.exports = { put, get, all, keys, del };
