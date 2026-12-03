const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
// Ish topish: nearby places with no website or Telegram on OpenStreetMap, suggested a few times a day with an unread count.
const J=require('../src/shared/jobs.js');const {JobFinder}=require('../src/jobs.cjs');
const node=(id,lat,lon,tags)=>({type:'node',id,lat,lon,tags});
const AREA={elements:[
 node(1,41.3005,69.2,{name:'Barber Ali',shop:'hairdresser',phone:'+998 00 000 00 01','addr:street':'Bunyodkor','addr:housenumber':'5'}),
 node(2,41.302,69.2,{name:'Choyxona',amenity:'cafe'}),
 node(3,41.301,69.2,{name:'Saytli',shop:'clothes',website:'https://example.uz'}),
 node(4,41.301,69.201,{name:'Telegramli',shop:'florist','contact:telegram':'@x'}),
 node(5,41.303,69.2,{name:'REDTAG',shop:'clothes'}),node(6,41.31,69.21,{name:'REDTAG',shop:'clothes'}),
 node(7,41.304,69.2,{name:'Brendli',shop:'shoes',brand:'X'}),node(8,41.305,69.2,{shop:'kiosk'}),
 {type:'way',id:9,center:{lat:41.3001,lon:69.2001},tags:{name:'Avto Usta',shop:'car_repair'}}]};

