const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
// Ish topish: places with no website or Telegram on OpenStreetMap — near the learner, or in a city of Uzbekistan or the
// world — suggested a few times a day with an unread count; busy map servers are asked in turn.
const J=require('../src/shared/jobs.js');const {JobFinder,BUSY}=require('../src/jobs.cjs');
const node=(id,lat,lon,tags)=>({type:'node',id,lat,lon,tags});
const AREA={elements:[
 node(1,41.3005,69.2,{name:'Barber Ali',shop:'hairdresser',phone:'+998 00 000 00 01','addr:street':'Bunyodkor','addr:housenumber':'5'}),
 node(2,41.302,69.2,{name:'Choyxona',amenity:'cafe'}),
 node(3,41.301,69.2,{name:'Saytli',shop:'clothes',website:'https://example.uz'}),
 node(4,41.301,69.201,{name:'Telegramli',shop:'florist','contact:telegram':'@x'}),
 node(5,41.303,69.2,{name:'REDTAG',shop:'clothes'}),node(6,41.31,69.21,{name:'REDTAG',shop:'clothes'}),
 node(7,41.304,69.2,{name:'Brendli',shop:'shoes',brand:'X'}),node(8,41.305,69.2,{shop:'kiosk'}),
 {type:'way',id:9,center:{lat:41.3001,lon:69.2001},tags:{name:'Avto Usta',shop:'car_repair'}}]};
// A map server for far searches: two places without a website around the middle of whatever box is asked.
const around=init=>{const b=/bbox:(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)/.exec(decodeURIComponent(String(init.body)));const lat=(+b[1]+ +b[3])/2,lon=(+b[2]+ +b[4])/2,id=Math.round(lat*1000+lon);
 return {elements:[node(id*10+1,lat+0.001,lon,{name:`Usta ${id}`,shop:'tailor'}),node(id*10+2,lat,lon+0.001,{name:`Kafe ${id}`,amenity:'cafe',phone:'+1 555'})]};};
const tmp=()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nurim-jobs-'));return {dir,file:path.join(dir,'jobs.json')};};

