// Ish topish on the computer: a few times a day (random moments, 10:00–19:00) NurimAI suggests one place that has no
// website or Telegram on the map — near the learner, or in another city of Uzbekistan or the world each time; the pet shows
// it at the screen edge and the unread count sits in a red badge. Places come from OpenStreetMap (shared/jobs.js); the
// learner's spot, the places and their statuses stay in jobs.json on this computer — only the map queries leave it (a spot's
// coordinates go to OpenStreetMap's own services; "📍" without Windows location asks get.geojs.io for the rough city).
const fs = require('node:fs'); const path = require('node:path');
const J = require('./shared/jobs.js');
const { UserError } = require('./router.cjs');
const STATUSES = Object.freeze(['new', 'contacted', 'deal', 'no']);
const STALE = 7 * 86400000, INBOX = 200, FOLLOW = 3 * 86400000, RECENT = 12;
const BUSY = 'Xarita serverlari hozir band. Bir-ikki daqiqadan keyin qayta urinib ko‘ring — sozlamalar saqlandi, joylarni o‘zim ham keyinroq qidiraman.';
const defaults = () => ({ on: false, scope: 'uz', place: null, radius: 1500, categories: J.CATEGORIES.map(c => c.id), perDay: 2, geo: false });
const localDay = now => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d; };
const both = (a, b) => (typeof AbortSignal.any === 'function' ? AbortSignal.any([a, b]) : a);
class JobFinder {
  // fetcher(url, init) → Response; onTip(place) shows it at the screen edge; onChange(view) updates the window and badges.
  constructor({ file, fetcher = (...args) => fetch(...args), now = Date.now, random = Math.random, onTip = () => {}, onChange = () => {}, userAgent = 'NurimAI', stagger = 7000 }) {
    Object.assign(this, { file, fetcher, now, random, onTip, onChange, userAgent, stagger });
    this.state = this.load();
  }
  load() {
    const empty = { places: [], fetchedAt: 0, area: null, areas: [], inbox: [], schedule: { day: '', times: [], fired: 0 } };
    try {
      const s = JSON.parse(fs.readFileSync(this.file, 'utf8')), settings = { ...defaults(), ...s.settings };
      if (!s.settings?.scope) settings.scope = s.settings?.place ? 'near' : 'uz'; // saved before 0.9.2: a spot meant "near"
      return { ...empty, ...s, settings };
    } catch { return { ...empty, settings: defaults() }; }
  }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const temp = `${this.file}.tmp`; fs.writeFileSync(temp, JSON.stringify(this.state)); fs.renameSync(temp, this.file); }
  get unread() { return this.state.inbox.filter(i => !i.read).length; }
  view() {
    const s = this.state;
    return { settings: s.settings, unread: this.unread, places: s.places.length, area: s.area?.name || '', fetchedAt: s.fetchedAt, scopes: J.SCOPES, categories: J.CATEGORIES.map(({ id, label, icon }) => ({ id, label, icon })), radii: J.LIMITS.radii, perDays: J.LIMITS.perDay,
      inbox: s.inbox.slice().reverse().map(i => ({ ...i.place, at: i.at, read: i.read, status: i.status, offer: i.offer || '', distanceText: J.where(i.place), links: J.links(i.place) })) };
  }
  changed() { this.save(); this.onChange(this.view()); return this.view(); }
  async json(url, init = {}, seconds = 30) {
    const timeout = AbortSignal.timeout(seconds * 1000), signal = init.signal ? both(init.signal, timeout) : timeout;
    const response = await this.fetcher(url, { ...init, signal, headers: { 'User-Agent': this.userAgent, ...(init.headers || {}) } });
    if (!response.ok) throw new UserError(response.status === 429 || response.status >= 500 ? BUSY : 'Xarita xizmati javob bermadi. Internetni tekshiring.');
    return response.json();
  }
  // "Chilonzor 9-kvartal", "41.31, 69.28" or a Google/Yandex Maps link → { label, lat, lon }.
  async locate(text) {
    const query = String(text || '').trim().slice(0, 200); if (query.length < 3) throw new UserError('Manzilni yozing: masalan, «Toshkent, Chilonzor 9-kvartal».');
    const point = J.coordinates(query); if (point) return { label: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`, ...point };
    const found = await this.json(`${J.NOMINATIM}/search?format=jsonv2&limit=1&countrycodes=uz&accept-language=uz&q=${encodeURIComponent(query)}`);
    const hit = Array.isArray(found) && found[0]; if (!hit) throw new UserError('Bu manzil topilmadi. Aniqroq yozing yoki «📍 Joylashuvimni aniqlash»ni bosing.');
    return { label: String(hit.display_name || query).split(',').slice(0, 3).join(',').slice(0, 120), lat: Number(hit.lat), lon: Number(hit.lon) };
  }
  // A GPS / Windows location fix → a spot with a readable name (the name is only a label: a failed lookup keeps the point).
  async spot({ lat, lon }) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new UserError('Joylashuv noto‘g‘ri keldi. Manzilni yozing.');
    let label = 'Mening joylashuvim';
    try { label = J.spotLabel(await this.json(`${J.NOMINATIM}/reverse?format=jsonv2&zoom=16&accept-language=uz&lat=${lat}&lon=${lon}`, {}, 15), label); } catch {}
    return { label, lat, lon };
  }
  // No location from the computer: the rough city of the internet address.
  async roughSpot() {
    let hit; try { hit = await this.json(J.IPGEO, {}, 15); } catch { hit = null; }
    const lat = Number(hit?.latitude), lon = Number(hit?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new UserError('Joylashuvni aniqlab bo‘lmadi. Manzilni yozing yoki «Butun O‘zbekiston»ni tanlang.');
    return { label: `${String(hit.city || hit.region || 'Mening shahrim').slice(0, 60)} (taxminan)`, lat, lon, rough: true };
  }
  async overpass(center, radius, categories) {
    const body = `data=${encodeURIComponent(J.overpassQuery({ ...center, radius, categories }))}`;
    try {
      return await J.hedged(J.ROUNDS, async (url, signal) => {
        const data = await this.json(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, 45);
        if (J.overpassFailed(data)) throw new UserError(BUSY); return data;
      }, { stagger: this.stagger, pause: this.stagger / 4 });
    } catch (error) { throw error instanceof UserError ? error : new UserError(BUSY); }
  }
  // Near: the learner's spot. Uzbekistan / the world: another city each time (up to three tries if one has nothing new).
  async refresh() {
    const { scope, place, radius, categories } = this.state.settings;
    if (scope === 'near') {
      if (!place) throw new UserError('Avval manzilni kiriting yoki «📍 Joylashuvimni aniqlash»ni bosing.');
      this.state.places = J.parsePlaces(await this.overpass(place, radius, categories), place, { radius }); this.state.area = null;
    } else {
      const used = new Set(this.state.inbox.map(i => i.place.id));
      for (let tries = 0; tries < 3; tries++) {
        const where = J.pickArea(scope, this.state.areas, this.random);
        this.state.areas = [...this.state.areas.filter(n => n !== where.name), where.name].slice(-RECENT);
        const places = J.parsePlaces(await this.overpass(where, J.LIMITS.farRadius, categories), where, { radius: J.LIMITS.farRadius, area: where.name });
        this.state.places = places; this.state.area = { name: where.name, scope };
        if (places.some(p => !used.has(p.id))) break;
      }
    }
    this.state.fetchedAt = this.now(); this.save();
    return this.state.places.length;
  }
  // { on, scope, address | point {lat, lon} | rough, radius, categories, perDay }. The settings are kept even when the
  // map is busy (the places then load at the next tip); turning tips on shows the first one at once.
  async configure(next = {}) {
    const s = { ...this.state.settings }, wasOn = s.on, before = JSON.stringify([s.scope, s.place, s.radius, s.categories]);
    if (typeof next.on === 'boolean') s.on = next.on;
    if (J.SCOPES.some(x => x.id === next.scope)) s.scope = next.scope;
    if (J.LIMITS.radii.includes(Number(next.radius))) s.radius = Number(next.radius);
    if (J.LIMITS.perDay.includes(Number(next.perDay))) s.perDay = Number(next.perDay);
    if (Array.isArray(next.categories)) { const ids = next.categories.filter(id => J.CATEGORIES.some(c => c.id === id)); if (!ids.length) throw new UserError('Kamida bitta joy turini tanlang.'); s.categories = ids; }
    if (next.point && typeof next.point === 'object') { s.place = await this.spot({ lat: Number(next.point.lat), lon: Number(next.point.lon) }); s.scope = 'near'; }
    else if (next.rough === true) { s.place = await this.roughSpot(); s.scope = 'near'; }
    else if (typeof next.address === 'string' && next.address.trim() && next.address.trim() !== s.place?.label) { s.place = await this.locate(next.address); s.scope = 'near'; }
    if (s.on && s.scope === 'near' && !s.place) throw new UserError('Avval manzilni kiriting yoki «📍 Joylashuvimni aniqlash»ni bosing.');
    this.state.settings = s;
    const moved = before !== JSON.stringify([s.scope, s.place, s.radius, s.categories]);
    if (moved) { this.state.places = []; this.state.fetchedAt = 0; }
    if (s.perDay !== this.state.schedule.perDay) this.state.schedule = { day: '', times: [], fired: 0 };
    this.save();
    if ((s.scope !== 'near' || s.place) && !this.state.places.length) { try { await this.refresh(); } catch (error) { this.changed(); throw error; } }
    // The first tip at once, so the learner sees how it looks ("suggested" tells "Hozir bitta ko‘rsat" not to add a second).
    const first = s.on && !wasOn && !this.state.inbox.length ? await this.suggest().catch(() => null) : null;
    return { ...this.changed(), suggested: Boolean(first) };
  }
  allowLocation() { this.state.settings.geo = true; this.save(); }
  plan() {
    const today = localDay(this.now()), day = today.toISOString().slice(0, 10), sc = this.state.schedule;
    if (sc.day !== day) this.state.schedule = { day, perDay: this.state.settings.perDay, times: J.dayTimes(today.getTime(), this.state.settings.perDay, this.random), fired: 0 };
    return this.state.schedule;
  }
  // Each minute: when one of today's moments has come, one place is suggested (a missed moment is not made up later in a burst).
  async tick() {
    const { on, scope, place } = this.state.settings; if (!on || (scope === 'near' && !place)) return null;
    const now = this.now(), hour = new Date(now).getHours();
    // A place marked "Bog‘landim" 3 days ago and still there: one follow-up nudge, in the daytime.
    const follow = hour >= 10 && hour < 19 && this.state.inbox.find(i => i.status === 'contacted' && !i.nudged && now - (i.statusAt || i.at) > FOLLOW);
    if (follow) { follow.nudged = true; this.onTip({ ...follow.place, text: J.followText(follow.place) }); this.changed(); return follow.place; }
    const sc = this.plan(), due = sc.times.filter(t => t <= now).length;
    if (due <= sc.fired) return null;
    sc.fired = due; this.save();
    return this.suggest();
  }
  // One new place now (also the "Hozir bitta ko‘rsat" button). In Uzbekistan / the world, a used-up city gives way to another.
  async suggest() {
    const used = () => new Set(this.state.inbox.map(i => i.place.id));
    if (!this.state.places.length || this.now() - this.state.fetchedAt > STALE) await this.refresh();
    let place = J.nextPlace(this.state.places, used(), this.random);
    if (!place && this.state.settings.scope !== 'near') { await this.refresh(); place = J.nextPlace(this.state.places, used(), this.random); }
    if (!place) return null;
    this.state.inbox.push({ place, at: this.now(), read: false, status: 'new' }); this.state.inbox = this.state.inbox.slice(-INBOX);
    this.onTip({ ...place, text: J.tipText(place) }); this.changed();
    return place;
  }
  find(id) { const item = this.state.inbox.find(i => i.place.id === id); if (!item) throw new UserError('Bu joy ro‘yxatda yo‘q.'); return item; }
  readAll() { for (const i of this.state.inbox) i.read = true; return this.changed(); }
  setStatus(id, status) { if (!STATUSES.includes(status)) throw new UserError('Holat noto‘g‘ri.'); const item = this.find(id); if (item.status !== status) Object.assign(item, { status, statusAt: this.now(), nudged: false }); return this.changed(); }
  saveOffer(id, text) { this.find(id).offer = String(text || '').slice(0, 2000); return this.changed(); }
  link(id, kind) { const url = J.links(this.find(id).place)[kind]; if (!url) throw new UserError('Havola topilmadi.'); return url; }
}
module.exports = { JobFinder, STATUSES, defaults, BUSY };
