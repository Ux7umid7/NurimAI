// 💼 Ish topish on the phone: nearby places with no website or Telegram on OpenStreetMap (lib/jobs.js), found by GPS or an
// address. On Android the next 7 days of tips are handed to the system as notifications, so they come even when NurimAI is
// closed; opening the app moves the tips that came into the list (the red badge counts the unread ones). In the browser the
// tips show while the app is open. Everything stays on this phone (localStorage); only the map queries leave it.
(function () {
  const J = window.NurimJobs, KEY = 'jobs', IDS = 1500000000, STALE = 7 * 86400000;
  const STATUS = { new: 'Yangi', contacted: 'Bog‘landim', deal: 'Kelishildi', no: 'Kerak emas' };
  const fresh = () => ({ settings: { on: false, place: null, radius: 1500, categories: J.CATEGORIES.map(c => c.id), perDay: 2 }, places: [], fetchedAt: 0, inbox: [], planned: [], seq: 0 });
  let s = { ...fresh(), ...(saved.get(KEY, null) || {}) };
  const keep = () => saved.set(KEY, s);
  const unread = () => s.inbox.filter(i => !i.read).length;
  async function json(url, init = {}) {
    // QA runs never go online: a fixed spot and two places without a website (and one with).
    if (QA) return url.includes('nominatim') ? [{ display_name: 'Sinov ko‘chasi, Toshkent, O‘zbekiston', lat: '41.3', lon: '69.2' }] : { elements: [{ type: 'node', id: 1, lat: 41.3005, lon: 69.2, tags: { name: 'Sinov sartaroshxonasi', shop: 'hairdresser' } }, { type: 'node', id: 2, lat: 41.301, lon: 69.201, tags: { name: 'Sinov kafe', amenity: 'cafe' } }, { type: 'node', id: 3, lat: 41.302, lon: 69.2, tags: { name: 'Saytli do‘kon', shop: 'clothes', website: 'https://example.uz' } }] };
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new UserError(response.status === 429 ? 'Xarita xizmati band. Birozdan keyin qayta urinib ko‘ring.' : 'Xarita xizmati javob bermadi. Internetni tekshiring.');
    return response.json();
  }
  async function locate(text) {
    const point = J.coordinates(text); if (point) return { label: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`, ...point };
    const found = await json(`${J.NOMINATIM}?format=jsonv2&limit=1&countrycodes=uz&accept-language=uz&q=${encodeURIComponent(text)}`);
    if (!Array.isArray(found) || !found[0]) throw new UserError('Bu manzil topilmadi. Aniqroq yozing yoki «📍 Joylashuvim»ni bosing.');
    return { label: String(found[0].display_name || text).split(',').slice(0, 3).join(',').slice(0, 120), lat: Number(found[0].lat), lon: Number(found[0].lon) };
  }
  function gps() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new UserError('Bu qurilmada joylashuvni aniqlab bo‘lmaydi. Manzilni yozing.'));
      navigator.geolocation.getCurrentPosition(p => resolve({ label: 'Mening joylashuvim', lat: p.coords.latitude, lon: p.coords.longitude }),
        () => reject(new UserError('Joylashuvga ruxsat berilmadi. Telefon sozlamalarida ruxsat bering yoki manzilni yozing.')), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
    });
  }
  async function refresh() {
    const { place, radius, categories } = s.settings;
    const data = await json(J.OVERPASS, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(J.overpassQuery({ ...place, radius, categories }))}` });
    s.places = J.parsePlaces(data, place); s.fetchedAt = Date.now(); keep();
  }
  const used = () => new Set([...s.inbox.map(i => i.place.id), ...s.planned.map(p => p.place.id)]);
  // A place added while the list is open is seen at once; one that comes while it is closed waits in the red badge.
  function add(place) { s.inbox.push({ place, at: Date.now(), read: Boolean($('jobs-page')?.open), status: 'new' }); s.inbox = s.inbox.slice(-200); }
  // Tips whose moment has come go to the list (unread): delivered by Android while closed, or due while open.
  function catchUp() {
    const now = Date.now(), due = s.planned.filter(p => p.at <= now); if (!due.length) return 0;
    for (const p of due) add(p.place); s.planned = s.planned.filter(p => p.at > now); keep();
    if (!NATIVE) notice(`💼 ${J.tipText(due.at(-1).place)}`);
    return due.length;
  }
  // The next 7 days: perDay random moments (10:00–19:00) a day, each with its own place; Android notifies at each one.
  async function plan() {
    if (Notify) { try { const pending = await Notify.getPending(); const ours = pending.notifications.filter(n => n.id >= IDS); if (ours.length) await Notify.cancel({ notifications: ours.map(n => ({ id: n.id })) }); } catch {} }
    const now = Date.now(); s.planned = [];
    if (!s.settings.on || !s.places.length) { keep(); return; }
    const taken = used(), list = [];
    for (let d = 0; d < 7; d++) {
      const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + d);
      for (const at of J.dayTimes(day.getTime(), s.settings.perDay)) {
        if (at <= now) continue; const place = J.nextPlace(s.places, taken); if (!place) break; taken.add(place.id);
        const id = IDS + (s.seq = (s.seq + 1) % 1000000); s.planned.push({ id, at, place });
        list.push({ id, title: '💼 Ish imkoniyati', body: J.tipText(place), schedule: { at: new Date(at), allowWhileIdle: true }, extra: { panel: 'jobs' } });
      }
    }
    keep();
    if (!Notify || !list.length) return;
    try {
      if ((await Notify.checkPermissions()).display !== 'granted' && (await Notify.requestPermissions()).display !== 'granted') { notice('Ish imkoniyatlari kelishi uchun bildirishnomaga ruxsat bering.'); return; }
      await Notify.schedule({ notifications: list });
    } catch { notice('Bildirishnomalarni rejalashtirib bo‘lmadi.'); }
  }
  async function configure(next) {
    const before = JSON.stringify([s.settings.place, s.settings.radius, s.settings.categories]), settings = { ...s.settings, ...next };
    if (!settings.categories.length) throw new UserError('Kamida bitta joy turini tanlang.');
    if (next.address && next.address !== s.settings.place?.label) settings.place = await locate(next.address.trim());
    if (next.here) settings.place = await gps();
    if (settings.on && !settings.place) throw new UserError('Avval manzilni kiriting yoki «📍 Joylashuvim»ni bosing.');
    delete settings.address; delete settings.here; s.settings = settings;
    if (settings.place && (before !== JSON.stringify([settings.place, settings.radius, settings.categories]) || !s.places.length || Date.now() - s.fetchedAt > STALE)) await refresh();
    await plan(); keep(); render();
  }
  async function suggestNow() {
    if (!s.places.length) await refresh();
    let place = J.nextPlace(s.places, used());
    // Every place may already wait in the plan (few places nearby): the soonest planned one is shown now, its notification dropped.
    if (!place && s.planned.length) { s.planned.sort((a, b) => a.at - b.at); const first = s.planned.shift(); place = first.place; try { await Notify?.cancel({ notifications: [{ id: first.id }] }); } catch {} }
    if (!place) throw new UserError('Yangi joy qolmadi: radiusni kattalashtiring yoki boshqa turlarni tanlang.');
    add(place); keep(); render();
  }

  // --- Ekran ---
  function badge() { const n = unread(); $('jobs-badge').hidden = !n; $('jobs-badge').textContent = n > 9 ? '9+' : String(n); }
  const button = (text, title, onclick) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.title = title; b.onclick = onclick; return b; };
  const link = (text, href) => { const a = document.createElement('a'); a.textContent = text; a.href = href; a.target = '_blank'; a.rel = 'noopener'; a.className = 'job-link'; return a; };
  function render() {
    badge(); if (!$('jobs-page').open) return;
    const st = s.settings;
    $('jobs-sub').textContent = st.place ? `${st.place.label} · ${s.places.length} ta joy` : 'Yaqin atrofdagi buyurtmachilar';
    $('jobs-on').checked = st.on; if (document.activeElement !== $('jobs-address')) $('jobs-address').value = st.place?.label || '';
    $('jobs-radius').replaceChildren(...J.LIMITS.radii.map(r => new Option(r < 1000 ? `${r} m` : `${r / 1000} km`, r, false, r === st.radius)));
    $('jobs-perday').replaceChildren(...J.LIMITS.perDay.map(n => new Option(`${n} marta`, n, false, n === st.perDay)));
    $('jobs-cats').replaceChildren(...J.CATEGORIES.map(c => { const l = document.createElement('label'); l.className = 'chip-check'; const i = document.createElement('input'); i.type = 'checkbox'; i.value = c.id; i.checked = st.categories.includes(c.id); l.append(i, ` ${c.icon} ${c.label}`); return l; }));
    if (!st.place) $('jobs-setup').open = true; $('jobs-empty').hidden = s.inbox.length > 0;
    $('jobs-list').replaceChildren(...s.inbox.slice().reverse().map(item => {
      const p = item.place, l = J.links(p), li = document.createElement('li'); li.className = `job-card${item.read ? '' : ' unread'}${item.status === 'no' ? ' muted-card' : ''}`;
      const head = document.createElement('div'); head.className = 'job-head'; const name = document.createElement('strong'); name.textContent = `${p.icon} ${p.name}`;
      const status = document.createElement('select'); status.setAttribute('aria-label', `${p.name}: holat`); status.append(...Object.entries(STATUS).map(([k, v]) => new Option(v, k, false, k === item.status))); status.onchange = () => { item.status = status.value; keep(); render(); };
      head.append(name, status);
      const meta = document.createElement('p'); meta.className = 'job-meta'; meta.textContent = [p.kind, `${J.metres(p.distance)} narida`, p.address, p.phone && `☎ ${p.phone}`].filter(Boolean).join(' · ');
      const box = document.createElement('div'); box.className = 'job-offer';
      const showOffer = text => { box.replaceChildren(); if (!text) return; const t = document.createElement('textarea'); t.readOnly = true; t.rows = 5; t.value = text; box.append(t, button('Nusxa', 'Taklifni nusxalash', async () => { try { await navigator.clipboard.writeText(text); notice('Nusxalandi ✓'); } catch { notice('Nusxalab bo‘lmadi.'); } })); };
      const offer = button(item.offer ? '✍️ Taklif (qayta)' : '✍️ Taklif matni', 'AI shu joyga moslab qisqa taklif yozadi', async () => {
        offer.disabled = true; offer.textContent = 'Yozilmoqda…';
        try { item.offer = QA ? 'Assalomu alaykum! Bu sinov taklifi. [Ismingiz], [telefon]' : (await askAI(J.offerPrompt(p), { withHistory: false, withFiles: false })).text; keep(); showOffer(item.offer); offer.textContent = '✍️ Taklif (qayta)'; }
        catch (e) { notice(e.message); offer.textContent = '✍️ Taklif matni'; } finally { offer.disabled = false; }
      });
      const actions = document.createElement('div'); actions.className = 'job-actions'; actions.append(link('🗺 Yandex', l.yandex), link('📍 Google', l.google), link('🔎 Tekshirish', l.search), offer);
      showOffer(item.offer); li.append(head, meta, actions, box); return li;
    }));
  }
  async function open() { catchUp(); $('jobs-error').textContent = ''; if (!$('jobs-page').open) $('jobs-page').showModal(); render(); if (unread()) { for (const i of s.inbox) i.read = true; keep(); badge(); } }
  async function act(btn, action) { $('jobs-error').textContent = ''; const label = btn.textContent; btn.disabled = true; btn.textContent = 'Kuting…'; try { await action(); } catch (e) { $('jobs-error').textContent = e.message; } finally { btn.disabled = false; btn.textContent = label; } }
  const form = () => ({ on: $('jobs-on').checked, address: $('jobs-address').value.trim(), radius: Number($('jobs-radius').value), perDay: Number($('jobs-perday').value), categories: [...$('jobs-cats').querySelectorAll('input:checked')].map(i => i.value) });
  $('jobs-top').onclick = () => open();
  $('jobs-save').onclick = () => act($('jobs-save'), () => configure(form()));
  $('jobs-here').onclick = () => act($('jobs-here'), () => configure({ ...form(), address: '', here: true }));
  $('jobs-now').onclick = () => act($('jobs-now'), async () => { await configure(form()); await suggestNow(); });
  // A tapped notification opens the list; the app catches up when it comes back to the front, and each minute while open.
  Notify?.addListener('localNotificationActionPerformed', ({ notification }) => { if (notification?.extra?.panel === 'jobs') open(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && catchUp()) render(); });
  setInterval(() => { if (catchUp()) render(); }, 60000);
  catchUp(); badge();
  // Plans run out after 7 days: refreshed at each start (places reload weekly).
  if (s.settings.on && s.settings.place) (async () => { try { if (Date.now() - s.fetchedAt > STALE) await refresh(); await plan(); } catch {} })();
  window.NurimJobsApp = { open, state: () => s };
})();
