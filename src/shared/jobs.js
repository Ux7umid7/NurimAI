// Ish topish: businesses that have no website or Telegram on the map (a barber, a shop, a café…), so a learner who makes
// websites and bots can offer them one. They are looked for near the learner (GPS or an address), anywhere in Uzbekistan or
// anywhere in the world. The places come from OpenStreetMap (free, no key; © OpenStreetMap contributors, ODbL) through the
// Overpass API. A missing website on the map does not prove there is none, so every place has one-tap checks (Google
// search, Yandex and Google maps). Shared by the desktop app (src/jobs.cjs) and the phone (docs/app/jobs.js).
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.NurimJobs = factory(); })(typeof self !== 'undefined' ? self : this, function () {
// Public Overpass servers; any one of them is often busy (a 40-second answer or a 504), so they are asked in turn (hedged).
const SERVERS = Object.freeze(['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']);
// The order they are tried in: each once, then the first two again (their 504s rarely last).
const ROUNDS = Object.freeze([...SERVERS, SERVERS[0], SERVERS[1]]);
const NOMINATIM = 'https://nominatim.openstreetmap.org';
// When the computer cannot tell where it is (Windows location off): the city of its internet address, roughly.
const IPGEO = 'https://get.geojs.io/v1/ip/geo.json';
// What the learner can look for: OpenStreetMap tags for each kind of place.
const CATEGORIES = Object.freeze([
  { id: 'barber', label: 'Sartaroshxona', icon: '💈', tags: [['shop', 'hairdresser|barber']] },
  { id: 'beauty', label: 'Go‘zallik saloni', icon: '💅', tags: [['shop', 'beauty|cosmetics|perfumery'], ['amenity', 'spa']] },
  { id: 'food', label: 'Kafe va restoran', icon: '🍽', tags: [['amenity', 'cafe|restaurant|fast_food|ice_cream'], ['shop', 'bakery|pastry|confectionery']] },
  { id: 'shop', label: 'Do‘kon', icon: '🛍', tags: [['shop', 'convenience|supermarket|clothes|shoes|electronics|mobile_phone|furniture|florist|gift|toys|books|stationery|hardware|butcher|greengrocer|kiosk|sports|jewelry|bag|fabric']] },
  { id: 'pharmacy', label: 'Dorixona va klinika', icon: '💊', tags: [['amenity', 'pharmacy|clinic|dentist|doctors']] },
  { id: 'auto', label: 'Avtoservis', icon: '🔧', tags: [['shop', 'car_repair|tyres|car_parts'], ['amenity', 'car_wash']] },
  { id: 'study', label: 'O‘quv markazi', icon: '🎓', tags: [['amenity', 'language_school|driving_school|training|music_school'], ['office', 'educational_institution']] },
  { id: 'service', label: 'Boshqa xizmatlar', icon: '🧵', tags: [['shop', 'dry_cleaning|laundry|tailor|copyshop|photo|travel_agency'], ['craft', '.+']] }
]);
// Where to look: near the learner, or each time in another city of Uzbekistan or of the world (no location needed).
const SCOPES = Object.freeze([
  { id: 'near', label: '📍 Yaqin atrofim' }, { id: 'uz', label: '🏙 Butun O‘zbekiston' }, { id: 'world', label: '🌍 Butun dunyo' }
]);
const area = (name, lat, lon) => Object.freeze({ name, lat, lon });
// City centres (and Tashkent's districts, where most businesses are), each searched within LIMITS.farRadius.
const AREAS = Object.freeze({
  uz: Object.freeze([
    area('Toshkent, Chilonzor', 41.2756, 69.2034), area('Toshkent, Yunusobod', 41.3647, 69.2856), area('Toshkent, Mirzo Ulug‘bek', 41.3264, 69.335),
    area('Toshkent, Yakkasaroy', 41.29, 69.26), area('Toshkent, Shayxontohur', 41.3236, 69.2283), area('Toshkent, Yashnobod', 41.29, 69.34),
    area('Toshkent, Olmazor', 41.35, 69.22), area('Toshkent, Mirobod', 41.295, 69.285), area('Toshkent, Sergeli', 41.2264, 69.2186), area('Toshkent, Uchtepa', 41.29, 69.17),
    area('Samarqand', 39.6542, 66.9597), area('Buxoro', 39.7747, 64.4286), area('Andijon', 40.7821, 72.3442), area('Namangan', 40.9983, 71.6726),
    area('Farg‘ona', 40.3864, 71.7864), area('Qo‘qon', 40.5286, 70.9425), area('Marg‘ilon', 40.4711, 71.7247), area('Nukus', 42.46, 59.61),
    area('Qarshi', 38.8606, 65.7891), area('Termiz', 37.2242, 67.2783), area('Urganch', 41.55, 60.6333), area('Xiva', 41.3783, 60.3639),
    area('Jizzax', 40.1158, 67.8422), area('Guliston', 40.4897, 68.7842), area('Navoiy', 40.0844, 65.3792), area('Chirchiq', 41.4689, 69.5822),
    area('Olmaliq', 40.8447, 69.5983), area('Angren', 41.0167, 70.1436), area('Shahrisabz', 39.0578, 66.8342), area('Kattaqo‘rg‘on', 39.8989, 66.2561),
    area('Denov', 38.2667, 67.9), area('Bekobod', 40.2211, 69.2697), area('Zarafshon', 41.5747, 64.19)
  ]),
  world: Object.freeze([
    area('Moskva', 55.7558, 37.6173), area('Sankt-Peterburg', 59.9343, 30.3351), area('Qozon', 55.7963, 49.1088), area('Yekaterinburg', 56.8389, 60.6057),
    area('Novosibirsk', 55.0084, 82.9357), area('Istanbul', 41.0082, 28.9784), area('Anqara', 39.9334, 32.8597), area('Dubay', 25.2048, 55.2708),
    area('Riyod', 24.7136, 46.6753), area('Olmaota', 43.2389, 76.8897), area('Astana', 51.1694, 71.4491), area('Bishkek', 42.8746, 74.5698),
    area('Dushanbe', 38.5598, 68.787), area('Ashxobod', 37.9601, 58.3261), area('Boku', 40.4093, 49.8671), area('Tbilisi', 41.7151, 44.8271),
    area('Minsk', 53.9006, 27.559), area('Varshava', 52.2297, 21.0122), area('Praga', 50.0755, 14.4378), area('Berlin', 52.52, 13.405),
    area('London', 51.5074, -0.1278), area('Parij', 48.8566, 2.3522), area('Madrid', 40.4168, -3.7038), area('Rim', 41.9028, 12.4964),
    area('Nyu-York', 40.7128, -74.006), area('Toronto', 43.6532, -79.3832), area('Seul', 37.5665, 126.978), area('Tokio', 35.6762, 139.6503),
    area('Dehli', 28.6139, 77.209), area('Kuala-Lumpur', 3.139, 101.6869), area('Qohira', 30.0444, 31.2357)
  ])
});
// Anything that already gives an online address, or a chain (a brand has its own site).
const ONLINE = ['website', 'contact:website', 'url', 'contact:telegram', 'telegram', 'contact:instagram', 'contact:facebook', 'brand', 'brand:wikidata'];
const LIMITS = Object.freeze({ places: 300, radii: [500, 1000, 1500, 3000, 5000], farRadius: 1500, perDay: [1, 2, 3, 5], from: 10, to: 19 });
// A box around the spot (much lighter for the servers than a circle); places outside the circle are dropped afterwards.
// All kinds that share a key (shop, amenity…) go in one clause.
function overpassQuery({ lat, lon, radius = 1500, categories = CATEGORIES.map(c => c.id) }) {
  const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.05, Math.cos(lat * Math.PI / 180)));
  const box = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map(x => x.toFixed(5)).join(','), byKey = new Map();
  for (const c of CATEGORIES.filter(c => categories.includes(c.id))) for (const [key, values] of c.tags) byKey.set(key, byKey.has(key) ? `${byKey.get(key)}|${values}` : values);
  const parts = [...byKey].map(([key, values]) => `  nwr["name"]["${key}"~"^(${values})$"];`);
  return `[out:json][timeout:25][bbox:${box}];\n(\n${parts.join('\n')}\n);\nout tags center 400;`;
}
function distance(a, b) { // metres
  const r = 6371000, rad = x => x * Math.PI / 180, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.sqrt(h)));
}
function categoryOf(tags) { return CATEGORIES.find(c => c.tags.some(([key, values]) => tags[key] && new RegExp(`^(${values})$`).test(tags[key]))) || CATEGORIES.at(-1); }
// Overpass answer → places without a website or Telegram. Near the learner: nearest first. In a far city (options.area):
// the ones with a phone first, since the learner will call or write rather than walk in.
function parsePlaces(data, center, options = {}) {
  const out = [], seen = new Set(), elements = data?.elements || [], { radius, area: where } = options;
  // A name seen twice or more nearby is a chain (REDTAG, a pharmacy network…): it has its own website, so it is left out.
  const key = name => String(name || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), names = new Map();
  for (const e of elements) { const k = key(e.tags?.name); if (k) names.set(k, (names.get(k) || 0) + 1); }
  for (const e of elements) {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (!t.name || lat === undefined || ONLINE.some(k => t[k]) || names.get(key(t.name)) > 1 || /^(сеть|tarmoq)\b/i.test(t.name)) continue;
    const id = `${e.type[0]}${e.id}`; if (seen.has(id)) continue; seen.add(id);
    const metresAway = distance(center, { lat, lon }); if (radius && metresAway > radius) continue;
    const c = categoryOf(t), street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ');
    const place = { id, name: String(t['name:uz'] || t.name).slice(0, 80), category: c.id, kind: c.label, icon: c.icon, lat, lon, distance: metresAway,
      address: street.slice(0, 120), phone: String(t.phone || t['contact:phone'] || '').slice(0, 40), hours: String(t.opening_hours || '').slice(0, 80) };
    if (where) place.area = String(where).slice(0, 60);
    out.push(place);
  }
  return out.sort((a, b) => (where ? Boolean(b.phone) - Boolean(a.phone) : 0) || a.distance - b.distance).slice(0, LIMITS.places);
}
// The next city to search in (Uzbekistan or the world): not one of the recently searched ones while others are left.
function pickArea(scope, recent = [], random = Math.random) {
  const list = AREAS[scope] || AREAS.uz, fresh = list.filter(a => !recent.includes(a.name)), from = fresh.length ? fresh : list;
  return from[Math.floor(random() * from.length) % from.length];
}
// The public map servers are often busy: the first is asked; if it has not answered in a few seconds (or has failed) the
// next one is asked too, and so on. The first good answer wins and the other requests are stopped.
// run(url, signal) → Promise of the answer; it must reject on a bad one. A failed request makes way for the next one after
// `pause` ms (a 504 is often gone a moment later, so a list may name a server twice).
function hedged(urls, run, { stagger = 7000, total = 75000, pause = 1500 } = {}) {
  return new Promise((resolve, reject) => {
    const controllers = [], errors = []; let next = 0, done = false, timer = null, deadline = null;
    const finish = (settle, value, winner) => { if (done) return; done = true; clearTimeout(timer); clearTimeout(deadline); for (const c of controllers) if (c !== winner) c.abort(); settle(value); };
    const start = () => {
      if (done || next >= urls.length) return;
      const url = urls[next++], controller = new AbortController(); controllers.push(controller);
      clearTimeout(timer); timer = setTimeout(start, stagger);
      Promise.resolve().then(() => run(url, controller.signal)).then(value => finish(resolve, value, controller), error => {
        if (done) return; errors.push(error);
        if (errors.length >= urls.length) finish(reject, errors[0]); else { clearTimeout(timer); timer = setTimeout(start, pause); }
      });
    };
    deadline = setTimeout(() => finish(reject, errors[0] || new Error('timeout')), total);
    start();
  });
}
// Overpass sometimes answers 200 with no places and a "runtime error" remark (it gave up): that is a failure, not "nothing here".
const overpassFailed = data => !data || !Array.isArray(data.elements) || (!data.elements.length && /error|timed out|timeout/i.test(String(data.remark || '')));
// "41.31, 69.28", a Google Maps link (@lat,lon) or a Yandex Maps link (ll=lon,lat) → { lat, lon }; anything else is an address.
function coordinates(text) {
  const s = String(text || '');
  let m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(s); if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
  m = /[?&](?:ll|pt)=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i.exec(s); if (m) return { lat: Number(m[2]), lon: Number(m[1]) };
  m = /^\s*(-?\d{1,2}\.\d+)\s*[,; ]\s*(-?\d{1,3}\.\d+)\s*$/.exec(s); if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
  return null;
}
// A short name for a spot from Nominatim's reverse answer: "Yunusobod, Toshkent".
function spotLabel(hit, fallback = 'Mening joylashuvim') {
  const a = hit?.address || {}, parts = [a.neighbourhood || a.suburb || a.quarter || a.city_district || a.county, a.city || a.town || a.village || a.state].filter(Boolean);
  return ([...new Set(parts)].join(', ') || String(hit?.display_name || '').split(',').slice(0, 2).join(',').trim() || fallback).slice(0, 120);
}
// Today's tip times: perDay random moments between 10:00 and 19:00, at least 45 minutes apart (random: () => 0..1).
function dayTimes(dayStart, perDay = 2, random = Math.random) {
  const from = dayStart + LIMITS.from * 3600000, span = (LIMITS.to - LIMITS.from) * 3600000, gap = 45 * 60000, times = [];
  for (let tries = 0; times.length < perDay && tries < 200; tries++) { const t = Math.round(from + random() * span); if (times.every(x => Math.abs(x - t) >= gap)) times.push(t); }
  if (times.length < perDay) return Array.from({ length: perDay }, (_, i) => Math.round(from + span * (i + 0.5) / perDay)); // evenly, if chance packed them
  return times.sort((a, b) => a - b);
}
// The next place to suggest: one of the first five not suggested before (nearest, or with a phone in a far city).
function nextPlace(places, used, random = Math.random) {
  const fresh = places.filter(p => !used.has(p.id)); if (!fresh.length) return null;
  return fresh[Math.floor(random() * Math.min(5, fresh.length))];
}
const links = p => ({
  yandex: `https://yandex.uz/maps/?pt=${p.lon},${p.lat}&z=18&l=map`,
  google: `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`,
  search: `https://www.google.com/search?q=${encodeURIComponent(`${p.name} ${p.kind} ${p.area || p.address || ''}`.trim())}`,
  osm: `https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[p.id[0]]}/${p.id.slice(1)}`
});
const metres = m => m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.0', '')} km`;
// Where the place is, for the tip and the list: "350 m narida" near the learner, the city otherwise.
const where = p => p.area || `${metres(p.distance)} narida`;
const tipText = p => `${p.icon} «${p.name}» — ${p.kind.toLowerCase()}, ${where(p)}${p.area && p.phone ? `, ☎ ${p.phone}` : ''}. Xaritada sayti ham, Telegram’i ham yo‘q: ularga sayt yoki bot taklif qilib ko‘ring.`;
// Three days after "Bog‘landim": a nudge to follow up (most offers are lost to silence, not to a no).
const followText = p => `🔁 «${p.name}» bilan bog‘langaningizga 3 kun bo‘ldi. Natija qanday? Javob bo‘lmasa, yana bir bor yozib ko‘ring va holatini ro‘yxatda yangilang.`;
// The AI writes a short offer the learner can send or say (in the place's own country's language when it is abroad).
function offerPrompt(p) {
  const abroad = p.area && !AREAS.uz.some(a => a.name === p.area);
  return [`Men sayt va Telegram botlar yasashni o‘rganyapman va ${p.area ? 'bizneslarga' : 'yaqinimdagi bizneslarga'} xizmat taklif qilmoqchiman.`,
    `Biznes: «${p.name}» (${p.kind}${p.area ? `, ${p.area}` : ''}${p.address ? `, ${p.address}` : ''}). Uning sayti ham, Telegram boti ham yo‘q.`,
    `Shu biznes egasiga yuboriladigan qisqa, xushmuomala taklif xabarini ${abroad ? 'shu shahar aholisining tilida (ostida o‘zbekcha tarjimasi bilan)' : 'o‘zbek tilida'} yoz: 4–6 gap. Unda shu turdagi biznesga aniq foyda ko‘rsat (masalan, sartaroshxonaga onlayn yozilish boti, kafega menyu va buyurtma boti, do‘konga katalog sayti), «bepul namuna tayyorlab beraman» de va oxirida [Ismingiz] va [telefon] deb joy qoldir. Narx yozma, faqat xabarning o‘zini yoz.`].join('\n');
}
return { SERVERS, ROUNDS, NOMINATIM, IPGEO, CATEGORIES, SCOPES, AREAS, ONLINE, LIMITS, overpassQuery, overpassFailed, parsePlaces, pickArea, hedged, distance, coordinates, spotLabel, dayTimes, nextPlace, links, metres, where, tipText, followText, offerPrompt };
});
