const {app,BrowserWindow,ipcMain,screen,Menu,Tray,nativeImage,globalShortcut,safeStorage,dialog,clipboard,ClipboardItem,shell,desktopCapturer,systemPreferences,Notification,powerMonitor} = require('electron');
const fs = require('node:fs');const path = require('node:path');const {pathToFileURL} = require('node:url');
const {Router,UserError,PAID,speak,withSources,memoryAnswers,traceLine} = require('./router.cjs');const {Store,KEYS} = require('./store.cjs');const {claude} = require('./claude.cjs');const {Folders,work,named} = require('./folders.cjs');const {askGateway,speakGateway,sendFeedback} = require('./gateway.cjs');
const {UpdateController} = require('./updater.cjs');const release = require('./release-config.json');
const {prepare,checkFits,forRequest,forView,LIMITS,PICKER_EXTENSIONS} = require('./attachments.cjs');const whatsNew = require('./whats-new.json');
const {Chats} = require('./chats.cjs');const {grabSelection} = require('./selection.cjs');const practiceModule = require('./practice.cjs');const {Practice} = practiceModule;
const Docs = require('./shared/office-write.js'); // referats (.docx) and presentations (.pptx) made from the AI's plan
const {Memory} = require('./memory-store.cjs');let memory; // what the user told about themself, kept for later questions
const Prompt = require('./shared/prompt.js'); // the voice question and the language notes, shared with the phone app and the bot
const World = require('./shared/world.js'); // joy va yo‘l asboblari: roads, nearby places, the weather, the time and the rates
const qa = process.argv.includes('--qa');const root = path.join(__dirname,'..');
app.setName('NurimAI');
// Windows groups taskbar buttons (and finds their icon) by this id. A copy run from source (UI tests, development) is electron.exe
// with Electron's atom: with the same id it once left a Start-menu shortcut that gave the installed app the atom too.
const APP_ID=app.isPackaged?'com.nurimai.desktop':'com.nurimai.desktop.dev';app.setAppUserModelId(APP_ID);
// The installed app's own icon on its taskbar buttons, whatever other shortcut shares its id.
const taskbarIcon=window=>{if(process.platform==='win32'&&app.isPackaged)window.setAppDetails({appId:APP_ID,appIconPath:process.execPath,appIconIndex:0,relaunchCommand:`"${process.execPath}"`,relaunchDisplayName:'NurimAI'});};
if(qa) {const profile = process.env.NURIMAI_QA_PROFILE;if(!profile || !path.isAbsolute(profile)) throw new Error('An isolated QA profile is required');app.setPath('userData',profile);}
let chat,pet,live,tray,store,updates,controller;let history=[],visible=[],exiting=false;let interval,startTimer;
let files=[],fileSeq=0,previousVersion='';const sentIds=new Set(); // attachments already shown on a sent message
let chats,chatId=Chats.newId(),explainKey=false,explaining=false; // chatId: the conversation on screen, as saved in history
let practice,generating=null,remindTimer; // Ustoz rejimi: testlar, kartochkalar, eslatmalar
const router = new Router({extra:{Claude:claude()},answers:memoryAnswers()}); // kesh: the same first chat question is answered once
const {Library} = require('./rag.cjs');const ragIndex=()=>path.join(app.getPath('userData'),'rag-index.json');
// Ish topish (jobs.cjs): nearby places without a website or Telegram, suggested beside the pet a few times a day.
const {JobFinder} = require('./jobs.cjs');const Jobs = require('./shared/jobs.js');let jobs,tipWin,jobsTimer;
// QA runs never go online: a fixed spot and three places (one has a website, so two are suggested).
const qaJobsFetch=async(url,init)=>{
  if(url.includes('geojs'))return Response.json({latitude:'41.3',longitude:'69.2',city:'Tashkent'});
  if(url.includes('/reverse'))return Response.json({address:{suburb:'Sinov mahallasi',city:'Toshkent'}});
  if(url.includes('nominatim'))return Response.json([{display_name:'Sinov ko‘chasi, Toshkent, O‘zbekiston',lat:'41.3',lon:'69.2'}]);
  const box=/bbox:(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(decodeURIComponent(String(init?.body||'')))||[0,41.2995,69.1995,41.3005,69.2005].map(String),lat=(Number(box[1])+Number(box[3]))/2,lon=(Number(box[2])+Number(box[4]))/2,id=Math.round(Math.abs(lat*lon*1000))%100000*10;
  return Response.json({elements:[{type:'node',id:id+1,lat:lat+0.0005,lon,tags:{name:'Sinov sartaroshxonasi',shop:'hairdresser',phone:'+998 00 000 00 00'}},{type:'node',id:id+2,lat:lat+0.001,lon:lon+0.001,tags:{name:'Sinov kafe',amenity:'cafe'}},{type:'node',id:id+3,lat:lat+0.002,lon,tags:{name:'Saytli do‘kon',shop:'clothes',website:'https://example.uz'}}]});
};
// The map tools in QA: a road of 6,3 km, three places around and a found "Chorsu bozori" (the rest as for Ish topish).
const qaWorldFetch=async(url,init)=>{
  if(url.includes('/route/v1/'))return Response.json({code:'Ok',routes:[{distance:6300,duration:540}]});
  if(url.includes('/table/v1/'))return Response.json({code:'Ok',distances:[[0,80,150,260]],durations:[[0,60,110,190]]});
  if(url.includes('nominatim')&&url.includes('/search'))return Response.json([{lat:'41.3265',lon:'69.2357',name:'Chorsu bozori',importance:0.6,category:'amenity',type:'marketplace',address:{road:'Sinov ko‘chasi',city:'Toshkent'},extratags:{opening_hours:'Mo-Su 06:00-19:00'}}]);
  return qaJobsFetch(url,init);
};
// Ota-ona nazorati (parent-lock.cjs): with a PIN set, Settings, API keys and the AI's folders change only after the PIN.
const {ParentLock} = require('./parent-lock.cjs');let parent;const parentLock=()=>parent||(parent=new ParentLock({file:path.join(app.getPath('userData'),'parent-lock.json')}));
let lastTrace=''; // treys: how the last answer was made (Settings shows it)
const asset = name=>path.join(root,'assets',name);
const PET={width:144,height:180};
// The 3D mascot loops idle / think / sleep and plays happy / wave / sad / catch once; the pet window only reacts to these moods.
function mood(state){if(pet&&!pet.isDestroyed())pet.webContents.send('mood',state);}
// After a few quiet minutes Nur falls asleep; any use of NurimAI (or hovering over Nur) wakes it with a wave.
const SLEEP_AFTER=3*60*1000;let lastActive=Date.now(),sleeping=false,sleepTimer;
function activity(){lastActive=Date.now();if(sleeping){sleeping=false;mood('wave');}}
function drowse(){if(!sleeping&&!controller&&!chat?.isFocused()&&Date.now()-lastActive>SLEEP_AFTER){sleeping=true;mood('sleep');}}
const explainLabel=()=>process.platform==='darwin'?'⌘ + ⌥ + E':'Ctrl + Alt + E';
// onboard: the first-run choice (free or own key) is still to be made; QA shows it only when a test asks (NURIMAI_QA_ONBOARD).
function summary(){return {version:app.getVersion(),platform:process.platform,settings:store.public(),onboard:!store.value.onboarded&&(!qa||process.env.NURIMAI_QA_ONBOARD==='1'),routes:router.diagnostics(store.value),last:router.last,trace:lastTrace,parent:parentLock().status(),update:updates.state,gatewayConfigured:Boolean(release.gateway),history:visible,busy:Boolean(controller),files:forView(files),sentIds:[...sentIds],whatsNew:previousVersion&&previousVersion!==app.getVersion()?whatsNew[app.getVersion()]||[]:[],explainKey:explainKey?explainLabel():'',historyAvailable:chats.available,historyWarning:chats.warning};}
function clamp(point,width,height){const area=screen.getDisplayNearestPoint(point).workArea;return {x:Math.max(area.x,Math.min(Math.round(point.x),area.x+area.width-width)),y:Math.max(area.y,Math.min(Math.round(point.y),area.y+area.height-height))};}
function showChat(){if(!chat || chat.isDestroyed())return;activity();if(!chat.isVisible()){const p=pet.getBounds(),[w,h]=chat.getSize();const next=clamp({x:p.x-w-10,y:p.y+p.height-h},w,h);chat.setPosition(next.x,next.y);}chat.show();chat.focus();} // opens beside Nur, whatever size the window has
function toggle(){activity();if(chat.isVisible())chat.hide();else showChat();}
// Attachments: only files the user hands over (picker, drop, paste, screen capture) are read.
async function imageTool(bytes,mime){
  const image=nativeImage.createFromBuffer(bytes);if(image.isEmpty())return {mime,data:bytes}; // WebP/HEIC go to Gemini as they are
  const {width,height}=image.getSize();const fit=size=>width>=height?{width:Math.min(width,size),quality:'best'}:{height:Math.min(height,size),quality:'best'};
  const scaled=Math.max(width,height)>2000?image.resize(fit(2000)):image;const keepPng=mime==='image/png'&&scaled===image&&bytes.length<=1.5*1024*1024;
  return {mime:keepPng?'image/png':'image/jpeg',data:keepPng?bytes:scaled.toJPEG(90),thumb:image.resize(fit(96)).toDataURL()};
}
async function attach(items){
  const errors=[];
  let added=0;activity();
  for(const item of items){try{const file=await prepare({name:item.name,bytes:await item.read(),imageTool});checkFits(files,file);file.id=String(++fileSeq);files.push(file);added++;}catch(e){errors.push(e instanceof UserError?e.message:`${item.name}: faylni qo‘shib bo‘lmadi.`);}}
  if(added)mood('catch');else if(errors.length)mood('sad'); // Nur catches what it is given
  return {files:forView(files),errors};
}
async function captureScreen(){
  const denied='Ekranni suratga olishga ruxsat yo‘q. System Settings → Privacy & Security → Screen Recording’da NurimAI’ni yoqing va dasturni qayta oching.';
  if(process.platform==='darwin'&&systemPreferences.getMediaAccessStatus('screen')==='denied')throw new UserError(denied);
  const display=screen.getDisplayMatching(chat.getBounds());const bounds=chat.getBounds();const petShown=pet.isVisible();
  chat.hide();if(petShown)pet.hide();await new Promise(resolve=>setTimeout(resolve,350)); // keep NurimAI itself out of the picture
  try{
    const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.round(display.size.width*display.scaleFactor),height:Math.round(display.size.height*display.scaleFactor)}});
    if(process.platform==='darwin'&&systemPreferences.getMediaAccessStatus('screen')!=='granted')throw new UserError(denied);
    // display_id can be empty on Windows; sources then follow the order of screen.getAllDisplays().
    const source=sources.find(item=>item.display_id===String(display.id))||sources[screen.getAllDisplays().findIndex(item=>item.id===display.id)]||sources[0];
    if(!source||source.thumbnail.isEmpty())throw new UserError('Ekranni suratga olib bo‘lmadi.');
    return source.thumbnail.toPNG();
  }finally{if(petShown)pet.showInactive();chat.setBounds(bounds);chat.show();chat.focus();}
}
// Voice questions in the chat window, and the live conversation page in its own window (and only that page).
const LIVE_URL='https://ux7umid7.github.io/NurimAI/app/live.html?from=desktop';
const onLivePage=contents=>contents===live?.webContents&&contents.getURL().startsWith(LIVE_URL.split('?')[0]);
const micAllowed=(contents,permission,types)=>permission==='media'&&(contents===chat?.webContents||onLivePage(contents))&&types.length>0&&types.every(t=>t==='audio');
// Ish topish's "📍 Joylashuvimni aniqlash": location for the chat window only, after the learner allowed it (jobs.json keeps the yes).
const geoAllowed=(contents,permission)=>permission==='geolocation'&&((contents===chat?.webContents&&Boolean(jobs?.state.settings.geo||store?.value.location))||(onLivePage(contents)&&Boolean(store?.value.location)));
// The live page asks for the spot when the learner asks for a road or a place: NurimAI's own yes first (Settings keeps it).
const askGeo=(contents,permission)=>permission==='geolocation'&&onLivePage(contents)&&!store?.value.location;
// The live conversation (Gemini Live) runs on the phone app's page, which the server allows; the window stays on that page.
function openLive(){
  if(live&&!live.isDestroyed()){live.show();live.focus();return;}
  live=new BrowserWindow({title:'NurimAI — jonli suhbat',width:430,height:760,minWidth:340,minHeight:560,autoHideMenuBar:true,backgroundColor:'#121317',icon:asset('Nuri.ico'),webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
  live.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  live.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(LIVE_URL.split('?')[0]))event.preventDefault();});
  taskbarIcon(live);live.on('closed',()=>{live=null;});live.loadURL(LIVE_URL);
}
function lockWindow(window,file){
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',event=>event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((contents,permission,callback,details)=>{
    if(askGeo(contents,permission))return askLocation(live).then(callback,()=>callback(false));
    callback(micAllowed(contents,permission,details?.mediaTypes||[])||geoAllowed(contents,permission));
  });
  window.webContents.session.setPermissionCheckHandler((contents,permission,_origin,details)=>micAllowed(contents,permission,details?.mediaType?[details.mediaType]:[])||geoAllowed(contents,permission));window.loadFile(path.join(__dirname,file));
}
function createWindows(){
  const webPreferences={preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true};
  chat=new BrowserWindow({title:'NurimAI',width:1000,height:700,minWidth:380,minHeight:520,show:false,frame:false,transparent:true,hasShadow:true,alwaysOnTop:store.value.topmost,icon:asset('Nuri.ico'),webPreferences});
  pet=new BrowserWindow({title:'NurimAI — kichik yordamchi',icon:asset('Nuri.ico'),width:PET.width,height:PET.height,show:false,frame:false,transparent:true,resizable:false,skipTaskbar:true,alwaysOnTop:store.value.topmost,webPreferences});
  lockWindow(chat,'index.html');lockWindow(pet,'pet.html');taskbarIcon(chat);
  const area=screen.getPrimaryDisplay().workArea;const position=clamp(store.value.petPosition||{x:area.x+area.width-PET.width-20,y:area.y+area.height-PET.height-20},PET.width,PET.height);pet.setPosition(position.x,position.y);
  pet.once('ready-to-show',()=>{pet.show();setTimeout(()=>mood('wave'),1200);}); // Nur waves hello
  chat.once('ready-to-show',()=>{if(!process.argv.includes('--compact'))showChat();});chat.on('focus',activity);
  chat.on('close',e=>{if(!exiting){e.preventDefault();chat.hide();}});
  pet.on('close',e=>{if(!exiting)e.preventDefault();});
  pet.on('moved',()=>{const [x,y]=pet.getPosition();store.value.petPosition={x,y};});
  pet.webContents.on('context-menu',()=>Menu.buildFromTemplate([{label:'Suhbatni ochish',click:showChat},{label:'Chiqish',click:()=>app.quit()}]).popup({window:pet}));
  // macOS cannot read .ico; the menu bar uses a monochrome template image (with its @2x sibling).
  tray=new Tray(process.platform==='darwin'?nativeImage.createFromPath(asset('trayTemplate.png')):nativeImage.createFromPath(asset('Nuri.ico')).resize({width:20,height:20}));tray.setToolTip('NurimAI');
  tray.setContextMenu(Menu.buildFromTemplate([{label:'Suhbatni ochish',click:showChat},{label:'Yangilanishni tekshirish',click:()=>{showChat();updates.check(true);}},{label:'Chiqish',click:()=>app.quit()}]));tray.on('click',toggle);
  globalShortcut.register('CommandOrControl+Alt+Space',toggle);
  explainKey=globalShortcut.register('CommandOrControl+Alt+E',()=>{explainSelection().catch(()=>{});});
}
// Select text in any app and press the shortcut: NurimAI copies the selection, restores the clipboard and asks Nur to explain it.
const EXPLAIN='Belgilangan matnni oddiy tilda tushuntirib ber.';
async function explainSelection(qaText){
  if(explaining)return;explaining=true;activity();
  try{
    const mac=process.platform==='darwin';const trusted=qa||!mac||systemPreferences.isTrustedAccessibilityClient(false);
    let text=qa?String(qaText||'').trim():trusted?await grabSelection({clipboard,ClipboardItem,platform:process.platform}):'';let question=EXPLAIN;const notes=[];
    if(!text&&!trusted){systemPreferences.isTrustedAccessibilityClient(true); // macOS asks the user once
      text=(await clipboard.readText()).trim();question='';notes.push(`Belgilangan matnni avtomatik olish uchun System Settings → Privacy & Security → Accessibility’da NurimAI’ni yoqing.${text?' Hozircha nusxa olingan matn qo‘shildi — savolni o‘zingiz yuboring.':''}`);}
    showChat();
    if(!text){mood('sad');chat.webContents.send('explain',{files:forView(files),errors:notes.length?notes:[`Belgilangan matn topilmadi. Istalgan dasturda matnni belgilang va ${explainLabel()} ni bosing.`]});return;}
    if(controller){question='';notes.push('Avvalgi javob tugagach, savolni yuboring.');}
    const result=await attach([{name:'Belgilangan matn.txt',read:async()=>Buffer.from(text,'utf8')}]);
    chat.webContents.send('explain',{...result,errors:[...result.errors,...notes],question:result.errors.length?'':question});
  }finally{explaining=false;}
}
const {VOICE_QUESTION,HEARD}=Prompt; // "Savolingiz: …" first, then the answer in the language spoken (Uzbek, Russian or English)
// Memory (src/memory-store.cjs): remembered facts go with each chat question (not with referat/presentation plans); new ones
// the AI noted come back as reply.facts, are kept, and are shown under the answer as `remembered`.
async function ask(question,extraFiles=[],signal,voice=false,long=false,cache=false){
  const sent=[...forRequest(files),...extraFiles],facts=long?undefined:memory.forQuestion();
  if(qa){if(question.endsWith('/qa-xato'))throw new UserError('Sinov xatosi.');const reply=question.includes('/qa-xotira')?{text:'Tanishganimdan xursandman!',incomplete:false,facts:['Ismi Sinov','8-sinfda o‘qiydi']}:{text:`${voice?'Savolingiz: Kasr nima?\n':''}Bu avtomatik UI sinovi uchun tayyor javob. Jonli AI emas.${sent.length-extraFiles.length?` Biriktirilgan fayllar: ${sent.length-extraFiles.length}.`:''}`,incomplete:false,facts:[]};return remembered(facts?reply:{...reply,facts:[]});}
  return remembered(await askAI({history,question,signal,sent,options:{...(long?{long,search:false}:{}),...(cache?{cache}:{}),...(facts?{memory:facts}:{})},voice,long,cache,facts}));
}
// The user's own keys answer first: paid ones (Claude, ChatGPT) always, free ones (Gemini, Groq, OpenRouter) when
// "O‘z bepul kalitlarim" is on. When they cannot (a limit, a wrong key, no internet to that service), the free NurimAI
// server answers, so a question is never lost for a key. A question the AI rejected is not sent again.
async function askAI({history,question,signal,sent,options={},voice=false,long=false,cache=false,facts}){
  const personal=settings=>router.ask(settings,history,question,signal,sent,options).then(r=>{lastTrace=traceLine(r.trace);return {...r,text:withSources(r)};});
  const own=store.value.usePersonalKeys?store.value:PAID.some(p=>store.value.keys[p])?{...store.value,keys:Object.fromEntries(PAID.map(p=>[p,store.value.keys[p]])),free:{}}:null;
  if(own){try{return await personal(own);}catch(e){signal.throwIfAborted();if(e?.code==='input'||!release.gateway)throw e;}}
  const reply=await askGateway({url:release.gateway,deviceId:store.value.deviceId,history,question,files:sent,signal,voice,long,cache,memory:facts});
  lastTrace=reply.trace?`NurimAI serveri: ${reply.trace}`:'NurimAI serveri';return reply;
}
function remembered(reply){const fresh=(reply.facts||[]).filter(Boolean);if(fresh.length)memory.add(fresh);return {...reply,remembered:fresh};}
// Made files are saved in Documents\NurimAI (in QA mode: inside the test profile); only paths in there may be opened.
const docsDir=()=>qa?path.join(app.getPath('userData'),'documents'):path.join(app.getPath('documents'),'NurimAI');
function ownDoc(file){const dir=path.resolve(docsDir())+path.sep,full=path.resolve(String(file||''));if(!full.startsWith(dir)||!/\.(docx|pptx)$/i.test(full)||!fs.existsSync(full))throw new UserError('Fayl topilmadi: u o‘chirilgan yoki ko‘chirilgan bo‘lishi mumkin.');return full;}
async function saveDoc(plan){
  const dir=docsDir();await fs.promises.mkdir(dir,{recursive:true});const name=Docs.fileName(plan),ext=path.extname(name),base=name.slice(0,-ext.length);
  let file=path.join(dir,name);for(let i=2;fs.existsSync(file);i++)file=path.join(dir,`${base} (${i})${ext}`);
  await fs.promises.writeFile(file,Docs.build(plan));return {name:path.basename(file),path:file,kind:plan.kind};
}
const QA_PLAN={docx:'{"mavzu":"Sinov referati","bolimlar":[{"sarlavha":"Kirish","matn":["Sinov matni."]},{"sarlavha":"Xulosa","matn":["Yakun."]}],"adabiyotlar":["Darslik"]}',pptx:'{"mavzu":"Sinov taqdimoti","izoh":"QA","slaydlar":[{"sarlavha":"Birinchi","bandlar":["Bir","Ikki"]},{"sarlavha":"Xulosa","bandlar":["Yakun"]}]}'};
// "Fotosintez haqida referat yozib ber" / "Taqdimot tayyorla: Kosmos": the AI writes a JSON plan, NurimAI makes the Word/PowerPoint file.
async function makeDoc(question,want,signal){
  const reply=qa?{text:QA_PLAN[want.kind]}:await ask(Docs.prompt(question,want,files.length>0),[],signal,false,true);
  const plan=Docs.parse(want.kind,reply.text);if(!plan)throw new UserError('Faylni tayyorlay olmadim. Qayta urinib ko‘ring yoki mavzuni boshqacha yozing.');
  return {...reply,text:Docs.summary(plan),doc:await saveDoc(plan)};
}
// display: what the chat shows; voice: the reply's first line is the transcript; teacher style adds a hidden instruction for the AI only.
// Kompyuter fayllari (folders.cjs): with 📁 on, the AI works in the chosen folders step by step. Each change waits for the
// user's yes in a system dialog; deleted and overwritten files go to the Recycle Bin. QA runs a scripted AI in a test folder.
const FILE_QA=['<nurim-tool>{"tool":"list","path":"qa-papka"}</nurim-tool>','<nurim-tool>{"tool":"write","path":"qa-papka/salom.txt","content":"Salom, NurimAI!"}</nurim-tool>','Tayyor: qa-papka ichidagi fayllarni ko‘rdim va salom.txt faylini yaratishni so‘radim.'];
async function fileWork(question,signal){
  const facts=memory.forQuestion();let qaStep=0;
  const confirm=async({title,detail})=>{if(qa)return !question.includes('/qa-rad');if(!chat.isVisible())chat.show();const {response}=await dialog.showMessageBox(chat,{type:'question',buttons:['Ruxsat berish','Rad etish'],defaultId:1,cancelId:1,noLink:true,title:'NurimAI ruxsat so‘rayapti',message:title,detail:detail.slice(0,1500)});return response===0;};
  const folders=new Folders({paths:store.value.folders,imageTool,confirm,trash:full=>qa?fs.promises.rm(full,{recursive:true,force:true}):shell.trashItem(full)});
  const onStep=text=>chat.webContents.send('files-step',text);
  const once=({question:q,history:h,files:f,first})=>askAI({history:h,question:q,signal,sent:f,options:first&&facts?{memory:facts}:{},facts:first?facts:undefined});
  // A task takes several steps; when the server's per-minute limit is hit, the step waits for it once instead of failing.
  const askStep=async step=>{
    if(qa)return {text:FILE_QA[qaStep++]||'Tayyor.',incomplete:false,facts:[]};
    try{return await once(step);}catch(e){if(e?.code!=='limit'||!(e.retry>0&&e.retry<=65))throw e;onStep(`⏳ Daqiqalik limit: ${e.retry} soniya kutyapman`);await require('node:timers/promises').setTimeout(e.retry*1000,undefined,{signal});return once(step);}
  };
  // RAG (rag.cjs): passages from the user's own documents in these folders go with the first step, and the answer names them.
  const found=qa?null:await new Library({roots:named(store.value.folders),indexFile:ragIndex()}).find(question).catch(()=>null);
  if(found)onStep(`📄 Hujjatlardan ${found.sources.length} ta mos joy topildi`);
  const reply=await work({folders,question,history,files:[...forRequest(files),...(found?[found.file]:[])],signal,askStep,onStep});
  return remembered(found?{...reply,text:`${reply.text}

📄 Hujjatlar: ${found.sources.join(' · ')}`}:reply);
}
// Joy va yo‘l (shared/world.js): "Chorsu bozoriga qancha vaqtda boraman?", "eng yaqin dorixona qayerda?" — the AI asks for a
// tool, NurimAI runs it here on OpenStreetMap's roads and places and gives the AI the result. The learner's spot: Windows
// location in the chat window after NurimAI's own yes (Settings keeps it); without a fix, the rough city of the internet
// address. The AI gets a short address, never the coordinates. Voice questions get the tools too (the question is heard first).
let world,asking=null,qaTool=''; // qaTool: the last tool result in a QA run, for the UI tests
const worldTools=()=>world||(world=new World.Tools({agent:`NurimAI/${app.getVersion()} (desktop; https://ux7umid7.github.io/NurimAI/)`,locate:locateMe,...(qa?{fetcher:qaWorldFetch,gap:0}:{})}));
function askLocation(parent=chat){
  return asking||(asking=(async()=>{
    try{
      const window=parent&&!parent.isDestroyed()?parent:chat;if(window===chat&&!chat.isVisible())chat.show();
      const answer=qa?0:(await dialog.showMessageBox(window,{type:'question',buttons:['Ruxsat beraman','Yo‘q'],defaultId:0,cancelId:1,noLink:true,title:'Joylashuv',message:'NurimAI joylashuvingizni aniqlasinmi?',detail:'Yo‘l vaqti, masofa va eng yaqin joylarni hisoblash uchun. Joylashuv faqat OpenStreetMap xaritasiga yuboriladi, AI’ga esa faqat qisqa manzil boradi (masalan, «Chilonzor, Toshkent»). Sozlamalarda o‘chirib qo‘yishingiz mumkin. Windows ham alohida ruxsat so‘rashi mumkin.'})).response;
      if(answer!==0)return false;
      store.value.location=true;try{store.save();}catch{}return true;
    }finally{asking=null;}
  })());
}
const gpsFix=()=>chat&&!chat.isDestroyed()?chat.webContents.executeJavaScript('new Promise(r=>{if(!navigator.geolocation)return r(null);navigator.geolocation.getCurrentPosition(p=>r({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy}),()=>r(null),{enableHighAccuracy:true,timeout:12000,maximumAge:120000});})',true):Promise.resolve(null);
async function locateMe({signal}={}){
  if(!store.value.location&&!await askLocation())throw new World.ToolError('Foydalanuvchi joylashuvini aniqlashga ruxsat bermadi. Undan qayerdan yo‘lga chiqishini (tuman, ko‘cha yoki mo‘ljal) so‘ra.');
  if(qa)return {lat:41.2856,lon:69.2035,accuracy:30};
  const point=await gpsFix().catch(()=>null);if(Number.isFinite(point?.lat)&&Number.isFinite(point?.lon))return point;
  const hit=await fetch(Jobs.IPGEO,{signal:AbortSignal.any([signal||new AbortController().signal,AbortSignal.timeout(12000)]),headers:{'User-Agent':`NurimAI/${app.getVersion()} (desktop)`}}).then(r=>r.json()).catch(()=>null);
  const lat=Number(hit?.latitude),lon=Number(hit?.longitude);
  if(Number.isFinite(lat)&&Number.isFinite(lon))return {lat,lon,rough:true,city:String(hit.city||'')};
  throw new World.ToolError('Joylashuvni aniqlab bo‘lmadi. Foydalanuvchidan qayerdan yo‘lga chiqishini so‘ra.');
}
const WORLD_QA=['<nurim-tool>{"tool":"route","to":"Chorsu bozori, Toshkent"}</nurim-tool>','Chorsu bozorigacha mashinada taxminan 11–14 daqiqa (6,3 km). Bu avtomatik UI sinovi uchun tayyor javob.'];
async function worldWork(question,{voice=false,extra=[],signal,note=''}){
  const facts=memory.forQuestion();let qaStep=0;
  const onStep=text=>chat.webContents.send('files-step',text);
  // QA: a typed road question takes the scripted tool step; a voice question is the usual "Kasr nima?" answer.
  const askStep=({question:q,history:h,files:f,first})=>qa?Promise.resolve({text:voice?'Savolingiz: Kasr nima?\nBu avtomatik UI sinovi uchun tayyor javob. Jonli AI emas.':WORLD_QA[qaStep++]||'Tayyor.',incomplete:false,facts:[]})
    :askAI({history:h,question:q,signal,sent:f,options:{search:false,...(first&&facts?{memory:facts}:{})},facts:first?facts:undefined,voice:first&&voice});
  return remembered(await World.work({question,history,files:[...forRequest(files),...extra],askStep,run:async call=>{const result=await worldTools().run(call,signal);if(qa)qaTool=result.text;return result;},onStep,signal,voice,note}));
}
async function converse(question,{display=question,voice=false,extra=[],useFolders=false}){
  if(controller||generating)throw new UserError('Avvalgi javobni kuting.');
  activity();controller=new AbortController();const fresh=files.filter(f=>!sentIds.has(f.id));fresh.forEach(f=>sentIds.add(f.id));
  const asked={role:'user',text:display,files:fresh.map(({name,ext,kind})=>({name,ext,kind}))};visible.push(asked);
  mood('think');
  const inFolders=useFolders&&store.value.folders.length>0;
  const want=!voice&&!extra.length&&!inFolders&&Docs.detect(question);
  if(want){
    try{const made=await makeDoc(question,want,controller.signal);history.push({role:'user',text:display},{role:'assistant',text:made.text});history=history.slice(-24);visible.push({role:'assistant',text:made.text,doc:made.doc});mood('happy');remember();return made;}
    catch(e){visible.push({role:'assistant',text:'Javob olinmadi. Savolni qayta yuborishingiz mumkin.',error:true});mood(e?.name==='AbortError'?'idle':'sad');remember();throw e;}finally{controller=null;lastActive=Date.now();}
  }
  try{
    const taught=practice.state.teacher?`${question}\n\n(${practiceModule.TEACHER})`:question; // Ustoz rejimi: a hidden instruction for the AI only
    const reply=inFolders?await fileWork(question,controller.signal):voice||World.needsTools(question)?await worldWork(taught,{voice,extra,signal:controller.signal,note:voice?'':Prompt.languageNote(question)}):await ask(taught,extra,controller.signal,voice,false,!voice&&!extra.length);
    let text=reply.text,transcript='';
    // A voice answer starts with what was heard; after a map tool it is in the first step's text (reply.first).
    if(voice){const heard=HEARD.exec(String(reply.first??text).split('\n')[0]||'');if(heard){transcript=heard[1].trim().slice(0,600);asked.text=`🎤 ${transcript}`;}const lines=text.split('\n');if(HEARD.test(lines[0]||''))text=lines.slice(1).join('\n').trim()||text;}
    history.push({role:'user',text:transcript||display},{role:'assistant',text});history=history.slice(-24);visible.push({role:'assistant',text});mood('happy');remember();
    return {...reply,text,transcript};
  }catch(e){visible.push({role:'assistant',text:'Javob olinmadi. Savolni qayta yuborishingiz mumkin.',error:true});mood(e?.name==='AbortError'?'idle':'sad');remember();throw e;}finally{controller=null;lastActive=Date.now();}
}
// Tests and flashcards are made by the same AI as the chat; the result is checked before it is used.
async function generate(options){
  if(controller||generating)throw new UserError('Avvalgi javobni kuting.');
  const kind=options?.kind==='cards'?'cards':'quiz';const fromChat=options?.fromChat===true;
  const topic=typeof options?.topic==='string'?options.topic.trim().slice(0,300):'';
  if(!fromChat&&!topic)throw new UserError('Mavzuni yozing.');
  if(fromChat&&!history.length&&!files.length)throw new UserError('Suhbat hali bo‘sh: avval savol bering yoki fayl biriktiring, yoki mavzuni yozing.');
  const count=kind==='quiz'?[5,10,15].includes(options?.count)?options.count:5:[10,15,20].includes(options?.count)?options.count:10;
  const prompt=kind==='quiz'?practiceModule.quizPrompt({topic,count,level:options?.level,fromChat}):practiceModule.cardsPrompt({topic,count,fromChat});
  activity();generating=new AbortController();mood('think');
  try{
    const sent=fromChat?forRequest(files):[];const signal=generating.signal;
    const reply=qa?{text:practiceModule.sample(kind,kind==='quiz'?Math.min(count,3):3)}:await askAI({history:fromChat?history:[],question:prompt,signal,sent,options:{search:false}});
    if(kind==='quiz'){const quiz=practiceModule.parseQuiz(reply.text);mood('catch');return {quiz:{...quiz,topic:topic||quiz.title}};}
    const cards=practiceModule.parseCards(reply.text);const deck=practice.addDeck(cards.title,cards.cards);mood('catch');return {deck:deck.id,view:practice.view()};
  }catch(e){mood(e?.name==='AbortError'?'idle':'sad');throw e;}finally{generating=null;lastActive=Date.now();}
}
// 0.3 s tone for QA mode (no live speech service in tests).
function qaTone(){const rate=16000,n=rate*0.3,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(36+n*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(i/rate*2*Math.PI*440)*3000),44+i*2);return b;}
// The tip beside the pet (tip.html): shown without taking focus; it goes after 25 seconds, on "Keyinroq" or on "Ko‘rish".
function showTip(place){
  if(!tipWin||tipWin.isDestroyed()){
    tipWin=new BrowserWindow({title:'NurimAI — ish imkoniyati',icon:asset('Nuri.ico'),width:330,height:156,show:false,frame:false,transparent:true,resizable:false,skipTaskbar:true,alwaysOnTop:true,focusable:false,webPreferences:{preload:path.join(__dirname,'tip-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}});
    tipWin.webContents.setWindowOpenHandler(()=>({action:'deny'}));tipWin.webContents.on('will-navigate',event=>event.preventDefault());tipWin.loadFile(path.join(__dirname,'tip.html'));
  }
  placeTip();
  const send=()=>{tipWin.webContents.send('tip',{text:place.text});tipWin.showInactive();};
  if(tipWin.webContents.isLoading())tipWin.webContents.once('did-finish-load',send);else send();
  clearTimeout(tipWin.hideTimer);tipWin.hideTimer=setTimeout(hideTip,25000);mood('wave');
}
// Beside the pet, its middle level with the pet's; at the screen's corner when the pet is hidden.
function placeTip(){
  const [w,h]=tipWin.getSize(),shown=pet&&!pet.isDestroyed()&&pet.isVisible();
  const area=screen.getDisplayNearestPoint(shown?pet.getBounds():screen.getCursorScreenPoint()).workArea;
  const p=shown?pet.getBounds():{x:area.x+area.width-PET.width-12,y:area.y+area.height-PET.height-12,width:PET.width,height:PET.height};
  const next=clamp({x:p.x-w+8,y:p.y+Math.round((p.height-h)/2)},w,h);tipWin.setPosition(next.x,next.y);
}
function hideTip(){if(tipWin&&!tipWin.isDestroyed())tipWin.hide();}
// The unread count: the Mac dock and Linux launcher badge, the tray tip; the chat window draws the red circle on Windows.
function jobsChanged(view){app.setBadgeCount?.(view.unread);tray?.setToolTip(view.unread?`NurimAI — ${view.unread} ta yangi ish imkoniyati`:'NurimAI');if(chat&&!chat.isDestroyed())chat.webContents.send('jobs',view);}
// Where an update cannot install itself (an unsigned Mac build, a copy not installed with Setup), NurimAI says so at start.
const newer=(a,b)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<3;i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0);return false;};
async function announceUpdate(){
  if(qa||!app.isPackaged||!updates?.reason||!release.owner||!release.repo)return;
  try{
    const page=`https://github.com/${release.owner}/${release.repo}/releases/latest`,response=await fetch(page,{redirect:'manual',signal:AbortSignal.timeout(15000)});
    const latest=/\/tag\/v?(\d+\.\d+\.\d+)/.exec(response.headers.get('location')||'')?.[1];if(!latest||!newer(latest,app.getVersion()))return;
    const {response:choice}=await dialog.showMessageBox({type:'info',buttons:['Yuklab olish','Keyinroq'],defaultId:0,cancelId:1,noLink:true,title:'NurimAI',message:`NurimAI ${latest} chiqdi — yangilash kerak`,detail:'Yangi versiyani yuklab, eskisining o‘rniga o‘rnating. Suhbatlar va sozlamalar saqlanib qoladi.'});
    if(choice===0)shell.openExternal(page);
  }catch{}
}
// Reminders fire while NurimAI runs (it lives in the tray); clicking one opens the Ustoz panel.
function remind(){
  for(const r of practice.dueReminders()){
    mood('wave');
    if(!qa&&Notification.isSupported()){const n=new Notification({title:r.kind==='practice'?'NurimAI · Kunlik mashq':'NurimAI · Eslatma',body:r.text,icon:nativeImage.createFromPath(asset('Nuri.ico'))});n.on('click',()=>{showChat();chat.webContents.send('open-panel','ustoz');});n.show();}
    if(chat&&!chat.isDestroyed())chat.webContents.send('reminder',r);
  }
}
function remember(){if(!store.value.saveHistory||!chats.available||!visible.length)return;try{chats.upsert(chatId,visible);}catch{}} // history is a convenience: never block a reply on it
function pairs(messages){const out=[];for(let i=0;i+1<messages.length;i++){const [a,b]=[messages[i],messages[i+1]];if(a.role==='user'&&b.role==='assistant'&&!b.error){out.push({role:'user',text:a.text},{role:'assistant',text:b.text});i++;}}return out.slice(-24);}
function register(channel,handler,petAllowed=false){ipcMain.handle(channel,async(event,...args)=>{
  const allowed=[chat,...(petAllowed?[pet]:[])].filter(Boolean);
  if(!allowed.some(w=>event.sender===w.webContents) || event.senderFrame !== event.sender.mainFrame) return {ok:false,error:'Ruxsat yo‘q.'};
  const file=event.sender===pet?.webContents?'pet.html':'index.html';
  if(event.senderFrame.url!==pathToFileURL(path.join(__dirname,file)).href) return {ok:false,error:'Ruxsat yo‘q.'};
  try{return {ok:true,data:await handler(...args)};}catch(e){return {ok:false,error:e instanceof UserError?e.message:e?.name==='AbortError'?'Javob to‘xtatildi.':'Amal bajarilmadi. Qayta urinib ko‘ring.'};}
});}
function registerIPC(){
  register('init',summary);register('settings',summary);
  register('send',(question,options)=>{
    if(typeof question!=='string'||!question.trim()||question.length>6000)throw new UserError('Savol 1–6000 belgi bo‘lsin.');
    return converse(question.trim(),{useFolders:options?.folders===true});
  });
  // Folders the AI may work in: chosen in a system dialog (a whole drive or Windows itself is refused), listed and removed in Settings.
  register('folders',()=>named(store.value.folders));
  // How many documents in the chosen folders the search has read; fresh: read them all again.
  register('docs-index',fresh=>new Library({roots:named(store.value.folders),indexFile:ragIndex()}).status({fresh:fresh===true}));
  register('parent-unlock',pin=>parentLock().unlock(String(pin??'')));register('parent-lock',()=>parentLock().lock());
  register('parent-set',(pin,again)=>parentLock().set(String(pin??''),String(again??'')));register('parent-remove',()=>parentLock().remove());
  register('folder-add',async()=>{parentLock().check();
    let picked;
    if(qa){picked=path.join(app.getPath('userData'),'qa-papka');fs.mkdirSync(picked,{recursive:true});fs.writeFileSync(path.join(picked,'reja.txt'),'Dars rejasi');}
    else{const result=await dialog.showOpenDialog(chat,{title:'NurimAI ishlashi mumkin bo‘lgan papkani tanlang',properties:['openDirectory']});if(result.canceled||!result.filePaths[0])return named(store.value.folders);picked=result.filePaths[0];}
    const full=path.resolve(picked),system=process.env.SystemRoot&&path.resolve(process.env.SystemRoot);
    if(path.parse(full).root===full)throw new UserError('Butun diskni emas, aniq papkani tanlang (masalan, Hujjatlar ichidagi «Maktab»).');
    if(system&&(full.toLowerCase()===system.toLowerCase()||full.toLowerCase().startsWith(system.toLowerCase()+path.sep)))throw new UserError('Windows tizim papkasini tanlab bo‘lmaydi.');
    if(store.value.folders.length>=10&&!store.value.folders.includes(full))throw new UserError('10 tagacha papka qo‘shish mumkin.');
    store.setFolders([...store.value.folders,full]);return named(store.value.folders);
  });
  register('folder-remove',index=>{parentLock().check();if(Number.isInteger(index))store.setFolders(store.value.folders.filter((_,i)=>i!==index));return named(store.value.folders);});
  // Voice question: a WAV recording goes to Gemini once (it is not kept as a chat attachment); the answer starts with what was heard.
  register('send-voice',(data,seconds)=>{
    if(!(data instanceof ArrayBuffer||ArrayBuffer.isView(data)))throw new UserError('Ovoz yozilmadi.');
    const bytes=Buffer.from(data instanceof ArrayBuffer?data:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
    if(bytes.length<1000||bytes.length>4*1024*1024||bytes.toString('latin1',0,4)!=='RIFF'||bytes.toString('latin1',8,12)!=='WAVE')throw new UserError('Ovoz yozuvi noto‘g‘ri yoki juda uzun (1 daqiqagacha).');
    const secs=Math.max(1,Math.min(60,Math.round(Number(seconds)||1)));
    return converse(VOICE_QUESTION,{display:`🎤 Ovozli savol (${Math.floor(secs/60)}:${String(secs%60).padStart(2,'0')})`,voice:true,extra:[{kind:'audio',name:'Ovozli savol.wav',mime:'audio/wav',data:bytes.toString('base64')}]});
  });
  register('speak',async text=>{
    if(typeof text!=='string'||!text.trim()||text.length>1200)throw new UserError('Ovoz uchun matn noto‘g‘ri.');activity();
    if(qa)return {mime:'audio/wav',audio:qaTone().toString('base64')};
    const signal=AbortSignal.timeout(70000);
    if(store.value.usePersonalKeys&&store.value.keys.Gemini){const a=await speak({key:store.value.keys.Gemini,text,signal});return {mime:a.mime,audio:a.data};}
    return speakGateway({url:release.gateway,deviceId:store.value.deviceId,text,signal});
  });
  register('pet-mood',state=>{if(['talk','listen','idle'].includes(state))mood(state);});
  register('mic-access',async()=>process.platform==='darwin'&&!qa?systemPreferences.askForMediaAccess('microphone'):true);
  // Ustoz rejimi.
  register('practice',()=>practice.view());
  register('practice-generate',options=>generate(options));
  register('practice-due',deckId=>practice.due(new Date(),typeof deckId==='string'?deckId:''));
  register('practice-review',(deckId,cardId,grade)=>{practice.review(deckId,cardId,grade);return practice.view();});
  register('practice-quiz-done',result=>{practice.finishQuiz(result||{});mood(result?.score>=Math.ceil((result?.total||1)*0.7)?'happy':'wave');return practice.view();});
  register('practice-deck-delete',id=>{practice.removeDeck(id);return practice.view();});
  register('practice-options',value=>{practice.setOptions(value||{});return practice.view();});
  register('reminder-add',value=>{practice.addReminder(value||{});return practice.view();});
  register('reminder-delete',id=>{practice.removeReminder(id);return practice.view();});
  register('practice-mood',state=>{if(['happy','sad'].includes(state))mood(state);});
  register('stop',()=>{controller?.abort();generating?.abort();});register('reset',()=>{if(controller)throw new UserError('Avval javobni to‘xtating.');history=[];visible=[];files=[];sentIds.clear();chatId=Chats.newId();mood('wave');});
  // Saved conversations: list/search, reopen (AI context is rebuilt from complete question-answer pairs), delete.
  register('history-list',query=>({items:chats.search(query),current:chatId,enabled:store.value.saveHistory,available:chats.available,warning:chats.warning}));
  register('history-open',id=>{if(controller)throw new UserError('Avval javob tugashini kuting.');const saved=chats.get(id);if(!saved)throw new UserError('Suhbat topilmadi.');activity();chatId=saved.id;visible=saved.messages.map(m=>({...m}));history=pairs(saved.messages);files=[];sentIds.clear();return {history:visible,files:[]};});
  register('history-delete',id=>{chats.remove(id);return chats.search();});register('history-clear',()=>{chats.clear();return [];});
  register('save-settings',value=>{parentLock().check();if(controller)throw new UserError('Javob tugashini kuting.');const old=store.value.keys;const result=store.update(value);for(const p of KEYS)if(old[p]!==store.value.keys[p])router.reset(p);if(!store.value.location)world?.forget();chat.setAlwaysOnTop(store.value.topmost);pet.setAlwaysOnTop(store.value.topmost);updates.setEnabled(store.value.autoUpdate);return result;});
  register('hide',()=>chat.hide());register('toggle',toggle,true);register('quit',()=>app.quit(),true);
  register('copy',text=>{if(typeof text==='string'&&text.length<=100000)clipboard.writeText(text);});
  // Ish topish: the list, its settings, statuses, map links, an AI-written offer and the Windows badge picture.
  register('jobs',()=>jobs.view());
  register('jobs-locate',async()=>{
    if(jobs.state.settings.geo)return true;
    const answer=qa?0:(await dialog.showMessageBox(chat,{type:'question',buttons:['Ruxsat beraman','Yo‘q'],defaultId:0,cancelId:1,noLink:true,title:'Joylashuv',message:'NurimAI joylashuvingizni aniqlasinmi?',detail:'Faqat yaqin atrofdagi sayti yo‘q joylarni topish uchun. Joylashuv shu kompyuterda saqlanadi va faqat OpenStreetMap xaritasiga yuboriladi. Windows ham alohida ruxsat so‘rashi mumkin.'})).response;
    if(answer!==0)return false;jobs.allowLocation();return true;
  });
  register('jobs-configure',value=>jobs.configure(value&&typeof value==='object'?value:{}));
  register('jobs-suggest',async()=>{if(!await jobs.suggest())throw new UserError('Yangi joy qolmadi: radiusni kattalashtiring yoki boshqa turlarni tanlang.');return jobs.view();});
  register('jobs-read',()=>jobs.readAll());
  register('jobs-status',(id,status)=>jobs.setStatus(String(id),String(status)));
  register('jobs-link',(id,kind)=>{const url=jobs.link(String(id),String(kind));if(!qa)shell.openExternal(url);return url;});
  register('jobs-offer',async id=>{
    const item=jobs.find(String(id));if(qa)return jobs.saveOffer(item.place.id,'Assalomu alaykum! Bu sinov taklifi. [Ismingiz], [telefon]');
    const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),90000);
    try{const reply=await askAI({history:[],question:Jobs.offerPrompt(item.place),signal:stop.signal,sent:[],options:{search:false}});return jobs.saveOffer(item.place.id,reply.text);}finally{clearTimeout(timer);}
  });
  register('jobs-badge',picture=>{if(process.platform!=='win32'||!chat||chat.isDestroyed())return false;if(typeof picture==='string'&&picture.startsWith('data:image/png;base64,')&&picture.length<200000)chat.setOverlayIcon(nativeImage.createFromDataURL(picture),'Yangi ish imkoniyatlari');else chat.setOverlayIcon(null,'');return true;});
  // 👍/👎: only the rating goes to the server, never the text (QA runs never send it).
  register('feedback',good=>{if(typeof good!=='boolean')throw new UserError('Baho noto‘g‘ri.');if(!qa&&release.gateway)sendFeedback({url:release.gateway,deviceId:store.value.deviceId,good}).catch(()=>{});return true;});
  register('memory',()=>memory.view());
  register('memory-set',on=>{memory.setEnabled(on===true);return memory.view();});
  register('memory-remove',index=>{memory.remove(index);return memory.view();});
  register('memory-clear',()=>{memory.clear();return memory.view();});
  register('doc-open',async file=>{const full=ownDoc(file);if(qa)return true;const error=await shell.openPath(full);if(error)throw new UserError(`Faylni ochib bo‘lmadi: ${error}`);return true;});
  register('doc-show',file=>{const full=ownDoc(file);if(!qa)shell.showItemInFolder(full);return true;});
  register('export',async()=>{if(!visible.length)return;const result=await dialog.showSaveDialog(chat,{defaultPath:`NurimAI-suhbat-${new Date().toISOString().slice(0,10)}.txt`,filters:[{name:'Matn',extensions:['txt']}]});if(!result.canceled)await fs.promises.writeFile(result.filePath,'NurimAI\n\n'+visible.map(m=>`${m.role==='user'?'SIZ':'NurimAI'}:\n${m.files?.length?`[Fayllar: ${m.files.map(x=>x.name).join(', ')}]\n`:''}${m.text}`).join('\n\n'),'utf8');});
  register('check-update',()=>updates.check(true));register('install-update',()=>{if(controller)throw new UserError('Avval javob tugashini kuting.');exiting=true;const result=updates.install();if(!result)exiting=false;return result;});
  register('character-changed',()=>{if(pet&&!pet.isDestroyed())pet.webContents.reload();return true;}); // the pet reads the new hero on load
  register('open-live',()=>{if(qa)return {opened:false};openLive();return {opened:true};});
  register('open-link',name=>{const urls={Claude:'https://platform.claude.com/settings/keys',ChatGPT:'https://platform.openai.com/api-keys',Gemini:'https://aistudio.google.com/apikey',Groq:'https://console.groq.com/keys',OpenRouter:'https://openrouter.ai/keys',releases:`https://github.com/${release.owner}/${release.repo}/releases/latest`};if(!qa&&Object.hasOwn(urls,name))return shell.openExternal(urls[name]);});
  register('attach-pick',async()=>{
    const result=await dialog.showOpenDialog(chat,{title:'Fayl biriktirish',properties:['openFile','multiSelections'],filters:[{name:'Rasm, PDF, Word, Excel, PowerPoint, matn',extensions:PICKER_EXTENSIONS},{name:'Barcha fayllar',extensions:['*']}]});
    if(result.canceled)return {files:forView(files),errors:[]};
    return attach(result.filePaths.slice(0,LIMITS.files).map(file=>({name:path.basename(file),read:async()=>{if((await fs.promises.stat(file)).size>LIMITS.inputBytes)throw new UserError(`${path.basename(file)}: fayl juda katta (15 MB gacha).`);return fs.promises.readFile(file);}})));
  });
  register('attach-data',(name,data)=>{if(typeof name!=='string'||!(data instanceof ArrayBuffer||ArrayBuffer.isView(data)))throw new UserError('Fayl o‘qilmadi.');return attach([{name,read:async()=>{const bytes=Buffer.from(data instanceof ArrayBuffer?data:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));if(bytes.length>LIMITS.inputBytes)throw new UserError(`${name}: fayl juda katta (15 MB gacha).`);return bytes;}}]);});
  register('attach-screen',async()=>{if(qa)throw new UserError('Sinov rejimida ekran olinmaydi.');const png=await captureScreen();const t=new Date();return attach([{name:`Skrinshot ${String(t.getHours()).padStart(2,'0')}-${String(t.getMinutes()).padStart(2,'0')}.png`,read:async()=>png}]);});
  register('attach-remove',id=>{files=files.filter(file=>file.id!==id);return forView(files);});
  register('pet-active',activity,true);
  register('move-pet',point=>{activity();if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return;const p=clamp(point,PET.width,PET.height);pet.setPosition(p.x,p.y);store.value.petPosition=p;},true);
}
if(!app.requestSingleInstanceLock()){app.quit();}else{
  app.on('second-instance',showChat);app.on('activate',showChat);
  app.whenReady().then(()=>{
    store=new Store(app.getPath('userData'),safeStorage);const existed=fs.existsSync(store.file);store.load();chats=new Chats(app.getPath('userData'),safeStorage);chats.load();memory=new Memory(app.getPath('userData'),safeStorage);memory.load();practice=new Practice(app.getPath('userData'));practice.load();
    previousVersion=store.value.lastVersion||(existed?'0.3.0':''); // 0.3.0 did not record its version
    store.value.lastVersion=app.getVersion();try{store.save();}catch{}
    let info={macSigned:false};try{info=require('./build-info.json');}catch{}
    const installed=process.platform!=='win32'||fs.existsSync(path.join(path.dirname(process.execPath),'Uninstall NurimAI.exe'));
    updates=new UpdateController({updater:qa?null:require('electron-updater').autoUpdater,packaged:app.isPackaged&&!qa,installed,platform:process.platform,signedMac:info.macSigned,release,onStatus:state=>{if(chat&&!chat.isDestroyed())chat.webContents.send('update-status',state);}});
    updates.setEnabled(store.value.autoUpdate);registerIPC();createWindows();
    jobs=new JobFinder({file:path.join(app.getPath('userData'),'jobs.json'),userAgent:`NurimAI/${app.getVersion()} (desktop; ish topish)`,onTip:showTip,onChange:jobsChanged,...(qa?{fetcher:qaJobsFetch}:{})});
    ipcMain.on('tip-open',event=>{if(event.sender!==tipWin?.webContents)return;hideTip();showChat();chat.webContents.send('open-panel','jobs');});
    ipcMain.on('tip-close',event=>{if(event.sender===tipWin?.webContents)hideTip();});
    ipcMain.on('tip-size',(event,height)=>{if(event.sender!==tipWin?.webContents||!(height>0))return;tipWin.setSize(330,Math.max(110,Math.min(280,Math.round(height))));placeTip();});
    // Each minute: Ish topish's moments, and a downloaded update installed while nobody uses NurimAI (no answer or live talk
    // under way, the chat not in front, and the computer idle for 2 minutes or NurimAI unused for 30).
    const quiet=()=>!controller&&!generating&&!(live&&!live.isDestroyed())&&!(chat&&!chat.isDestroyed()&&chat.isVisible()&&chat.isFocused())&&(powerMonitor.getSystemIdleTime()>=120||Date.now()-lastActive>30*60000);
    jobsTimer=setInterval(()=>{jobs.tick().catch(error=>console.log(`jobs: ${error?.message||error}`));if(!qa)updates.installWhenIdle(quiet);},60000);setTimeout(()=>jobs.tick().catch(()=>{}),20000);setTimeout(announceUpdate,8000);
    startTimer=setTimeout(()=>updates.check(),30000);interval=setInterval(()=>updates.check(),6*60*60*1000);sleepTimer=setInterval(drowse,15000);remindTimer=setInterval(remind,30000);setTimeout(remind,5000);
    if(qa)globalThis.nurimQA={tool:()=>qaTool,explain:explainSelection,sleep:()=>{sleeping=true;mood('sleep');},remind:()=>{practice.state.reminders.push({id:'qa',text:'Sinov eslatmasi',time:'00:00',repeat:'daily',date:'',last:''});practice.state.reminders.at(-1).time=new Date(Date.now()-60000).toTimeString().slice(0,5);remind();}}; // UI tests drive the shortcut and the sleep timer
  }).catch(error=>{if(qa)console.error(error.stack);else dialog.showErrorBox('NurimAI','Dastur ishga tushmadi. Dasturni qayta o‘rnating.');app.exit(1);});
  app.on('before-quit',()=>{exiting=true;controller?.abort();try{store?.save();}catch{}clearTimeout(startTimer);clearInterval(interval);clearInterval(sleepTimer);clearInterval(remindTimer);clearInterval(jobsTimer);globalShortcut.unregisterAll();tray?.destroy();});
  app.on('window-all-closed',()=>{if(exiting)app.quit();});
}
