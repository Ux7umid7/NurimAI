// Joy, yo‘l va vaqt asboblari (world tools): where the learner is, how long the road to a place takes (by car, on foot, by
// bike), what is near (a pharmacy, a metro station, Korzinka…), a place's address and hours, the weather, the time and the
// exchange rate. Only free public services that need no key: OpenStreetMap's Nominatim (addresses), FOSSGIS OSRM (roads),
// Overpass (places), Open-Meteo (weather, time zones) and the Central Bank of Uzbekistan (rates).
// One copy for the desktop (main process), the phone app and the live conversation page (docs/app/lib/world.js, copied by
// npm run mobile:sync). In the chat the AI asks for a tool with <nurim-tool>{json}</nurim-tool>, in the live conversation with
// a function call; the app runs it on the device and hands the AI the result as plain text. The learner's spot (GPS, or the
// city of the internet address) is used only for the question asked and goes to the AI as a short address, never as numbers.
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./jobs.js')); else root.NurimWorld = factory(root.NurimJobs); })(typeof self !== 'undefined' ? self : this, function (J) {
const ROUTING = 'https://routing.openstreetmap.de'; // FOSSGIS OSRM: car, foot and bike profiles over OpenStreetMap roads
const DEMO = 'https://router.project-osrm.org'; // OSRM's own demo server: cars only, asked when FOSSGIS does not answer
const METEO = 'https://api.open-meteo.com/v1/forecast';
const ZONES_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const RATES_URL = 'https://cbu.uz/uz/arkhiv-kursov-valyut/json/';
const MARKET_URL = 'https://open.er-api.com/v6/latest/USD';
const TASHKENT = 'Asia/Tashkent';
const BUSY = 'Xarita xizmati hozir band. Birozdan keyin qayta urinib ko‘ring.';
class ToolError extends Error {}