test('the map query asks a box around the spot for named places of the chosen kinds, one clause per key',()=>{
 const q=J.overpassQuery({lat:41.3,lon:69.2,radius:1000,categories:['barber','auto']});
 assert.match(q,/\[bbox:41\.29\d+,69\.18\d+,41\.30\d+,69\.21\d+\]/);
 assert.match(q,/nwr\["name"\]\["shop"~"\^\(hairdresser\|barber\|car_repair\|tyres\|car_parts\)\$"\];/);assert.match(q,/\["amenity"~"\^\(car_wash\)\$"\]/);
 assert.doesNotMatch(q,/cafe/);assert.match(q,/out tags center 400;/);
});
test('places with a website, Telegram, a brand or several branches (a chain) are left out; the rest come nearest first, inside the circle',()=>{
 const places=J.parsePlaces(AREA,{lat:41.3,lon:69.2});
 assert.deepEqual(places.map(p=>p.name),['Avto Usta','Barber Ali','Choyxona']);
 const barber=places[1];assert.equal(barber.kind,'Sartaroshxona');assert.equal(barber.address,'Bunyodkor, 5');assert.equal(barber.phone,'+998 00 000 00 01');assert.equal(barber.id,'n1');assert.equal(places[0].id,'w9');
 assert.ok(barber.distance>40&&barber.distance<70,'about 56 m');
 assert.deepEqual(J.parsePlaces(AREA,{lat:41.3,lon:69.2},{radius:100}).map(p=>p.name),['Avto Usta','Barber Ali'],'the box corners are outside the circle');
 const far=J.parsePlaces(AREA,{lat:41.3,lon:69.2},{area:'Samarqand'});assert.equal(far[0].name,'Barber Ali','in a far city the ones with a phone come first');assert.equal(far[0].area,'Samarqand');
});
test('far searches pick another city each time; a busy map server gives way to the next one',async()=>{
 const recent=J.AREAS.uz.slice(0,-1).map(a=>a.name);assert.equal(J.pickArea('uz',recent,()=>0).name,J.AREAS.uz.at(-1).name,'not a recently searched city');
 assert.ok(J.AREAS.world.some(a=>a.name===J.pickArea('world',[],()=>0.5).name));
 const asked=[];const fail=new Error('busy');
 assert.equal(await J.hedged(['a','b','c'],async url=>{asked.push(url);if(url==='a')throw fail;return url;},{stagger:5000,pause:5}),'b','a failure moves on (after a short pause)');assert.deepEqual(asked,['a','b']);
 const slow=(ms,v,signal)=>new Promise((resolve,reject)=>{const t=setTimeout(()=>resolve(v),ms);signal.addEventListener('abort',()=>{clearTimeout(t);reject(new Error('stopped'));});});
 const stopped=[];const won=await J.hedged(['slow','fast'],(url,signal)=>{signal.addEventListener('abort',()=>stopped.push(url));return url==='slow'?slow(5000,'slow',signal):slow(10,'fast',signal);},{stagger:30});
 assert.equal(won,'fast','a slow server does not hold the answer up');assert.deepEqual(stopped,['slow'],'the slow request is stopped');
 await assert.rejects(J.hedged(['a','b'],async()=>{throw fail;},{stagger:10,pause:5}),/busy/);
 assert.equal(J.overpassFailed({elements:[],remark:'runtime error: Query timed out in "query" at line 3'}),true);assert.equal(J.overpassFailed({elements:[]}),false);assert.equal(J.overpassFailed('<html>'),true);
});
test('a spot can be typed as coordinates or pasted as a Google or Yandex Maps link; a location fix gets a short name',()=>{
 assert.deepEqual(J.coordinates('41.2756, 69.2034'),{lat:41.2756,lon:69.2034});
 assert.deepEqual(J.coordinates('https://www.google.com/maps/place/X/@41.3111,69.2797,17z'),{lat:41.3111,lon:69.2797});
 assert.deepEqual(J.coordinates('https://yandex.uz/maps/10335/tashkent/?ll=69.279737%2C41.311151&z=16'),{lat:41.311151,lon:69.279737});
 assert.equal(J.coordinates('Toshkent, Chilonzor'),null);
 assert.equal(J.spotLabel({address:{suburb:'Yunusobod',city:'Toshkent'}}),'Yunusobod, Toshkent');assert.equal(J.spotLabel({}),'Mening joylashuvim');
});
test('tips come at random moments between 10:00 and 19:00, at least 45 minutes apart; the next place is a near, unseen one',()=>{
 let seed=7;const random=()=>((seed=(seed*16807)%2147483647)/2147483647);const day=Date.UTC(2026,11,3);
 const times=J.dayTimes(day,5,random);assert.equal(times.length,5);
 for(const [i,t] of times.entries()){assert.ok(t>=day+10*3600000&&t<=day+19*3600000);if(i)assert.ok(t-times[i-1]>=45*60000);}
 const places=J.parsePlaces(AREA,{lat:41.3,lon:69.2});assert.equal(J.nextPlace(places,new Set(['w9','n1','n2'])),null);assert.equal(J.nextPlace(places,new Set(['w9','n1']),()=>0).id,'n2');
 const links=J.links(places[1]);assert.match(links.yandex,/pt=69\.2,41\.3005/);assert.match(links.google,/query=41\.3005,69\.2/);assert.match(links.search,/q=Barber%20Ali/);assert.equal(links.osm,'https://www.openstreetmap.org/node/1');
 assert.match(J.tipText(places[1]),/«Barber Ali» — sartaroshxona, \d+ m narida/);assert.match(J.offerPrompt(places[1]),/«Barber Ali» \(Sartaroshxona, Bunyodkor, 5\)[\s\S]*o‘zbek tilida[\s\S]*\[Ismingiz\]/);
 const far={...places[1],area:'Samarqand'};assert.match(J.tipText(far),/«Barber Ali» — sartaroshxona, Samarqand, ☎ \+998/);
 assert.match(J.offerPrompt({...places[1],area:'Istanbul'}),/shu shahar aholisining tilida/);
});
test('the finder looks up the spot, loads places, shows the first one at once, suggests the rest on schedule and keeps everything on disk',async()=>{
 const {dir,file}=tmp();let now=new Date(2026,11,3,9,0).getTime();const calls=[],tips=[],changes=[];
 const fetcher=async(url)=>{calls.push(url);return Response.json(url.includes('nominatim')?[{display_name:'Chilonzor 9-kvartal, Toshkent, O‘zbekiston',lat:'41.3',lon:'69.2'}]:AREA);};
 const make=()=>new JobFinder({file,fetcher,now:()=>now,random:()=>0.5,onTip:p=>tips.push(p),onChange:v=>changes.push(v)});
 const f=make();await assert.rejects(f.configure({on:true,scope:'near'}),/manzilni kiriting/);
 const view=await f.configure({on:true,address:'Chilonzor 9-kvartal',radius:1000,perDay:2,categories:['barber','food','auto']});
 assert.equal(view.settings.scope,'near','an address means "near"');assert.equal(view.settings.place.label,'Chilonzor 9-kvartal, Toshkent, O‘zbekiston');assert.equal(view.places,3);
 assert.match(calls[0],/nominatim.*search.*countrycodes=uz/);assert.equal(calls[1],J.SERVERS[0]);
 assert.equal(view.suggested,true,'turning tips on shows the first one at once');assert.equal(tips.length,1);assert.match(tips[0].text,/narida/);assert.equal(f.unread,1);
 assert.equal(await f.tick(),null,'nothing before 10:00');
 const plan=f.plan();now=plan.times[0]+1000;assert.ok(await f.tick());assert.equal(tips.length,2);assert.equal(f.unread,2);
 assert.equal(await f.tick(),null,'one tip per moment');now=plan.times[1]+1000;await f.tick();assert.equal(f.unread,3);
 assert.equal(changes.at(-1).unread,3);assert.equal(changes.at(-1).inbox.length,3);
 const again=make();assert.equal(again.unread,3,'kept on disk');assert.equal(again.view().inbox[0].links.yandex.startsWith('https://yandex.uz/maps/'),true);
 const first=again.view().inbox.at(-1);again.readAll();assert.equal(again.unread,0);again.setStatus(first.id,'contacted');assert.equal(again.view().inbox.find(i=>i.id===first.id).status,'contacted');assert.throws(()=>again.setStatus(first.id,'x'));
 again.saveOffer(first.id,'Assalomu alaykum!');assert.equal(again.view().inbox.find(i=>i.id===first.id).offer,'Assalomu alaykum!');
 assert.equal(await again.suggest(),null,'all three suggested: no more nearby');
 assert.equal(calls.filter(u=>!u.includes('nominatim')).length,1,'places are loaded once a week, not at every tip');
 await again.configure({radius:3000});assert.equal(calls.filter(u=>!u.includes('nominatim')).length,2,'a new radius reloads them');
 await assert.rejects(again.configure({categories:[]}),/Kamida bitta/);
 fs.rmSync(dir,{recursive:true,force:true});
});
test('a busy map server is skipped; when all are busy the settings are still kept and the places load at the next tip',async()=>{
 const {dir,file}=tmp();const asked=[];let busy=true;
 const fetcher=async(url,init)=>{asked.push(url);if(url.includes('nominatim'))return Response.json([{display_name:'X',lat:'41.3',lon:'69.2'}]);if(url===J.SERVERS[0]||busy)return new Response('busy',{status:504});return Response.json(AREA);};
 const f=new JobFinder({file,fetcher,stagger:20,random:()=>0});
 await assert.rejects(f.configure({on:true,address:'Toshkent'}),err=>err.message===BUSY);
 assert.deepEqual(asked.filter(u=>!u.includes('nominatim')),J.ROUNDS,'every server was asked, the first two twice');
 const kept=new JobFinder({file,fetcher,stagger:20,random:()=>0});assert.equal(kept.state.settings.on,true,'settings saved');assert.equal(kept.state.places.length,0);
 busy=false;const p=await kept.suggest();assert.ok(p,'the next tip loads the places from the server that answers');
 fs.rmSync(dir,{recursive:true,force:true});
});
test('Uzbekistan or the world: no location needed, a city per search with its name in the tip, a new city when one is used up',async()=>{
 const {dir,file}=tmp();const tips=[];
 const fetcher=async(url,init)=>Response.json(around(init));
 let r=0;const f=new JobFinder({file,fetcher,random:()=>((r=(r+0.37)%1)),onTip:p=>tips.push(p)});
 const view=await f.configure({on:true,scope:'uz'});
 assert.equal(view.settings.place,null);assert.ok(J.AREAS.uz.some(a=>a.name===view.area),'a city of Uzbekistan');assert.equal(view.places,2);
 assert.equal(tips.length,1);assert.ok(tips[0].text.includes(view.area),'the tip names the city');assert.equal(f.state.places[0].phone,'+1 555','the ones with a phone first');
 await f.suggest();const third=await f.suggest();assert.ok(third,'the city was used up: another one');assert.notEqual(f.view().area,view.area);
 assert.equal(f.state.areas.length,2);
 const world=await f.configure({scope:'world'});assert.ok(J.AREAS.world.some(a=>a.name===world.area),'a city of the world');
 fs.rmSync(dir,{recursive:true,force:true});
});
test('a location fix gets a name from the map; without one the city of the internet address is used, marked as rough',async()=>{
 const {dir,file}=tmp();const asked=[];
 const fetcher=async(url)=>{asked.push(url);if(url.includes('/reverse'))return Response.json({address:{suburb:'Yunusobod',city:'Toshkent'}});if(url===J.IPGEO)return Response.json({latitude:'41.31',longitude:'69.28',city:'Tashkent'});return Response.json(AREA);};
 const f=new JobFinder({file,fetcher});
 let v=await f.configure({point:{lat:41.3,lon:69.2}});assert.equal(v.settings.place.label,'Yunusobod, Toshkent');assert.equal(v.settings.scope,'near');assert.match(asked[0],/reverse.*lat=41\.3&lon=69\.2/);
 v=await f.configure({rough:true});assert.equal(v.settings.place.label,'Tashkent (taxminan)');assert.equal(v.settings.place.lat,41.31);
 await assert.rejects(f.configure({point:{lat:500,lon:1}}),/noto‘g‘ri/);
 assert.equal(f.state.settings.geo,false);f.allowLocation();assert.equal(new JobFinder({file,fetcher}).state.settings.geo,true,'the yes is kept');
 fs.rmSync(dir,{recursive:true,force:true});
});
test('three days after "Bog‘landim" NurimAI asks once how it went, in the daytime',async()=>{
 const {dir,file}=tmp();let now=new Date(2026,11,3,11,0).getTime();const tips=[];
 const f=new JobFinder({file,fetcher:async url=>Response.json(url.includes('nominatim')?[{display_name:'X',lat:'41.3',lon:'69.2'}]:AREA),now:()=>now,random:()=>0.99,onTip:p=>tips.push(p)});
 await f.configure({on:true,address:'Toshkent',perDay:1});const p=await f.suggest();f.setStatus(p.id,'contacted');tips.length=0;
 now+=2*86400000;await f.tick();assert.ok(!tips.some(t=>/bog‘langaningizga/.test(t.text)),'not before 3 days');
 now+=2*86400000;await f.tick();assert.match(tips.at(-1).text,/«.+» bilan bog‘langaningizga 3 kun bo‘ldi/);
 await f.tick();assert.equal(tips.filter(t=>/bog‘langaningizga/.test(t.text)).length,1,'once');
 fs.rmSync(dir,{recursive:true,force:true});
});
test('an older jobs.json with a spot keeps searching near it',()=>{
 const {dir,file}=tmp();fs.writeFileSync(file,JSON.stringify({settings:{on:true,place:{label:'X',lat:41.3,lon:69.2},radius:1500,categories:['barber'],perDay:2},places:[],fetchedAt:0,inbox:[],schedule:{day:'',times:[],fired:0}}));
 assert.equal(new JobFinder({file}).state.settings.scope,'near');fs.writeFileSync(file,JSON.stringify({settings:{on:false,place:null}}));assert.equal(new JobFinder({file}).state.settings.scope,'uz');
 fs.rmSync(dir,{recursive:true,force:true});
});
