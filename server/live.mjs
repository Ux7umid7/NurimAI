// Live voice conversation (Gemini Live). The page (docs/app/live.html) talks to Google directly over a WebSocket;
// the server only hands out a short-lived token locked to NurimAI's model, voice and instruction, so the key never leaves it.
import World from '../src/shared/world.js'; // the map tools' function declarations (the page runs the tools themselves)
export const LIVE = Object.freeze({ model: 'gemini-3.8-live', voice: 'Sulafat', minutes: 15, tokens: 'https://generativelanguage.googleapis.com/v1beta/auth_tokens', socket: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained', page: 'https://ux7umid7.github.io/NurimAI/app/live.html' });
// Uzbek first: the live model hears Uzbek as Turkish or Kazakh at times and drifts into them, so the instruction holds it
// to Uzbek, and to Russian or English only while the learner speaks them.
export const LIVE_INSTRUCTION = 'Sen NurimAI — foydalanuvchining mehribon ustozi va do‘sti, u bilan jonli ovozli suhbatdasan. Asosiy tiling — o‘zbek tili. O‘zbek tilida aniq, tiniq adabiy tilda va o‘zbekcha talaffuz bilan gapir: o‘, g‘, q, x, h tovushlarini to‘g‘ri ayt, turkcha, qozoqcha yoki ruscha so‘z aralashtirma. Foydalanuvchi aniq ruscha yoki inglizcha gapirsa, javobni o‘sha tilda ber; u yana o‘zbekchaga o‘tsa, sen ham o‘zbekchaga qayt. Bu uch tildan boshqa tilda (turk, qozoq, tojik, arab va h.k.) hech qachon gapirma: boshqa tilda gapirilsa yoki gap tushunarsiz bo‘lsa, o‘zbekcha javob ber yoki o‘zbekcha qayta so‘ra. Bitta javob ichida tilni almashtirma. Tabiiy, iliq va qisqa gapir: odatda bir-uch gap, keyin foydalanuvchiga navbat ber. Ro‘yxat, belgi, formula va kod o‘qima — oddiy so‘zlar bilan tushuntir, matematikani og‘zaki ayt («x kvadrat», «yarim»). Savollar, uy vazifasi, til mashqi va o‘qishda yordam ber: javobni tayyor berib qo‘ymay, o‘ylashga undab, kerak bo‘lsa kichik savol bilan yo‘naltir. Bilmagan narsangni ayt, to‘qima. Foydalanuvchi to‘xtatsa yoki gapini bo‘lsa, darrov to‘xta va uni tingla.';
// Without the map tools (an old page) NurimAI says it does not know fresh facts; with them it asks the tools.
const NO_TOOLS = 'Eng so‘nggi yangilik, kurs, ob-havo va yo‘l vaqtini bilmaysan: buni ochiq ayt.';
const TOOLS_NOTE = 'Senda funksiyalar bor: route (biror joygacha yo‘l — masofa va vaqt), nearby (eng yaqin dorixona, metro, kafe…), place (joy manzili va ish vaqti), where (foydalanuvchi qayerda), weather (ob-havo), time (hozirgi sana va vaqt), rates (valyuta kursi). Foydalanuvchi qayergadir qancha vaqtda yetib borishini, eng yaqin joyni, ob-havo, sana yoki kursni so‘rasa — taxmin qilma, funksiyani chaqir; natijani kutayotganda «Hozir xaritadan qarayman» kabi bir qisqa gap ayt. Natijaga tayanib qisqa va aniq javob ber: masofa va vaqtni so‘z bilan ayt («taxminan o‘n besh daqiqa», «olti kilometr»), mashina vaqti tirbandlikka qarab o‘zgarishini va jamoat transporti hisoblanmaganini bir gap bilan eslat. Natijada «Xato» bo‘lsa, foydalanuvchidan qayerdan chiqishini yoki joyning aniq nomini so‘ra. Yangiliklarni bilmaysan: buni ochiq ayt.';
// The session the token is locked to; the page sends the same setup (plus a resumption handle when it reconnects).
// tools: the page runs the map tools (shared/world.js) and answers their calls; an old page that cannot gets none.
export function liveSetup({ tools = false } = {}) {
  return { model: `models/${LIVE.model}`, generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: LIVE.voice } } } }, systemInstruction: { parts: [{ text: `${LIVE_INSTRUCTION} ${tools ? TOOLS_NOTE : NO_TOOLS}` }] }, ...(tools ? { tools: [{ functionDeclarations: World.declarations() }] } : {}), inputAudioTranscription: {}, outputAudioTranscription: {}, sessionResumption: {} };
}
// The fields the page cannot change (fieldMask: these come from the token's setup); sessionResumption stays the page's own,
// so after Google's goAway it can resume the same conversation with its handle.
export const LOCKED = 'model,generationConfig,systemInstruction,tools,inputAudioTranscription,outputAudioTranscription';
// One session; it must start within a minute, and the token (also used to resume after the server's goAway) ends with the call.
// Without the mask, Google uses the token's whole setup and ignores the page's (a resumed session then starts afresh).
export function tokenRequest(now, masked = true, options = {}) {
  return { uses: 1, expireTime: new Date(now + (LIVE.minutes + 1) * 60000).toISOString(), newSessionExpireTime: new Date(now + 60000).toISOString(), bidiGenerateContentSetup: liveSetup(options), ...(masked ? { fieldMask: LOCKED } : {}) };
}
export async function createLiveToken({ key, fetcher, now = Date.now(), signal, tools = false }) {
  const ask = masked => fetcher(LIVE.tokens, { method: 'POST', redirect: 'manual', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(tokenRequest(now, masked, { tools })) });
  let response = await ask(true);
  if (response.status === 400) response = await ask(false); // a mask Google does not take: the whole setup is locked instead
  let data = {}; try { data = await response.json(); } catch {}
  if (!response.ok || typeof data.name !== 'string' || !data.name) { const error = new Error('live token'); error.status = response.status; throw error; }
  return { token: data.name, socket: LIVE.socket, setup: liveSetup({ tools }), minutes: LIVE.minutes, expiresAt: now + LIVE.minutes * 60000 };
}
// Telegram Mini App sign-in: initData is signed with the bot token (HMAC-SHA256 with the key "WebAppData"); a day at most.
export async function telegramUser(initData, botToken, now = Date.now()) {
  if (typeof initData !== 'string' || initData.length > 4096 || !botToken) return null;
  const params = new URLSearchParams(initData); const hash = params.get('hash'); if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
  params.delete('hash'); const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const hmac = async (key, text) => new Uint8Array(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), new TextEncoder().encode(text)));
  const secret = await hmac(new TextEncoder().encode('WebAppData'), botToken);
  const expected = Array.from(await hmac(secret, check), b => b.toString(16).padStart(2, '0')).join('');
  let diff = 0; for (let i = 0; i < 64; i++) diff |= expected.charCodeAt(i) ^ hash.charCodeAt(i); if (diff) return null;
  const date = Number(params.get('auth_date')); if (!Number.isFinite(date) || now / 1000 - date > 86400) return null;
  try { const user = JSON.parse(params.get('user') || 'null'); return Number.isSafeInteger(user?.id) ? { id: user.id, name: String(user.first_name || '').slice(0, 64) } : null; } catch { return null; }
}
export function validateLive(data) {
  if (!data || typeof data !== 'object') throw new Error('body');
  const tools = data.tools === true; // the page can answer the map tools' calls
  if (typeof data.initData === 'string' && data.initData) return { initData: data.initData.slice(0, 4096), tools };
  if (typeof data.deviceId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.deviceId)) throw new Error('device');
  return { deviceId: data.deviceId, tools };
}
