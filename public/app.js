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
  document.body.dataset.screen = name; // у главной свой фон
  const el = document.createElement('div');
  el.className = 'screen';
  screens[name](el, params);
  track(name);
  app.appendChild(el);
  stack.length > 1 ? tg?.BackButton.show() : tg?.BackButton.hide();
}

// ---------- учёт посещений (статистику видит только владелец через /stats в боте) ----------
const seen = { open: true, screens: [] };
let seenTimer = null;
function track(name) {
  seen.screens.push(name);
  clearTimeout(seenTimer);
  seenTimer = setTimeout(flushTrack, seen.open ? 1500 : 4000);
}
function flushTrack() {
  clearTimeout(seenTimer);
  if (!tg?.initData || (!seen.open && !seen.screens.length)) return;
  const body = JSON.stringify({ initData: tg.initData, open: seen.open, screens: seen.screens.splice(0) });
  seen.open = false;
  fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushTrack(); });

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
      <button class="big musk" data-go="muskLock"><div class="ico pic"><img src="img/icon-musketeer.png" alt=""></div><div><b>Musketeer team</b><span>Отчёты команды Musketeer</span></div></button>
      <button class="ev-banner" data-go="event"><span class="lights"></span><b>EVENTS &amp; FESTIVALS</b><span>Мероприятия и фестивали</span></button>
      <button class="big uni" data-go="university"><div class="ico pic"><img src="img/icon-university.png" alt=""></div><div><b>UNIVERSITY EXECUTION</b><span>Работа с университетами</span></div></button>
