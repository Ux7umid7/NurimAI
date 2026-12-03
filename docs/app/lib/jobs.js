// Ish topish: nearby businesses that have no website or Telegram on the map (a barber, a shop, a café…), so a learner who
// makes websites and bots can offer them one. The places come from OpenStreetMap (free, no key; © OpenStreetMap
// contributors, ODbL) through the Overpass API. A missing website on the map does not prove there is none, so every place
// has one-tap checks (Google search, Yandex and Google maps). Shared by the desktop app (src/jobs.cjs) and, later, the phone.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.NurimJobs = factory(); })(typeof self !== 'undefined' ? self : this, function () {
const OVERPASS = 'https://overpass-api.de/api/interpreter';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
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
// Anything that already gives an online address, or a chain (a brand has its own site).
const ONLINE = ['website', 'contact:website', 'url', 'contact:telegram', 'telegram', 'contact:instagram', 'contact:facebook', 'brand', 'brand:wikidata'];
const LIMITS = Object.freeze({ places: 300, radii: [500, 1000, 1500, 3000, 5000], perDay: [1, 2, 3, 5], from: 10, to: 19 });
function overpassQuery({ lat, lon, radius = 1500, categories = CATEGORIES.map(c => c.id) }) {
  const around = `(around:${Math.round(radius)},${Number(lat).toFixed(6)},${Number(lon).toFixed(6)})`;
  const parts = CATEGORIES.filter(c => categories.includes(c.id)).flatMap(c => c.tags.map(([key, values]) => `  nwr${around}["name"]["${key}"~"^(${values})$"];`));
  return `[out:json][timeout:25];\n(\n${parts.join('\n')}\n);\nout tags center 400;`;
}
function distance(a, b) { // metres
  const r = 6371000, rad = x => x * Math.PI / 180, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.sqrt(h)));
}
function categoryOf(tags) { return CATEGORIES.find(c => c.tags.some(([key, values]) => tags[key] && new RegExp(`^(${values})$`).test(tags[key]))) || CATEGORIES.at(-1); }
// Overpass answer → places without a website or Telegram, nearest first.
function parsePlaces(data, center) {
  const out = [], seen = new Set(), elements = data?.elements || [];
  // A name seen twice or more nearby is a chain (REDTAG, a pharmacy network…): it has its own website, so it is left out.
  const key = name => String(name || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), names = new Map();
  for (const e of elements) { const k = key(e.tags?.name); if (k) names.set(k, (names.get(k) || 0) + 1); }
  for (const e of elements) {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (!t.name || lat === undefined || ONLINE.some(k => t[k]) || names.get(key(t.name)) > 1 || /^(сеть|tarmoq)\b/i.test(t.name)) continue;
    const id = `${e.type[0]}${e.id}`; if (seen.has(id)) continue; seen.add(id);
    const c = categoryOf(t), street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(', ');
    out.push({ id, name: String(t['name:uz'] || t.name).slice(0, 80), category: c.id, kind: c.label, icon: c.icon, lat, lon, distance: distance(center, { lat, lon }),
      address: street.slice(0, 120), phone: String(t.phone || t['contact:phone'] || '').slice(0, 40), hours: String(t.opening_hours || '').slice(0, 80) });
  }
  return out.sort((a, b) => a.distance - b.distance).slice(0, LIMITS.places);
}
// "41.31, 69.28", a Google Maps link (@lat,lon) or a Yandex Maps link (ll=lon,lat) → { lat, lon }; anything else is an address.
function coordinates(text) {
  const s = String(text || '');
  let m = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(s); if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
  m = /[?&](?:ll|pt)=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i.exec(s); if (m) return { lat: Number(m[2]), lon: Number(m[1]) };
  m = /^\s*(-?\d{1,2}\.\d+)\s*[,; ]\s*(-?\d{1,3}\.\d+)\s*$/.exec(s); if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
  return null;
}
// Today's tip times: perDay random moments between 10:00 and 19:00, at least 45 minutes apart (random: () => 0..1).
function dayTimes(dayStart, perDay = 2, random = Math.random) {
  const from = dayStart + LIMITS.from * 3600000, span = (LIMITS.to - LIMITS.from) * 3600000, gap = 45 * 60000, times = [];
  for (let tries = 0; times.length < perDay && tries < 200; tries++) { const t = Math.round(from + random() * span); if (times.every(x => Math.abs(x - t) >= gap)) times.push(t); }
  if (times.length < perDay) return Array.from({ length: perDay }, (_, i) => Math.round(from + span * (i + 0.5) / perDay)); // evenly, if chance packed them
  return times.sort((a, b) => a - b);
}
// The next place to suggest: the nearest one not suggested before (a little randomness among the closest five).
function nextPlace(places, used, random = Math.random) {
  const fresh = places.filter(p => !used.has(p.id)); if (!fresh.length) return null;
  return fresh[Math.floor(random() * Math.min(5, fresh.length))];
}
const links = p => ({
  yandex: `https://yandex.uz/maps/?pt=${p.lon},${p.lat}&z=18&l=map`,
  google: `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`,
  search: `https://www.google.com/search?q=${encodeURIComponent(`${p.name} ${p.kind} ${p.address || ''}`.trim())}`,
  osm: `https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[p.id[0]]}/${p.id.slice(1)}`
});
const metres = m => m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.0', '')} km`;
const tipText = p => `${p.icon} «${p.name}» — ${p.kind.toLowerCase()}, ${metres(p.distance)} narida. Xaritada sayti ham, Telegram’i ham yo‘q: ularga sayt yoki bot taklif qilib ko‘ring.`;
// Three days after "Bog‘landim": a nudge to follow up (most offers are lost to silence, not to a no).
const followText = p => `🔁 «${p.name}» bilan bog‘langaningizga 3 kun bo‘ldi. Natija qanday? Javob bo‘lmasa, yana bir bor yozib ko‘ring va holatini ro‘yxatda yangilang.`;
// The AI writes a short offer the learner can send or say.
function offerPrompt(p) {
  return ['Men sayt va Telegram botlar yasashni o‘rganyapman va yaqinimdagi bizneslarga xizmat taklif qilmoqchiman.',
    `Biznes: «${p.name}» (${p.kind}${p.address ? `, ${p.address}` : ''}). Uning sayti ham, Telegram boti ham yo‘q.`,
    'Shu biznes egasiga yuboriladigan qisqa, xushmuomala taklif xabarini o‘zbek tilida yoz: 4–6 gap. Unda shu turdagi biznesga aniq foyda ko‘rsat (masalan, sartaroshxonaga onlayn yozilish boti, kafega menyu va buyurtma boti, do‘konga katalog sayti), «bepul namuna tayyorlab beraman» de va oxirida [Ismingiz] va [telefon] deb joy qoldir. Narx yozma, faqat xabarning o‘zini yoz.'].join('\n');
}
return { OVERPASS, NOMINATIM, CATEGORIES, ONLINE, LIMITS, overpassQuery, parsePlaces, distance, coordinates, dayTimes, nextPlace, links, metres, tipText, followText, offerPrompt };
});
