const test=require('node:test');const assert=require('node:assert/strict');
// Joy va yo‘l asboblari (src/shared/world.js): roads, nearby places, the learner's spot, the clock, and the chat's tool loop.
// Every service is faked here; tests never go online.
const W=require('../src/shared/world.js');
const SPOT={lat:41.2856,lon:69.2035,accuracy:25};
// A fake internet: Nominatim, OSRM (route and table), Overpass, Open-Meteo, the Central Bank. seen: every URL asked.
function net(over={}){
 const seen=[];
 const fetcher=async(url,init)=>{
  seen.push(String(url));const u=String(url);
  for(const [part,answer] of Object.entries(over))if(u.includes(part))return typeof answer==='function'?answer(u,init):Response.json(answer);
  if(u.includes('/reverse'))return Response.json({name:'',address:{road:'Bunyodkor shoh ko‘chasi',house_number:'13',suburb:'Chilonzor-9',city:'Toshkent'}});
  if(u.includes('/search'))return Response.json([{lat:'41.3265',lon:'69.2357',name:'Chorsu bozori',importance:0.62,category:'amenity',type:'marketplace',address:{road:'Sakichmon ko‘chasi',city:'Toshkent'},extratags:{opening_hours:'Mo-Su 05:00-19:00',phone:'+998 71 000 00 00'}}]);
  if(u.includes('/route/v1/driving/'))return Response.json({code:'Ok',routes:[{distance:6300,duration:540}]});
  if(u.includes('/route/v1/foot/'))return Response.json({code:'Ok',routes:[{distance:6200,duration:4980}]});
  if(u.includes('/route/v1/bike/'))return Response.json({code:'Ok',routes:[{distance:6300,duration:1740}]});
  if(u.includes('/table/v1/'))return Response.json({code:'Ok',distances:[[0,1100,1800,2300]],durations:[[0,900,1440,1860]]});
  if(u.includes('interpreter'))return Response.json({elements:[
   {type:'node',id:1,lat:41.2950,lon:69.2050,tags:{name:'Mirzo Ulugʻbek',station:'subway'}},
   {type:'node',id:2,lat:41.2990,lon:69.2160,tags:{name:'Novza',station:'subway'}},
   {type:'node',id:3,lat:41.2992,lon:69.2163,tags:{name:'Novza (Hamza)',station:'subway'}},
   {type:'node',id:4,lat:41.3000,lon:69.2300,tags:{name:'Chilonzor',station:'subway',opening_hours:'05:00-24:00'}}]});
  return new Response('nope',{status:404});
 };
 return {fetcher,seen};
}
const NOW=Date.parse('2026-12-05T06:41:00Z'); // Saturday 11:41 in Tashkent
const tools=(over,extra={})=>{const n=net(over);return {n,t:new W.Tools({fetcher:n.fetcher,locate:async()=>SPOT,now:()=>NOW,gap:0,...extra})};};

test('the chat gets the map tools for real roads and places, not for textbook problems',()=>{
 for(const q of ['Chorsu bozoriga qancha vaqtda boraman?','Toshkentdan Samarqandgacha uzoqligi qancha?','Eng yaqin dorixona qayerda?','Men hozir qayerdaman?','Yunusoboddan Chilonzorga qanday borsam bo‘ladi?','How long does it take to get to Tashkent airport?','Сколько ехать до Чорсу?','Где ближайшая аптека?','Qancha vaqtda yetib boraman Registonga?','Shu yerda dorixona bormi?','Bu yerdan Chorsugacha qancha?'])assert.equal(W.needsTools(q),true,q);
 for(const q of ['Poyezd 300 km yo‘lni 60 km/soat tezlikda necha soatda bosib o‘tadi?','Yerdan Oygacha masofa qancha? masala','Fotosintez nima?','Kasrlarni qanday qo‘shaman?','Salom!','Ingliz tilida «uzoq» nima bo‘ladi?','Bu yerda nima borligini oddiy tilda tushuntirib ber.','Xatolarni top va qanday tuzatishni ko‘rsat.'])assert.equal(W.needsTools(q),false,q);
});