// Questions are matched on a plain Latin form: no apostrophes, Uzbek and Russian Cyrillic spelled in Latin.
const LATIN = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h', ğ: 'g', ö: 'o', ş: 'sh', ç: 'ch', ı: 'i' };
const plain = s => String(s || '').toLowerCase().replace(/[‘’'`ʻʼ]/g, '').replace(/[а-яёўқғҳğöşçı]/g, c => LATIN[c] ?? c);
const filled = v => typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : '';

// When the chat gets the tools: how long or how far to a place, what is near, where the learner is. A textbook problem
// brings its own numbers (300 km, 60 km/soat) or says "masala": it is solved, not looked up on the map.
const ROAD = /\b(qancha|necha|qanchalik)\s+(vaqt|vaqtda|soat|soatda|daqiqa|daqiqada|minut|minutda|km|kilometr|chaqirim|yol|masofa|uzoq)|\bqanchada\b|yetib\s*(bor|kel|ol)|\byeta(man|miz|sanmi|manmi)\b|\bbor(aman|amiz|sam|ish\s+uchun|ib\s+kelish)\b|qanday\s+(bor|yetib)|yol(ni)?\s+(korsat|ayt|tushuntir)|marshrut|\b(shu|bu)\s+yerdan\s+\S+gacha|\bmasofa|\buzoq(mi|lig\w*|da)\b|how\s+(long|far)|\bdistance\b|\bdirections?\b|\broute\b|\bget\s+to\b|skolko\s+(exat|idti|vremeni|km|kilometr|minut)|kak\s+(doexat|dobratsya|proyti|doyti)|\bdaleko\b|rasstoyani/;
const NEAR = /\beng\s+yaqin|\byaqin(roq|da|ida|dagi|atrof)?\b|atrof(da|imda|ida|ga)\b|\b(shu|bu)\s+yer(da|ga)\s+\S+\s+(bormi|qayerda)|qayerda\s+(bor|joylash|ishlaydi)|\bnearest\b|near\s+me|\bnearby\b|\bclosest\b|blijaysh|\bryadom\b|poblizosti/;
const SELF = /qayerda(man|miz)\b|men\s+qayerda|joylashuvim|turgan\s+joy(im|imni)|where\s+am\s+i|my\s+location|gde\s+ya\b|moe\s+mestopolojenie/;
const BOOK = /\d+([.,]\d+)?\s*(km|m|metr|kilometr|km\/soat|km\/s|m\/s|km\/ch)\b|\bmasala|\btezlik|\bzadach/;
function needsTools(question) { const q = plain(question); return !BOOK.test(q) && (ROAD.test(q) || NEAR.test(q) || SELF.test(q)); }

// --- Clock: the AI does not know today's date. A time or date question gets NurimAI's clock (Tashkent, and a city it names).
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAYS = { Monday: 'dushanba', Tuesday: 'seshanba', Wednesday: 'chorshanba', Thursday: 'payshanba', Friday: 'juma', Saturday: 'shanba', Sunday: 'yakshanba' };
const CLOCK = /soat\s+(necha|nechchi|qancha|nechada)|vaqt\s+(necha|qancha|nechchi)|hozir\s+soat|qaysi\s+kun|nechanchi\s+(sana|kun|yil|oy|chislo)|bugun(gi)?\s+(sana|kun|nechanchi|qaysi|nima\s+kun|necha)|haftaning\s+qaysi|necha\s+kun\s+(qoldi|bor|otdi|boldi)|\bkun\s+qoldi|what\s+time|what\s+day|whats\s+the\s+(date|time)|todays\s+date|kotoryy\s+chas|skolko\s+(seychas\s+)?vremeni|kakoe\s+(segodnya\s+)?chislo|kakoy\s+(segodnya\s+)?den|segodnya\s+chislo/;
const ZONES = [[/moskv|moscow/, 'Europe/Moscow', 'Moskva'], [/\blondon/, 'Europe/London', 'London'], [/nyu.?york|new.?york/, 'America/New_York', 'Nyu-York'], [/los.?an(j|g)eles/, 'America/Los_Angeles', 'Los-Anjeles'],
  [/dubay|dubai/, 'Asia/Dubai', 'Dubay'], [/istanbul|stambul/, 'Europe/Istanbul', 'Istanbul'], [/\bseul|seoul/, 'Asia/Seoul', 'Seul'], [/tokio|tokyo/, 'Asia/Tokyo', 'Tokio'], [/pekin|beijing|shanxay|shanghai/, 'Asia/Shanghai', 'Pekin'],
  [/berlin/, 'Europe/Berlin', 'Berlin'], [/parij|\bparis/, 'Europe/Paris', 'Parij'], [/olmaota|almaty|alma.?ata|astana/, 'Asia/Almaty', 'Olmaota'], [/bishkek/, 'Asia/Bishkek', 'Bishkek'], [/dushanbe/, 'Asia/Dushanbe', 'Dushanbe'],
  [/ashxobod|ashgabat|ashxabad/, 'Asia/Ashgabat', 'Ashxobod'], [/\bboku|\bbaku/, 'Asia/Baku', 'Boku'], [/makka|mecca|madina|riyod|riyadh/, 'Asia/Riyadh', 'Makka'], [/dehli|delhi/, 'Asia/Kolkata', 'Dehli'],
  [/qohira|cairo/, 'Africa/Cairo', 'Qohira'], [/sidney|sydney/, 'Australia/Sydney', 'Sidney'], [/toronto/, 'America/Toronto', 'Toronto'], [/varshava|warsaw/, 'Europe/Warsaw', 'Varshava'], [/kiyev|\bkiev|kyiv/, 'Europe/Kyiv', 'Kiyev'],
  [/\brim\b|\brome/, 'Europe/Rome', 'Rim'], [/madrid/, 'Europe/Madrid', 'Madrid'], [/tehron|tehran/, 'Asia/Tehran', 'Tehron'], [/kobul|kabul/, 'Asia/Kabul', 'Kobul'], [/seattle|chikago|chicago/, 'America/Chicago', 'Chikago']];
function clock(time, zone = TASHKENT) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset' }).formatToParts(new Date(time)).map(x => [x.type, x.value]));
  return `${p.year}-yil ${Number(p.day)}-${MONTHS[Number(p.month) - 1]}, ${WEEKDAYS[p.weekday] || p.weekday}, soat ${p.hour}:${p.minute} (${String(p.timeZoneName || '').replace('GMT', 'UTC')})`;
}
// The device's own time zone (a learner abroad); the server's UTC is not one.
function deviceZone() { try { const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; return /^(UTC|Etc\/|GMT)/.test(zone) ? '' : zone; } catch { return ''; } }
// A text file for the question, or null when it does not ask about the time or the date.
function timeFacts(question, time = Date.now(), zone = deviceZone()) {
  const q = plain(question); if (!CLOCK.test(q)) return null;
  const cities = ZONES.filter(([re]) => re.test(q)).filter(([, zone], i, all) => all.findIndex(z => z[1] === zone) === i).slice(0, 3);
  const lines = [`Toshkent: ${clock(time)}`, ...cities.filter(([, zone]) => zone !== TASHKENT).map(([, zone, name]) => `${name}: ${clock(time, zone)}`)];
  if (zone && zone !== TASHKENT && !cities.some(([, z]) => z === zone)) { try { lines.push(`Foydalanuvchi qurilmasida (${zone}): ${clock(time, zone)}`); } catch {} }
  return { kind: 'text', name: 'Hozirgi vaqt (NurimAI soati)', text: `Hozirgi sana va vaqt:\n${lines.map(l => `- ${l}`).join('\n')}\nVaqt yoki sana so‘ralsa, shunga tayan (masalan, bayramgacha necha kun qolganini shu sanadan hisobla).` };
}

// --- Weather and rates (also read by web.cjs for the chat's fresh facts).
const dmy = s => /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}${s.slice(10).replace('T', ' ')}` : s;
function sky(code) { const c = Number(code); return c === 0 ? 'ochiq osmon' : c <= 2 ? 'qisman bulutli' : c === 3 ? 'bulutli' : c <= 48 ? 'tuman' : c <= 57 ? 'mayda yomg‘ir' : c <= 67 ? 'yomg‘ir' : c <= 77 ? 'qor' : c <= 82 ? 'jala' : c <= 86 ? 'qor yog‘ishi' : 'momaqaldiroq'; }
function weatherLine(data, city) {
  const now = data?.current, day = data?.daily;
  if (!now || !Array.isArray(day?.time)) return null;
  const days = day.time.slice(0, 3).map((date, i) => `${['bugun', 'ertaga', 'indinga'][i]} (${dmy(String(date))}): ${Math.round(day.temperature_2m_min[i])}…${Math.round(day.temperature_2m_max[i])}°C, ${sky(day.weather_code[i])}${day.precipitation_probability_max?.[i] != null ? `, yog‘ingarchilik ehtimoli ${day.precipitation_probability_max[i]}%` : ''}`);
  return `Ob-havo, ${city} (Open-Meteo, ${dmy(String(now.time))}): hozir ${Math.round(now.temperature_2m)}°C (his qilinishi ${Math.round(now.apparent_temperature)}°C), ${sky(now.weather_code)}, shamol ${Math.round(now.wind_speed_10m)} km/soat. ${days.join('; ')}.`;
}
const forecastUrl = (lat, lon, zone = 'auto') => `${METEO}?latitude=${Number(lat).toFixed(4)}&longitude=${Number(lon).toFixed(4)}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=${encodeURIComponent(zone)}&forecast_days=3`;
const PICK = ['USD', 'EUR', 'RUB', 'KZT', 'CNY', 'GBP', 'TRY'];
function rateLine(list) {
  const rows = (Array.isArray(list) ? list : []).filter(r => PICK.includes(r?.Ccy) && /^\d+(\.\d+)?$/.test(String(r.Rate))).sort((a, b) => PICK.indexOf(a.Ccy) - PICK.indexOf(b.Ccy));
  if (!rows.length) return null;
  return `Markaziy bankning rasmiy kursi (${String(rows[0].Date).slice(0, 10)} dan): ${rows.map(r => `${r.Nominal || 1} ${r.Ccy} (${String(r.CcyNm_UZ || '').slice(0, 30)}) = ${r.Rate} so‘m${r.Diff ? `, o‘zgarish ${r.Diff}` : ''}`).join('; ')}.`;
}
const stampParts = (time, options) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TASHKENT, hourCycle: 'h23', ...options }).formatToParts(new Date(time)).map(p => [p.type, p.value]));
function stamp(time) { const p = stampParts(time, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; }
function marketLine(data) {
  const r = data?.rates; if (data?.result !== 'success' || !(r?.UZS > 0)) return null;
  const rows = PICK.filter(c => c === 'USD' || r[c] > 0).map(c => `1 ${c} ≈ ${(r.UZS / (c === 'USD' ? 1 : r[c])).toFixed(2)} so‘m`);
  const date = Number.isFinite(data.time_last_update_unix) ? stamp(data.time_last_update_unix * 1000).slice(0, 10) : 'sana yo‘q';
  return `Markaziy bank sayti hozir ochilmadi. Xalqaro bozor kursi (ExchangeRate-API, ${date} holati; rasmiy kurs emas, biroz farq qilishi mumkin): ${rows.join('; ')}.`;
}

// --- Words for distances and times, as the AI should say them.
const comma = n => String(n).replace('.', ',');
function km(metres) { const m = Math.max(0, Number(metres) || 0); return m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${comma((m / 1000).toFixed(m < 20000 ? 1 : 0))} km`; }
function minutes(n) { const m = Math.max(1, Math.round(n)); if (m < 60) return `${m} daqiqa`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} soat ${r} daqiqa` : `${h} soat`; }
const span = (lo, hi) => Math.round(lo) === Math.round(hi) ? minutes(lo) : lo < 60 && hi < 60 ? `${Math.max(1, Math.round(lo))}–${Math.round(hi)} daqiqa` : `${minutes(lo)} – ${minutes(hi)}`;
function hhmm(time) { const d = new Date(time); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
const arrival = (now, lo, hi) => { const a = hhmm(now + lo * 60000), b = hhmm(now + hi * 60000); return a === b ? a : `${a}–${b}`; };
// OSRM's car time has no traffic in it: a typical range for the hour (on weekdays 7:30–10 and 17–20 the city is busiest).
function traffic(seconds, metres, time) {
  const d = new Date(time), at = d.getHours() * 60 + d.getMinutes(), weekday = d.getDay() >= 1 && d.getDay() <= 5;
  const peak = weekday && ((at >= 450 && at <= 600) || (at >= 1020 && at <= 1200)), night = at < 360 || at >= 1320;
  const [lo, hi] = metres > 40000 ? [1.05, 1.2] : peak ? [1.5, 2.2] : night ? [1.0, 1.15] : [1.2, 1.5];
  return { lo: seconds * lo / 60, hi: seconds * hi / 60, peak };
}

// --- What "near" means: the kinds of places a learner asks for, by the words they use (any of the three languages).
const KINDS = [
  { label: 'dorixona', words: /dorixona|apteka|pharmac|drugstore|\bdori\b/, filters: ['["amenity"="pharmacy"]'] },
  { label: 'stomatologiya', words: /stomatolog|tish\s+(do|shifo)|dentist/, filters: ['["amenity"="dentist"]', '["healthcare"="dentist"]'] },
  { label: 'shifoxona yoki poliklinika', words: /shifoxona|kasalxona|bolnits|poliklinik|klinik|hospital|clinic|tez\s+yordam|vrach|doktor|shifokor/, filters: ['["amenity"~"^(hospital|clinic|doctors)$"]'], radius: 4000 },
  { label: 'bankomat', words: /bankomat|\batm\b|naqd\s+pul/, filters: ['["amenity"="atm"]'] },
  { label: 'bank', words: /\bbank(i|ka|ga|lar)?\b/, filters: ['["amenity"="bank"]'] },
  { label: 'metro bekati', words: /metro|subway|metropoliten/, filters: ['["station"="subway"]'], radius: 5000 },
  { label: 'avtobus bekati', words: /avtobus|bekat|ostanovk|bus\s+stop|marshrutka/, filters: ['["highway"="bus_stop"]'], radius: 1500 },
  { label: 'yoqilg‘i quyish shoxobchasi', words: /zapravk|yoqilgi|benzin|metan|propan|gaz\s+quy|\bfuel|gas\s+station|\bazs\b/, filters: ['["amenity"="fuel"]'], radius: 6000 },
  { label: 'kafe yoki oshxona', words: /kafe|cafe|restoran|restaurant|oshxona|choyxona|fast\s*fo+d|ovqat|yegulik|stolovaya|\bkofe|coffee|lavash|burger|pitsa|pizza/, filters: ['["amenity"~"^(cafe|restaurant|fast_food|food_court)$"]'] },
  { label: 'masjid', words: /masjid|mechet|mosque|namozxona/, filters: ['["amenity"="place_of_worship"]["religion"="muslim"]'], radius: 4000 },
  { label: 'bog‘cha', words: /bogcha|detskiy\s+sad|detsad|kindergarten/, filters: ['["amenity"="kindergarten"]'] },
  { label: 'maktab', words: /maktab|shkol|\bschool/, filters: ['["amenity"="school"]'] },
  { label: 'universitet yoki kollej', words: /universitet|institut|kollej|texnikum|litsey|university|college/, filters: ['["amenity"~"^(university|college)$"]'], radius: 8000 },
  { label: 'o‘quv markazi', words: /oquv\s+markaz|repetitor|language\s+school|til\s+markaz/, filters: ['["amenity"~"^(language_school|training|prep_school)$"]'], radius: 4000 },
  { label: 'kutubxona', words: /kutubxona|bibliotek|library/, filters: ['["amenity"="library"]'], radius: 6000 },
  { label: 'kitob do‘koni', words: /kitob|knizhn|book\s*(shop|store)/, filters: ['["shop"="books"]'], radius: 6000 },
  { label: 'kanselyariya do‘koni', words: /kanselyar|kanstovar|stationery/, filters: ['["shop"="stationery"]'], radius: 3000 },
  { label: 'bozor', words: /bozor|rynok|bazaar|\bmarket\b/, filters: ['["amenity"="marketplace"]'], radius: 8000 },
  { label: 'supermarket yoki do‘kon', words: /supermarket|oziq.?ovqat|produkt|magazin|dokon|grocery|\bshop\b|\bstore\b/, filters: ['["shop"~"^(supermarket|convenience|grocery|general)$"]'] },
  { label: 'pochta', words: /pochta|post\s+office|uzpost/, filters: ['["amenity"="post_office"]'], radius: 5000 },
  { label: 'politsiya', words: /politsiya|militsiya|police|\biib\b|ichki\s+ishlar/, filters: ['["amenity"="police"]'], radius: 5000 },
  { label: 'park', words: /\bpark|istirohat\s+bog/, filters: ['["leisure"="park"]'], radius: 5000 },
  { label: 'mehmonxona', words: /mehmonxona|gostinits|hotel|hostel|\botel/, filters: ['["tourism"~"^(hotel|hostel|guest_house)$"]'], radius: 6000 },
  { label: 'avtoservis yoki moyka', words: /avtoservis|\bsto\b|shinomontaj|vulkaniza|car\s+(repair|wash)|moyka/, filters: ['["shop"~"^(car_repair|tyres)$"]', '["amenity"="car_wash"]'], radius: 4000 },
  { label: 'sartaroshxona yoki go‘zallik saloni', words: /sartarosh|parikmaxer|barber|salon|gozallik/, filters: ['["shop"~"^(hairdresser|beauty)$"]'] },
  { label: 'hojatxona', words: /hojatxona|tualet|toilet|\bwc\b/, filters: ['["amenity"="toilets"]'] },
  { label: 'sport zali', words: /sport\s*zal|fitnes|fitness|trenajor|\bgym|basseyn|suzish/, filters: ['["leisure"~"^(fitness_centre|sports_centre)$"]'], radius: 5000 },
  { label: 'kinoteatr', words: /kinoteatr|\bkino\b|cinema/, filters: ['["amenity"="cinema"]'], radius: 10000 },
  { label: 'temir yo‘l vokzali', words: /vokzal|temir\s*yol|poyezd|poezd|railway|train\s+station/, filters: ['["railway"="station"]["station"!="subway"]["subway"!="yes"]'], radius: 20000 },
  { label: 'nusxa ko‘chirish xizmati', words: /kopiya|xerox|kseroks|nusxa\s+kochir|chop\s+etish|\bprint/, filters: ['["shop"="copyshop"]'], radius: 3000 },
];
const kindOf = what => { const w = plain(what); return KINDS.find(k => k.words.test(w)) || null; };
// "eng yaqin dorixona", "dorixonaga", "nearest pharmacy": only the kind, no name — the nearest one of that kind is meant.
const FILLER = /\b(eng|yaqin(roq|dagi|da|ida)?|nearest|closest|the|a|any|blijaysh\w*|kakoy\w*|lyuboy|biror|bitta|bir|shu|atrofdagi|ga|gacha|ni|da)\b/g;
function generic(text, kind) { if (!kind) return false; let rest = plain(text); for (const word of rest.split(/[^\p{L}\p{N}]+/u)) if (word && kind.words.test(word)) rest = rest.replace(word, ' '); return !rest.replace(FILLER, ' ').replace(/[^\p{L}\p{N}]+/gu, '').length; }
const HOME = /^(mening\s+)?(uy|uyim|uyimiz|uyga|uydan|uyimga|uyimgacha|ishxona(m|mga|mdan)?|ishim|maktabim(ga|dan|gacha)?|ofisim)$/;
const HERE = /^(hozirgi\s+|mening\s+|shu\s+|bu\s+)?(joy(im|lashuv(im)?)?|yer|men\s+turgan\s+joy|turgan\s+joyim|here|current\s+location|my\s+location|gps)$/;

// Overpass: a square around the spot (Overpass answers a bbox faster than a circle), nearest first.
function boxAround({ lat, lon }, radius) { const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.05, Math.cos(lat * Math.PI / 180))); return [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map(x => x.toFixed(5)).join(','); }
const nameRegex = text => String(text).trim().slice(0, 60).replace(/[^\p{L}\p{N} -]/gu, '.');
function nearQuery(kind, what, center, radius) {
  const parts = kind ? kind.filters.map(f => `  nwr${f};`) : [`  nwr["name"~"${nameRegex(what)}",i];`, `  nwr["brand"~"${nameRegex(what)}",i];`];
  return `[out:json][timeout:25][bbox:${boxAround(center, radius)}];\n(\n${parts.join('\n')}\n);\nout tags center 300;`;
}
function nearestPlaces(data, center, limit = 5) {
  const seen = new Set(), out = [];
  for (const e of data?.elements || []) {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon; if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const id = `${e.type}${e.id}`; if (seen.has(id)) continue; seen.add(id);
    out.push({ name: String(t['name:uz'] || t.name || t.brand || '').slice(0, 80), lat, lon, distance: J.distance(center, { lat, lon }), street: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ').slice(0, 80), hours: String(t.opening_hours || '').slice(0, 80), phone: String(t.phone || t['contact:phone'] || '').slice(0, 40) });
  }
  // The same place mapped twice ("Novza" and "Novza (Hamza)", a few metres apart) is listed once.
  const base = p => plain(p.name).replace(/\(.*$/, '').replace(/[^\p{L}\p{N}]+/gu, ''), kept = [];
  for (const p of out.sort((a, b) => a.distance - b.distance)) if (!kept.some(k => base(k) && base(k) === base(p) && J.distance(k, p) < 400)) kept.push(p);
  return kept.slice(0, limit);
}
// A short address from Nominatim's answer: the name, the street, the district and the town ("Chorsu, Shayxontohur tumani, Toshkent").
function shortAddress(hit, fallback = '') {
  const a = hit?.address || {}, name = hit?.name || String(hit?.display_name || '').split(',')[0];
  const street = [a.road, a.house_number].filter(Boolean).join(' '), district = a.city_district || a.suburb || a.county || a.quarter, town = a.city || a.town || a.village || a.state;
  const parts = [...new Set([name, street, district, town].map(s => String(s || '').trim()).filter(Boolean))];
  return (parts.join(', ') || String(hit?.display_name || '').split(',').slice(0, 3).join(',').trim() || fallback).slice(0, 140);
}
// Never hangs: each request has its own time limit, and stops with the question.
async function timed(ms, outer, run) {
  const c = new AbortController(), stop = () => c.abort(outer?.reason), timer = setTimeout(() => c.abort(new ToolError(BUSY)), ms);
  if (outer) { if (outer.aborted) stop(); else outer.addEventListener('abort', stop, { once: true }); }
  try { return await run(c.signal); } catch (error) { if (outer?.aborted) throw error; if (error instanceof ToolError) throw error; throw new ToolError(c.signal.aborted ? BUSY : 'Xizmatga ulanib bo‘lmadi (internetni tekshiring).'); }
  finally { clearTimeout(timer); outer?.removeEventListener?.('abort', stop); }
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let nominatimAt = 0; // Nominatim asks for one request a second at most, from the whole app

class Tools {
  // locate({ signal }) → { lat, lon, accuracy?, rough? }: GPS, or the city of the internet address (rough). It throws a ToolError
  // with what to tell the AI (no permission, no GPS). agent: the User-Agent for Node (browsers send their own).
  constructor({ fetcher = (...args) => fetch(...args), locate = null, now = () => Date.now(), agent = '', gap = 1100 } = {}) { this.fetcher = fetcher; this.locate = locate; this.now = now; this.agent = agent; this.gap = gap; this.spot = null; this.names = new Map(); }
  async json(url, { init = {}, seconds = 15, signal } = {}) {
    return timed(seconds * 1000, signal, async inner => {
      const response = await this.fetcher(url, { ...init, signal: inner, headers: { Accept: 'application/json', ...(this.agent ? { 'User-Agent': this.agent } : {}), ...(init.headers || {}) } });
      if (!response.ok) throw new ToolError(response.status === 429 || response.status >= 500 ? BUSY : `Xizmat javob bermadi (${response.status}).`);
      try { return await response.json(); } catch { throw new ToolError('Xizmat javobi o‘qilmadi.'); }
    });
  }
  async nominatim(path, signal) {
    const at = Math.max(Date.now(), nominatimAt); nominatimAt = at + this.gap; if (at > Date.now()) await sleep(at - Date.now());
    return this.json(`${J.NOMINATIM}${path}`, { signal });
  }
  // The learner's spot, kept 5 minutes (a second question does not ask the GPS again).
  async here(signal) {
    if (this.spot && this.now() - this.spot.at < 5 * 60000) return this.spot;
    if (!this.locate) throw new ToolError('Bu qurilmada joylashuvni aniqlab bo‘lmaydi. Foydalanuvchidan qayerdan yo‘lga chiqishini (tuman, ko‘cha yoki mo‘ljal) so‘ra.');
    const point = await this.locate({ signal });
    if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lon))) throw new ToolError('Joylashuvni aniqlab bo‘lmadi. Foydalanuvchidan qayerdan yo‘lga chiqishini so‘ra.');
    this.spot = { lat: Number(point.lat), lon: Number(point.lon), accuracy: Number(point.accuracy) || 0, rough: point.rough === true, city: String(point.city || '').slice(0, 60), at: this.now(), mine: true };
    return this.spot;
  }
  cached() { return this.spot && this.now() - this.spot.at < 30 * 60000 ? this.spot : null; }
  forget() { this.spot = null; }
  // "Chilonzor tumani, Toshkent": how the learner's spot is named to the AI (never its coordinates).
  async spotName(spot, signal) {
    const key = `${spot.lat.toFixed(3)},${spot.lon.toFixed(3)}`; if (this.names.has(key)) return this.names.get(key);
    let name = spot.rough && spot.city ? spot.city : '';
    try { const hit = await this.nominatim(`/reverse?format=jsonv2&zoom=${spot.rough ? 10 : 16}&addressdetails=1&accept-language=uz&lat=${spot.lat}&lon=${spot.lon}`, signal); name = J.spotLabel(hit, name || 'siz turgan joy'); } catch { name = name || 'siz turgan joy'; }
    this.names.set(key, name); return name;
  }
  // A place's name → { lat, lon, label, tags, type }. A city or a famous place is found anywhere; a local name (Chorsu,
  // Korzinka, a school) is looked up around the learner and the nearest one is taken.
  async geocode(text, near, signal) {
    const point = J.coordinates(text); if (point) return { ...point, label: `${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`, tags: {} };
    const q = filled(text); if (!q) throw new ToolError('Joy nomi yozilmagan.');
    if (HOME.test(plain(q))) throw new ToolError(`«${q}» xaritada yo‘q: foydalanuvchidan aniq manzilini (tuman, ko‘cha yoki mo‘ljal) so‘ra.`);
    const base = `/search?format=jsonv2&accept-language=uz&addressdetails=1&extratags=1&q=${encodeURIComponent(q)}`;
    const global = await this.nominatim(`${base}&limit=8`, signal), top = Array.isArray(global) ? global[0] : null;
    let pick = top;
    if (near && !(Number(top?.importance) >= 0.45)) {
      const d = 0.25, box = [near.lon - d, near.lat + d, near.lon + d, near.lat - d].map(x => x.toFixed(4)).join(',');
      const local = await this.nominatim(`${base}&limit=10&viewbox=${box}&bounded=1`, signal).catch(() => []);
      const pool = Array.isArray(local) && local.length ? local : Array.isArray(global) ? global : [];
      if (pool.length) pick = pool.reduce((best, r) => J.distance(near, { lat: Number(r.lat), lon: Number(r.lon) }) < J.distance(near, { lat: Number(best.lat), lon: Number(best.lon) }) ? r : best);
    }
    if (!pick) throw new ToolError(`«${q}» xaritada topilmadi. Foydalanuvchidan aniqroq nomini yoki shahrini so‘ra.`);
    return { lat: Number(pick.lat), lon: Number(pick.lon), label: shortAddress(pick, q), tags: pick.extratags || {}, type: `${pick.category || pick.class || ''}/${pick.type || ''}` };
  }
  async osrm(mode, a, b, signal) {
    const pathOf = base => `${base}/route/v1/${mode.profile}/${a.lon.toFixed(6)},${a.lat.toFixed(6)};${b.lon.toFixed(6)},${b.lat.toFixed(6)}?overview=false&alternatives=false&steps=false`;
    const read = data => { const r = data?.routes?.[0]; if (data?.code !== 'Ok' || !r || !Number.isFinite(r.distance) || !Number.isFinite(r.duration)) throw new ToolError('Yo‘l topilmadi.'); return { metres: r.distance, seconds: r.duration }; };
    try { return read(await this.json(pathOf(`${ROUTING}/${mode.path}`), { signal, seconds: 20 })); }
    catch (error) { if (mode.id !== 'car' || signal?.aborted) throw error; return read(await this.json(pathOf(DEMO), { signal, seconds: 20 })); }
  }
  // The start: a named place, or the learner's own spot (GPS; the app asks for the permission first).
  async start(from, signal) {
    if (filled(from) && !HERE.test(plain(from))) return this.geocode(from, this.cached(), signal);
    const spot = await this.here(signal);
    return { ...spot, label: `siz turgan joy — ${await this.spotName(spot, signal)}${spot.rough ? ' (taxminiy, internet manzili bo‘yicha)' : ''}` };
  }
  async route({ to, from } = {}, signal) {
    if (!filled(to)) throw new ToolError('Qayerga borish (to) yozilmagan.');
    const start = await this.start(from, signal), kind = kindOf(to);
    let end;
    if (generic(to, kind)) { // "eng yaqin dorixona": the nearest one of that kind
      const [first] = await this.around(kind, to, start, signal);
      if (!first) throw new ToolError(`Atrofda ${kind.label} topilmadi (OpenStreetMap’da belgilanmagan bo‘lishi mumkin). Foydalanuvchidan aniq nomini so‘ra.`);
      end = { lat: first.lat, lon: first.lon, label: `eng yaqin ${kind.label}${first.name ? ` «${first.name}»` : ''}${first.street ? `, ${first.street}` : ''}` };
    } else end = await this.geocode(to, start, signal);
    const line = J.distance(start, end), lines = [`Yo‘l: ${start.mine ? start.label : `«${start.label}»`} → «${end.label}».`];
    if (line < 40) return { text: `${lines[0]}\nBu ikki joy deyarli bir xil nuqtada (${km(line)}).` };
    lines.push(`To‘g‘ri chiziq bo‘yicha: ${km(line)}.`);
    const modes = MODES.filter(m => line <= m.max && line >= m.min), legs = await Promise.all(modes.map(m => this.osrm(m, start, end, signal).catch(() => null)));
    const now = this.now();
    modes.forEach((mode, i) => {
      const leg = legs[i]; if (!leg) return;
      if (mode.id === 'car') {
        const t = traffic(leg.seconds, leg.metres, now);
        lines.push(`🚗 Mashinada (taksida): ${km(leg.metres)} yo‘l; tirbandliksiz ~${minutes(leg.seconds / 60)}, hozir (${hhmm(now)}) odatda ~${span(t.lo, t.hi)}${t.peak ? ' — tirband soatlar' : ''}. Hozir chiqsa, taxminan ${arrival(now, t.lo, t.hi)} da yetib boradi.`);
      } else lines.push(`${mode.icon} ${mode.name}: ${km(leg.metres)}, ~${minutes(leg.seconds / 60)}${mode.id === 'foot' ? ` (o‘rtacha qadamda); hozir chiqsa, ~${hhmm(now + leg.seconds * 1000)} da yetib boradi` : ''}.`);
    });
    if (!legs.some(Boolean)) lines.push('Yo‘l xizmati hozir javob bermadi yoki bu joylar orasida yo‘l topilmadi: faqat to‘g‘ri chiziq masofasini ayt.');
    if (start.rough) lines.push('Diqqat: boshlang‘ich nuqta internet manzili bo‘yicha taxminiy (shahar aniqligida). Aniqroq vaqt uchun foydalanuvchidan qayerdan chiqishini so‘ra.');
    lines.push('Manba: OpenStreetMap yo‘llari (OSRM). Mashina vaqti taxminiy: jonli tirbandlik ma’lumoti yo‘q, yuqoridagi oraliq odatdagi tirbandlikni hisobga oladi; jamoat transporti (metro, avtobus) hisoblanmagan.');
    return { text: lines.join('\n') };
  }
  // The nearest places of a kind (or by name: "Korzinka") around a spot, nearest first.
  async around(kind, what, center, signal) {
    const radius = kind?.radius || (kind ? 2500 : 6000), body = `data=${encodeURIComponent(nearQuery(kind, what, center, radius))}`;
    let data;
    try {
      data = await J.hedged(J.ROUNDS, async (url, attempt) => {
        const answer = await this.json(url, { init: { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, seconds: 35, signal: attempt });
        if (J.overpassFailed(answer)) throw new ToolError(BUSY); return answer;
      }, { stagger: 6000, total: 50000, pause: 1500 });
    } catch (error) { if (signal?.aborted) throw error; throw new ToolError(BUSY); }
    return nearestPlaces(data, center);
  }
  async nearby({ what, near } = {}, signal) {
    if (!filled(what)) throw new ToolError('Nima qidirish (what) yozilmagan.');
    const center = filled(near) && !HERE.test(plain(near)) ? await this.geocode(near, this.cached(), signal) : await this.start('', signal);
    const kind = kindOf(what), list = await this.around(kind, what, center, signal), label = kind ? kind.label : `«${filled(what)}»`;
    const where = center.mine ? center.label : `«${center.label}»`, radius = kind?.radius || (kind ? 2500 : 6000);
    if (!list.length) return { text: `${where} atrofida (${km(radius)} ichida) ${label} topilmadi. OpenStreetMap’da hamma joy belgilanmagan bo‘lishi mumkin: foydalanuvchiga 2GIS yoki Yandex xaritada ham qarashni maslahat ber.` };
    let walk = null;
    try {
      const coords = [center, ...list].map(p => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
      const table = await this.json(`${ROUTING}/routed-foot/table/v1/foot/${coords}?sources=0&annotations=duration,distance`, { signal, seconds: 15 });
      if (table?.code === 'Ok') walk = list.map((_, i) => ({ metres: table.distances?.[0]?.[i + 1], seconds: table.durations?.[0]?.[i + 1] }));
    } catch (error) { if (signal?.aborted) throw error; }
    const rows = list.map((p, i) => {
      const w = walk?.[i], way = Number.isFinite(w?.metres) && Number.isFinite(w?.seconds) ? `piyoda ${km(w.metres)}, ~${minutes(w.seconds / 60)}` : `to‘g‘ri chiziq bo‘yicha ${km(p.distance)}`;
      return `${i + 1}. «${p.name || `nomsiz ${kind ? kind.label : 'joy'}`}» — ${way}${p.street ? `; ${p.street}` : ''}${p.hours ? `; ish vaqti: ${p.hours}` : ''}${p.phone ? `; tel.: ${p.phone}` : ''}`;
    });
    return { text: [`Eng yaqin ${label} (${where} atrofida, OpenStreetMap):`, ...rows, `Hozir: ${clock(this.now())}. Ish vaqti yozilgan bo‘lsa, hozir ochiqmi — shundan ayt.`, ...(center.rough ? ['Diqqat: foydalanuvchi joyi taxminiy (internet manzili bo‘yicha), masofalar aniq emas.'] : [])].join('\n') };
  }
  async place({ name } = {}, signal) {
    if (!filled(name)) throw new ToolError('Joy nomi (name) yozilmagan.');
    const near = this.cached(), found = await this.geocode(name, near, signal), t = found.tags || {};
    const lines = [`«${found.label}»${found.type && found.type !== '/' ? ` (OpenStreetMap turi: ${found.type})` : ''}.`];
    if (t.opening_hours) lines.push(`Ish vaqti: ${String(t.opening_hours).slice(0, 120)} (hozir: ${clock(this.now())}).`);
    if (t.phone || t['contact:phone']) lines.push(`Telefon: ${String(t.phone || t['contact:phone']).slice(0, 60)}.`);
    if (t.website || t['contact:website']) lines.push(`Sayt: ${String(t.website || t['contact:website']).slice(0, 120)}.`);
    if (near) lines.push(`Foydalanuvchi turgan joydan to‘g‘ri chiziq bo‘yicha ${km(J.distance(near, found))}${near.rough ? ' (taxminiy)' : ''}.`);
    lines.push('Manba: OpenStreetMap. Ma’lumot eskirgan bo‘lishi mumkin.');
    return { text: lines.join('\n') };
  }
  async where(_args, signal) {
    const spot = await this.here(signal); let address = '';
    try { const hit = await this.nominatim(`/reverse?format=jsonv2&zoom=${spot.rough ? 10 : 18}&addressdetails=1&accept-language=uz&lat=${spot.lat}&lon=${spot.lon}`, signal); address = shortAddress({ ...hit, name: '' }); } catch {}
    return { text: `Foydalanuvchi hozir: ${address || spot.city || 'manzil aniqlanmadi'}${spot.rough ? ' (taxminiy: internet manzili bo‘yicha, shahar aniqligida)' : spot.accuracy ? ` (GPS, aniqlik ±${Math.round(spot.accuracy)} m)` : ''}.` };
  }
  async weather({ place } = {}, signal) {
    const at = filled(place) && !HERE.test(plain(place)) ? await this.geocode(place, this.cached(), signal) : await this.start('', signal);
    const data = await this.json(forecastUrl(at.lat, at.lon), { signal });
    return { text: weatherLine(data, at.mine ? at.label.replace(/^siz turgan joy — /, '') : at.label) || 'Ob-havo ma’lumoti o‘qilmadi.' };
  }
  async time({ place } = {}, signal) {
    const q = filled(place); if (!q) return { text: `Hozir Toshkentda: ${clock(this.now())}.` };
    const known = ZONES.find(([re]) => re.test(plain(q)));
    let zone = known?.[1], name = known?.[2] || q;
    if (!zone) { const found = await this.json(`${ZONES_URL}?count=1&format=json&language=en&name=${encodeURIComponent(q)}`, { signal }); zone = found?.results?.[0]?.timezone; name = found?.results?.[0]?.name || q; }
    if (!zone) throw new ToolError(`«${q}» uchun vaqt mintaqasi topilmadi.`);
    try { return { text: `Hozir ${name}da: ${clock(this.now(), zone)}. Toshkentda: ${clock(this.now())}.` }; } catch { throw new ToolError(`«${q}» uchun vaqt mintaqasi topilmadi.`); }
  }
  async rates(_args, signal) {
    const official = await this.json(RATES_URL, { signal }).then(rateLine).catch(() => null);
    if (official) return { text: official };
    const market = await this.json(MARKET_URL, { signal }).then(marketLine).catch(() => null);
    if (market) return { text: market };
    throw new ToolError('Valyuta kursini hozir o‘qib bo‘lmadi.');
  }
  // One tool call → { text } for the AI; a failure is told to the AI as it is, so it can ask the learner instead.
  async run(call, signal) {
    const name = String(call?.tool || call?.name || ''), args = call?.args && typeof call.args === 'object' ? call.args : call || {};
    if (!TOOLS.includes(name)) return { text: `Xato: bunday asbob yo‘q. Asboblar: ${TOOLS.join(', ')}.` };
    try { return await this[name](args, signal); }
    catch (error) { if (signal?.aborted) throw error; return { text: `Xato: ${error instanceof ToolError ? error.message : 'asbob ishlamadi.'}` }; }
  }
}
const MODES = Object.freeze([
  { id: 'car', icon: '🚗', name: 'Mashinada', path: 'routed-car', profile: 'driving', min: 600, max: Infinity }, // a few hundred metres: on foot only
  { id: 'foot', icon: '🚶', name: 'Piyoda', path: 'routed-foot', profile: 'foot', min: 0, max: 25000 },
  { id: 'bike', icon: '🚲', name: 'Velosipedda', path: 'routed-bike', profile: 'bike', min: 600, max: 80000 },
]);
const TOOLS = Object.freeze(['route', 'nearby', 'place', 'where', 'weather', 'time', 'rates']);
const CHAT_TOOLS = Object.freeze(['route', 'nearby', 'place', 'where']); // the chat gets the weather, rates and clock as fresh facts

// --- The chat: the protocol the AI is given, its call, and the loop (like the folder tools in folders.cjs).
const TAG = /<nurim-tool>\s*([\s\S]*?)\s*<\/nurim-tool>/i;
function protocol({ voice = false } = {}) {
  return ['NurimAI dasturida joy va yo‘l asboblari bor: ular OpenStreetMap xaritasi bilan foydalanuvchining qurilmasida ishlaydi.',
    'Foydalanuvchi haqiqiy joy haqida so‘rasa — u yergacha yo‘l qancha vaqt olishi yoki necha km, eng yaqin dorixona, bankomat, metro, kafe va h.k. qayerda, biror joyning manzili yoki ish vaqti, o‘zi hozir qayerda turgani — ' +
    (voice ? 'birinchi qatorga «Savolingiz: …» ni yoz, keyingi qatorga faqat bitta asbob chaqiruvini yoz, boshqa matnsiz:' : 'javobing faqat bitta asbob chaqiruvidan iborat bo‘lsin, boshqa matnsiz:'),
    '<nurim-tool>{"tool":"route","to":"Chorsu bozori, Toshkent"}</nurim-tool>', '', 'Asboblar:',
    '• route {"to","from"} — yo‘l: masofa va vaqt (mashinada, piyoda, velosipedda). from bo‘lmasa — foydalanuvchi turgan joydan (GPS; ruxsatni dastur o‘zi so‘raydi). "eng yaqin dorixona" kabi joyga ham ishlaydi.',
    '• nearby {"what","near"} — eng yaqin joylar ro‘yxati: "dorixona", "bankomat", "metro", "kafe", "maktab", "Korzinka"… near bo‘lmasa — foydalanuvchi turgan joy atrofida.',
    '• place {"name"} — joy haqida: manzili, ish vaqti, telefoni.', '• where {} — foydalanuvchi hozir qayerda turgani (manzil).',
    'Joy nomini to‘liq yoz va shahrini qo‘sh: "Amir Temur xiyoboni, Toshkent", "Registon maydoni, Samarqand". Foydalanuvchi qayerdan chiqishini aytgan bo‘lsa, uni from’ga yoz. «Uyim», «maktabim» kabi joylarni xarita bilmaydi: manzilini so‘ra.',
    'Masala, uy vazifasi, xayoliy yoki umumiy savolga (Yerdan Oygacha masofa, «300 km ni 60 km/soat tezlikda…») asbob chaqirma — o‘zing javob ber.',
    'Asbob natijasi keyingi xabarda keladi. Unga tayanib aniq javob ber: masofa va vaqtni raqam bilan ayt, mashina vaqti taxminiy ekanini (oraliq odatdagi tirbandlik bilan hisoblangan, jonli tirbandlik ma’lumoti yo‘q) va jamoat transporti hisoblanmaganini bir gap bilan eslat. Joy nomlarini natijada qanday yozilgan bo‘lsa, harfma-harf o‘shanday ko‘chir (lotin yoki kirill harflarini aralashtirma). Natijada yo‘q narsani to‘qima. Joy topilmasa yoki joylashuvga ruxsat bo‘lmasa, foydalanuvchidan aniqroq manzil yoki qayerdan chiqishini so‘ra.'].join('\n');
}
// The AI's reply: one tool call, or null when it is the answer.
function parseCall(text) {
  const match = TAG.exec(String(text || '')); if (!match) return null;
  let call; try { call = JSON.parse(match[1].replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return { error: 'Asbob chaqiruvi o‘qilmadi: <nurim-tool> ichida to‘g‘ri JSON yozing.' }; }
  if (!call || typeof call !== 'object' || !CHAT_TOOLS.includes(call.tool)) return { error: `Bunday asbob yo‘q. Asboblar: ${CHAT_TOOLS.join(', ')}.` };
  return call;
}
function stepText(call) {
  const short = v => String(v || '').slice(0, 48);
  return { route: `🗺 Yo‘l hisoblanyapti: ${short(call.to)}`, nearby: `📍 Yaqin atrofda qidirilyapti: ${short(call.what)}`, place: `📍 Xaritada qidirilyapti: ${short(call.name)}`, where: '📍 Joylashuv aniqlanyapti', weather: '🌤 Ob-havo olinyapti', time: '🕒 Vaqt aniqlanyapti', rates: '💱 Kurs olinyapti' }[call.tool || call.name] || '🗺 Xarita bilan ishlanyapti';
}
// askStep({ question, history, files, first }) asks the AI one step; run(call) runs a tool; onStep(text) shows what is going on.
// The answer comes with first: the first step's text (a voice question's "Savolingiz: …" line is there). note: the language
// note of a Russian or English question (prompt.js), repeated with the tool's result so the answer stays in that language.
async function work({ question, history = [], files = [], askStep, run, onStep = () => {}, signal, voice = false, steps = 4, note = '' }) {
  const rules = { kind: 'text', name: 'NurimAI: joy va yo‘l asboblari', text: protocol({ voice }) };
  let turns = [...history], asked = question, attached = files, facts = [], first = null;
  for (let step = 0; step < steps; step++) {
    signal?.throwIfAborted?.();
    const reply = await askStep({ question: asked, history: turns, files: [...attached, rules], first: step === 0 });
    if (first === null) first = reply.text;
    facts = [...facts, ...(reply.facts || [])];
    const call = parseCall(reply.text);
    if (!call) return { ...reply, facts, first };
    if (!call.error) onStep(stepText(call));
    const result = call.error ? { text: `Xato: ${call.error}` } : await run(call);
    turns = [...turns, { role: 'user', text: asked }, { role: 'assistant', text: reply.text }];
    asked = `Asbob natijasi (${call.tool || 'xato'}) ilovada. Endi shu natijaga tayanib foydalanuvchining savoliga javob ber — savol qaysi tilda bo‘lgan bo‘lsa (o‘zbek, rus yoki ingliz), o‘sha tilda, boshqa tilda bo‘lsa o‘zbekcha; asbob chaqiruvini qayta yozma, kerak bo‘lsa boshqa asbobni chaqir.${note ? `\n\n${note}` : ''}`;
    attached = [{ kind: 'text', name: 'Asbob natijasi', text: String(result.text || '').slice(0, 8000) }];
  }
  return { text: 'Joy ma’lumotini topib bo‘lmadi. Savolni aniqroq yozing (masalan, shahar va joy nomi bilan).', incomplete: false, facts, first };
}

// --- The live conversation: the same tools as Gemini Live function declarations (server/live.mjs locks them in the token).
function declarations() {
  const s = description => ({ type: 'STRING', description });
  return [
    { name: 'route', description: 'Haqiqiy joygacha yo‘l: masofa va vaqt (mashinada, piyoda, velosipedda), real xarita bo‘yicha. Foydalanuvchi biror joyga qancha vaqtda yetib borishi, necha km ekanini so‘rasa chaqir.', parameters: { type: 'OBJECT', properties: { to: s('Borish kerak bo‘lgan joy, shahri bilan: "Chorsu bozori, Toshkent" yoki "eng yaqin dorixona".'), from: s('Qayerdan (ixtiyoriy). Bo‘lmasa — foydalanuvchi turgan joydan.') }, required: ['to'] } },
    { name: 'nearby', description: 'Foydalanuvchi atrofidagi eng yaqin joylar: dorixona, bankomat, metro, kafe, maktab yoki nomi bilan ("Korzinka").', parameters: { type: 'OBJECT', properties: { what: s('Nima qidirilyapti: "dorixona", "metro", "Korzinka"…'), near: s('Qaysi joy atrofida (ixtiyoriy). Bo‘lmasa — foydalanuvchi turgan joy.') }, required: ['what'] } },
    { name: 'place', description: 'Biror joy haqida: manzili, ish vaqti, telefoni.', parameters: { type: 'OBJECT', properties: { name: s('Joy nomi, shahri bilan.') }, required: ['name'] } },
    { name: 'where', description: 'Foydalanuvchi hozir qayerda turgani (manzil).' },
    { name: 'weather', description: 'Hozirgi ob-havo va 3 kunlik prognoz.', parameters: { type: 'OBJECT', properties: { place: s('Shahar yoki joy (ixtiyoriy). Bo‘lmasa — foydalanuvchi turgan joy.') } } },
    { name: 'time', description: 'Hozirgi sana va vaqt (Toshkentda yoki boshqa shaharda).', parameters: { type: 'OBJECT', properties: { place: s('Shahar (ixtiyoriy). Bo‘lmasa — Toshkent.') } } },
    { name: 'rates', description: 'Markaziy bankning bugungi valyuta kurslari (dollar, yevro, rubl…).' },
  ];
}

return { ToolError, Tools, TOOLS, CHAT_TOOLS, KINDS, MODES, needsTools, timeFacts, deviceZone, clock, plain, protocol, parseCall, stepText, work, declarations, kindOf, generic, nearQuery, nearestPlaces, shortAddress, km, minutes, traffic, weatherLine, rateLine, marketLine, sky, forecastUrl, stamp, BUSY };
});
