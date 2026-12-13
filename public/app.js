const tg = window.Telegram?.WebApp;
const C = window.APP_CONFIG;
const app = document.getElementById('app');
const stack = [];

tg?.ready();
tg?.expand();
try { tg?.setHeaderColor?.('#0b1f4d'); tg?.setBackgroundColor?.('#0b1f4d'); } catch {}

// Немного снега на фоне
(function snow() {
  const box = document.getElementById('snow');
  if (!box) return;
  for (let i = 0; i < 22; i++) {
    const f = document.createElement('i');
    f.textContent = Math.random() < 0.7 ? '❄' : '✦';
    f.style.left = Math.random() * 100 + 'vw';
    f.style.fontSize = 8 + Math.random() * 10 + 'px';
    f.style.animationDuration = 9 + Math.random() * 10 + 's';
    f.style.animationDelay = -Math.random() * 18 + 's';
    f.style.setProperty('--dx', (Math.random() * 60 - 30) + 'px');
    box.appendChild(f);
  }
})();
tg?.BackButton.onClick(back);

const user = tg?.initDataUnsafe?.user;

// ---------- навигация ----------
function go(name, params = {}) { stack.push({ name, params }); render(); }
function back() { if (stack.length > 1) { stack.pop(); render(); } }
function home() { stack.length = 0; go('home'); }
function render() {
  const { name, params } = stack[stack.length - 1];
  window.scrollTo(0, 0);
  app.innerHTML = '';
  const el = document.createElement('div');
  el.className = 'screen';
  screens[name](el, params);
  app.appendChild(el);
  stack.length > 1 ? tg?.BackButton.show() : tg?.BackButton.hide();
}