test('the clock: a time or date question gets Tashkent time, a named city and the device\'s own zone; others get nothing',()=>{
 const facts=W.timeFacts('Bugun qaysi kun? Nyu-Yorkda soat necha?',NOW,'Asia/Seoul');
 assert.equal(facts.kind,'text');assert.match(facts.text,/Toshkent: 2026-yil 5-dekabr, shanba, soat 11:41 \(UTC\+5\)/);
 assert.match(facts.text,/Nyu-York: 2026-yil 5-dekabr, shanba, soat 01:41 \(UTC-5\)/);assert.match(facts.text,/qurilmasida \(Asia\/Seoul\): .*soat 15:41/);
 assert.doesNotMatch(W.timeFacts('Hozir soat necha?',NOW,'').text,/qurilmasida/);
 assert.equal(W.timeFacts('Fotosintez nima?',NOW),null);assert.equal(W.timeFacts('Soat mexanizmi qanday ishlaydi?',NOW),null);
});

test('route: car with a traffic range and arrival time, on foot and by bike, from the learner\'s spot named by its address',async()=>{
 const {t,n}=tools();const {text}=await t.run({tool:'route',to:'Chorsu bozori, Toshkent'});
 assert.match(text,/^Yo‘l: siz turgan joy — Chilonzor-9, Toshkent → «Chorsu bozori, Sakichmon ko‘chasi, Toshkent»\./);
 assert.match(text,/🚗 Mashinada \(taksida\): 6,3 km yo‘l; tirbandliksiz ~9 daqiqa, hozir \(\d\d:\d\d\) odatda ~11–14 daqiqa\. Hozir chiqsa, taxminan \d\d:\d\d–\d\d:\d\d da yetib boradi\./);
 assert.match(text,/🚶 Piyoda: 6,2 km, ~1 soat 23 daqiqa/);assert.match(text,/🚲 Velosipedda: 6,3 km, ~29 daqiqa/);assert.match(text,/jamoat transporti .* hisoblanmagan/);
 assert.doesNotMatch(text,/41\.28|69\.20/,'the AI gets an address, never the coordinates');
 assert.ok(n.seen.some(u=>u.startsWith('https://routing.openstreetmap.de/routed-car/route/v1/driving/69.203500,41.285600;69.235700,41.326500')));
});

test('route: the nearest place of a kind, a short walk without car or bike, a far city by car only, and no road service',async()=>{
 const near=tools({interpreter:{elements:[{type:'node',id:9,lat:41.2860,lon:69.2040,tags:{name:'Dori-Darmon',amenity:'pharmacy'}}]},'/route/v1/foot/':{code:'Ok',routes:[{distance:80,duration:60}]}});
 const walk=(await near.t.run({tool:'route',to:'eng yaqin dorixona'})).text;
 assert.match(walk,/→ «eng yaqin dorixona «Dori-Darmon»»/);assert.match(walk,/🚶 Piyoda: 80 m, ~1 daqiqa/);assert.doesNotMatch(walk,/Mashinada|Velosipedda/);
 assert.equal(near.n.seen.filter(u=>u.includes('/route/v1/')).length,1,'only the walk is asked');
 const far=tools({'/search':[{lat:'39.6542',lon:'66.9597',name:'Samarqand',importance:0.8,address:{city:'Samarqand'}}],'/route/v1/driving/':{code:'Ok',routes:[{distance:281000,duration:17040}]}});
 const city=(await far.t.run({tool:'route',to:'Samarqand'})).text;
 assert.match(city,/🚗 Mashinada \(taksida\): 281 km yo‘l; tirbandliksiz ~4 soat 44 daqiqa/);assert.doesNotMatch(city,/Piyoda|Velosipedda/);
 const down=tools({'/route/v1/':()=>new Response('busy',{status:503})});
 assert.match((await down.t.run({tool:'route',to:'Chorsu bozori'})).text,/faqat to‘g‘ri chiziq masofasini ayt/);
});