test('the map query asks only for named places of the chosen kinds around the spot',()=>{
 const q=J.overpassQuery({lat:41.3,lon:69.2,radius:1000,categories:['barber','auto']});
 assert.match(q,/nwr\(around:1000,41\.300000,69\.200000\)\["name"\]\["shop"~"\^\(hairdresser\|barber\)\$"\];/);assert.match(q,/car_repair/);assert.doesNotMatch(q,/cafe/);assert.match(q,/out tags center 400;/);
});
test('places with a website, Telegram, a brand or several branches (a chain) are left out; the rest come nearest first',()=>{
 const places=J.parsePlaces(AREA,{lat:41.3,lon:69.2});
 assert.deepEqual(places.map(p=>p.name),['Avto Usta','Barber Ali','Choyxona']);
 const barber=places[1];assert.equal(barber.kind,'Sartaroshxona');assert.equal(barber.address,'Bunyodkor, 5');assert.equal(barber.phone,'+998 00 000 00 01');assert.equal(barber.id,'n1');assert.equal(places[0].id,'w9');
 assert.ok(barber.distance>40&&barber.distance<70,'about 56 m');
});
test('a spot can be typed as coordinates or pasted as a Google or Yandex Maps link',()=>{
 assert.deepEqual(J.coordinates('41.2756, 69.2034'),{lat:41.2756,lon:69.2034});
 assert.deepEqual(J.coordinates('https://www.google.com/maps/place/X/@41.3111,69.2797,17z'),{lat:41.3111,lon:69.2797});
 assert.deepEqual(J.coordinates('https://yandex.uz/maps/10335/tashkent/?ll=69.279737%2C41.311151&z=16'),{lat:41.311151,lon:69.279737});
 assert.equal(J.coordinates('Toshkent, Chilonzor'),null);
});
test('tips come at random moments between 10:00 and 19:00, at least 45 minutes apart; the next place is a near, unseen one',()=>{
 let seed=7;const random=()=>((seed=(seed*16807)%2147483647)/2147483647);const day=Date.UTC(2026,11,3);
 const times=J.dayTimes(day,5,random);assert.equal(times.length,5);
 for(const [i,t] of times.entries()){assert.ok(t>=day+10*3600000&&t<=day+19*3600000);if(i)assert.ok(t-times[i-1]>=45*60000);}
 const places=J.parsePlaces(AREA,{lat:41.3,lon:69.2});assert.equal(J.nextPlace(places,new Set(['w9','n1','n2'])),null);assert.equal(J.nextPlace(places,new Set(['w9','n1']),()=>0).id,'n2');
 const links=J.links(places[1]);assert.match(links.yandex,/pt=69\.2,41\.3005/);assert.match(links.google,/query=41\.3005,69\.2/);assert.match(links.search,/q=Barber%20Ali/);assert.equal(links.osm,'https://www.openstreetmap.org/node/1');
 assert.match(J.tipText(places[1]),/«Barber Ali» — sartaroshxona, \d+ m narida/);assert.match(J.offerPrompt(places[1]),/«Barber Ali» \(Sartaroshxona, Bunyodkor, 5\)[\s\S]*\[Ismingiz\]/);
});
test('the finder looks up the spot, loads places, suggests them on schedule, counts unread ones and keeps everything on disk',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nurim-jobs-')),file=path.join(dir,'jobs.json');let now=new Date(2026,11,3,9,0).getTime();const calls=[],tips=[],changes=[];
 const fetcher=async(url,init)=>{calls.push(url);return Response.json(url.includes('nominatim')?[{display_name:'Chilonzor 9-kvartal, Toshkent, O‘zbekiston',lat:'41.3',lon:'69.2'}]:AREA);};
 const make=()=>new JobFinder({file,fetcher,now:()=>now,random:()=>0.5,onTip:p=>tips.push(p),onChange:v=>changes.push(v)});
 const f=make();await assert.rejects(f.configure({on:true}),/manzilni kiriting/);
 const view=await f.configure({on:true,address:'Chilonzor 9-kvartal',radius:1000,perDay:2,categories:['barber','food','auto']});
 assert.equal(view.settings.place.label,'Chilonzor 9-kvartal, Toshkent, O‘zbekiston');assert.equal(view.places,3);assert.match(calls[0],/nominatim.*countrycodes=uz/);assert.match(calls[1],/overpass/);
 assert.equal(await f.tick(),null,'nothing before 10:00');
 const plan=f.plan();now=plan.times[0]+1000;const first=await f.tick();assert.ok(first);assert.equal(tips.length,1);assert.match(tips[0].text,/narida/);assert.equal(f.unread,1);
 assert.equal(await f.tick(),null,'one tip per moment');now=plan.times[1]+1000;await f.tick();assert.equal(f.unread,2);
 assert.equal(changes.at(-1).unread,2);assert.equal(changes.at(-1).inbox.length,2);
 const again=make();assert.equal(again.unread,2,'kept on disk');assert.equal(again.view().inbox[0].links.yandex.startsWith('https://yandex.uz/maps/'),true);
 again.readAll();assert.equal(again.unread,0);again.setStatus(first.id,'contacted');assert.equal(again.view().inbox.find(i=>i.id===first.id).status,'contacted');assert.throws(()=>again.setStatus(first.id,'x'));
 again.saveOffer(first.id,'Assalomu alaykum!');assert.equal(again.view().inbox.find(i=>i.id===first.id).offer,'Assalomu alaykum!');
 await again.suggest();assert.equal(await again.suggest(),null,'all three suggested: no more');
 assert.equal(calls.filter(u=>u.includes('overpass')).length,1,'places are loaded once a week, not at every tip');
 await again.configure({radius:3000});assert.equal(calls.filter(u=>u.includes('overpass')).length,2,'a new radius reloads them');
 await assert.rejects(again.configure({categories:[]}),/Kamida bitta/);
 fs.rmSync(dir,{recursive:true,force:true});
});
test('three days after "Bog‘landim" NurimAI asks once how it went, in the daytime',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nurim-jobs-')),file=path.join(dir,'jobs.json');let now=new Date(2026,11,3,11,0).getTime();const tips=[];
 const f=new JobFinder({file,fetcher:async url=>Response.json(url.includes('nominatim')?[{display_name:'X',lat:'41.3',lon:'69.2'}]:AREA),now:()=>now,random:()=>0.99,onTip:p=>tips.push(p)});
 await f.configure({on:true,address:'Toshkent',perDay:1});const p=await f.suggest();f.setStatus(p.id,'contacted');tips.length=0;
 now+=2*86400000;await f.tick();assert.ok(!tips.some(t=>/bog‘langaningizga/.test(t.text)),'not before 3 days');
 now+=2*86400000;await f.tick();assert.match(tips.at(-1).text,/«.+» bilan bog‘langaningizga 3 kun bo‘ldi/);
 const count=tips.length;await f.tick();assert.equal(tips.filter(t=>/bog‘langaningizga/.test(t.text)).length,1,'once');void count;
 fs.rmSync(dir,{recursive:true,force:true});
});