// ---------- экраны ----------
const screens = {
  home(el) {
    el.innerHTML = `
      <div class="hero">
        <div class="hello">${user ? 'Привет, ' + esc(user.first_name) + ' 👋' : 'Добро пожаловать 👋'}</div>
        <h1>${esc(C.companyName)}</h1>
        <div class="hello">Отмечайте выполненную работу в пару касаний</div>
        <div class="ny">🎄 С наступающим Новым годом!</div>
      </div>
      <button class="big vip" data-go="vip"><div class="ico pic"><img src="img/icon-vip.png" alt=""></div><div><b>VIP PROGRAMM</b><span>Отчёты по выполненной работе</span></div></button>
      <button class="big posm" data-go="posm"><div class="ico pic"><img src="img/icon-posm.png" alt=""></div><div><b>POSM</b><span>Размещение рекламных материалов</span></div></button>
      <button class="big musk" data-go="musketeer"><div class="ico pic"><img src="img/icon-musketeer.png" alt=""></div><div><b>Musketeer team</b><span>Отчёты команды Musketeer</span></div></button>`;
    bindGo(el);
  },

  vip(el) {
    el.innerHTML = `
      <h2>👑 VIP PROGRAMM</h2><p class="sub">Выберите вид работы</p>
      <button class="row" data-go="fridges"><span class="ico">🧊</span><span class="t">Visibility<small>Холодильники в торговых точках</small></span><span class="arr">›</span></button>
      <button class="row" data-go="goToPoint"><span class="ico"><img src="img/icon-gotopoint.webp" alt=""></span><span class="t">Go to Point<small>Раздел в разработке</small></span><span class="arr">›</span></button>`;
    bindGo(el);
  },

  fridges(el, { team = 'vip' } = {}) {
    el.innerHTML = `<h2>🧊 Visibility</h2><p class="sub">Выберите модель холодильника</p><div class="grid"></div>`;
    const grid = el.querySelector('.grid');
    const models = team === 'musk' ? C.musketeerFridgeModels : C.fridgeModels;
    models.forEach(m => grid.appendChild(tile(m, () => go('visForm', { model: m, team }))));
  },

  visForm(el, { model, team = 'vip' }) {
    const section = team === 'musk' ? '⚔️ MUSKETEER TEAM' : '👑 VIP PROGRAMM';
    formScreen(el, {
      title: '📝 Запрос на POS оборудование', chip: `${model.icon} ${model.name}`,
      fields: C.visibilityFields,
      uploads: [{ label: 'Фото гувохнома', hint: 'Сфотографируйте документ (можно несколько фото)', accept: 'image/*', required: true, multiple: true }],
      report: { title: `${section} · Visibility · Запрос на POS оборудование`, doc: 'visibility', fields: { 'Модель холодильника': model.name } },
    });
  },

  goToPoint(el) {
    el.innerHTML = `
      <div class="success"><img src="img/icon-gotopoint.webp" alt="" style="width:110px;border-radius:24px;background:#fff">
      <h2 style="margin-top:16px">Go to Point</h2>
      <p class="sub">Раздел в разработке. Скоро здесь появятся новые возможности.</p></div>`;
  },

  posm(el) {
    el.innerHTML = `<h2>📢 POSM</h2><p class="sub">Выберите рекламный материал</p><div class="grid"></div>`;
    const grid = el.querySelector('.grid');
    C.posmMaterials.forEach(m => grid.appendChild(tile(m, () =>
      go(m.equipment ? 'posmEquip' : 'posmForm', { material: m }))));
  },

  // Выбор оборудования и количества (например, для Multiserving Tool)
  posmEquip(el, { material }) {
    el.innerHTML = `<h2>${esc(material.name)}</h2><p class="sub">Выберите оборудование</p>
      <div class="grid"></div>
      <div class="card qty-card" hidden>
        <label>Выбрать количество</label>
        <div class="qty"><button class="qbtn" data-d="-1">−</button><input type="number" min="1" value="1" inputmode="numeric"><button class="qbtn" data-d="1">+</button></div>
        <button class="btn">Далее</button>
      </div>`;
    const grid = el.querySelector('.grid'), card = el.querySelector('.qty-card'), qty = card.querySelector('input');
    let chosen = null;
    material.equipment.forEach(eq => {
      const t = tile(eq, () => {
        chosen = eq;
        grid.querySelectorAll('.tile').forEach(x => x.classList.toggle('selected', x === t));
        card.hidden = false;
        card.querySelector('label').textContent = `Выбрать количество: ${eq.name}`;
        card.scrollIntoView({ behavior: 'smooth', block: 'end' });
      });
      grid.appendChild(t);
    });
    card.querySelectorAll('.qbtn').forEach(b => b.onclick = () => {
      qty.value = Math.max(1, (parseInt(qty.value, 10) || 1) + Number(b.dataset.d));
      tg?.HapticFeedback?.selectionChanged();
    });
    card.querySelector('.btn').onclick = () => {
      const n = parseInt(qty.value, 10);
      if (!chosen) return toast('Выберите оборудование');
      if (!n || n < 1) return toast('Укажите количество');
      go('posmForm', { material, equipment: chosen, qty: n });
    };
  },

  posmForm(el, { material, equipment, qty }) {
    const extra = equipment ? { 'Оборудование': equipment.name, 'Количество': `${qty} шт.` } : {};
    formScreen(el, {
      title: '📢 Отчёт POSM', chip: equipment ? `${material.name} · ${equipment.name} × ${qty}` : material.name,
      fields: equipment ? C.posmFields.filter(f => f.key !== 'Количество') : C.posmFields,
      uploads: [
        { label: 'Фото торговой точки', hint: 'Вывеска или вход', accept: 'image/*', required: true },
        { label: 'Фото места размещения', hint: 'Где стоит материал', accept: 'image/*', required: true },
      ],
      report: { title: '📢 POSM', fields: { 'Материал': material.name, ...extra } },
    });
  },

  musketeer(el) {
    el.innerHTML = `
      <h2>⚔️ Musketeer team</h2><p class="sub">Выберите вид работы</p>
      <button class="row" id="v"><span class="ico">🧊</span><span class="t">Visibility<small>Холодильники в торговых точках</small></span><span class="arr">›</span></button>`;
    el.querySelector('#v').onclick = () => go('fridges', { team: 'musk' });
  },

  success(el, { reportId }) {
    el.innerHTML = `
      <div class="success"><div class="ico">✅</div><h2>Отправлено!</h2>
      <p class="sub">Отчёт #${esc(reportId)} переслан в группу</p></div>
      <button class="btn" id="h">На главную</button>`;
    el.querySelector('#h').onclick = home;
  },
};