test('route: a home-like place is asked about, and a refused location is told to the AI as it is',async()=>{
 const {t}=tools();assert.match((await t.run({tool:'route',to:'uyim'})).text,/^Xato: «uyim» xaritada yo‘q/);
 const refused=new W.Tools({fetcher:net().fetcher,gap:0,locate:async()=>{throw new W.ToolError('Foydalanuvchi joylashuvini aniqlashga ruxsat bermadi.');}});
 assert.equal((await refused.run({tool:'route',to:'Chorsu bozori'})).text,'Xato: Foydalanuvchi joylashuvini aniqlashga ruxsat bermadi.');
 const rough=new W.Tools({fetcher:net().fetcher,gap:0,now:()=>NOW,locate:async()=>({lat:41.3,lon:69.24,rough:true,city:'Tashkent'})});
 assert.match((await rough.run({tool:'route',to:'Chorsu bozori'})).text,/taxminiy, internet manzili bo‘yicha.*\n[\s\S]*Diqqat: boshlang‘ich nuqta internet manzili bo‘yicha taxminiy/);
 assert.match((await t.run({tool:'yoq'})).text,/^Xato: bunday asbob yo‘q/);
});

test('nearby: nearest first with walking times, one line for a station mapped twice, the hours and the clock',async()=>{
 const {t}=tools();const {text}=await t.run({tool:'nearby',what:'metro'});
 assert.match(text,/^Eng yaqin metro bekati \(siz turgan joy — Chilonzor-9, Toshkent atrofida, OpenStreetMap\):/);
 assert.match(text,/1\. «Mirzo Ulugʻbek» — piyoda 1,1 km, ~15 daqiqa/);assert.match(text,/2\. «Novza» — piyoda 1,8 km, ~24 daqiqa/);
 assert.doesNotMatch(text,/Novza \(Hamza\)/,'the same station mapped twice is listed once');assert.match(text,/«Chilonzor» — .*; ish vaqti: 05:00-24:00/);
 assert.match(text,/Hozir: 2026-yil 5-dekabr, shanba, soat 11:41/);
 const none=tools({interpreter:{elements:[]}});assert.match((await none.t.run({tool:'nearby',what:'kinoteatr'})).text,/kinoteatr topilmadi/);
 assert.equal(W.kindOf('ближайшая аптека').label,'dorixona');assert.equal(W.kindOf('nearest ATM').label,'bankomat');assert.equal(W.generic('eng yaqin dorixonaga',W.kindOf('dorixona')),true);assert.equal(W.generic('Oxunboboyev dorixonasi',W.kindOf('dorixona')),false);
});

test('place, where, weather, time and rates read only their own services',async()=>{
 const {t}=tools({'api.open-meteo.com':{current:{time:'2026-12-05T11:30',temperature_2m:0.4,apparent_temperature:-3,weather_code:71,wind_speed_10m:4},daily:{time:['2026-12-05','2026-12-06','2026-12-07'],temperature_2m_min:[-2,-4,-5],temperature_2m_max:[0,2,1],weather_code:[71,45,45],precipitation_probability_max:[100,0,0]}},'cbu.uz':[{Ccy:'USD',CcyNm_UZ:'AQSH dollari',Nominal:'1',Rate:'12084.47',Diff:'27.44',Date:'05.12.2026'}]});
 await t.here();const place=(await t.run({tool:'place',name:'Chorsu bozori'})).text;
 assert.match(place,/Ish vaqti: Mo-Su 05:00-19:00/);assert.match(place,/Telefon: \+998 71 000 00 00/);assert.match(place,/to‘g‘ri chiziq bo‘yicha 5,3 km/);
 assert.equal((await t.run({tool:'where'})).text,'Foydalanuvchi hozir: Bunyodkor shoh ko‘chasi 13, Chilonzor-9, Toshkent (GPS, aniqlik ±25 m).');
 assert.match((await t.run({tool:'weather'})).text,/^Ob-havo, Chilonzor-9, Toshkent \(Open-Meteo, 05\.12\.2026 11:30\): hozir 0°C \(his qilinishi -3°C\), qor/);
 assert.equal((await t.run({tool:'time',place:'Moskva'})).text,'Hozir Moskvada: 2026-yil 5-dekabr, shanba, soat 09:41 (UTC+3). Toshkentda: 2026-yil 5-dekabr, shanba, soat 11:41 (UTC+5).');
 assert.match((await t.run({tool:'rates'})).text,/1 USD \(AQSH dollari\) = 12084\.47 so‘m/);
});

