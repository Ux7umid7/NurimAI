import routerModule from '../src/router.cjs';
import { TelegramBot, webhookSecret, parseUpdate, questionFor, splitHeard, toTelegramHtml, splitAnswer, escape, sourcesHtml, keyboardFor, TEXTS, SITE, KEYBOARD, HELP_KEYBOARD, LIVE_KEYBOARD, voiceMode } from './telegram.mjs';
import { mergeFacts, cleanFacts, MEMORY_TEXTS } from './memory.mjs';
import { speechText, wavToMp3 } from './voice.mjs';
import { GroupGame, GROUP_COMMANDS, ADMIN_COMMANDS } from './group.mjs';
import { createLiveToken, telegramUser, validateLive } from './live.mjs';
import Docs from '../src/shared/office-write.js';
import { limitsFor, count, usage, reportText, keysText, emptyStats, dayOf, ptDate, resetHour, geminiUse, dailyQuota, BUDGETS } from './report.mjs';
const { Router, UserError, speak, SPEECH, withSources, URLS, MODELS, traceLine } = routerModule;
// Kesh: answers to the same first question are kept three days in this Durable Object's storage (src/router.cjs decides what may be kept).
const ANSWER_TTL = 3 * 86400000;
const json = (data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
const MEDIA = { image: new Set(['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif']), pdf: new Set(['application/pdf']), audio: new Set(['audio/wav']) };
// Optional attachments (absent in 0.3.0 clients): extracted document text, or base64 images/PDFs/voice recordings (0.6.1+) for Gemini.
function validateFiles(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 5) throw new Error('files');
  let data = 0, text = 0;
  const files = list.map(f => {
    if (!f || typeof f.name !== 'string' || !f.name || f.name.length > 200) throw new Error('files');
    if (f.kind === 'text') { if (typeof f.text !== 'string' || !f.text.trim() || f.text.length > 60000) throw new Error('files'); text += f.text.length; return { kind: 'text', name: f.name, text: f.text }; }
    if (!Object.hasOwn(MEDIA, f.kind) || !MEDIA[f.kind].has(f.mime) || typeof f.data !== 'string' || !f.data || f.data.length > (f.kind === 'audio' ? 6 : 10) * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(f.data)) throw new Error('files');
    data += f.data.length; return { kind: f.kind, name: f.name, mime: f.mime, data: f.data };
  });
  if (data > 12.5 * 1024 * 1024 || text > 120000) throw new Error('files');
  return files;
}
export function validatePayload(data) {
  if(!data || typeof data.question!=='string'||!data.question.trim()||data.question.length>6000)throw new Error('question');
  if(typeof data.deviceId!=='string'||!/^[a-f0-9-]{36}$/i.test(data.deviceId))throw new Error('device');
  if(!Array.isArray(data.history)||data.history.length>12||data.history.length%2)throw new Error('history');
  let count=0;for(let i=0;i<data.history.length;i++){const m=data.history[i];if(!m||m.role!==(i%2?'assistant':'user')||typeof m.text!=='string')throw new Error('history');count+=m.text.length;}
  if(count>12000)throw new Error('history');
  // long: a referat/presentation plan; memory: what the app remembers about its user (absent = the app does not use memory).
  return {question:data.question.trim(),deviceId:data.deviceId,history:data.history.map(m=>({role:m.role,text:m.text})),files:validateFiles(data.files),long:data.long===true,cache:data.cache===true,...(data.memory!==undefined?{memory:cleanFacts(data.memory)}:{})};
}
// 👍/👎: the device and the rating, nothing else.
export function validateFeedback(data) {
  if(!data||typeof data.deviceId!=='string'||!/^[a-f0-9-]{36}$/i.test(data.deviceId)||typeof data.good!=='boolean')throw new Error('feedback');
  return {deviceId:data.deviceId,good:data.good};
}
export function validateSpeech(data) {
  if(!data||typeof data.text!=='string'||!data.text.trim()||data.text.length>SPEECH.maxChars)throw new Error('text');
  if(typeof data.deviceId!=='string'||!/^[a-f0-9-]{36}$/i.test(data.deviceId))throw new Error('device');
  return {text:data.text.trim(),deviceId:data.deviceId};
}
export function budget(previous, now, ip, device, limits) {
  const day=Math.floor(now/86400000);const minute=Math.floor(now/60000);
  const data=previous?.day===day?structuredClone(previous):{day,total:0,ips:{},devices:{}};
  const row=data.ips[ip]||{count:0,minute,hits:0};if(row.minute!==minute){row.minute=minute;row.hits=0;}
  if(data.total>=limits.total||row.count>=limits.ip||(data.devices[device]||0)>=limits.device)return {allowed:false,retry:Math.ceil(((day+1)*86400000-now)/1000)};
  if(row.hits>=(limits.minute||4))return {allowed:false,retry:60};
  row.count++;row.hits++;data.ips[ip]=row;data.devices[device]=(data.devices[device]||0)+1;data.total++;return {allowed:true,data};
}
// Logs only upstream status and the provider's own error text (never the question, history or keys); visible via `wrangler tail`.
async function upstream(url,options){
  const host=new URL(url).hostname;
  try{
    const response=await fetch(url,options);
    if(!response.ok){let detail='';try{const e=(await response.clone().json())?.error;detail=`${e?.status||e?.code||e?.type||''} ${String(e?.message||'').slice(0,200)}`;}catch{}console.log(`upstream ${host} ${response.status} ${detail}`.trim());}
    return response;
  }catch(error){console.log(`upstream ${host} failed: ${error?.name||'Error'} ${String(error?.message||'').slice(0,200)}`);throw error;}
}
// Cloudflare Workers AI through the AI binding: no key, and Workers Free gives 10,000 neurons a day (a few hundred answers).
// The answer is wrapped as an API response, so the router treats it like any other route (429 when the day's allowance is used).
async function workersAi(env,options){
  const {model,stream,...input}=JSON.parse(options.body);
  try{
    options.signal?.throwIfAborted();
    const out=await Promise.race([env.AI.run(model,input),new Promise((_,reject)=>options.signal?.addEventListener('abort',()=>reject(options.signal.reason),{once:true}))]);
    return json(out?.choices?out:{model,choices:[{message:{content:String(out?.response??'')},finish_reason:'stop'}]});
  }catch(error){
    if(options.signal?.aborted)throw error;
    const message=String(error?.message||error).slice(0,200);console.log(`upstream workers-ai failed: ${message}`);
    return json({error:{message}},/neuron|allocation|limit|quota|4006|429/i.test(message)?429:503);
  }
}
async function hash(text){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
class TooLarge extends Error {}
async function readBounded(request,limit){const reader=request.body?.getReader();if(!reader)throw new Error();const parts=[];let size=0;while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new TooLarge();}parts.push(value);}const bytes=new Uint8Array(size);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;}return JSON.parse(new TextDecoder().decode(bytes));}
// Browsers may call the API only from NurimAI's own phone app: the web app on GitHub Pages and the Android app (Capacitor serves it from https://localhost).
const WEB_ORIGINS=['https://ux7umid7.github.io','https://localhost','capacitor://localhost'];
export function allowedOrigin(origin,env={}){const extra=String(env.WEB_ORIGINS||'').split(',').map(o=>o.trim()).filter(Boolean);return Boolean(origin)&&[...WEB_ORIGINS,...extra].includes(origin);}
function cors(origin){return {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Expose-Headers':'Retry-After','Access-Control-Max-Age':'86400','Vary':'Origin'};}
export default {async fetch(request,env,ctx){
  const origin=request.headers.get('Origin');
  if(origin&&!allowedOrigin(origin,env))return json({error:'Desktop API only'},403);
  if(request.method==='OPTIONS')return origin?new Response(null,{status:204,headers:cors(origin)}):json({error:'Not found'},404);
  const response=await handle(request,env,ctx);
  if(!origin)return response;
  const headers=new Headers(response.headers);for(const [k,v] of Object.entries(cors(origin)))headers.set(k,v);
  return new Response(response.body,{status:response.status,headers});
},
// Cron trigger (every minute): the groups' daily questions are asked and unanswered ones revealed on time.
async scheduled(event,env,ctx){
  if(!env.TELEGRAM_TOKEN||!env.BUDGET)return;
  const work=env.BUDGET.get(env.BUDGET.idFromName('global')).fetch(new Request('https://internal/tick',{method:'POST'})).catch(error=>console.log(`tick hand-off failed: ${error?.name||'Error'}`));
  if(ctx?.waitUntil)ctx.waitUntil(work);else await work;
}};
async function handle(request,env,ctx){
  const url=new URL(request.url);
  if(request.method==='GET'&&url.pathname==='/health'){const fallback=Boolean(env.AI&&env.WORKERS_AI_FREE==='true');return json({service:'NurimAI',ready:Boolean(env.RATE_SALT&&((env.GEMINI_API_KEY&&env.GEMINI_FREE_TIER==='true')||(env.GROQ_API_KEY&&env.GROQ_FREE_TIER==='true')||fallback)),telegram:Boolean(env.TELEGRAM_TOKEN),fallback});}
  if(url.pathname==='/telegram'||url.pathname==='/telegram/setup')return telegramRoute(request,env,ctx,url);
  if(request.method!=='POST'||!['/chat','/speak','/live','/feedback'].includes(url.pathname))return json({error:'Not found'},404);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'JSON required'},415);
  if(!env.RATE_SALT||!env.BUDGET)return json({error:'Service not configured'},503);
  if(url.pathname==='/live')return liveRoute(request,env);
  const speech=url.pathname==='/speak',feedback=url.pathname==='/feedback';
  let data;try{const body=await readBounded(request,feedback?1024:speech?16*1024:14*1024*1024);data=feedback?validateFeedback(body):speech?validateSpeech(body):validatePayload(body);}catch(error){return error instanceof TooLarge?json({error:'Request too large'},413):json({error:'Invalid request'},400);}
  const ip=request.headers.get('CF-Connecting-IP');if(!ip)return json({error:'Client unavailable'},403);
  const day=Math.floor(Date.now()/86400000);
  const identities={ip:await hash(`${env.RATE_SALT}:${day}:${ip}`),device:await hash(`${env.RATE_SALT}:${day}:${data.deviceId}`)};
  try{return await env.BUDGET.get(env.BUDGET.idFromName('global')).fetch(new Request(`https://internal${speech?'/speak':feedback?'/feedback':'/chat'}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data,identities})}));}catch{return json({error:'Service unavailable'},503);}
}
// Live conversation token: from the Telegram Mini App the signed user is the identity, from the apps their device id.
async function liveRoute(request,env){
  let data;try{data=validateLive(await readBounded(request,8*1024));}catch(error){return error instanceof TooLarge?json({error:'Request too large'},413):json({error:'Invalid request'},400);}
  const ip=request.headers.get('CF-Connecting-IP');if(!ip)return json({error:'Client unavailable'},403);
  let who=data.deviceId;if(data.initData){const user=await telegramUser(data.initData,env.TELEGRAM_TOKEN);if(!user)return json({error:'Telegram sign-in failed'},401);who=`tg:${user.id}`;}
  const day=Math.floor(Date.now()/86400000);
  const identities={ip:await hash(`${env.RATE_SALT}:${day}:${ip}`),device:await hash(`${env.RATE_SALT}:${day}:${who}`)};
  try{return await env.BUDGET.get(env.BUDGET.idFromName('global')).fetch(new Request('https://internal/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({identities,data:{tools:data.tools===true}})}));}catch{return json({error:'Service unavailable'},503);}
}
// Telegram bot: GET /telegram/setup points the bot (TELEGRAM_TOKEN secret) at this worker; POST /telegram receives its updates.
// The webhook answers Telegram at once; the Durable Object replies in the chat when the answer is ready.
async function telegramRoute(request,env,ctx,url){
  if(!env.TELEGRAM_TOKEN||!env.BUDGET||!env.RATE_SALT)return json({error:'Bot not configured'},503);
  const secret=await webhookSecret(env.TELEGRAM_TOKEN);
  if(url.pathname==='/telegram/setup')return request.method==='GET'?setupBot(env,url,secret):json({error:'Not found'},404);
  if(request.method!=='POST')return json({error:'Not found'},404);
  if(request.headers.get('X-Telegram-Bot-Api-Secret-Token')!==secret)return json({error:'Forbidden'},403);
  let update;try{update=await readBounded(request,256*1024);}catch{return json({ok:true});} // a malformed update is dropped, not retried
  const work=env.BUDGET.get(env.BUDGET.idFromName('global')).fetch(new Request('https://internal/telegram',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({update})})).catch(error=>console.log(`telegram hand-off failed: ${error?.name||'Error'}`));
  if(ctx?.waitUntil)ctx.waitUntil(work);else await work;
  return json({ok:true});
}
async function setupBot(env,url,secret){
  const bot=new TelegramBot(env.TELEGRAM_TOKEN,upstream);
  try{
    const me=await bot.call('getMe');const hook=`${url.origin}/telegram`;
    await bot.call('setWebhook',{url:hook,secret_token:secret,allowed_updates:['message','callback_query','my_chat_member'],max_connections:10});
    await bot.call('setMyCommands',{commands:[{command:'start',description:'Boshlash'},{command:'referat',description:'Referat (Word fayl)'},{command:'taqdimot',description:'Taqdimot (PowerPoint fayl)'},{command:'gaplash',description:'Jonli ovozli suhbat'},{command:'ovoz',description:'Ovozli javob sozlamasi'},{command:'xotira',description:'Siz haqingizda eslab qolganlarim'},{command:'yangiliklar',description:'Bugungi yangiliklar'},{command:'yangi',description:'Yangi suhbat'},{command:'yordam',description:'Nima qila olaman'}]});
    await bot.call('setMyCommands',{commands:GROUP_COMMANDS,scope:{type:'all_group_chats'}});await bot.call('setMyCommands',{commands:ADMIN_COMMANDS,scope:{type:'all_chat_administrators'}});
    await bot.call('setMyDescription',{description:TEXTS.description});await bot.call('setMyShortDescription',{short_description:TEXTS.short});
    return json({ok:true,bot:`@${me.username}`,webhook:hook});
  }catch(error){console.log(`telegram setup failed: ${error?.message||'Error'}`);return json({ok:false,error:'Telegram rejected the setup: check the TELEGRAM_TOKEN secret.'},502);}
}
export class AiGateway {
  constructor(state,env){this.state=state;this.env=env;this.router=new Router({fetcher:(url,options)=>this.metered(url,options),answers:{get:key=>this.answerGet(key),put:(key,value)=>this.answerPut(key,value)}});this.active=0;}
  async fetch(request){
    if(new URL(request.url).pathname==='/tick'){await this.dailyReport().catch(error=>console.log(`report failed: ${error?.name||'Error'}`));await this.sweepAnswers().catch(error=>console.log(`cache sweep failed: ${error?.name||'Error'}`));if(this.env.TELEGRAM_TOKEN)await this.groups().tick();return json({ok:true});}
    if(new URL(request.url).pathname==='/telegram'){
      const {update}=await request.json();const item=parseUpdate(update);
      if(item&&this.env.TELEGRAM_TOKEN&&await this.firstDelivery(item)){const work=this.telegram(item);this.state.waitUntil?.(work);} // the reply goes on after this returns
      return json({ok:true});
    }
    if(this.active>=4)return json({error:'Busy'},429,{'Retry-After':'20'});
    const {data,identities}=await request.json();
    if(new URL(request.url).pathname==='/speak')return this.speech(data,identities);
    if(new URL(request.url).pathname==='/feedback')return this.feedback(data,identities);
    if(new URL(request.url).pathname==='/live')return this.live(identities,data?.tools===true);
    const limits=limitsFor(this.env).budget;
    const result=await this.state.storage.transaction(async tx=>{const next=budget(await tx.get('budget'),Date.now(),identities.ip,identities.device,limits);if(next.allowed)await tx.put('budget',next.data);return next;});
    if(!result.allowed){await this.rejectedNote('budget');return json({error:'Free limit reached'},429,{'Retry-After':String(result.retry)});}
    const settings=this.settings(); // the apps get the same routes as the bot, Workers AI included
    this.active++;
    try{
      const reply=await this.router.ask(settings,data.history,data.question,AbortSignal.timeout(data.long?110000:85000),data.files,{...(data.long?{long:true,search:false}:{cache:data.cache}),...(data.memory?{memory:data.memory}:{})});
      await this.note('app',reply.trace);const trace=traceLine(reply.trace);console.log(`chat: ${trace}`); // treys: route, time, cache and guard steps, never the question (wrangler tail)
      return json({text:withSources(reply),incomplete:reply.incomplete,trace,...(data.memory?{facts:reply.facts}:{})}); // news answers carry their sources; new facts go back to the app
    }catch(error){await this.note('app',error?.trace,true).catch(()=>{});console.log(`chat failed: ${error instanceof UserError?error.message:error?.name||'Error'}; trace: ${traceLine(error?.trace||this.router.lastTrace)}; routes: ${this.router.diagnostics(settings).map(r=>`${r.provider}=${r.status}`).join(', ')}`);const rejected=error instanceof UserError&&error.code==='input';return json({error:rejected?'Input rejected':error instanceof UserError?'AI temporarily unavailable':'Service unavailable'},rejected?422:503);}finally{this.active--;}
  }
  // Gemini, then GPT-OSS and Qwen on Groq, then OpenRouter's free models (if its key is set), then Workers AI.
  settings(){return {keys:{Gemini:this.env.GEMINI_API_KEY||'',Groq:this.env.GROQ_API_KEY||'',OpenRouter:this.env.OPENROUTER_API_KEY||'',Cloudflare:this.env.AI?'binding':''},free:{Gemini:this.env.GEMINI_FREE_TIER==='true',Groq:this.env.GROQ_FREE_TIER==='true',Cloudflare:this.env.WORKERS_AI_FREE==='true'},autoFallback:true};}
  groups(bot=new TelegramBot(this.env.TELEGRAM_TOKEN,upstream)){return new GroupGame({store:this.state.storage,bot,ask:(prompt,id)=>this.groupAsk(prompt,id),username:this.env.BOT_USERNAME||'NurimAI_bot'});}
  // The group game's AI calls (questions and judging answers) have their own budget per group and in total.
  async groupAsk(prompt,groupId){
    const day=Math.floor(Date.now()/86400000),who=await hash(`${this.env.RATE_SALT}:${day}:group:${groupId}`);
    const limits=limitsFor(this.env)['tg-group'];
    const allowed=await this.state.storage.transaction(async tx=>{const next=budget(await tx.get('tg-group'),Date.now(),who,who,limits);if(next.allowed)await tx.put('tg-group',next.data);return next;});
    if(!allowed.allowed)throw Object.assign(new Error('group limit'),{code:'limit'});
    this.active++;try{const reply=await this.router.ask(this.settings(),[],prompt,AbortSignal.timeout(60000),[],{search:false,polish:false});await this.note('group',reply.trace);return reply.text;}finally{this.active--;}
  }
  // Telegram resends an update it thinks failed: each one is answered once (per chat, update ids only grow).
  // Every request to an AI service goes through here: Gemini requests are counted per Pacific day (Google's free limits reset
  // then), Groq's own remaining-requests header is kept, and the owner hears once a day when Gemini nears or reaches its limit.
  async metered(url,options){
    const response=url===URLS.Cloudflare?await workersAi(this.env,options):await upstream(url,options);
    try{await this.meter(url,options,response);}catch(error){console.log(`meter failed: ${error?.name||'Error'}`);}
    return response;
  }
  async meter(url,options,response,now=Date.now()){
    const host=new URL(url).hostname,store=this.state.storage;
    if(host==='api.groq.com'){
      const limit=Number(response.headers.get('x-ratelimit-limit-requests')),left=Number(response.headers.get('x-ratelimit-remaining-requests'));
      if(limit>0&&response.headers.get('x-ratelimit-remaining-requests')!==null&&Number.isFinite(left)){let model='';try{model=JSON.parse(options.body).model;}catch{}const q=await store.get('quota:groq')||{};q[model||'groq']={limit,left,at:now};await store.put('quota:groq',q);}
      return;
    }
    if(host!=='generativelanguage.googleapis.com')return;
    const use=geminiUse(url,options?.body),key=`gem:${ptDate(now)}`,day=await store.get(key)||{models:{},alerts:{}};
    const m=day.models[use]||={n:0,limited:0};m.n++;
    let quota=0;if(response.status===429){m.limited++;try{quota=dailyQuota((await response.clone().json())?.error);}catch{}}
    const learned=await store.get('lim:gemini')||{};if(quota&&learned[use]!==quota){learned[use]=quota;await store.put('lim:gemini',learned);}
    const limit=use===MODELS.Gemini?Number(this.env.GEMINI_DAILY_LIMIT)||learned[use]:learned[use];
    let alert='';
    if(quota&&!day.alerts[`${use}:full`]){day.alerts[`${use}:full`]=1;alert=`⛔ Gemini (${use}) kunlik bepul limiti tugadi: ${quota} so‘rov. Savollar endi Groq va boshqa xizmatlarga o‘tadi; limit Toshkent vaqti ${resetHour(now)}:00 da yangilanadi.`;}
    else if(limit&&m.n>=limit*0.9&&!day.alerts[`${use}:90`]){day.alerts[`${use}:90`]=1;alert=`⚠️ Gemini (${use}) kunlik limitining 90% ishlatildi: qoldi ${Math.max(0,limit-m.n)} / ${limit}.`;}
    await store.put(key,day);
    if(alert)await this.tellOwner(alert);
  }
  owner(userId){return Boolean(this.env.OWNER_TELEGRAM_ID)&&String(userId)===String(this.env.OWNER_TELEGRAM_ID).trim();}
  async tellOwner(html){if(!this.env.TELEGRAM_TOKEN||!this.env.OWNER_TELEGRAM_ID)return false;try{await new TelegramBot(this.env.TELEGRAM_TOKEN,upstream).send(String(this.env.OWNER_TELEGRAM_ID).trim(),html);return true;}catch(error){console.log(`owner message failed: ${error?.name||'Error'}`);return false;}}
  // Counts (server/report.mjs): one answer or a question left without one; a request turned away by NurimAI's own limit.
  async note(kind,trace,failed=false){const day=dayOf(Date.now()),key=`stats:${day}`;await this.state.storage.put(key,count(await this.state.storage.get(key)||emptyStats(day),kind,trace,failed));}
  async rejectedNote(kind){const day=dayOf(Date.now()),key=`stats:${day}`,s=await this.state.storage.get(key)||emptyStats(day);s.rejected[kind]=(s.rejected[kind]||0)+1;await this.state.storage.put(key,s);}
  async budgetsNow(day){const limits=limitsFor(this.env),out={};for(const key of Object.keys(BUDGETS))out[key]=usage(await this.state.storage.get(key),limits[key],day);return out;}
  // The report: the API keys first (Gemini's state now, until its next reset), then that UTC day's limits and counts.
  async report(title,day,budgets,now=Date.now()){
    const store=this.state.storage,stats=await store.get(`stats:${day}`);
    const keys=keysText({gemini:await store.get(`gem:${ptDate(now)}`),learned:await store.get('lim:gemini')||{},groq:await store.get('quota:groq')||{},stats,env:this.env,now,chatModel:MODELS.Gemini});
    return reportText({title,day,budgets,stats,env:this.env,keys});
  }
  // 23:55 UTC (04:55 in Tashkent): the day's limits are kept before they reset. 09:00 in Tashkent (04:00–05:59 UTC): the owner gets yesterday's report.
  async dailyReport(now=Date.now()){
    const store=this.state.storage,day=dayOf(now),minute=Math.floor((now%86400000)/60000);
    if(minute>=23*60+55&&!(await store.get(`report:snap:${day}`)))await store.put(`report:snap:${day}`,await this.budgetsNow(day));
    if(minute<4*60||minute>=6*60||!this.env.OWNER_TELEGRAM_ID||!this.env.TELEGRAM_TOKEN||await store.get(`report:sent:${day-1}`))return false;
    await store.put(`report:sent:${day-1}`,true);
    await this.tellOwner(await this.report('NurimAI — kunlik hisobot',day-1,await store.get(`report:snap:${day-1}`)||null,now));
    await store.delete([`stats:${day-15}`,`report:snap:${day-15}`,`report:sent:${day-15}`,`gem:${ptDate(now-16*86400000)}`,`fb:${day-2}`]);
    return true;
  }
  // 👍/👎 under an answer in the apps: only the count is kept (never the question or the answer), with its own small daily limit.
  async feedback(data,identities){
    const limits={total:5000,ip:200,device:100,minute:30};
    const result=await this.state.storage.transaction(async tx=>{const next=budget(await tx.get('feedback'),Date.now(),identities.ip,identities.device,limits);if(next.allowed)await tx.put('feedback',next.data);return next;});
    if(!result.allowed)return json({error:'Free limit reached'},429);
    await this.feedbackNote(data.good);return json({ok:true});
  }
  async feedbackNote(good){const day=dayOf(Date.now()),key=`stats:${day}`,s=await this.state.storage.get(key)||emptyStats(day);s.feedback||={good:0,bad:0};s.feedback[good?'good':'bad']++;await this.state.storage.put(key,s);}
  // A bot answer is rated once: the answers rated today are kept for the day (dropped with the day's other counts).
  async feedbackOnce(id){const key=`fb:${dayOf(Date.now())}`,seen=await this.state.storage.get(key)||{};if(seen[id]||Object.keys(seen).length>=5000)return false;seen[id]=1;await this.state.storage.put(key,seen);return true;}
  async answerGet(key){const hit=await this.state.storage.get(`ans:${key}`);if(!hit)return null;if(Date.now()-hit.at>ANSWER_TTL){await this.state.storage.delete(`ans:${key}`);return null;}return hit.value;}
  async answerPut(key,value){await this.state.storage.put(`ans:${key}`,{at:Date.now(),value});}
  // The cron tick drops expired answers, a thousand at a time.
  async sweepAnswers(){const now=Date.now(),old=[];for(const [key,hit] of await this.state.storage.list({prefix:'ans:',limit:1000}))if(now-(hit?.at||0)>ANSWER_TTL)old.push(key);for(let i=0;i<old.length;i+=128)await this.state.storage.delete(old.slice(i,i+128));return old.length;}
  async firstDelivery(item){return this.state.storage.transaction(async tx=>{const key=`tg:seen:${item.chatId}`;if((await tx.get(key)||0)>=item.updateId)return false;await tx.put(key,item.updateId);return true;});}
  // One Telegram message -> one answer in the chat. The bot has its own daily budget (per Telegram user and in total) and
  // remembers the last few turns of each chat for three days; nothing else about the user is stored.
  async telegram(item){
    if(item.kind==='command'&&item.command==='yangiliklar')item={...item,kind:'news'}; // answered by the AI with Google Search
    const bot=new TelegramBot(this.env.TELEGRAM_TOKEN,upstream),store=this.state.storage,chatKey=`tg:chat:${item.chatId}`,memKey=`tg:mem:${item.userId}`;
    try{
      // 👍/👎 under a bot answer: counted once per answer (server/report.mjs shows how satisfied people are).
      if(item.kind==='callback'&&/^fb:[01]$/.test(item.data)){const first=await this.feedbackOnce(`${item.chatId}:${item.messageId}`);if(first)await this.feedbackNote(item.data==='fb:1');await bot.call('answerCallbackQuery',{callback_query_id:item.id,text:first?'Rahmat! Bahoingiz qabul qilindi 🙏':'Bahoingiz allaqachon qabul qilingan.'}).catch(()=>{});return;}
      if(item.kind==='callback'){await bot.call('answerCallbackQuery',{callback_query_id:item.id}).catch(()=>{});if(item.data==='new'){await store.delete(chatKey);await bot.send(item.chatId,TEXTS.fresh);}return;}
      // Groups: the daily question game (server/group.mjs). A failure there is only logged, never posted to the group.
      if(!item.private){if(item.group)await this.groups(bot).update(item).catch(error=>console.log(`group failed: ${String(error?.message||error?.name||'Error').slice(0,160)}`));return;}
      // O'qituvchi roli (server/tasks.mjs): a student opens the group's task from its button and answers it here, privately.
      const tasks=this.groups(bot).tasks;
      if(item.kind==='command'&&item.command==='start'&&/^v_/.test(item.args)){await tasks.open(item,item.args);return;}
      if(item.kind==='text'){const pending=await tasks.pending(item.userId);if(pending){await tasks.submit(item,pending);return;}}
      // /referat Mavzu and /taqdimot Mavzu are the same as asking for one in words.
      if(item.kind==='command'&&(item.command==='referat'||item.command==='taqdimot')){if(!item.args){await bot.send(item.chatId,TEXTS.docUsage[item.command]);return;}item={...item,kind:'text',text:`${item.command} tayyorla: ${item.args}`};}
      if(item.kind==='command'){
        if(item.command==='start'){await store.delete(chatKey);await bot.call('sendPhoto',{chat_id:item.chatId,photo:`${SITE}bot/hello.jpg`,caption:TEXTS.hello,parse_mode:'HTML'}).catch(()=>bot.send(item.chatId,TEXTS.hello));}
        else if(item.command==='yangi'){await store.delete(chatKey);await bot.send(item.chatId,TEXTS.fresh);}
        else if(item.command==='ovoz'){const mode=voiceMode(item.args);if(mode)await store.put(`tg:pref:${item.chatId}`,{voice:mode});await bot.send(item.chatId,TEXTS.voice(mode||(await store.get(`tg:pref:${item.chatId}`))?.voice||'auto',Boolean(mode)));}
        else if(item.command==='id')await bot.send(item.chatId,`Sizning Telegram ID raqamingiz: <code>${item.userId}</code>`);
        else if(item.command==='hisobot')await bot.send(item.chatId,this.owner(item.userId)?await this.report('NurimAI — bugungi holat',dayOf(Date.now()),await this.budgetsNow(dayOf(Date.now()))):'Bu buyruq faqat bot egasi uchun.');
        else if(item.command==='gaplash')await bot.send(item.chatId,TEXTS.live,{reply_markup:LIVE_KEYBOARD});
        else if(item.command==='xotira')await bot.send(item.chatId,MEMORY_TEXTS.list((await store.get(memKey))?.facts||[]));
        else if(item.command==='unut'){await store.delete(memKey);await bot.send(item.chatId,MEMORY_TEXTS.forgot);}
        else await bot.send(item.chatId,TEXTS.help,{reply_markup:HELP_KEYBOARD});
        return;
      }
      if(['unsupported','too-big','too-long'].includes(item.kind)){await bot.send(item.chatId,item.kind==='too-big'?TEXTS.big:item.kind==='too-long'?TEXTS.long:TEXTS.unsupported);return;}
      const day=Math.floor(Date.now()/86400000),who=await hash(`${this.env.RATE_SALT}:${day}:tg:${item.userId}`);
      const limits=limitsFor(this.env).telegram;
      const allowed=await store.transaction(async tx=>{const next=budget(await tx.get('telegram'),Date.now(),who,who,limits);if(next.allowed)await tx.put('telegram',next.data);return next;});
      if(!allowed.allowed){await this.rejectedNote('telegram');await bot.send(item.chatId,allowed.retry===60?TEXTS.slow:TEXTS.limit);return;}
      if(this.active>=4){await bot.send(item.chatId,TEXTS.busy);return;}
      const want=item.kind==='text'?Docs.detect(item.text):null; // "Fotosintez haqida referat yozib ber" -> a Word file
      await bot.call('sendChatAction',{chat_id:item.chatId,action:want?'upload_document':'typing'}).catch(()=>{});
      const saved=await store.get(chatKey);const history=saved&&Date.now()-saved.updated<7*86400000?saved.history:[]; // the last 6 turns, for a week
      if(want){
        let reply;this.active++;try{reply=await this.router.ask(this.settings(),history,Docs.prompt(item.text,want),AbortSignal.timeout(110000),[],{search:false,long:true});}finally{this.active--;}
        await this.note('telegram',reply.trace);
        const plan=Docs.parse(want.kind,reply.text);if(!plan){console.log(`telegram doc failed: unreadable plan (${reply.provider})`);await bot.send(item.chatId,TEXTS.docFailed);return;}
        await bot.sendDocument(item.chatId,Docs.fileName(plan),Docs.build(plan),Docs.MIME[plan.kind],toTelegramHtml(Docs.summary(plan)),{reply_markup:KEYBOARD});
        await store.put(chatKey,{updated:Date.now(),history:[...history,{role:'user',text:item.text.slice(0,1000)},{role:'assistant',text:Docs.summary(plan).slice(0,2000)}].slice(-12)});
        return;
      }
      const {question,remember}=questionFor(item);
      const files=[];if(item.fileId){const file=await bot.download(item.fileId);files.push({kind:item.kind==='voice'?'audio':item.kind==='pdf'?'pdf':'image',name:item.kind==='voice'?'Ovozli xabar':item.kind==='sticker'?'stiker':item.name||'rasm.jpg',mime:file.mime&&file.mime.split('/')[0]===item.mime.split('/')[0]?file.mime:item.mime,data:file.data});}
      // Long-term memory (src/shared/memory.js): what the user told about themself goes with the question; news needs none.
      const facts=(await store.get(memKey))?.facts||[];
      let reply;this.active++;try{reply=await this.router.ask(this.settings(),history,question,AbortSignal.timeout(85000),files,{search:item.kind==='news'?'Bugungi yangiliklar':item.kind==='text'?undefined:false,cache:item.kind==='text',...(item.kind==='news'?{}:{memory:facts})});}finally{this.active--;}
      await this.note('telegram',reply.trace);console.log(`telegram: ${traceLine(reply.trace)}`);
      if(reply.facts?.length)await store.put(memKey,{facts:mergeFacts(facts,reply.facts)});
      const {heard,text}=item.kind==='voice'?splitHeard(reply.text):{heard:'',text:reply.text};
      await store.put(chatKey,{updated:Date.now(),history:[...history,{role:'user',text:(heard?`🎤 ${heard}`:remember).slice(0,1000)},{role:'assistant',text:text.slice(0,2000)}].slice(-12)});
      const parts=splitAnswer(text);
      for(const [i,part] of parts.entries()){const last=i===parts.length-1;await bot.send(item.chatId,(i===0&&heard?`<i>🎤 ${escape(heard)}</i>\n\n`:'')+toTelegramHtml(part)+(last?sourcesHtml(reply):''),last?{reply_markup:keyboardFor(reply)}:{});}
      const mode=(await store.get(`tg:pref:${item.chatId}`))?.voice||'auto';
      if(mode==='always'||(mode==='auto'&&item.kind==='voice'))await this.voiceReply(bot,item,text); // the answer read aloud, after the text
    }catch(error){
      if(error?.trace)await this.note('telegram',error.trace,true).catch(()=>{});console.log(`telegram failed: ${error?.code==='big'?'file too big':error instanceof UserError?error.message:error?.name||'Error'}`);
      await bot.send(item.chatId,error?.code==='big'?TEXTS.big:error instanceof UserError&&error.code==='input'?TEXTS.rejected:TEXTS.failed).catch(()=>{});
    }
  }
  // The bot's spoken answer: Gemini TTS -> MP3 voice note. Its own daily budget; if anything fails the text answer is enough.
  async voiceReply(bot,item,answer){
    const words=speechText(answer);if(!words||!this.env.GEMINI_API_KEY||this.env.GEMINI_FREE_TIER!=='true')return;
    const day=Math.floor(Date.now()/86400000),who=await hash(`${this.env.RATE_SALT}:${day}:tg-voice:${item.userId}`);
    const limits=limitsFor(this.env)['tg-voice'];
    const allowed=await this.state.storage.transaction(async tx=>{const next=budget(await tx.get('tg-voice'),Date.now(),who,who,limits);if(next.allowed)await tx.put('tg-voice',next.data);return next;});
    if(!allowed.allowed)return;
    await bot.call('sendChatAction',{chat_id:item.chatId,action:'record_voice'}).catch(()=>{});
    try{const audio=await speak({key:this.env.GEMINI_API_KEY,text:words,signal:AbortSignal.timeout(60000),fetcher:(u,o)=>this.metered(u,o)});await bot.sendVoice(item.chatId,wavToMp3(audio.data));}
    catch(error){console.log(`telegram voice failed: ${String(error?.message||error?.name||'Error').slice(0,120)}`);}
  }
  // Live calls (up to 15 minutes each) have their own daily budget: a few per person, a cap for everyone.
  async live(identities,tools=false){ // tools: the page runs the map tools, so the session may call them
    if(!this.env.GEMINI_API_KEY||this.env.GEMINI_FREE_TIER!=='true')return json({error:'Live not configured'},503);
    const limits=limitsFor(this.env).live;
    const result=await this.state.storage.transaction(async tx=>{const next=budget(await tx.get('live'),Date.now(),identities.ip,identities.device,limits);if(next.allowed)await tx.put('live',next.data);return next;});
    if(!result.allowed)return json({error:'Free limit reached'},429,{'Retry-After':String(result.retry)});
    try{return json(await createLiveToken({key:this.env.GEMINI_API_KEY,fetcher:(u,o)=>this.metered(u,o),signal:AbortSignal.timeout(15000),tools}));}
    catch(error){console.log(`live token failed: ${error?.status||error?.name||'Error'}`);return json({error:error?.status===429?'Free limit reached':'Live unavailable'},error?.status===429?429:503);}
  }
  // Voice answers have their own daily budget, so listening never eats the chat limit.
  async speech(data,identities){
    if(!this.env.GEMINI_API_KEY||this.env.GEMINI_FREE_TIER!=='true')return json({error:'Speech not configured'},503);
    const limits=limitsFor(this.env).speech;
    const result=await this.state.storage.transaction(async tx=>{const next=budget(await tx.get('speech'),Date.now(),identities.ip,identities.device,limits);if(next.allowed)await tx.put('speech',next.data);return next;});
    if(!result.allowed)return json({error:'Free limit reached'},429,{'Retry-After':String(result.retry)});
    this.active++;
    try{const audio=await speak({key:this.env.GEMINI_API_KEY,text:data.text,signal:AbortSignal.timeout(60000),fetcher:(u,o)=>this.metered(u,o)});return json({mime:audio.mime,audio:audio.data});}
    catch(error){console.log(`speech failed: ${error instanceof UserError?error.message:error?.name||'Error'}`);return json({error:error?.code==='limit'?'Free limit reached':'Speech unavailable'},error?.code==='limit'?429:503);}finally{this.active--;}
  }
}