`;
    bindGo(el);
  },

  vip(el) {
    el.innerHTML = `
      <h2>👑 VIP PROGRAMM</h2><p class="sub">Выберите вид работы</p>
      <button class="row" data-go="fridges"><span class="ico">🧊</span><span class="t">Visibility<small>Холодильники в торговых точках</small></span><span class="arr">›</span></button>
      <button class="row" data-go="checks"><span class="ico">✅</span><span class="t">Проверка точек<small>Раз в 2 недели: фото с точки</small></span><span class="arr">›</span></button>
      <button class="row" data-go="goToPoint"><span class="ico"><img src="img/icon-gotopoint.webp" alt=""></span><span class="t">Go to Point<small>Данные точки, локация и скидки</small></span><span class="arr">›</span></button>`;
    bindGo(el);
  },

  fridges(el, { team = 'vip', removal = false, repair = false } = {}) {
    el.innerHTML = repair
      ? `<h2>🔧 Ремонт холодильника</h2><p class="sub">Выберите модель, которую нужно отремонтировать</p><div class="grid"></div>`
      : removal
      ? `<h2>📦 Забрать холодильник</h2><p class="sub">Выберите модель, которую нужно снять с точки</p><div class="grid"></div>`
      : `<h2>🧊 Visibility</h2><p class="sub">Выберите модель холодильника</p>
        <button class="row" id="pick"><span class="ico">📦</span><span class="t">Забрать холодильник<small>Запрос на снятие оборудования с точки</small></span><span class="arr">›</span></button>${team === 'musk' ? `
        <button class="row" id="repair"><span class="ico">🔧</span><span class="t">Ремонт холодильника<small>Заявка на ремонт оборудования</small></span><span class="arr">›</span></button>` : ''}
        <p class="sub" style="margin-top:14px">Поставить холодильник</p><div class="grid"></div>`;
    el.querySelector('#pick')?.addEventListener('click', () => go('fridges', { team, removal: true }));
    el.querySelector('#repair')?.addEventListener('click', () => go('fridges', { team, repair: true }));
    const grid = el.querySelector('.grid');
    const models = team === 'musk' ? C.musketeerFridgeModels : C.fridgeModels;
    models.forEach(m => grid.appendChild(tile(m, () => go(repair ? 'repairForm' : removal ? 'removalForm' : 'visForm', { model: m, team }))));
  },

  repairForm(el, { model, team = 'musk' }) {
    const section = team === 'musk' ? '⚔️ MUSKETEER TEAM' : '👑 VIP PROGRAMM';
    formScreen(el, {
      title: '🔧 Заявка на ремонт', chip: `${model.icon} ${model.name}`,
      fields: C.repairFields,
      uploads: [{ label: 'Фото холодильника и поломки', hint: 'Необязательно · общий вид и что сломано', accept: 'image/*', required: false, multiple: true }],
      report: { title: `${section} · Ремонт холодильника`, repair: true, fields: { 'Модель холодильника': model.name } },
    });
  },

  removalForm(el, { model, team = 'vip' }) {
    const section = team === 'musk' ? '⚔️ MUSKETEER TEAM' : '👑 VIP PROGRAMM';
    formScreen(el, {
      title: '📦 Запрос на снятие оборудования', chip: `${model.icon} ${model.name}`,
      fields: C.removalFields,
      uploads: [
        { label: 'Фото гувохнома', hint: 'Не обязательно, можно несколько фото', accept: 'image/*', multiple: true },
        { label: 'Фото холодильника на точке', hint: 'Не обязательно, можно несколько фото', accept: 'image/*', multiple: true },
      ],
      report: { title: `${section} · Visibility · Снятие холодильника`, doc: 'removal', fields: { 'Модель холодильника': model.name } },
    });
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
      <h2>📍 Go to Point</h2><p class="sub">Заполните данные точки и выберите запросы</p>
      <div class="card">
        <div class="field"><label>ID Outlets <span class="req">*</span></label><input id="gId" placeholder="ID торговой точки"></div>
        <div class="field"><label>Название точки <span class="req">*</span></label><input id="gName" placeholder="Например, LEMONFIT MIROBAD"></div>
        <div class="field"><label>Юридическое название <span class="req">*</span></label><input id="gLegal" placeholder="ИП или ООО"></div>
        <div class="field"><label>Дата <span class="req">*</span></label><input id="gDate" type="date"></div>
        <div class="field" style="margin:0"><label>Прислать геолокацию <span class="req">*</span></label>
          <button class="geo-btn" id="gGeo">📍 Прислать геолокацию</button>
          <input id="gGeoText" style="margin-top:8px" placeholder="или вставьте ссылку на карту / координаты">
          <div class="geo-info" id="gGeoInfo" hidden></div>
        </div>
      </div>
      <p class="sub" style="margin:18px 0 10px">Запросы и скидки</p>
      <div class="offers"></div>
      <div class="total" id="gTotal">Итоговая скидка: <b>0%</b></div>
      <button class="btn" id="gSend">Отправить</button>`;

    let geo = null;
    const chosen = new Set();
    el.querySelector('#gDate').value = todayStr();
    const info = el.querySelector('#gGeoInfo');
    const geoBtn = el.querySelector('#gGeo');
    geoBtn.onclick = async () => {
      geoBtn.disabled = true; geoBtn.textContent = 'Определяем местоположение…';
      try {
        geo = await getLocation();
        showGeo();
        geoBtn.textContent = '📍 Обновить локацию';
        tg?.HapticFeedback?.notificationOccurred('success');
      } catch (e) {
        toast(e.message);
        geoBtn.textContent = '📍 Прислать геолокацию';
      }
      geoBtn.disabled = false;
    };

    const showGeo = () => {
      info.hidden = false;
      const url = mapUrl(geo);
      info.innerHTML = `✅ ${geo.lat.toFixed(6)}, ${geo.lon.toFixed(6)} · <a href="${url}" target="_blank">на карте</a>`;
    };
    el.querySelector('#gGeoText').oninput = e => {
      const p = parseCoords(e.target.value);
      if (p) { geo = p; showGeo(); }
    };

    const totalEl = el.querySelector('#gTotal b');
    const updateTotal = () => {
      const sum = C.goToPointOffers.filter(o => chosen.has(o.id)).reduce((a, o) => a + o.discount, 0);
      totalEl.textContent = sum ? `−${sum}%` : '0%';
    };
    const box = el.querySelector('.offers');
    C.goToPointOffers.forEach(o => {
      const c = document.createElement('button');
      c.className = 'offer';
      c.innerHTML = `<div class="pic"><img src="${o.img}" alt=""></div>
        <div class="t">${esc(o.name)}</div><div class="disc">−${o.discount}%</div><div class="check">✓</div>`;
      c.onclick = async () => {
        if (chosen.has(o.id)) { chosen.delete(o.id); c.classList.remove('on'); updateTotal(); return; }
        if (o.confirm && !(await confirmDialog(o.confirm))) return;
        chosen.add(o.id); c.classList.add('on'); updateTotal();
        tg?.HapticFeedback?.impactOccurred('light');
      };
      box.appendChild(c);
    });

    const btn = el.querySelector('#gSend');
    btn.onclick = async () => {
      const outletId = el.querySelector('#gId').value.trim();
      if (!outletId) return toast('Заполните поле «ID Outlets»');
      const name = el.querySelector('#gName').value.trim();
      const legal = el.querySelector('#gLegal').value.trim();
      if (!name) return toast('Заполните поле «Название точки»');
      if (!legal) return toast('Заполните поле «Юридическое название»');
      const date = el.querySelector('#gDate').value;
      if (!date) return toast('Укажите дату');
      if (!geo) return toast('Пришлите геолокацию точки');
      if (!chosen.size) return toast('Выберите хотя бы один запрос');
      const picked = C.goToPointOffers.filter(o => chosen.has(o.id));
      const sum = picked.reduce((a, o) => a + o.discount, 0);
      const fields = {
        'ID Outlets': outletId,
        'Название точки': name,
        'Юридическое название': legal,
        'Дата': ruDate(date),
        'Геолокация': `${geo.lat.toFixed(6)}, ${geo.lon.toFixed(6)} — ${mapUrl(geo)}`,
      };
      picked.forEach(o => { fields[o.name] = `✅ −${o.discount}%`; });
      fields['Итоговая скидка'] = `−${sum}%`;
      btn.disabled = true; btn.textContent = 'Отправка…';
      try {
        await requestWriteAccess(); // чтобы бот мог присылать напоминания о проверке
        const reportId = await submitReport({ title: '📍 VIP PROGRAMM · Go to Point', fields, location: geo, goToPoint: true, date, offers: picked.map(o => o.id) }, []);
        stack.pop(); go('success', { reportId });
      } catch (e) {
        toast(e.message); btn.disabled = false; btn.textContent = 'Отправить';
      }
    };
  },

  async checks(el, { openKey } = {}) {
    el.innerHTML = `<h2>✅ Проверка точек</h2>
      <p class="sub">Точки из Go to Point проверяются раз в 2 недели. Бот напомнит в Telegram, когда придёт срок.</p>
      <div class="olist"><div class="card">Загрузка…</div></div>`;
    const box = el.querySelector('.olist');
    try {
      const r = await fetch('/api/my-outlets', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: tg?.initData || '' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Не удалось загрузить точки');
      if (!j.outlets.length) {
        box.innerHTML = `<div class="card">У вас пока нет точек. Заполните <b>Go to Point</b>, и точка появится здесь.</div>`;
        return;
      }
      box.innerHTML = '';
      j.outlets.forEach(o => {
        const badge = o.state === 'overdue' ? `<span class="st bad">Просрочено ${-o.daysLeft} дн.</span>`
          : o.state === 'today' ? `<span class="st warn">Сегодня</span>`
          : `<span class="st ok">Через ${o.daysLeft} дн.</span>`;
        const c = document.createElement('div'); c.className = 'card ocard';
        c.innerHTML = `<div class="ohead"><b>${esc(o.name)}</b>${badge}</div>
          <div class="ometa">${o.outletId ? 'ID ' + esc(o.outletId) + ' · ' : ''}${esc(o.legal)}</div>
          ${o.offers.length ? `<div class="ometa">Скидка: <b>−${o.currentDiscount}%</b>${o.currentDiscount < o.discount ? ` (была −${o.discount}%)` : ''}</div>` : ''}
          <div class="ometa">Следующая проверка: <b>${ruDate(o.nextCheck)}</b>${o.lastCheck ? ' · последняя: ' + ruDate(o.lastCheck) : ''}</div>
          <button class="btn">📷 Проверить</button>
          <button class="btn ghost danger rm">🗑 Удалить из VIP</button>`;
        c.querySelector('.btn').onclick = () => go('checkForm', { outlet: o });
        c.querySelector('.rm').onclick = async (ev) => {
          if (!(await confirmDialog(`Удалить точку «${o.name}» из VIP? Проверки и напоминания по ней прекратятся.`))) return;
          ev.target.disabled = true;
          const r = await api('/api/remove-outlet', { key: o.key });
          if (!r.ok) { ev.target.disabled = false; return toast(r.error || 'Не удалось удалить'); }
          tg?.HapticFeedback?.notificationOccurred('success');
          toast('Точка удалена из VIP');
          c.remove();
          if (!box.querySelector('.ocard')) box.innerHTML = `<div class="card">У вас пока нет точек. Заполните <b>Go to Point</b>, и точка появится здесь.</div>`;
        };
        box.appendChild(c);
      });
      const target = openKey && j.outlets.find(o => o.key === openKey);
      if (target) go('checkForm', { outlet: target });
    } catch (e) {
      box.innerHTML = `<div class="card">${esc(e.message)}</div>`;
    }
  },

  checkForm(el, { outlet }) {
    el.innerHTML = `<h2>📷 Проверка точки</h2><div class="chip">${esc(outlet.name)}${outlet.outletId ? ' · ID ' + esc(outlet.outletId) : ''}</div>
      <label class="upload"><span class="ico">📷</span><span class="t">Фото с точки <span style="color:#ef4444">*</span><small>Можно несколько фото</small></span>
        <input type="file" accept="image/*" multiple></label>
      <p class="sub" style="margin:16px 0 8px">Что в наличии на точке</p>
      <div class="card presence"></div>
      <div class="card"><div class="field" style="margin:0"><label>Комментарий</label><textarea placeholder="Что изменилось на точке"></textarea></div></div>
      <button class="btn">Отметить: точка проверена</button>`;
    let files = [];
    const answers = {};
    const pbox = el.querySelector('.presence');
    C.checkPresence.forEach(q => {
      const r = document.createElement('div'); r.className = 'yn';
      r.innerHTML = `<span>${esc(q.name)}</span><div><button data-v="1">Да</button><button data-v="0">Нет</button></div>`;
      r.querySelectorAll('button').forEach(b => b.onclick = () => {
        answers[q.id] = b.dataset.v === '1';
        r.querySelectorAll('button').forEach(x => x.className = '');
        b.className = answers[q.id] ? 'yes' : 'no';
        tg?.HapticFeedback?.selectionChanged();
      });
      pbox.appendChild(r);
    });
    const up = el.querySelector('.upload'), input = up.querySelector('input');
    input.onchange = () => {
      files = [...input.files];
      up.classList.toggle('done', files.length > 0);
      up.querySelector('small').textContent = files.length ? `Выбрано фото: ${files.length}` : 'Можно несколько фото';
      up.querySelector('img')?.remove();
      if (files[0]) { const i = document.createElement('img'); i.src = URL.createObjectURL(files[0]); up.appendChild(i); }
    };
    const btn = el.querySelector('.btn');
    btn.onclick = async () => {
      if (!files.length) return toast('Добавьте фото с точки');
      const miss = C.checkPresence.find(q => typeof answers[q.id] !== 'boolean');
      if (miss) return toast(`Ответьте: ${miss.name}`);
      btn.disabled = true; btn.textContent = 'Отправка…';
      try {
        const fd = new FormData();
        fd.append('initData', tg?.initData || '');
        fd.append('key', outlet.key);
        fd.append('comment', el.querySelector('textarea').value.trim());
        fd.append('presence', JSON.stringify(answers));
        for (const f of files) fd.append('files', await shrink(f), f.name);
        const r = await fetch('/api/check', { method: 'POST', body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || 'Не удалось отправить');
        tg?.HapticFeedback?.notificationOccurred('success');
        stack.pop(); stack.pop(); go('success', { reportId: j.reportId, note: `Скидка точки: −${j.discount}%. Следующая проверка: ${ruDate(j.nextCheck)}` });
      } catch (e) {
        toast(e.message); btn.disabled = false; btn.textContent = 'Отметить: точка проверена';
      }
    };
  },

  event(el) {
    el.innerHTML = `
      <div class="ev-banner big-head"><span class="lights"></span><b>EVENTS &amp; FESTIVALS</b><span>On Premise Events &amp; Festivals</span></div>
      <button class="ev-book" data-go="eventBook"><img src="img/event-bar.webp" alt="">
        <span class="t"><b>Забронировать оборудование</b><small>Бары, кулеры, DJ-оборудование и другое</small></span><span class="arr">›</span></button>
      <h3 class="ev-h">📣 Ближайшие мероприятия</h3>
      <div class="ev-upcoming"><div class="card">Загрузка…</div></div>
      <h3 class="ev-h">📊 Проведено мероприятий</h3>
      <div class="ev-charts"></div>`;
    bindGo(el);
    screens.eventOverview(el);
  },

  async eventOverview(el) {
    const up = el.querySelector('.ev-upcoming'), ch = el.querySelector('.ev-charts');
    const r = await api('/api/event-overview', {});
    if (!r.ok) { up.innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
    const monthRu = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    const dayLabel = s => { const [d] = s.split('T'); const [, m, dd] = d.split('-'); return { day: +dd, mon: monthRu[+m - 1] }; };
    up.innerHTML = r.upcoming.length ? r.upcoming.map(e => {
      const a = dayLabel(e.start), same = e.start.slice(0, 10) === e.end.slice(0, 10);
      return `<button class="ev-ann" data-key="${esc(e.key)}"><div class="ev-date"><b>${a.day}</b><span>${a.mon}</span></div>
        <div class="ev-info"><b>${esc(e.title)}</b><small>${same ? ruDT(e.start) + ' – ' + e.end.slice(11) : ruDT(e.start) + ' → ' + ruDT(e.end)}${e.dept ? ' · ' + esc(e.dept) : ''}</small>
        <span class="ev-st ${e.accepted ? 'ok' : 'wait'}">${e.accepted ? '✅ В работе: ' + esc(e.accepted) : '⏳ Ждёт подтверждения'}</span></div>
        <span class="arr">›</span></button>`;
    }).join('') : '<div class="card">Пока нет запланированных мероприятий. Они появятся здесь после бронирования оборудования.</div>';
    up.querySelectorAll('.ev-ann').forEach(b => b.onclick = () => go('eventDetail', { key: b.dataset.key }));
    ch.innerHTML = r.stats.map((s, i) => {
      const max = Math.max(1, ...s.months.map(m => m.count));
      return `<div class="card ev-chart c${i}"><div class="ev-chart-head"><b>${esc(s.dept)}</b><span><b>${s.total}</b> проведено${s.upcoming ? ` · ${s.upcoming} впереди` : ''}</span></div>
        <div class="bars">${s.months.map(m => `<div class="bar"><span class="v">${m.count || ''}</span><i style="height:${Math.round(m.count / max * 100)}%"></i><em>${monthRu[+m.month.slice(5) - 1]}</em></div>`).join('')}</div></div>`;
    }).join('');
  },

  // Мероприятие из афиши: изменить оборудование или отменить
  async eventDetail(el, { key }) {
    el.innerHTML = '<div class="card">Загрузка…</div>';
    const r = await api('/api/event-get', { key });
    if (!r.ok) { el.innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
    const b = r.booking, cart = Object.fromEntries((b.items || []).filter(i => i.id !== 'other').map(i => [i.id, i.qty]));
    const other = (b.items || []).find(i => i.id === 'other');
    const mine = String(b.userId) === String(user?.id);
    el.innerHTML = `<h2>🎉 ${esc(b.title || 'Мероприятие')}</h2>
      <div class="card ev-meta">
        <div class="field"><label>🛠 Монтаж</label><input id="m1" type="datetime-local" value="${b.start}"></div>
        <div class="field"><label>📦 Демонтаж</label><input id="m2" type="datetime-local" value="${b.end}"></div>
        ${b.dept ? `<div>🏢 Отдел: <b>${esc(b.dept)}</b></div>` : ''}
        ${b.userName ? `<div>👤 Бронировал: <b>${esc(b.userName)}</b></div>` : ''}
        <div>${b.accepted ? `✅ Принято в работу: <b>${esc(b.accepted.name)}</b>` : '⏳ Ещё не принято в работу'}</div>
      </div>
      <p class="sub">Оборудование: измените количество, добавьте или уберите позиции. Под названием указано, сколько можно взять на это время.</p>
      <div class="card eq-list"></div>
      <button class="btn sticky-next save">Сохранить изменения</button>
      ${mine ? '<button class="btn ghost danger cancel-ev">❌ Отменить мероприятие</button>'
        : `<p class="sub" style="text-align:center;margin-top:10px">Отменить мероприятие может только ${esc(b.userName || 'тот, кто его создал')}</p>`}`;
    const list = el.querySelector('.eq-list'), m1 = el.querySelector('#m1'), m2 = el.querySelector('#m2');
    let otherState = other || {};
    const renderList = items => {
      list.innerHTML = '';
      const sorted = [...items].sort((x, y) => (cart[y.id] ? 1 : 0) - (cart[x.id] ? 1 : 0));
      sorted.forEach(it => {
        const row = document.createElement('div'); row.className = 'eq-row';
        row.innerHTML = `<div class="eq-name">${esc(it.name)}${it.isNew ? ' <span class="eq-new">NEW</span>' : ''}<small>можно: ${it.available.toLocaleString('ru-RU')}</small></div>
          <div class="eq-qty"><button class="qbtn" data-d="-1">−</button><input type="number" min="0" max="${it.available}" inputmode="numeric" value="${cart[it.id] || 0}"><button class="qbtn" data-d="1">+</button></div>`;
        const inp = row.querySelector('input');
        const over = (cart[it.id] || 0) > it.available;
        if (over) { row.classList.add('busy'); row.querySelector('small').textContent = `на это время можно только ${it.available} — уменьшите`; }
        else if (!it.available && !cart[it.id]) { row.classList.add('busy'); row.querySelectorAll('button, input').forEach(x => x.disabled = true); row.querySelector('small').textContent = 'занято в это время'; }
        const set = v => {
          v = parseInt(v, 10) || 0;
          if (v > it.available) toast(`${it.name}: можно только ${it.available}`);
          v = Math.max(0, Math.min(it.available, v));
          inp.value = v; cart[it.id] = v; row.classList.toggle('on', v > 0); row.classList.remove('busy');
        };
        row.querySelectorAll('.qbtn').forEach(x => x.onclick = () => { set((parseInt(inp.value, 10) || 0) + Number(x.dataset.d)); tg?.HapticFeedback?.selectionChanged(); });
        inp.onchange = () => set(inp.value);
        row.classList.toggle('on', (cart[it.id] || 0) > 0);
        list.appendChild(row);
      });
      const hasOther = (cart.other ?? otherState.qty ?? 0) > 0;
      list.insertBefore(otherRow(cart, { name: cart.otherName ?? otherState.name, qty: cart.other ?? otherState.qty }), hasOther ? list.firstChild : null);
    };
    renderList(r.items);
    const reload = async () => {
      if (!m1.value || !m2.value) return;
      if (m2.value <= m1.value) return toast('Демонтаж должен быть позже монтажа');
      const rr = await api('/api/event-get', { key, start: m1.value, end: m2.value });
      if (!rr.ok) return toast(rr.error || 'Не удалось проверить склад');
      renderList(rr.items);
      if (rr.items.some(it => (cart[it.id] || 0) > it.available)) toast('На новое время часть оборудования занята — уменьшите количество');
    };
    m1.onchange = reload; m2.onchange = reload;
    const save = el.querySelector('.save');
    save.onclick = async () => {
      if (!m1.value || !m2.value || m2.value <= m1.value) return toast('Проверьте монтаж и демонтаж');
      if (cart.other > 0 && !cart.otherName) return toast('Впишите название для «Другое»');
      const items = Object.entries(cart).filter(([id, q]) => !['other', 'otherName', 'onChange'].includes(id) && typeof q === 'number').map(([id, qty]) => ({ id, qty }));
      if (cart.other > 0) items.push({ id: 'other', qty: cart.other, name: cart.otherName });
      save.disabled = true; save.textContent = 'Сохраняем…';
      const res = await api('/api/event-update', { key, items, start: m1.value.slice(0, 16), end: m2.value.slice(0, 16) });
      save.disabled = false; save.textContent = 'Сохранить изменения';
      if (!res.ok) return toast(res.error || 'Не удалось сохранить');
      tg?.HapticFeedback?.notificationOccurred('success');
      toast('Изменения сохранены'); back();
    };
    if (el.querySelector('.cancel-ev')) el.querySelector('.cancel-ev').onclick = async () => {
      if (!(await confirmDialog(`Отменить мероприятие «${b.title || 'Мероприятие'}»? Забронированное оборудование освободится.`))) return;
      const res = await api('/api/event-cancel', { key });
      if (!res.ok) return toast(res.error || 'Не удалось отменить');
      tg?.HapticFeedback?.notificationOccurred('success');
      toast('Мероприятие отменено'); back();
    };
  },

  // Шаг 1: дата и время монтажа и демонтажа (от них зависит, что свободно)
  eventBook(el) {
    const t = todayStr() + 'T00:00';
    el.innerHTML = `<h2>🎉 Бронирование оборудования</h2>
      <p class="sub">Укажите монтаж и демонтаж: покажем, что свободно на это время.</p>
      <div class="card">
        <div class="field"><label>Дата и время монтажа <span class="req">*</span></label><input id="d1" type="datetime-local" min="${t}"></div>
        <div class="field" style="margin:0"><label>Дата и время демонтажа <span class="req">*</span></label><input id="d2" type="datetime-local" min="${t}"></div>
      </div>
      <button class="btn">Показать свободное оборудование</button>`;
    const d1 = el.querySelector('#d1'), d2 = el.querySelector('#d2'), btn = el.querySelector('.btn');
    d1.onchange = () => { d2.min = d1.value || t; };
    btn.onclick = async () => {
      if (!d1.value) return toast('Укажите дату и время монтажа');
      if (!d2.value) return toast('Укажите дату и время демонтажа');
      if (d2.value <= d1.value) return toast('Демонтаж должен быть позже монтажа');
      btn.disabled = true; btn.textContent = 'Проверяем склад…';
      const r = await api('/api/event-availability', { start: d1.value, end: d2.value });
      btn.disabled = false; btn.textContent = 'Показать свободное оборудование';
      if (!r.ok) return toast(r.error || 'Не удалось загрузить остатки');
      go('eventEquip', { start: d1.value.slice(0, 16), end: d2.value.slice(0, 16), items: r.items });
    };
  },

  // Шаг 2: выбор оборудования и количества (можно несколько позиций)
  eventEquip(el, { start, end, items }) {
    const cart = {};
    const dates = `${ruDT(start)} → ${ruDT(end)}`;
    el.innerHTML = `<h2>🎉 Оборудование</h2><div class="chip">📅 ${dates}</div>
      <p class="sub">Под названием указано, сколько свободно с монтажа до демонтажа.</p>
      <div class="card eq-list"></div>
      <button class="btn sticky-next">Далее</button>`;
    const list = el.querySelector('.eq-list'), next = el.querySelector('.sticky-next');
    const upd = () => { const k = Object.entries(cart).filter(([id, n]) => id !== 'otherName' && typeof n === 'number' && n > 0).length; next.textContent = k ? `Далее · выбрано позиций: ${k}` : 'Далее'; };
    items.forEach(it => {
      const r = document.createElement('div'); r.className = 'eq-row' + (it.available ? '' : ' busy');
      const note = it.available ? `свободно: ${it.available.toLocaleString('ru-RU')}${it.booked ? ` из ${it.stock.toLocaleString('ru-RU')}` : ''}` : 'занято в это время';
      r.innerHTML = `<div class="eq-name">${esc(it.name)}${it.isNew ? ' <span class="eq-new">NEW</span>' : ''}<small>${note}</small></div>
        <div class="eq-qty"><button class="qbtn" data-d="-1">−</button><input type="number" min="0" max="${it.available}" inputmode="numeric" value="0"><button class="qbtn" data-d="1">+</button></div>`;
      const inp = r.querySelector('input');
      r.querySelectorAll('button, input').forEach(x => x.disabled = !it.available);
      const set = v => {
        v = parseInt(v, 10) || 0;
        if (v > it.available) toast(`${it.name}: свободно только ${it.available}`);
        v = Math.max(0, Math.min(it.available, v));
        inp.value = v; cart[it.id] = v; r.classList.toggle('on', v > 0); upd();
      };
      r.querySelectorAll('.qbtn').forEach(b => b.onclick = () => { set((parseInt(inp.value, 10) || 0) + Number(b.dataset.d)); tg?.HapticFeedback?.selectionChanged(); });
      inp.onchange = () => set(inp.value);
      list.appendChild(r);
    });
    cart.onChange = upd;
    list.appendChild(otherRow(cart));
    next.onclick = () => {
      const chosen = items.filter(it => cart[it.id] > 0).map(it => ({ id: it.id, name: it.name, qty: cart[it.id] }));
      if (cart.other > 0) {
        if (!cart.otherName) return toast('Впишите название для «Другое»');
        chosen.push({ id: 'other', name: cart.otherName, qty: cart.other });
      }
      if (!chosen.length) return toast('Выберите хотя бы одну позицию');
      go('eventDept', { start, end, chosen });
    };
  },

  // Шаг 3: выбор отдела, только потом форма заявки
  eventDept(el, { start, end, chosen }) {
    el.innerHTML = `<h2>🎉 Данные мероприятия</h2><p class="sub">Выберите отдел</p><div class="depts"></div>`;
    const box = el.querySelector('.depts');
    C.eventDepartments.forEach(d => {
      const b = document.createElement('button'); b.className = 'row';
      b.innerHTML = `<span class="ico">🏢</span><span class="t">${esc(d)}</span><span class="arr">›</span>`;
      b.onclick = () => go('eventBookForm', { start, end, chosen, dept: d });
      box.appendChild(b);
    });
  },

  // Шаг 4: форма заявки
  eventBookForm(el, { start, end, chosen, dept }) {
    formScreen(el, {
      title: '🎉 Заявка на оборудование', chip: `${dept} · позиций: ${chosen.length}`,
      fields: C.eventBookFields,
      uploads: [],
      report: { title: '🎉 EVENT · Бронирование оборудования', fields: { 'Отдел': dept },
        eventBooking: { start, end, items: chosen.map(c => ({ id: c.id, qty: c.qty, ...(c.id === 'other' ? { name: c.name } : {}) })) } },
    });
  },

  university(el) {
    el.innerHTML = `
      <div class="success"><img src="img/icon-university.png" alt="" style="width:140px;border-radius:50%;background:#fff">
      <h2 style="margin-top:12px">UNIVERSITY EXECUTION</h2>
      <p class="sub">Раздел в разработке. Скоро здесь появятся формы и материалы.</p></div>`;
  },

  cocktails(el) {
    const pages = Array.from({ length: 7 }, (_, i) => `cocktail/page-${i + 1}.webp`);
    el.innerHTML = `<h2>🍹 Cocktail Book 2026</h2>
      <p class="sub">Нажмите на страницу, чтобы открыть её крупно</p>
      <div class="book">${pages.map(p => `<img src="${p}" alt="" loading="lazy" data-src="${p}">`).join('')}</div>
      <button class="btn" id="pdf">📄 Открыть PDF целиком</button>`;
    const abs = p => new URL(p, location.href).href;
    const open = url => (tg?.openLink ? tg.openLink(url) : window.open(url, '_blank'));
    el.querySelectorAll('.book img').forEach(i => i.onclick = () => open(abs(i.dataset.src)));
    el.querySelector('#pdf').onclick = () => open(abs('cocktail/cocktail-book-2026.pdf'));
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
      report: { title: '⚔️ MUSKETEER TEAM · POSM', fields: { 'Материал': material.name, ...extra } },
    });
  },

  // Вход в Musketeer team по паролю (запоминается на этом телефоне)
  async muskLock(el) {
    const saved = localStorage.getItem('muskToken');
    if (saved) {
      el.innerHTML = '<div class="card">Проверка доступа…</div>';
      const r = await api('/api/unlock', { token: saved });
      if (r.ok) { stack.pop(); return go('musketeer'); }
      localStorage.removeItem('muskToken');
    }
    el.innerHTML = `
      <div class="success" style="padding:24px 10px 10px"><img src="img/icon-musketeer.png" alt="" style="width:120px;border-radius:20px">
      <h2 style="margin-top:14px">Musketeer team</h2><p class="sub">Раздел защищён паролем</p></div>
      <div class="card"><div class="field" style="margin:0"><label>Пароль</label>
        <input id="mPass" type="password" autocomplete="current-password" placeholder="Введите пароль"></div></div>
      <button class="btn" id="mGo">Войти</button>`;
    const inp = el.querySelector('#mPass'), btn = el.querySelector('#mGo');
    const submit = async () => {
      if (!inp.value.trim()) return toast('Введите пароль');
      btn.disabled = true;
      const r = await api('/api/unlock', { password: inp.value });
      btn.disabled = false;
      if (!r.ok) { tg?.HapticFeedback?.notificationOccurred('error'); inp.value = ''; return toast(r.error || 'Неверный пароль'); }
      localStorage.setItem('muskToken', r.token);
      tg?.HapticFeedback?.notificationOccurred('success');
      stack.pop(); go('musketeer');
    };
    btn.onclick = submit;
    inp.onkeydown = e => { if (e.key === 'Enter') submit(); };
    setTimeout(() => inp.focus(), 300);
  },

  musketeer(el) {
    el.innerHTML = `
      <h2>⚔️ Musketeer team</h2><p class="sub">Выберите вид работы</p>
      <button class="row" id="v"><span class="ico">🧊</span><span class="t">Visibility<small>Холодильники в торговых точках</small></span><span class="arr">›</span></button>
      <button class="row" id="p"><span class="ico"><img src="img/icon-posm.png" alt=""></span><span class="t">POSM<small>Размещение рекламных материалов</small></span><span class="arr">›</span></button>
      <button class="row" id="h5"><span class="ico"><img src="img/icon-h5.webp" alt=""></span><span class="t">H5<small>Мои KPI: пять показателей</small></span><span class="arr">›</span></button>
      <button class="row" id="sap"><span class="ico">📊</span><span class="t">SAP<small>Отчёты в SAP Analytics Cloud</small></span><span class="arr">↗</span></button>
      <button class="row" id="sales"><span class="ico">📈</span><span class="t">Sales 2026<small>Продажи по точкам Хореки: год и месяцы</small></span><span class="arr">›</span></button>
      <button class="row" id="smp"><span class="ico"><img src="img/icon-sampling.webp" alt=""></span><span class="t">Sampling<small>Остаток продукта, приход и списания на эвенты</small></span><span class="arr">›</span></button>
      <button class="banner-btn" id="cb" style="margin-top:12px"><img src="img/cocktail-banner.webp" alt="Cocktail Book"></button>`;
    el.querySelector('#v').onclick = () => go('fridges', { team: 'musk' });
    el.querySelector('#p').onclick = () => go('posm');
    el.querySelector('#h5').onclick = () => go('h5');
    el.querySelector('#sap').onclick = () => go('sap');
    el.querySelector('#sales').onclick = () => go('sales');
    el.querySelector('#smp').onclick = () => go('sampling');
    el.querySelector('#cb').onclick = () => go('cocktails');
  },

  // Sampling: остаток Red Bull Energy Drink, приход и отчёт, куда потрачен продукт
  async sampling(el) {
    el.innerHTML = '<h2>🥫 Sampling</h2><p class="sub">Red Bull Energy Drink</p><div id="sb"><div class="card">Загрузка…</div></div>';
    const box = el.querySelector('#sb'), r = await salesApi('/api/sampling', {});
    if (!r.ok) { box.innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
    const outs = r.ops.filter(o => o.type === 'out'), ins = r.ops.filter(o => o.type === 'in'), evs = smpEvents(r.ops);
    box.innerHTML = `
      <div class="card smp-bal"><span>Остаток</span><b>${salesNum(r.balance)}</b><span>${smpCans(r.balance)}</span>
        <p>Начальный ${salesNum(r.start)} · приход +${salesNum(r.totalIn)} · потрачено ${r.totalOut ? '−' : ''}${salesNum(r.totalOut)}</p></div>
      <div class="smp-act"><button class="btn" id="si">📥 Записать приход</button><button class="btn out" id="so">📤 Списать на эвент</button></div>
      <button class="row" id="se"><span class="ico">🎉</span><span class="t">Список эвентов<small>${evs.length ? `Эвентов: ${evs.length} · ${salesNum(r.totalOut)} ${smpCans(r.totalOut)}` : 'Пока нет списаний'}</small></span><span class="arr">›</span></button>
      <div class="s-h">Куда потрачен продукт</div>
      ${outs.slice(0, 10).map(smpRow).join('') || '<div class="card">Списаний пока нет. Они появятся здесь после первого эвента.</div>'}
      ${outs.length > 10 ? `<div class="s-h">Показаны последние 10 из ${outs.length}. Все записи есть в списке эвентов.</div>` : ''}
      ${ins.length ? `<details${ins.length <= 3 ? ' open' : ''}><summary class="s-h">Приход · записей: ${ins.length}</summary>${ins.map(smpRow).join('')}</details>` : ''}`;
    box.querySelector('#si').onclick = () => go('samplingForm', { type: 'in' });
    box.querySelector('#so').onclick = () => go('samplingForm', { type: 'out', balance: r.balance });
    box.querySelector('#se').onclick = () => go('samplingEvents');
    smpBind(box, r.ops);
  },

  // Запись прихода или списания
  samplingForm(el, { type, balance }) {
    const out = type === 'out', id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const me = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '', req = '<span class="req">*</span>';
    el.innerHTML = `<h2>${out ? '📤 Списать на эвент' : '📥 Записать приход'}</h2>
      <p class="sub">${out ? `На остатке ${salesNum(balance)} ${smpCans(balance)}` : 'Количество прибавится к остатку'}</p>
      ${out ? '<div id="bk"></div>' : ''}
      <div class="card">
        ${out ? `<div class="field"><label>Название эвента ${req}</label><input id="fe" maxlength="120" placeholder="Например, City Fest 2027"></div>` : ''}
        <div class="field"><label>Количество банок ${req}</label><input id="fq" type="number" inputmode="numeric" min="1" step="1" placeholder="шт."></div>
        ${out ? `<div class="field"><label>Ответственный ${req}</label><input id="fr" maxlength="100" value="${esc(me)}" placeholder="Имя и фамилия"></div>` : ''}
        <div class="field"><label>Дата ${req}</label><input id="fd" type="date" max="${todayStr()}" value="${todayStr()}"></div>
        <div class="field" style="margin:0"><label>Комментарий</label><textarea id="fc" maxlength="300"></textarea></div>
      </div>
      <button class="btn" id="fs">${out ? 'Списать' : 'Записать приход'}</button>`;
    const $ = s => el.querySelector(s), val = s => $(s)?.value.trim() || '';
    if (out) salesApi('/api/sampling', { action: 'booked' }).then(r => {
      if (!r.ok || !r.events.length) return;
      $('#bk').innerHTML = `<div class="s-h">Из раздела Events, нажмите, чтобы подставить:</div><div class="s-chips">${r.events.map((e, i) => `<button class="s-chip" data-e="${i}">${esc(e.title)}</button>`).join('')}</div>`;
      $('#bk').querySelectorAll('[data-e]').forEach(b => b.onclick = () => {
        const e = r.events[+b.dataset.e]; $('#fe').value = e.title; $('#fd').value = e.date;
        $('#bk').querySelectorAll('.on').forEach(x => x.classList.remove('on')); b.classList.add('on');
        tg?.HapticFeedback?.selectionChanged();
      });
    });
    $('#fs').onclick = async () => {
      const qty = val('#fq');
      if (out && !val('#fe')) { $('#fe').focus(); return toast('Укажите название эвента'); }
      if (!/^\d+$/.test(qty) || +qty < 1) { $('#fq').focus(); return toast('Укажите количество банок целым числом'); }
      if (out && !val('#fr')) { $('#fr').focus(); return toast('Укажите ответственного'); }
      if (!val('#fd')) return toast('Укажите дату');
      const btn = $('#fs'), label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Сохраняем…';
      const r = await salesApi('/api/sampling', { action: type, id, qty, date: val('#fd'), event: val('#fe'), responsible: val('#fr'), comment: val('#fc') });
      btn.disabled = false; btn.textContent = label;
      tg?.HapticFeedback?.notificationOccurred(r.ok ? 'success' : 'error');
      if (!r.ok) return toast(r.error || 'Не удалось сохранить');
      toast(`Записано. Остаток: ${salesNum(r.balance)} ${smpCans(r.balance)}`);
      if (el.isConnected) back();
    };
  },

  // Все эвенты и сколько банок на них ушло
  async samplingEvents(el, params) {
    params.q ??= '';
    el.innerHTML = `<h2>🎉 Эвенты</h2><p class="sub">Сколько банок Red Bull Energy Drink потрачено</p>
      <input type="search" class="s-search" placeholder="Название или ответственный" autocomplete="off"><div id="sl"><div class="card">Загрузка…</div></div>`;
    const list = el.querySelector('#sl'), inp = el.querySelector('input'), r = await salesApi('/api/sampling', {});
    if (!r.ok) { list.innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
    const all = smpEvents(r.ops);
    const draw = () => {
      const q = params.q.trim().toLowerCase();
      const shown = all.filter(e => !q || `${e.name} ${e.who.join(' ')}`.toLowerCase().includes(q)), total = shown.reduce((a, e) => a + e.qty, 0);
      list.innerHTML = shown.length
        ? `<div class="s-h">Эвентов: ${shown.length} · всего ${salesNum(total)} ${smpCans(total)}</div>` + shown.map((e, i) =>
          `<button class="row" data-i="${i}"><span class="t">${esc(e.name)}<small>${ruDate(e.ops[0].date)} · ${esc(e.who.join(', '))}</small></span><b class="s-val">${salesNum(e.qty)} ${smpCans(e.qty)}</b></button>`).join('')
        : `<div class="card">${q ? 'Ничего не нашлось.' : 'Пока нет эвентов со списаниями.'}</div>`;
      list.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const e = shown[+b.dataset.i]; e.ops.length > 1 ? go('samplingEvent', { name: e.name }) : go('samplingOp', { o: e.ops[0] }); });
    };
    inp.value = params.q;
    inp.oninput = () => { params.q = inp.value; draw(); };
    draw();
  },

  // Эвент с несколькими списаниями
  async samplingEvent(el, { name }) {
    el.innerHTML = `<h2>🎉 ${esc(name)}</h2><div id="sl"><div class="card">Загрузка…</div></div>`;
    const box = el.querySelector('#sl'), r = await salesApi('/api/sampling', {});
    if (!r.ok) { box.innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
    const e = smpEvents(r.ops).find(x => smpKey(x.name) === smpKey(name));
    box.innerHTML = e ? `<div class="s-h">Всего ${salesNum(e.qty)} ${smpCans(e.qty)}</div>${e.ops.map(smpRow).join('')}` : '<div class="card">Списаний на этот эвент больше нет.</div>';
    smpBind(box, r.ops);
  },

  // Одна запись: подробности и отмена, если ошиблись
  samplingOp(el, { o }) {
    const out = o.type === 'out';
    el.innerHTML = `<h2>${out ? '🎉 ' + esc(o.event) : '📥 Приход'}</h2>
      <div class="card ev-meta">
        <div>🥫 Количество: <b>${out ? '−' : '+'}${salesNum(o.qty)} ${smpCans(o.qty)}</b></div>
        <div>📅 Дата: <b>${ruDate(o.date)}</b></div>
        ${out ? `<div>👤 Ответственный: <b>${esc(o.responsible)}</b></div>` : ''}
        <div>✍️ Записал(а): <b>${esc(o.userName || '—')}</b></div>
        ${o.comment ? `<div>💬 ${esc(o.comment)}</div>` : ''}
      </div>
      ${o.canCancel ? '<button class="btn smp-del">Отменить запись</button>' : ''}`;
    const btn = el.querySelector('.smp-del');
    if (btn) btn.onclick = async () => {
      if (!await confirmDialog(`Отменить запись? ${salesNum(o.qty)} ${smpCans(o.qty)} ${out ? 'вернутся на остаток' : 'будут вычтены из остатка'}.`)) return;
      btn.disabled = true;
      const r = await salesApi('/api/sampling', { action: 'cancel', id: o.id });
      btn.disabled = false;
      if (!r.ok) return toast(r.error || 'Не удалось отменить');
      toast(`Запись отменена. Остаток: ${salesNum(r.balance)} ${smpCans(r.balance)}`);
      if (el.isConnected) back();
    };
  },

  // Sales 2026: поиск точки. params хранит запрос и период, чтобы они остались после «Назад»
  sales(el, params) {
    params.month ??= null; params.metric ??= 'amount'; params.q ??= ''; params.region ??= ''; params.district ??= null; // район: null — любой, '' — не указан
    params.view ??= 'points';
    el.innerHTML = `
      <h2>📈 Sales 2026</h2><p class="sub">Продажи по точкам Хореки</p>
      <button class="row" id="scmp"><span class="ico">📊</span><span class="t">Сравнение с 2025<small>Кто пропал, кто вырос, итоги по месяцам и регионам</small></span><span class="arr">›</span></button>
      <input id="sq" type="search" class="s-search" placeholder="Название, юр. лицо, адрес или ID" autocomplete="off" autocorrect="off" spellcheck="false">
      <div id="sg"></div>
      <div class="s-chips" id="sm"></div>
      <div id="sx"></div>
      <div id="sr"><div class="card">Загрузка…</div></div>
      <div id="su"></div>`;
    const $ = s => el.querySelector(s);
    $('#scmp').onclick = () => { tg?.HapticFeedback?.impactOccurred('light'); go('salesCompare'); };
    const inp = $('#sq'); inp.value = params.q;
    let last = null, seq = 0, timer;

    const drawChips = () => {
      $('#sm').innerHTML = [null, ...MONTHS.keys()].map(m =>
        `<button class="s-chip${m === params.month ? ' on' : ''}" data-m="${m ?? ''}">${m === null ? 'Весь год' : MONTHS[m].slice(0, 3)}</button>`).join('');
      $('#sm').querySelectorAll('button').forEach(b => b.onclick = () => {
        params.month = b.dataset.m === '' ? null : +b.dataset.m;
        drawChips(); inp.value.trim() ? draw() : load();
      });
    };
    // «Точки | Регионы» и фильтр по региону (если в файле был регион)
    const drawRegions = regions => {
      const box = $('#sg');
      inp.style.display = params.view === 'regions' ? 'none' : '';
      if (!regions.length) { params.view = 'points'; params.region = ''; inp.style.display = ''; box.innerHTML = ''; return; }
      const names = regions.map(g => g.name).sort((a, b) => a.localeCompare(b, 'ru'));
      box.innerHTML = `<div class="s-chips">${[['points', 'Точки'], ['regions', 'Регионы']].map(([k, t]) => `<button class="s-chip${params.view === k ? ' on' : ''}" data-v="${k}">${t}</button>`).join('')}</div>`
        + (params.view === 'points' ? `<select class="s-search"><option value="">Все регионы</option>${names.map(n => `<option${n === params.region ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : '')
        + (params.view === 'points' && params.district !== null ? `<div class="s-chips"><button class="s-chip on" id="dx">✕ ${esc(params.district || 'Район не указан')}</button></div>` : '');
      if (box.querySelector('#dx')) box.querySelector('#dx').onclick = () => { params.district = null; load(); };
      box.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { params.view = b.dataset.v; draw(); });
      const sel = box.querySelector('select');
      if (sel) sel.onchange = () => { params.region = sel.value; params.district = null; load(); };
    };
    const drawRegionList = r => {
      const list = r.info.regions.map(g => ({ g, v: salesValue(g, params) })).sort((a, b) => b.v - a.v);
      const total = list.reduce((a, x) => a + x.v, 0);
      const period = params.month === null ? 'за год' : 'за ' + MONTHS[params.month].toLowerCase();
      $('#sr').innerHTML = `<div class="s-h">Регионы ${period} · ${esc(r.info.metrics[params.metric])} · всего ${salesNum(total)}</div>`
        + list.map(({ g, v }, i) => `<button class="row" data-g="${i}"><span class="t">${esc(g.name)}<small>Точек: ${g.count.toLocaleString('ru-RU')} · ${total > 0 ? (v / total * 100).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : 0}%</small></span><b class="s-val">${salesNum(v)}</b></button>`).join('');
      $('#sr').querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
        tg?.HapticFeedback?.impactOccurred('light');
        const g = list[+b.dataset.g].g;
        go('salesOutlet', { o: { ...g, address: `Точек: ${g.count.toLocaleString('ru-RU')}` }, metrics: r.info.metrics, metric: params.metric, region: g.name, month: params.month });
      });
    };
    const draw = () => {
      const r = last;
      if (r.empty) {
        $('#sr').innerHTML = `<div class="card">Продажи ещё не загружены.${r.canUpload ? ' Нажмите кнопку ниже и выберите файл.' : ''}</div>`;
      } else {
        const both = r.info.metrics.amount && r.info.metrics.qty;
        if (!r.info.metrics[params.metric]) params.metric = r.info.metrics.amount ? 'amount' : 'qty';
        $('#sx').innerHTML = both ? salesMetricSwitch(r.info.metrics, params.metric) : '';
        $('#sx').querySelectorAll('button').forEach(b => b.onclick = () => { params.metric = b.dataset.k; inp.value.trim() ? draw() : load(); });
        drawRegions(r.info.regions || []);
        if (params.view === 'regions') return drawRegionList(r), drawFooter(r);
        const searching = !!params.q.trim();
        const row = (o, i) => `<button class="row" data-i="${i}"><span class="t">${esc(o.name || o.id)}<small>${esc([o.legal, o.place, o.address, o.id && 'ID ' + o.id].filter(Boolean).join(' · '))}</small></span><b class="s-val">${salesNum(salesValue(o, params))}</b></button>`;
        const exact = [], near = [];
        r.items.forEach((o, i) => (o.near ? near : exact).push(row(o, i)));
        const period = params.month === null ? 'за год' : 'за ' + MONTHS[params.month].toLowerCase();
        $('#sr').innerHTML = !r.items.length
          ? `<div class="card">${searching ? 'Ничего похожего не нашлось. Попробуйте часть названия или юр. лицо.' : 'За этот период продаж нет.'}</div>`
          : (exact.length ? `<div class="s-h">${searching ? 'Найдено' : 'Топ точек'} ${period} · ${esc(r.info.metrics[params.metric])}</div>${exact.join('')}` : '')
            + (near.length ? `<div class="s-h">Похожие названия</div>${near.join('')}` : '')
            + (searching && r.total > r.items.length ? `<div class="s-h">Показано ${r.items.length} из ${r.total}. Уточните запрос.</div>` : '');
        $('#sr').querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
          tg?.HapticFeedback?.impactOccurred('light');
          go('salesOutlet', { o: r.items[+b.dataset.i], metrics: r.info.metrics, metric: params.metric });
        });
      }
      drawFooter(r);
    };
    const drawFooter = r => {
      $('#su').innerHTML = (r.info ? `<div class="s-h">Точек: ${r.info.count.toLocaleString('ru-RU')} · всего ${salesNum(r.info.total[params.metric] || 0)} ${esc(r.info.metrics[params.metric])} · обновлено ${ruDate(r.info.updatedAt.slice(0, 10))}</div>` : '')
        + (r.canUpload ? `<button class="btn" id="sup">📥 ${r.empty ? 'Загрузить файл продаж' : 'Обновить файл продаж'}</button>` : '')
        + (r.setupId ? `<div class="card">Чтобы загружать продажи, владельцу нужно добавить в Netlify переменную <b>OWNER_IDS</b> со своим Telegram ID и сделать Redeploy. Ваш ID: <b>${esc(r.setupId)}</b></div>` : '');
      const up = $('#sup'); if (up) up.onclick = () => go('salesImport');
    };
    const load = async () => {
      const n = ++seq;
      const r = await salesApi('/api/sales', { q: params.q, month: params.month, metric: params.metric, region: params.region, district: params.district });
      if (n !== seq) return; // пришёл ответ на старый запрос
      if (!r.ok) { $('#sr').innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
      last = r; draw();
    };
    inp.oninput = () => { params.q = inp.value; clearTimeout(timer); timer = setTimeout(load, 250); };
    inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); };
    drawChips(); load();
  },

  // Карточка точки или региона: итог за год и продажи по месяцам
  salesOutlet(el, params) {
    const { o, metrics } = params;
    const v = o[params.metric] || Array(12).fill(0);
    const total = v.reduce((a, b) => a + b, 0), max = Math.max(...v, 0), active = v.filter(x => x > 0).length;
    el.innerHTML = `
      <h2>${esc(o.name || o.id)}</h2><p class="sub">${esc([o.legal, o.place, o.address, o.id && 'ID ' + o.id].filter(Boolean).join(' · '))}</p>
      ${metrics.amount && metrics.qty ? salesMetricSwitch(metrics, params.metric) : ''}
      <div class="ev-stats"><div><b>${salesNum(total)}</b><span>За 2026 год · ${esc(metrics[params.metric])}</span></div>
        <div><b>${salesNum(active ? total / active : 0)}</b><span>В среднем за месяц с продажами (${active} из 12)</span></div></div>
      ${o.id ? `<div class="s-h">ID точки: ${esc(o.id)}</div>` : ''}
      <div class="card">${v.map((x, m) => `<div class="s-month${x ? '' : ' zero'}"><span>${MONTHS[m]}</span>
        <i><u style="width:${max > 0 ? Math.max(0, x / max * 100) : 0}%"></u></i><b>${x ? salesNum(x) : '—'}</b></div>`).join('')}</div>
      ${o.sku ? (() => {
        const list = Object.entries(o.sku).map(([k, x]) => [k, x.reduce((a, b) => a + b, 0)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
        return `<div class="card"><b>По SKU за год, ${esc(metrics.qty || metrics.amount)}</b>${list.map(([k, x]) => `<div class="s-month reg"><span>${esc(k)}</span><b>${salesNum(x)}</b></div>`).join('')}</div>`;
      })() : ''}
      ${params.region ? '<button class="btn" id="pts">Показать точки</button>' : ''}
      ${o.districts?.length ? `<div class="s-h">По районам</div>${o.districts.map((d, i) => ({ d, i, s: salesValue(d, { metric: params.metric, month: null }) })).sort((a, b) => !a.d.name - !b.d.name || b.s - a.s).map(({ d, i, s }) =>
        `<button class="row" data-d="${i}"><span class="t">${esc(d.name || 'Район не указан')}<small>Точек: ${d.count.toLocaleString('ru-RU')}</small></span><b class="s-val">${salesNum(s)}</b></button>`).join('')}` : ''}`;
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      const d = o.districts[+b.dataset.d];
      go('salesOutlet', { o: { ...d, name: d.name || 'Район не указан', address: `${params.region} · точек: ${d.count.toLocaleString('ru-RU')}` }, metrics, metric: params.metric, region: params.region, district: d.name, month: params.month });
    });
    if (params.region) el.querySelector('#pts').onclick = () => go('sales', { region: params.region, district: params.district ?? null, metric: params.metric, month: params.month });
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { params.metric = b.dataset.k; render(); });
  },

  // Сравнение 2025 и 2026: итоги, месяцы, регионы и группы точек. params хранит фильтры для возврата «Назад»
  salesCompare(el, params) {
    params.period ??= 'done'; params.region ??= ''; params.sku ??= ''; params.cat ??= 'lost'; params.q ??= ''; params.sort ??= 'd'; params.limit ??= 30;
    el.innerHTML = `
      <h2>📊 2025 и 2026</h2><p class="sub">Хорека: сравнение продаж по точкам</p>
      <div id="cf"></div><div id="ct"><div class="card">Считаю…</div></div>
      <div id="cs" hidden><input id="cq" type="search" class="s-search" placeholder="Найти точку: название или ID" autocomplete="off" autocorrect="off" spellcheck="false"></div>
      <div id="cl"></div><div id="cu"></div>`;
    const $ = s => el.querySelector(s);
    const inp = $('#cq'); inp.value = params.q;
    let seq = 0, timer;
    const set = p => { Object.assign(params, { limit: 30 }, p); load(); };

    const draw = r => {
      const one = r.months.length === 1, last = r.months[r.months.length - 1], short = m => MONTHS[m].slice(0, 3).toLowerCase();
      const periodName = one ? MONTHS[last].toLowerCase() : `${short(r.months[0])}–${short(last)}`;
      const sum = a => r.months.reduce((x, m) => x + a[m], 0), a = sum(r.y25), b = sum(r.y26);
      const names = r.regions.map(g => g.name).sort((x, y) => x.localeCompare(y, 'ru'));
      const periods = [...(r.partial && r.lastMonth ? [['done', `Янв–${short(r.lastMonth - 1)}`], ['year', 'Весь год']] : [['done', 'Весь год']]), ...MONTHS.map((n, m) => [m, n.slice(0, 3)])];
      $('#cf').innerHTML = `<div class="s-chips">${periods.map(([k, t]) => `<button class="s-chip${k === params.period ? ' on' : ''}" data-p="${k}">${t}</button>`).join('')}</div>
        ${names.length ? `<select class="s-search"><option value="">Все регионы</option>${names.map(n => `<option${n === params.region ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
        ${r.skus.length ? `<select class="s-search" id="sku"><option value="">Все SKU</option>${r.skus.map(n => `<option${n === params.sku ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}`;
      if ($('#sku')) $('#sku').onchange = e => set({ sku: e.target.value });
      $('#cf').querySelectorAll('[data-p]').forEach(x => x.onclick = () => set({ period: /^\d+$/.test(x.dataset.p) ? +x.dataset.p : x.dataset.p }));
      const on = $('#cf .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 60;
      if ($('#cf select:not(#sku)')) $('#cf select:not(#sku)').onchange = e => set({ region: e.target.value });

      const partialShown = r.partial && r.months.includes(r.lastMonth);
      const avg = (x, n) => (n ? x / r.months.length / n : 0);
      $('#ct').innerHTML = `
        ${r.unitMismatch ? `<div class="card">⚠️ В файлах разные показатели: в 2025 «${esc(r.unit25)}», в 2026 «${esc(r.unit)}». Сравнение может быть неверным.</div>` : ''}
        <div class="ev-stats"><div><b>${salesNum(b)}</b><span>${esc(r.unit)} за ${periodName} 2026<br>${cmpDelta(a, b)} к 2025 (${salesNum(a)})</span></div>
          <div><b>${salesNum(Math.round(r.active26))}</b><span>${one ? 'Точек с покупками' : 'Точек с покупками в месяц'}<br>в 2025: ${salesNum(Math.round(r.active25))}</span></div></div>
        ${partialShown ? `<div class="s-h">${MONTHS[r.lastMonth]} 2026 ещё не закончен, а 2025 взят целиком, поэтому сравнение занижено.</div>` : ''}
        <div class="card"><b>По месяцам, ${esc(r.unit)}</b>${cmpKey}${cmpMonths(r.y25, r.y26, r.partial ? r.lastMonth : null)}
          <p class="cmp-note">На точку в месяц: ${salesNum(avg(b, r.active26))} (в 2025: ${salesNum(avg(a, r.active25))})</p></div>
        ${r.regions.length ? `<details class="card" id="rg"${params.regionsOpen ? ' open' : ''}><summary><b>По регионам</b> · ${periodName}</summary>${cmpKey}${(() => {
          const max = Math.max(...r.regions.flatMap(g => [g.s25, g.s26]), 0);
          return r.regions.map((g, i) => `<button class="cmp-row${g.name === params.region ? ' on' : ''}" data-g="${i}"><span>${esc(g.name)}</span>${cmpBars(g.s25, g.s26, max)}</button>`).join('');
        })()}<p class="cmp-note">Точка целиком относится к своему основному региону. Поэтому продажи из «Other» здесь попадают в настоящий регион, если он известен по другим продажам точки.</p></details>` : ''}
        ${r.bySku.length ? `<details class="card" id="sk"${params.skuOpen ? ' open' : ''}><summary><b>По SKU</b> · ${periodName}</summary>${cmpKey}${cmpSkus(r.bySku, params.sku)}${r.hasSku.every(Boolean) ? '<p class="cmp-note">Нажмите на SKU, чтобы весь экран показывал только его.</p>' : ''}</details>` : ''}
        ${r.hasSku.every(Boolean) ? '' : `<div class="s-h">Продаж по SKU за ${r.hasSku[0] ? 2026 : r.hasSku[1] ? 2025 : '2025 и 2026'} год нет: загрузите файл, в котором есть столбец SKU.</div>`}
        <div class="s-h">Точки по группам, ${periodName}${params.sku ? ` · только ${esc(params.sku)}` : ''}</div>
        <div class="cmp-cats">${CMP_CATS.map(([k, t]) => `<button data-c="${k}" class="${!params.q.trim() && k === params.cat ? 'on' : ''}">${t}<b>${r.cats[k].n.toLocaleString('ru-RU')}</b><small class="${r.cats[k].d < 0 ? 'cmp-bad' : 'cmp-good'}">${cmpSign(r.cats[k].d)} ${esc(r.unit)}</small></button>`).join('')}</div>
        <div class="s-h">${params.q.trim() ? '' : esc(CMP_CATS.find(c => c[0] === params.cat)[2].replace('{m}', r.lastMonth ? `${MONTHS[r.lastMonth - 1].toLowerCase()} и ${MONTHS[r.lastMonth].toLowerCase()}` : MONTHS[0].toLowerCase()))}</div>`;
      if ($('#rg')) $('#rg').ontoggle = e => { params.regionsOpen = e.target.open; };
      if ($('#sk')) $('#sk').ontoggle = e => { params.skuOpen = e.target.open; };
      $('#ct').querySelectorAll('[data-sku]').forEach(x => x.onclick = () => { const n = r.bySku[+x.dataset.sku].name; set({ sku: n === params.sku ? '' : n }); });
      $('#ct').querySelectorAll('[data-g]').forEach(x => x.onclick = () => { const n = r.regions[+x.dataset.g].name; set({ region: n === params.region ? '' : n }); });
      $('#ct').querySelectorAll('[data-c]').forEach(x => x.onclick = () => { inp.value = ''; tg?.HapticFeedback?.impactOccurred('light'); set({ cat: x.dataset.c, q: '' }); });

      $('#cs').hidden = false;
      const label = Object.fromEntries([...CMP_CATS, ['same', 'Без изменений']]);
      const searching = !!params.q.trim();
      $('#cl').innerHTML = `
        ${searching ? `<div class="s-h">Найдено: ${r.total.toLocaleString('ru-RU')}</div>` : `<div class="s-chips">${[['d', ['lost', 'oldid'].includes(params.cat) ? 'Сначала крупные' : 'По изменению'], ['s26', 'Объём 2026'], ['s25', 'Объём 2025']].map(([k, t]) => `<button class="s-chip${k === params.sort ? ' on' : ''}" data-s="${k}">${t}</button>`).join('')}</div>`}
        ${r.items.length ? r.items.map((o, i) => cmpItem(o, i, searching ? label[o.cat] : '')).join('') : `<div class="card">${searching ? 'Ничего похожего не нашлось.' : 'В этой группе точек нет.'}</div>`}
        ${r.total > r.items.length ? `<button class="btn ghost" id="more">Показать ещё (${r.items.length} из ${r.total.toLocaleString('ru-RU')})</button>` : ''}`;
      $('#cl').querySelectorAll('[data-s]').forEach(x => x.onclick = () => set({ sort: x.dataset.s }));
      $('#cl').querySelectorAll('[data-i]').forEach(x => x.onclick = () => go('salesCompareOutlet', { o: r.items[+x.dataset.i], unit: r.unit, months: r.months, period: params.period, sku: params.sku, partial: r.partial ? r.lastMonth : null }));
      if ($('#more')) $('#more').onclick = () => set({ limit: params.limit + 60 });
      $('#cu').innerHTML = `<div class="s-h">Продажи 2026 обновлены ${ruDate(r.updatedAt.slice(0, 10))}</div>${r.canUpload ? '<button class="btn ghost" id="c25">Заменить файл за 2025 год</button>' : ''}`;
      if ($('#c25')) $('#c25').onclick = () => go('salesImport', { year: 2025 });
    };
    const load = async () => {
      const n = ++seq;
      const r = await salesApi('/api/sales-compare', { period: params.period, region: params.region, sku: params.sku, cat: params.cat, q: params.q, sort: params.sort, limit: params.limit });
      if (n !== seq) return;
      if (r.ok && !r.missing && !r.mismatch && !r.sameFile) return draw(r);
      $('#cs').hidden = true; $('#cf').innerHTML = ''; $('#cl').innerHTML = '';
      $('#ct').innerHTML = `<div class="card">${!r.ok ? esc(r.error || 'Не удалось загрузить')
        : r.sameFile ? 'Продажи 2025 и 2026 года совпадают: похоже, один и тот же файл загружен дважды. Загрузите заново файл за 2026 год.'
        : r.mismatch ? 'В файлах 2025 и 2026 года разные показатели (сумма и количество), сравнить их нельзя.'
        : `Продажи за ${r.missing} год ещё не загружены.${r.canUpload ? ' Нажмите кнопку ниже и выберите файл.' : ''}`}</div>`;
      $('#cu').innerHTML = r.ok && r.canUpload ? `<button class="btn" id="cup">📥 Загрузить продажи ${r.missing || (r.sameFile ? 2026 : 2025)}</button>` : '';
      if ($('#cup')) $('#cup').onclick = () => go('salesImport', { year: r.missing || (r.sameFile ? 2026 : 2025) });
    };
    inp.oninput = () => { clearTimeout(timer); timer = setTimeout(() => set({ q: inp.value }), 250); };
    inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); };
    load();
  },

  // Карточка точки в сравнении: оба года по месяцам, ID и возможные пары
  salesCompareOutlet(el, params) {
    const { o, unit, months } = params;
    const how = { id: 'по ID', name: 'по названию', similar: 'по похожему названию и адресу на карте, проверьте' }[o.how];
    const ids = a => (a.length ? a.join(', ') : '');
    const label = Object.fromEntries([...CMP_CATS, ['same', 'Без изменений']])[o.cat];
    el.innerHTML = `
      <h2>${esc(o.name)}</h2><p class="sub">${esc([label, o.region, params.sku && 'только ' + params.sku].filter(Boolean).join(' · '))}</p>
      <div class="ev-stats"><div><b>${salesNum(o.s26)}</b><span>${esc(unit)} в 2026 (${months.length === 1 ? MONTHS[months[0]].toLowerCase() : `${months.length} мес.`})<br>${cmpDelta(o.s25, o.s26)}</span></div>
        <div><b>${salesNum(o.s25)}</b><span>${esc(unit)} в 2025<br>за те же месяцы</span></div></div>
      <div class="card"><b>По месяцам, ${esc(unit)}</b>${cmpKey}${cmpMonths(o.y25, o.y26, params.partial)}</div>
      ${(() => {
        const at = a => months.reduce((x, m) => x + (a?.[m] || 0), 0);
        const list = [...new Set([...Object.keys(o.sku25), ...Object.keys(o.sku26)])].map(name => ({ name, s25: at(o.sku25[name]), s26: at(o.sku26[name]) })).filter(x => x.s25 || x.s26).sort((a, b) => b.s26 - a.s26 || b.s25 - a.s25);
        return list.length ? `<div class="card"><b>По SKU, ${esc(unit)}</b>${cmpKey}${cmpSkus(list)}</div>` : '';
      })()}
      <div class="card cmp-info">
        ${o.old.length ? `<p>В 2025 называлась: <b>${esc(o.old.join('; '))}</b></p>` : ''}
        ${ids(o.ids25) ? `<p>ID в 2025: <b>${esc(ids(o.ids25))}</b></p>` : ''}${ids(o.ids26) ? `<p>ID в 2026: <b>${esc(ids(o.ids26))}</b></p>` : ''}
        ${o.last ? `<p>${cmpLast(o).replace(/^./, c => c.toUpperCase())}</p>` : ''}
        <p>${how ? `Продажи двух лет соединены ${how}.` : ['new', 'newid'].includes(o.cat) ? 'В продажах 2025 года такой точки нет.' : 'В продажах 2026 года такой точки нет.'}</p>
        ${o.hint && ['lost', 'oldid'].includes(o.cat) ? `<p>Рядом на карте появился новый ID: <b>${esc(o.hint)}</b>. Возможно, это та же точка.</p>` : ''}</div>
      <div id="sim"></div>`;
    if (!['lost', 'oldid', 'new', 'newid'].includes(o.cat)) return;
    salesApi('/api/sales-compare', { period: params.period, sku: params.sku, similar: o.no }).then(r => {
      const box = el.querySelector('#sim');
      if (!box || !r.ok || !r.items?.length) return;
      box.innerHTML = `<div class="s-h">Возможно, это та же точка под новым ID</div>${r.items.map((x, i) => cmpItem(x, i, Object.fromEntries(CMP_CATS)[x.cat])).join('')}`;
      box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => go('salesCompareOutlet', { ...params, o: r.items[+b.dataset.i] }));
    });
  },

  // Загрузка файла продаж владельцем. Файл читается на устройстве, на сервер уходят только итоги по точкам
  salesImport(el, params) {
    let year = params.year || 2026;
    el.innerHTML = `
      <h2>📥 Файл продаж ${year}</h2><p class="sub">Excel (.xlsx) или CSV любого размера. Можно выбрать несколько файлов сразу, например по кварталам.</p>
      <label class="upload" id="fl"><span class="ico">📄</span><span class="t">Выбрать файл<small>Удобнее с компьютера, если файл большой</small></span>
        <input type="file" id="f" multiple></label>
      <div id="map"></div><div id="res"></div>`;
    const $ = s => el.querySelector(s);
    const fail = e => { console.error(e); return `<div class="card">⚠️ ${esc(e.message || e)}</div>`; };
    let books = [], pre = null;

    $('#f').onchange = async () => {
      const files = [...$('#f').files]; if (!files.length) return;
      $('#fl').classList.add('done');
      $('#fl .t').innerHTML = `${esc(files.map(f => f.name).join(', '))}<small>${(files.reduce((a, f) => a + f.size, 0) / 1048576).toFixed(1)} МБ</small>`;
      $('#res').innerHTML = ''; $('#map').innerHTML = '<div class="card">Читаю файл…</div>';
      try {
        books = [];
        for (const f of files) books.push(await SalesImport.open(f));
        await drawMap(books[0].main);
      } catch (e) { $('#map').innerHTML = fail(e); }
    };

    const drawMap = async sheet => {
      pre = await SalesImport.preview(books[0], sheet === '*' ? books[0].main : sheet, year);
      // файл с парами «ID 2026» бывает только за 2025 год, даже если открыт экран 2026
      if (year === 2026 && (pre.map.pairId !== undefined || pre.map.pairName !== undefined)) {
        year = 2025; el.querySelector('h2').textContent = '📥 Файл продаж 2025';
        toast('Это файл за 2025 год: загружу его как 2025, продажи 2026 не изменятся');
        return drawMap(sheet);
      }
      const sheets = books[0].sheets;
      const opts = sel => `<option value="">— нет —</option>` + pre.headers.map((h, i) => (h ? `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(h)}</option>` : '')).join('');
      const wide = pre.months.length >= 2;
      $('#map').innerHTML = `<div class="card"><b>Проверьте столбцы</b>
        ${sheets.length > 1 ? `<div class="field"><label>Лист</label><select id="sheet">${sheets.map((s, i) => `<option value="${i}"${String(i) === String(sheet) ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}${sheets.some(s => s.fields) ? '' : `<option value="*"${sheet === '*' ? ' selected' : ''}>Все листы</option>`}</select></div>` : ''}
        ${SalesImport.FIELDS.filter(f => !(wide && f.long) && !(f.base && year === 2026)).map(f => `<div class="field"><label>${f.label}${f.required ? ' <span class="req">*</span>' : ''}</label><select data-f="${f.id}">${opts(pre.map[f.id])}</select></div>`).join('')}
        ${wide ? `<p>Месяцы найдены в столбцах: ${esc(pre.months.map(m => pre.headers[m.col]).join(', '))}</p>` : ''}</div>
        <button class="btn" id="calc">Посчитать</button>`;
      if ($('#sheet')) $('#sheet').onchange = e => { $('#res').innerHTML = ''; drawMap(e.target.value === '*' ? '*' : +e.target.value).catch(x => { $('#map').innerHTML = fail(x); }); };
      $('#calc').onclick = async () => {
        const map = {};
        $('#map').querySelectorAll('[data-f]').forEach(s => { if (s.value !== '') map[s.dataset.f] = +s.value; });
        const btn = $('#calc'); btn.disabled = true;
        try {
          const agg = await SalesImport.aggregate(books, { sheet, pre, map, year, onProgress: n => { btn.textContent = `Обработано строк: ${n.toLocaleString('ru-RU')}`; } });
          drawResult(agg);
        } catch (e) { $('#res').innerHTML = fail(e); }
        btn.disabled = false; btn.textContent = 'Посчитать';
        $('#res').scrollIntoView({ behavior: 'smooth' });
      };
    };

    const drawResult = agg => {
      const picked = new Set(agg.channels.filter(c => c.horeca).map(c => c.name));
      const rowsNow = () => SalesImport.collect(agg, agg.hasChannel ? picked : null);
      $('#res').innerHTML = `<div class="card" id="sum" style="margin-top:14px"></div>
        ${agg.hasChannel ? `<div class="card"><b>Какие каналы считать Хорекой</b>${agg.channels.map((c, i) => `<label class="s-ch"><input type="checkbox" data-c="${i}"${c.horeca ? ' checked' : ''}> ${esc(c.name || '(пусто)')} <small>${c.count.toLocaleString('ru-RU')} строк</small></label>`).join('')}</div>` : ''}
        <div id="err"></div><button class="btn" id="send">Загрузить как ${year} год</button>`;
      const draw = () => {
        const rows = rowsNow();
        const tot = k => MONTHS.map((_, m) => rows.reduce((a, r) => a + (r[k]?.[m] || 0), 0));
        const a = agg.metrics.amount && tot(4), q = agg.metrics.qty && tot(5), main = a || q;
        const s = x => salesNum(x.reduce((p, c) => p + c, 0));
        $('#sum').innerHTML = `<b>Сверьте итоги с вашим файлом</b>
          <p>Точек: <b>${SalesImport.outletCount(rows).toLocaleString('ru-RU')}</b>${a ? `<br>${esc(agg.metrics.amount)}: <b>${s(a)}</b>` : ''}${q ? `<br>${esc(agg.metrics.qty)}: <b>${s(q)}</b>` : ''}</p>
          ${main.map((x, m) => `<div class="s-month${x ? '' : ' zero'}"><span>${MONTHS[m]}</span><b>${x ? salesNum(x) : '—'}</b></div>`).join('')}
          ${(() => { // итоги по регионам для сверки
            const by = {}; rows.forEach(r => { if (r[6]) by[r[6]] = (by[r[6]] || 0) + (r[a ? 4 : 5] || []).reduce((x, y) => x + y, 0); });
            const list = Object.entries(by).sort((x, y) => y[1] - x[1]);
            return list.length ? `<p><b>По регионам</b></p>${list.map(([n, v]) => `<div class="s-month reg"><span>${esc(n)}</span><b>${salesNum(v)}</b></div>`).join('')}` : '';
          })()}
          ${agg.notes.map(n => `<p>ℹ️ ${esc(n)}</p>`).join('')}`;
        $('#send').disabled = !rows.length || agg.mismatch;
      };
      $('#res').querySelectorAll('[data-c]').forEach(b => b.onchange = () => {
        const n = agg.channels[+b.dataset.c].name; b.checked ? picked.add(n) : picked.delete(n); draw();
      });
      $('#send').onclick = async () => {
        const btn = $('#send'); btn.disabled = true;
        const rows = rowsNow(), SIZE = 1500, parts = Math.ceil(rows.length / SIZE);
        const uploadId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        let r = { ok: true };
        for (let p = 0; p < parts && r.ok; p++) {
          btn.textContent = `Загружаю ${p + 1} из ${parts}…`;
          // на мобильном интернете запрос может оборваться, поэтому до трёх попыток
          for (let n = 0; n < 3; n++) {
            r = await salesApi('/api/sales-upload', { year, uploadId, part: p, rows: rows.slice(p * SIZE, (p + 1) * SIZE) });
            if (r.ok) break;
          }
        }
        if (r.ok) r = await salesApi('/api/sales-upload', { year, uploadId, commit: true, parts, metrics: agg.metrics });
        btn.disabled = false; btn.textContent = `Загрузить как ${year} год`;
        $('#err').innerHTML = r.ok ? '' : `<div class="card">⚠️ Файл не загрузился: ${esc(r.error || 'неизвестная ошибка')}</div>`;
        if (!r.ok) return;
        tg?.HapticFeedback?.notificationOccurred('success');
        toast(`Продажи ${year} загружены, точек: ${r.count.toLocaleString('ru-RU')}`);
        back();
      };
      draw();
    };
  },

  // H5: личный дашборд KPI. Продажи сервер берёт из Sales 2026 по точкам, закреплённым за сотрудником
  async h5(el) {
    el.innerHTML = '<div class="h5-head"><img src="img/icon-h5.webp" alt="HI 5"></div><div id="hb"><div class="card">Загрузка…</div></div>';
    const box = el.querySelector('#hb'), r = await salesApi('/api/h5', {});
    if (!r.ok) { box.innerHTML = `<div class="card">${esc(r.error || 'Не удалось загрузить')}</div>`; return; }
    const s = r.saved;
    box.innerHTML = s ? `
      <div class="s-h">${esc(h5Period(s.month, r.year))} · KPI обновлены ${ruDate(s.updatedAt.slice(0, 10))}</div>
      ${H5_KPIS.map(k => h5Card(k, s.kpi[k.id], r.sales)).join('')}
      <button class="btn" id="hu">📥 Обновить KPI</button>`
      : `<div class="card"><b>Ваш дашборд KPI</b><p class="cmp-note">Загрузите файл KPI, и здесь появятся пять показателей: ${H5_KPIS.map(k => k.name).join(', ')}. Дашборд виден только вам.</p></div>
      <button class="btn" id="hu">📥 Загрузить KPI</button>`;
    box.querySelector('#hu').onclick = () => go('h5Import', { unit: r.sales.unit, year: r.year });
  },

  // Загрузка KPI: файл читается на устройстве, сотрудник проверяет числа и сохраняет
  h5Import(el, { unit, year }) {
    el.innerHTML = `<h2>📥 Загрузить KPI</h2><p class="sub">Excel (.xlsx) или CSV. После чтения файла проверьте числа.</p>
      <label class="upload" id="fl"><span class="ico">📄</span><span class="t">Выбрать файл<small>План и факт по пяти показателям</small></span><input type="file"></label>
      <div id="hf"></div>`;
    const $ = s => el.querySelector(s), input = $('#fl input');
    input.onchange = async () => {
      const file = input.files[0]; if (!file) return;
      $('#fl').classList.add('done'); $('#fl .t').firstChild.textContent = file.name;
      $('#hf').innerHTML = '<div class="card">Читаю файл…</div>';
      try { drawForm(file.name, await H5Import.read(file)); }
      catch (e) { console.error(e); $('#hf').innerHTML = `<div class="card">⚠️ ${esc(e.message || e)}</div>`; }
    };
    const drawForm = (file, { kpi, month }) => {
      const missing = H5_KPIS.filter(k => !kpi[k.id]), v = x => (x ?? '');
      $('#hf').innerHTML = `
        ${missing.length ? `<div class="card">⚠️ Не нашёл в файле: ${missing.map(k => k.name).join(', ')}. Впишите числа вручную или оставьте пустыми.</div>` : ''}
        <div class="card"><div class="field" style="margin:0"><label>Период KPI</label><select id="hm"><option value="">${esc(h5Period(null, year))}</option>${MONTHS.map((n, m) => `<option value="${m}"${m === month ? ' selected' : ''}>${n} ${year}</option>`).join('')}</select></div></div>
        ${H5_KPIS.map(k => { const x = kpi[k.id] || {}, u = k.id === 'sales' ? unit : x.unit; return `<div class="card"><b>${k.icon} ${k.name}</b><div class="h5-in">
          <div><label>План${u ? ', ' + esc(u) : ''}</label><input inputmode="decimal" data-k="${k.id}" data-f="plan" value="${v(x.plan)}"></div>
          ${k.id === 'sales' ? '<div class="cmp-note">Факт считается сам из Sales 2026 по вашим точкам</div>' : `<div><label>Факт${u ? ', ' + esc(u) : ''}</label><input inputmode="decimal" data-k="${k.id}" data-f="fact" value="${v(x.fact)}"></div>`}</div></div>`; }).join('')}
        <button class="btn" id="hs">Сохранить KPI</button>`;
      $('#hs').onclick = async () => {
        const out = {};
        for (const i of $('#hf').querySelectorAll('[data-k]')) {
          const s = i.value.replace(/[\s\u00a0\u202f%]/g, '').replace(',', '.');
          if (s && !/^\d+(\.\d+)?$/.test(s)) { i.focus(); return toast('Введите число'); }
          (out[i.dataset.k] ??= { unit: kpi[i.dataset.k]?.unit || '' })[i.dataset.f] = s ? +s : null;
        }
        const btn = $('#hs'); btn.disabled = true; btn.textContent = 'Сохраняем…';
        const m = $('#hm').value, r = await salesApi('/api/h5', { action: 'save', kpi: out, month: m === '' ? null : +m, file });
        btn.disabled = false; btn.textContent = 'Сохранить KPI';
        tg?.HapticFeedback?.notificationOccurred(r.ok ? 'success' : 'error');
        if (!r.ok) return toast(r.error || 'Не удалось сохранить');
        toast('KPI сохранены');
        if (el.isConnected) back();
      };
    };
  },

  // SAP Analytics Cloud: открывается в браузере телефона (нужен корпоративный вход)
  sap(el) {
    el.innerHTML = `
      <div class="sap-hero"><div class="sap-logo">SAP</div><b>Analytics Cloud</b><span>Отчёты и дашборды Red Bull</span></div>
      <button class="btn sap-go">Открыть SAP Analytics Cloud ↗</button>
      <div class="card sap-tips">
        <b>Как это работает</b>
        <div>🔐 SAP откроется в браузере. В первый раз войдите под рабочей учётной записью Red Bull, дальше браузер запомнит вход.</div>
        <div>📌 Чтобы открывать SAP в одно касание, в браузере нажмите «Поделиться» → «На экран Домой» (iPhone) или ⋮ → «Добавить на главный экран» (Android).</div>
        <div>🔄 Вернуться в мини-апп можно через Telegram.</div>
      </div>`;
    el.querySelector('.sap-go').onclick = () => {
      tg?.HapticFeedback?.impactOccurred('light');
      if (tg?.openLink) tg.openLink(C.sapUrl, { try_instant_view: false }); else window.open(C.sapUrl, '_blank');
    };
  },

  success(el, { reportId, note }) {
    el.innerHTML = `
      <div class="success"><div class="ico">✅</div><h2>Отправлено!</h2>
      <p class="sub">Отчёт #${esc(reportId)} переслан в группу${note ? '<br>' + esc(note) : ''}</p></div>
      <button class="btn" id="h">На главную</button>`;
    el.querySelector('#h').onclick = home;
  },
};

// ---------- общая форма ----------
function formScreen(el, { title, chip, fields, uploads, report }) {
  el.innerHTML = `<h2>${title}</h2><div class="chip">${esc(chip)}</div>`;
  const card = document.createElement('div'); card.className = 'card';
  const inputs = {};
  let geo = null;
  fields.forEach(f => {
    const w = document.createElement('div'); w.className = 'field';
    if (f.type === 'geo') {
      // Геолокация: кнопка GPS или ссылка на карту / координаты
      w.innerHTML = `<label>${esc(f.key)}${f.required ? ' <span class="req">*</span>' : ''}</label>
        <button class="geo-btn map" type="button">🗺 Найти на карте</button>
        <button class="geo-btn gps" type="button" style="margin-top:8px">📍 Я сейчас здесь</button>
        <input style="margin-top:8px" placeholder="или вставьте ссылку на карту / координаты">
        <div class="geo-info" hidden></div>`;
      w.querySelector('.map').onclick = async () => {
        const p = await pickOnMap(geo);
        if (p) { geo = p; show(); tg?.HapticFeedback?.notificationOccurred('success'); }
      };
      const btn = w.querySelector('.gps'), txt = w.querySelector('input'), info = w.querySelector('.geo-info');
      const show = () => { info.hidden = false; const url = mapUrl(geo);
        info.innerHTML = `✅ ${geo.lat.toFixed(6)}, ${geo.lon.toFixed(6)} · <a href="${url}" target="_blank">на карте</a>`; };
      btn.onclick = async () => {
        btn.disabled = true; btn.textContent = 'Определяем местоположение…';
        try { geo = await getLocation(); show(); btn.textContent = '📍 Обновить локацию'; tg?.HapticFeedback?.notificationOccurred('success'); }
        catch (e) { toast(e.message); btn.textContent = '📍 Я сейчас здесь'; }
        btn.disabled = false;
      };
      txt.oninput = () => { const p = parseCoords(txt.value); if (p) { geo = p; show(); } };
      inputs[f.key] = { el: txt, def: f, geo: () => geo };
      card.appendChild(w);
      return;
    }
    if (f.type === 'select') {
      w.innerHTML = `<label>${esc(f.key)}${f.required ? ' <span class="req">*</span>' : ''}</label>
        <select>${f.options.map(o => `<option value="${esc(o)}">${esc(o || '— не выбрано —')}</option>`).join('')}</select>`;
      inputs[f.key] = { el: w.querySelector('select'), def: f };
      card.appendChild(w);
      return;
    }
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
    let location;
    for (const [k, { el: inp, def, geo: getGeo }] of Object.entries(inputs)) {
      if (getGeo) {
        const g = getGeo();
        if (def.required && !g) { inp.focus(); return toast(`Отправьте: ${k}`); }
        if (g) { location = g; data[k] = `${g.lat.toFixed(6)}, ${g.lon.toFixed(6)} — ${mapUrl(g)}`; }
        continue;
      }
      const v = inp.value.trim();
      if (def.required && !v) { inp.focus(); return toast(`Заполните поле «${k}»`); }
      data[k] = def.type === 'date' && v ? ruDate(v) : v;
    }
    for (let i = 0; i < uploads.length; i++) {
      if (uploads[i].required && !picked[i].length) return toast(`Добавьте: ${uploads[i].label}`);
    }

    btn.disabled = true; btn.textContent = 'Отправка…';
    try {
      const files = [];
      uploads.forEach((u, i) => picked[i].forEach(f => files.push({ file: f, label: u.label })));
      const reportId = await submitReport({ ...report, fields: data, ...(location ? { location } : {}) }, files);
      stack.pop(); go('success', { reportId });
    } catch (e) {
      tg?.HapticFeedback?.notificationOccurred('error');
      toast(e.message);
      btn.disabled = false; btn.textContent = 'Отправить';
    }
  };
}

// ---------- помощники ----------
async function api(path, body) {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: tg?.initData || '', ...body }) });
    return await r.json();
  } catch { return { ok: false, error: 'Нет связи с сервером' }; }
}

// ---------- Sales 2026 ----------
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const salesApi = (path, body) => api(path, { ...body, sectionToken: localStorage.getItem('muskToken') || '' });
const salesNum = n => n.toLocaleString('ru-RU', { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2 });
const salesValue = (o, { metric, month }) => {
  const v = o[metric] || [];
  return month === null ? v.reduce((a, b) => a + b, 0) : v[month] || 0;
};
const salesMetricSwitch = (metrics, on) => `<div class="s-chips">${['amount', 'qty'].map(k =>
  `<button class="s-chip${k === on ? ' on' : ''}" data-k="${k}">${esc(metrics[k])}</button>`).join('')}</div>`;

// ---------- Sampling ----------
const smpCans = n => { const d = n % 10, h = n % 100; return d === 1 && h !== 11 ? 'банка' : d >= 2 && d <= 4 && (h < 12 || h > 14) ? 'банки' : 'банок'; };
const smpKey = s => String(s).toLowerCase().replace(/ё/g, 'е');
// Списания, собранные по эвентам (регистр букв не важен), свежие сверху
const smpEvents = ops => {
  const map = new Map();
  ops.filter(o => o.type === 'out').forEach(o => {
    const e = map.get(smpKey(o.event)) || { name: o.event, qty: 0, who: [], ops: [] };
    e.qty += o.qty; e.ops.push(o); if (!e.who.includes(o.responsible)) e.who.push(o.responsible);
    map.set(smpKey(o.event), e);
  });
  return [...map.values()];
};
const smpRow = o => `<button class="row" data-op="${esc(o.id)}"><span class="t">${esc(o.type === 'out' ? o.event : 'Приход')}<small>${ruDate(o.date)} · ${esc(o.type === 'out' ? o.responsible : o.userName)}</small></span><b class="s-val ${o.type === 'out' ? 'cmp-bad' : 'cmp-good'}">${o.type === 'out' ? '−' : '+'}${salesNum(o.qty)}</b></button>`;
const smpBind = (box, ops) => box.querySelectorAll('[data-op]').forEach(b => b.onclick = () => go('samplingOp', { o: ops.find(o => o.id === b.dataset.op) }));

// ---------- H5: KPI ----------
const h5Period = (month, year) => (month === null ? `Весь ${year} год` : `${MONTHS[month]} ${year}`);
const h5Card = (k, { plan, fact, unit }, sales) => {
  const isSales = k.id === 'sales', u = isSales ? sales.unit : unit, val = n => salesNum(n) + (u === '%' ? '%' : u ? ' ' + esc(u) : '');
  if (isSales) fact = sales.state === 'ok' ? sales.fact : null;
  const pct = plan > 0 && fact !== null ? Math.floor(fact / plan * 100 + 1e-9) : null;
  const note = !isSales ? '' : sales.state === 'noids' ? 'За вами ещё не закреплены ID точек. Когда их закрепят, продажи появятся здесь сами.'
    : sales.state === 'nosales' ? 'Файл Sales 2026 ещё не загружен.'
    : `Из Sales 2026 по вашим точкам: ${sales.outlets}${sales.found < sales.outlets ? `, без продаж в файле: ${sales.outlets - sales.found}` : ''}. Обновлено ${ruDate(sales.updatedAt.slice(0, 10))}.`;
  return `<div class="card h5-kpi"><div class="h5-top"><span>${k.icon} ${k.name}</span><b>${pct === null ? '—' : pct.toLocaleString('ru-RU') + '%'}</b></div>
    <div class="h5-bar"><i style="width:${Math.min(100, pct || 0)}%"></i></div>
    <div class="h5-nums"><span>Факт: <b>${fact === null ? 'нет данных' : val(fact)}</b></span><span>План: <b>${plan === null ? 'не задан' : val(plan)}</b></span></div>
    ${pct >= 100 ? '<div class="h5-done">✓ План выполнен</div>' : ''}${note ? `<p class="cmp-note">${note}</p>` : ''}</div>`;
};

// ---------- Сравнение 2025 и 2026 ----------
const CMP_CATS = [
  ['lost', 'Пропали', 'Покупали в 2025, а в 2026 нет покупок за {m}'],
  ['down', 'Снизились', 'Покупают, но меньше, чем за те же месяцы 2025'],
  ['up', 'Выросли', 'Покупают больше, чем за те же месяцы 2025'],
  ['new', 'Новые', 'В 2025 году покупок не было'],
  ['oldid', 'Старый ID без пары', 'Перестали покупать при смене дистрибьютора (апрель–октябрь 2026). Скорее всего, многие работают под новым ID, но связать их не удалось'],
  ['newid', 'Новый ID без пары', 'Появились при смене дистрибьютора (май–ноябрь 2026). Часть из них — старые точки под новым ID'],
];
const cmpKey = '<div class="cmp-key"><span><i></i>2025</span><span><i class="now"></i>2026</span></div>';
const cmpSign = d => (d > 0 ? '+' : d < 0 ? '−' : '') + salesNum(Math.abs(d));
const cmpPct = (a, b) => { const p = Math.round((b / a - 1) * 100); return (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toLocaleString('ru-RU') + '%'; };
const cmpDelta = (a, b) => (a > 0 ? `<em class="${b < a ? 'cmp-bad' : 'cmp-good'}">${cmpPct(a, b)}</em>` : '<em>в 2025 не было</em>');
const cmpBars = (a, b, max) => {
  const w = v => (max > 0 ? Math.max(0, v / max * 100) : 0);
  return `<div class="cmp-bars"><i><u style="width:${w(a)}%"></u><small>${a ? salesNum(a) : '—'}</small></i><i class="now"><u style="width:${w(b)}%"></u><small>${b ? salesNum(b) : '—'}</small></i></div>
    <em class="${b < a ? 'cmp-bad' : 'cmp-good'}">${a > 0 ? cmpPct(a, b) : ''}</em>`;
};
// partial — номер незаконченного месяца: процент для него не показываем
const cmpMonths = (a, b, partial) => {
  const max = Math.max(...a, ...b, 0);
  return MONTHS.map((n, m) => `<div class="cmp-row"><span>${n.slice(0, 3)}${m === partial ? '*' : ''}</span>${cmpBars(a[m], b[m], max).replace(/<em.*<\/em>$/, x => (m === partial ? '<em></em>' : x))}</div>`).join('')
    + (partial !== null ? `<p class="cmp-note">* ${MONTHS[partial]} 2026 ещё не закончен</p>` : '');
};
const cmpLast = o => (o.last ? `последняя покупка: ${MONTHS[o.last[1]].slice(0, 3).toLowerCase()} ${o.last[0]}` : '');
const cmpSkus = (list, on) => {
  const max = Math.max(...list.flatMap(x => [x.s25, x.s26]), 0);
  return list.map((x, i) => `<button class="cmp-row${x.name === on ? ' on' : ''}" data-sku="${i}"><span>${esc(x.name)}</span>${cmpBars(x.s25, x.s26, max)}</button>`).join('');
};
const cmpId = o => { const [a, b] = [o.ids25.join(', '), o.ids26.join(', ')]; return a === b || !b || !a ? (a || b) && 'ID ' + (a || b) : `ID ${a} → ${b}`; };
const cmpItem = (o, i, tag) => `<button class="row" data-i="${i}"><span class="t">${esc(o.name)}<small>${esc([tag, o.region, o.old.length && 'раньше: ' + o.old[0]].filter(Boolean).join(' · '))}</small>${cmpId(o) ? `<small>${esc(cmpId(o))}</small>` : ''}<small>${salesNum(o.s25)} → ${salesNum(o.s26)}${['lost', 'oldid'].includes(o.cat) ? ' · ' + cmpLast(o) : ''}</small></span><b class="s-val ${o.s26 < o.s25 ? 'cmp-bad' : 'cmp-good'}">${cmpSign(o.s26 - o.s25)}</b></button>`;

function todayStr() { return new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10); }
function ruDT(s) { const [d, t] = String(s).split('T'); return `${ruDate(d)} ${t || ''}`.trim(); }
function ruDate(d) { const [y, m, dd] = String(d).split('-'); return `${dd}.${m}.${y}`; }

// Разрешение боту писать сотруднику в личку (для напоминаний)
function requestWriteAccess() {
  return new Promise(res => {
    if (!tg?.requestWriteAccess || !tg.isVersionAtLeast?.('6.9')) return res(false);
    try { tg.requestWriteAccess(ok => res(!!ok)); } catch { res(false); }
  });
}

async function submitReport(report, files) {
  const fd = new FormData();
  fd.append('initData', tg?.initData || '');
  fd.append('report', JSON.stringify(report));
  fd.append('sectionToken', localStorage.getItem('muskToken') || '');
  for (const { file, label } of files) {
    fd.append('files', await shrink(file), file.name);
    fd.append('fileLabels', label);
  }
  let total = 0;
  for (const [, v] of fd.entries()) if (v instanceof Blob) total += v.size;
  if (total > 5.5 * 1024 * 1024) throw new Error('Файлы слишком большие (больше 5 МБ). Сфотографируйте документ вместо PDF.');
  const r = await fetch('/api/submit', { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) { tg?.HapticFeedback?.notificationOccurred('error'); throw new Error(j.error || 'Не удалось отправить'); }
  tg?.HapticFeedback?.notificationOccurred('success');
  return j.reportId;
}

// Геолокация: сначала через Telegram (LocationManager), иначе через браузер
function getLocation() {
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Не удалось получить локацию. Разрешите доступ к геолокации и включите GPS.'));
    const viaBrowser = () => {
      if (!navigator.geolocation) return fail();
      navigator.geolocation.getCurrentPosition(
        p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
        fail, { enableHighAccuracy: true, timeout: 15000 });
    };
    const lm = tg?.LocationManager;
    if (!lm || !tg.isVersionAtLeast?.('8.0')) return viaBrowser();
    const ask = () => lm.getLocation(d => d ? resolve({ lat: d.latitude, lon: d.longitude }) : (lm.isAccessGranted ? fail() : (lm.openSettings(), fail())));
    lm.isInited ? ask() : lm.init(() => (lm.isLocationAvailable ? ask() : viaBrowser()));
  });
}

// Координаты из текста: «41.31, 69.24» или ссылка Google/Yandex/2GIS/Apple
// Строка «Другое» в списке оборудования: название вручную + количество (без лимита склада)
function otherRow(cart, initial = {}) {
  const r = document.createElement('div'); r.className = 'eq-row other';
  r.innerHTML = `<div class="eq-name">Другое<small>впишите, что нужно</small>
      <input class="other-name" maxlength="100" placeholder="Название оборудования"></div>
    <div class="eq-qty"><button class="qbtn" data-d="-1">−</button><input type="number" min="0" inputmode="numeric" value="0"><button class="qbtn" data-d="1">+</button></div>`;
  const name = r.querySelector('.other-name'), inp = r.querySelector('.eq-qty input');
  name.value = (initial.name || '').replace(/^Другое:\s*/i, '');
  const set = v => { v = Math.max(0, parseInt(v, 10) || 0); inp.value = v; cart.other = v; cart.otherName = name.value.trim(); r.classList.toggle('on', v > 0); cart.onChange?.(); };
  r.querySelectorAll('.qbtn').forEach(b => b.onclick = () => { set((parseInt(inp.value, 10) || 0) + Number(b.dataset.d)); tg?.HapticFeedback?.selectionChanged(); });
  inp.onchange = () => set(inp.value);
  name.oninput = () => { cart.otherName = name.value.trim(); if (name.value.trim() && !(cart.other > 0)) set(1); };
  set(initial.qty || 0);
  return r;
}

// Ссылка на точку в Яндекс Картах (широта/долгота → pt=долгота,широта)
function mapUrl(g) { return `https://yandex.uz/maps/?pt=${g.lon},${g.lat}&z=17&l=map`; }

// Яндекс Карты (JS API 2.1). Ключ: C.yandexMapsKey. Без ключа — запасная карта OpenStreetMap.
let ymapsReady;
function loadYmaps() {
  return ymapsReady ||= new Promise((res, rej) => {
    const js = document.createElement('script');
    js.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(C.yandexMapsKey)}&lang=ru_RU`;
    js.onload = () => window.ymaps.ready(() => res(window.ymaps));
    js.onerror = () => { ymapsReady = null; rej(new Error('Не удалось загрузить Яндекс Карты')); };
    document.head.appendChild(js);
  });
}

async function pickOnYandex(initial) {
  let ym;
  try { ym = await loadYmaps(); } catch (e) { toast(e.message); return null; }
  return new Promise(resolve => {
    const ov = document.createElement('div'); ov.className = 'map-ov';
    ov.innerHTML = `<div class="map-top"><div class="map-hint">Найдите место через поиск или нажмите на карту, чтобы поставить точку</div></div>
      <div class="map-box" id="ymap"></div>
      <div class="map-bottom"><button class="btn ghost cancel">Отмена</button><button class="btn ok" disabled>Готово</button></div>`;
    document.body.appendChild(ov);
    const start = initial ? [initial.lat, initial.lon] : [41.3111, 69.2797]; // Ташкент
    const map = new ym.Map('ymap', { center: start, zoom: initial ? 16 : 12, controls: ['zoomControl', 'searchControl', 'typeSelector'] },
      { searchControlProvider: 'yandex#search' });
    let mark = null, picked = initial || null;
    const ok = ov.querySelector('.ok'), hint = ov.querySelector('.map-hint');
    const place = (lat, lon) => {
      picked = { lat, lon };
      if (mark) mark.geometry.setCoordinates([lat, lon]);
      else { mark = new ym.Placemark([lat, lon], {}, { preset: 'islands#redDotIcon' }); map.geoObjects.add(mark); }
      ok.disabled = false; hint.textContent = `Точка: ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    };
    if (initial) place(initial.lat, initial.lon);
    map.events.add('click', e => { const [lat, lon] = e.get('coords'); place(lat, lon); });
    const sc = map.controls.get('searchControl');
    sc.events.add('resultselect', e => {
      sc.getResult(e.get('index')).then(r => { const [lat, lon] = r.geometry.getCoordinates(); place(lat, lon); });
    });
    const close = v => { map.destroy(); ov.remove(); resolve(v); };
    ov.querySelector('.cancel').onclick = () => close(null);
    ok.onclick = () => close(picked);
  });
}

// Карта для выбора точки вручную (OpenStreetMap + поиск по адресу). Leaflet грузится только при открытии.
let leafletReady;
function loadLeaflet() {
  return leafletReady ||= new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'vendor/leaflet/leaflet.js';
    js.onload = () => res(window.L); js.onerror = () => { leafletReady = null; rej(new Error('Не удалось загрузить карту')); };
    document.head.appendChild(js);
  });
}

async function pickOnMap(initial) {
  if (C.yandexMapsKey) return pickOnYandex(initial);
  let L;
  try { L = await loadLeaflet(); } catch (e) { toast(e.message); return null; }
  return new Promise(resolve => {
    const ov = document.createElement('div'); ov.className = 'map-ov';
    ov.innerHTML = `<div class="map-top">
        <div class="map-search"><input placeholder="Поиск: адрес, место, ориентир" enterkeyhint="search"><button class="qbtn">🔍</button></div>
        <div class="map-res" hidden></div>
        <div class="map-hint">Нажмите на карту, чтобы поставить точку</div>
      </div>
      <div class="map-box"></div>
      <div class="map-bottom"><button class="btn ghost cancel">Отмена</button><button class="btn ok" disabled>Готово</button></div>`;
    document.body.appendChild(ov);
    const start = initial ? [initial.lat, initial.lon] : [41.3111, 69.2797]; // Ташкент
    const map = L.map(ov.querySelector('.map-box'), { zoomControl: true }).setView(start, initial ? 16 : 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    let marker = null, picked = initial || null;
    const ok = ov.querySelector('.ok'), hint = ov.querySelector('.map-hint');
    const place = (lat, lon) => {
      picked = { lat, lon };
      if (marker) marker.setLatLng([lat, lon]); else marker = L.marker([lat, lon]).addTo(map);
      ok.disabled = false; hint.textContent = `Точка: ${lat.toFixed(5)}, ${lon.toFixed(5)}`;
    };
    if (initial) place(initial.lat, initial.lon);
    map.on('click', e => place(e.latlng.lat, e.latlng.lng));
    setTimeout(() => map.invalidateSize(), 50);

    const inp = ov.querySelector('.map-search input'), res = ov.querySelector('.map-res');
    const search = async () => {
      const q = inp.value.trim(); if (!q) return;
      res.hidden = false; res.innerHTML = '<div class="map-item">Ищем…</div>';
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=uz&accept-language=ru&q=${encodeURIComponent(q)}`);
        const list = await r.json();
        if (!list.length) { res.innerHTML = '<div class="map-item">Ничего не найдено. Поставьте точку на карте вручную.</div>'; return; }
        res.innerHTML = '';
        list.forEach(it => {
          const d = document.createElement('div'); d.className = 'map-item'; d.textContent = it.display_name;
          d.onclick = () => { const lat = +it.lat, lon = +it.lon; map.setView([lat, lon], 17); place(lat, lon); res.hidden = true; inp.blur(); };
          res.appendChild(d);
        });
      } catch { res.innerHTML = '<div class="map-item">Поиск недоступен. Поставьте точку на карте вручную.</div>'; }
    };
    ov.querySelector('.map-search .qbtn').onclick = search;
    inp.onkeydown = e => { if (e.key === 'Enter') search(); };

    const close = v => { map.remove(); ov.remove(); resolve(v); };
    ov.querySelector('.cancel').onclick = () => close(null);
    ok.onclick = () => close(picked);
  });
}

function parseCoords(text) {
  const t = decodeURIComponent(String(text || ''));
  const pairs = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,              // google .../@41.3,69.2
    /[?&](?:q|ll|query|sll|pt|whatshere\[point\])=(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /(-?\d{1,2}\.\d{3,})\s*[, ]\s*(-?\d{1,3}\.\d{3,})/,      // просто два числа
  ];
  for (const re of pairs) {
    const m = t.match(re);
    if (m) {
      let lat = +m[1], lon = +m[2];
      // Яндекс пишет ll=долгота,широта
      if (/yandex|ya\.ru/.test(t) && /[?&](ll|pt|whatshere\[point\])=/.test(t)) [lat, lon] = [lon, lat];
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon };
    }
  }
  return null;
}

function confirmDialog(text) {
  return new Promise(res => tg?.showConfirm ? tg.showConfirm(text, ok => res(!!ok)) : res(window.confirm(text)));
}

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
// Кнопка из напоминания открывает приложение сразу на проверке точки
const deep = location.hash.match(/check=([\w-]+)/);
if (deep) { go('vip'); go('checks', { openKey: deep[1] }); }