test('the chat loop: a tool call, its result, then the answer in the question\'s language; a voice question keeps what was heard',async()=>{
 const asked=[];const steps=['<nurim-tool>{"tool":"route","to":"Chorsu bozori, Toshkent"}</nurim-tool>','Chorsu bozorigacha mashinada ~11–14 daqiqa.'];
 const shown=[];const reply=await W.work({question:'Сколько ехать до Чорсу?',history:[{role:'user',text:'Salom'},{role:'assistant',text:'Salom!'}],askStep:async s=>{asked.push(s);return {text:steps[asked.length-1],facts:asked.length===1?['Toshkentda yashaydi']:[]};},run:async call=>({text:`natija: ${call.tool} ${call.to}`}),onStep:x=>shown.push(x),note:'(Ответь на русском языке.)'});
 assert.equal(reply.text,'Chorsu bozorigacha mashinada ~11–14 daqiqa.');assert.deepEqual(reply.facts,['Toshkentda yashaydi']);assert.equal(reply.first,steps[0]);
 assert.equal(asked[0].files.at(-1).name,'NurimAI: joy va yo‘l asboblari');assert.match(asked[0].files.at(-1).text,/javobing faqat bitta asbob chaqiruvidan iborat/);
 assert.deepEqual(asked[1].files[0],{kind:'text',name:'Asbob natijasi',text:'natija: route Chorsu bozori, Toshkent'});assert.equal(asked[1].files.at(-1).name,'NurimAI: joy va yo‘l asboblari','the rules stay, so another tool can be asked');assert.match(asked[1].question,/o‘sha tilda[\s\S]*\(Ответь на русском языке\.\)$/);
 assert.deepEqual(asked[1].history.slice(-2),[{role:'user',text:'Сколько ехать до Чорсу?'},{role:'assistant',text:steps[0]}]);assert.deepEqual(shown,['🗺 Yo‘l hisoblanyapti: Chorsu bozori, Toshkent']);
 const voice=await W.work({question:'Bu ovozli xabar.',voice:true,askStep:async s=>({text:s.first?'Savolingiz: Chorsuga qancha vaqtda boraman?\n<nurim-tool>{"tool":"route","to":"Chorsu, Toshkent"}</nurim-tool>':'Taxminan 12 daqiqa.'}),run:async()=>({text:'ok'})});
 assert.equal(voice.text,'Taxminan 12 daqiqa.');assert.match(voice.first,/^Savolingiz: Chorsuga qancha vaqtda boraman\?/);
 assert.deepEqual(W.parseCall('<nurim-tool>{"tool":"write","path":"x"}</nurim-tool>'),{error:'Bunday asbob yo‘q. Asboblar: route, nearby, place, where.'},'the folder tools are not the map tools');
 assert.equal(W.parseCall('Oddiy javob.'),null);
});

test('the live conversation gets the same tools as function declarations',()=>{
 const list=W.declarations();assert.deepEqual(list.map(d=>d.name),[...W.TOOLS]);
 for(const d of list){assert.ok(d.description.length>20,d.name);if(d.parameters){assert.equal(d.parameters.type,'OBJECT');for(const name of d.parameters.required||[])assert.ok(d.parameters.properties[name],`${d.name}.${name}`);}}
});
