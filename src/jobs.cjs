// Ish topish on the computer: a few times a day (random moments, 10:00–19:00) NurimAI suggests one nearby place that has no
// website or Telegram on the map; the pet shows it at the screen edge and the unread count sits in a red badge. Places come
// from OpenStreetMap (shared/jobs.js); the learner's chosen spot, the places and their statuses stay in jobs.json on this
// computer — only the map queries leave it (the spot's coordinates go to OpenStreetMap's own services, nowhere else).
const fs = require('node:fs'); const path = require('node:path');
const J = require('./shared/jobs.js');
const { UserError } = require('./router.cjs');
const STATUSES = Object.freeze(['new', 'contacted', 'deal', 'no']);
const STALE = 7 * 86400000, INBOX = 200, FOLLOW = 3 * 86400000;
const defaults = () => ({ on: false, place: null, radius: 1500, categories: J.CATEGORIES.map(c => c.id), perDay: 2 });
const localDay = now => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d; };
class JobFinder {
  // fetcher(url, init) → Response; onTip(place) shows it at the screen edge; onChange(view) updates the window and badges.
  constructor({ file, fetcher = (...args) => fetch(...args), now = Date.now, random = Math.random, onTip = () => {}, onChange = () => {}, userAgent = 'NurimAI' }) {
    Object.assign(this, { file, fetcher, now, random, onTip, onChange, userAgent });
    this.state = this.load();
  }
  load() {
    try { const s = JSON.parse(fs.readFileSync(this.file, 'utf8')); return { settings: { ...defaults(), ...s.settings }, places: s.places || [], fetchedAt: s.fetchedAt || 0, inbox: s.inbox || [], schedule: s.schedule || { day: '', times: [], fired: 0 } }; }
    catch { return { settings: defaults(), places: [], fetchedAt: 0, inbox: [], schedule: { day: '', times: [], fired: 0 } }; }
  }
  save() { fs.mkdirSync(path.dirname(this.file), { recursive: true }); const temp = `${this.file}.tmp`; fs.writeFileSync(temp, JSON.stringify(this.state)); fs.renameSync(temp, this.file); }
  get unread() { return this.state.inbox.filter(i => !i.read).length; }
  view() {
    const s = this.state;
    return { settings: s.settings, unread: this.unread, places: s.places.length, fetchedAt: s.fetchedAt, categories: J.CATEGORIES.map(({ id, label, icon }) => ({ id, label, icon })), radii: J.LIMITS.radii, perDays: J.LIMITS.perDay,
      inbox: s.inbox.slice().reverse().map(i => ({ ...i.place, at: i.at, read: i.read, status: i.status, offer: i.offer || '', distanceText: J.metres(i.place.distance), links: J.links(i.place) })) };
  }
  changed() { this.save(); this.onChange(this.view()); return this.view(); }
  async json(url, init = {}) {
    const response = await this.fetcher(url, { ...init, signal: AbortSignal.timeout(30000), headers: { 'User-Agent': this.userAgent, ...(init.headers || {}) } });
    if (!response.ok) throw new UserError(response.status === 429 ? 'Xarita xizmati band. Birozdan keyin qayta urinib ko‘ring.' : 'Xarita xizmati javob bermadi. Internetni tekshiring.');
    return response.json();
  }
  // "Chilonzor 9-kvartal", "41.31, 69.28" or a Google/Yandex Maps link → { label, lat, lon }.
  async locate(text) {
    const query = String(text || '').trim().slice(0, 200); if (query.length < 3) throw new UserError('Manzilni yozing: masalan, «Toshkent, Chilonzor 9-kvartal».');
    const point = J.coordinates(query); if (point) return { label: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`, ...point };
    const found = await this.json(`${J.NOMINATIM}?format=jsonv2&limit=1&countrycodes=uz&accept-language=uz&q=${encodeURIComponent(query)}`);
    const hit = Array.isArray(found) && found[0]; if (!hit) throw new UserError('Bu manzil topilmadi. Aniqroq yozing yoki xaritadan nuqta havolasini qo‘ying.');
    return { label: String(hit.display_name || query).split(',').slice(0, 3).join(',').slice(0, 120), lat: Number(hit.lat), lon: Number(hit.lon) };
  }
  async refresh() {
    const { place, radius, categories } = this.state.settings; if (!place) throw new UserError('Avval manzilni kiriting.');
    const data = await this.json(J.OVERPASS, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `data=${encodeURIComponent(J.overpassQuery({ ...place, radius, categories }))}` });
    this.state.places = J.parsePlaces(data, place); this.state.fetchedAt = this.now();
    return this.state.places.length;
  }
  // { on, address, radius, categories, perDay }: a new address is looked up; a new spot, radius or kinds reload the places.
  async configure(next = {}) {
    const s = { ...this.state.settings }, before = JSON.stringify([s.place, s.radius, s.categories]);
    if (typeof next.on === 'boolean') s.on = next.on;
    if (J.LIMITS.radii.includes(Number(next.radius))) s.radius = Number(next.radius);
    if (J.LIMITS.perDay.includes(Number(next.perDay))) s.perDay = Number(next.perDay);
    if (Array.isArray(next.categories)) { const ids = next.categories.filter(id => J.CATEGORIES.some(c => c.id === id)); if (!ids.length) throw new UserError('Kamida bitta joy turini tanlang.'); s.categories = ids; }
    if (typeof next.address === 'string' && next.address.trim() && next.address.trim() !== s.place?.label) s.place = await this.locate(next.address);
    if (s.on && !s.place) throw new UserError('Avval manzilni kiriting.');
    this.state.settings = s;
    if (s.place && (before !== JSON.stringify([s.place, s.radius, s.categories]) || !this.state.places.length)) await this.refresh();
    if (s.perDay !== this.state.schedule.perDay) this.state.schedule = { day: '', times: [], fired: 0 };
    return this.changed();
  }
  plan() {
    const today = localDay(this.now()), day = today.toISOString().slice(0, 10), sc = this.state.schedule;
    if (sc.day !== day) this.state.schedule = { day, perDay: this.state.settings.perDay, times: J.dayTimes(today.getTime(), this.state.settings.perDay, this.random), fired: 0 };
    return this.state.schedule;
  }
  // Each minute: when one of today's moments has come, one place is suggested (a missed moment is not made up later in a burst).
  async tick() {
    const { on, place } = this.state.settings; if (!on || !place) return null;
    const now = this.now(), hour = new Date(now).getHours();
    // A place marked "Bog‘landim" 3 days ago and still there: one follow-up nudge, in the daytime.
    const follow = hour >= 10 && hour < 19 && this.state.inbox.find(i => i.status === 'contacted' && !i.nudged && now - (i.statusAt || i.at) > FOLLOW);
    if (follow) { follow.nudged = true; this.onTip({ ...follow.place, text: J.followText(follow.place) }); this.changed(); return follow.place; }
    const sc = this.plan(), due = sc.times.filter(t => t <= now).length;
    if (due <= sc.fired) return null;
    sc.fired = due; this.save();
    return this.suggest();
  }
  // One new place now (also the "Hozir bitta ko‘rsat" button).
  async suggest() {
    if (!this.state.places.length || this.now() - this.state.fetchedAt > STALE) await this.refresh();
    const place = J.nextPlace(this.state.places, new Set(this.state.inbox.map(i => i.place.id)), this.random);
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
module.exports = { JobFinder, STATUSES, defaults };