// ---------- общая форма ----------
function formScreen(el, { title, chip, fields, uploads, report }) {
  el.innerHTML = `<h2>${title}</h2><div class="chip">${esc(chip)}</div>`;
  const card = document.createElement('div'); card.className = 'card';
  const inputs = {};
  fields.forEach(f => {
    const w = document.createElement('div'); w.className = 'field';
    const tag = f.type === 'textarea' ? 'textarea' : 'input';
    w.innerHTML = `<label>${esc(f.key)}${f.required ? ' <span class="req">*</span>' : ''}</label>
      <${tag} ${tag === 'input' ? `type="${f.type || 'text'}"` : ''} placeholder="${esc(f.placeholder || '')}"></${tag}>`;
    const inp = w.querySelector(tag);
    if (f.value) inp.value = f.value;
    if (f.prefill === 'userName' && user) inp.value = [user.first_name, user.last_name].filter(Boolean).join(' ');
    inputs[f.key] = { el: inp, def: f };
    card.appendChild(w);
  });
  if (fields.length) el.appendChild(card);

  const picked = uploads.map(() => []);
  uploads.forEach((u, i) => {
    const box = document.createElement('label'); box.className = 'upload';
    box.innerHTML = `<span class="ico">📷</span><span class="t">${esc(u.label)}${u.required ? ' <span style="color:#ef4444">*</span>' : ''}<small>${esc(u.hint || '')}</small></span>
      <input type="file" accept="${u.accept}" ${u.multiple ? 'multiple' : ''}>`;
    const input = box.querySelector('input');
    input.onchange = () => {
      picked[i] = [...input.files];
      box.querySelector('small').textContent = picked[i].length ? picked[i].map(f => f.name).join(', ') : u.hint;
      box.classList.toggle('done', picked[i].length > 0);
      box.querySelector('img')?.remove();
      const img = picked[i].find(f => f.type.startsWith('image/'));
      if (img) { const p = document.createElement('img'); p.src = URL.createObjectURL(img); box.appendChild(p); }
      tg?.HapticFeedback?.selectionChanged();
    };
    el.appendChild(box);
  });

  const btn = document.createElement('button'); btn.className = 'btn'; btn.textContent = 'Отправить';
  el.appendChild(btn);

  btn.onclick = async () => {
    const data = { ...report.fields };
    for (const [k, { el: inp, def }] of Object.entries(inputs)) {
      const v = inp.value.trim();
      if (def.required && !v) { inp.focus(); return toast(`Заполните поле «${k}»`); }
      data[k] = v;
    }
    for (let i = 0; i < uploads.length; i++) {
      if (uploads[i].required && !picked[i].length) return toast(`Добавьте: ${uploads[i].label}`);
    }

    btn.disabled = true; btn.textContent = 'Отправка…';
    try {
      const fd = new FormData();
      fd.append('initData', tg?.initData || '');
      fd.append('report', JSON.stringify({ title: report.title, doc: report.doc, fields: data }));
      for (let i = 0; i < uploads.length; i++) {
        for (const f of picked[i]) {
          fd.append('files', await shrink(f), f.name);
          fd.append('fileLabels', uploads[i].label);
        }
      }
      let total = 0;
      for (const [, v] of fd.entries()) if (v instanceof Blob) total += v.size;
      if (total > 5.5 * 1024 * 1024) throw new Error('Файлы слишком большие (больше 5 МБ). Сфотографируйте документ вместо PDF.');
      const r = await fetch('/api/submit', { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Не удалось отправить');
      tg?.HapticFeedback?.notificationOccurred('success');
      stack.pop(); go('success', { reportId: j.reportId });
    } catch (e) {
      tg?.HapticFeedback?.notificationOccurred('error');
      toast(e.message);
      btn.disabled = false; btn.textContent = 'Отправить';
    }
  };
}

// ---------- помощники ----------
function tile(item, onClick) {
  const b = document.createElement('button'); b.className = 'tile';
  b.innerHTML = item.cover
    ? `<img class="cover" src="${item.img}" alt="${esc(item.name)}" loading="lazy">`
    : item.img
    ? `<img class="photo" src="${item.img}" alt="" loading="lazy"><span>${esc(item.name)}</span>`
    : `<span class="ico">${item.icon}</span><span>${esc(item.name)}</span>`;
  if (item.cover) b.classList.add('cover-tile');
  else if (item.img) b.classList.add('with-photo');
  b.onclick = () => { tg?.HapticFeedback?.impactOccurred('light'); onClick(); };
  return b;
}
function bindGo(el) {
  el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
    tg?.HapticFeedback?.impactOccurred('light'); go(b.dataset.go);
  });
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), msg.length > 60 ? 6000 : 2600);
}
// Сжимаем фото до 1600px, чтобы быстрее отправлялось по мобильному интернету
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|heic)/.test(file.type)) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

home();
