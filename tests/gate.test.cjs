const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
// ux7umid7.github.io/NurimAI is for testing only: visitors go to the same page on ai.ustozimnurim.uz; the app's own pages and testers stay.
const {target,REAL}=require('../docs/app/lib/gate.js');
const at=(href)=>{const u=new URL(href);return {hostname:u.hostname,pathname:u.pathname,search:u.search,hash:u.hash};};
const memory=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),m};};
test('a visitor of the GitHub Pages copy goes to the same page on the real site',()=>{
 const s=memory();assert.equal(REAL,'https://ai.ustozimnurim.uz');
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/'),s),'https://ai.ustozimnurim.uz/');
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI'),s),'https://ai.ustozimnurim.uz/');
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/?x=1#top'),s),'https://ai.ustozimnurim.uz/app/?x=1#top');
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/live.html'),s),'https://ai.ustozimnurim.uz/app/live.html');
});
test('the app’s own pages and a tester stay on the test site; other hosts are never touched',()=>{
 const s=memory();
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/live.html?from=desktop'),s),''); // the desktop app's live window
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/live.html#tgWebAppData=query_id%3D1&tgWebAppVersion=8.0'),s),''); // Telegram's mini app
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/?test'),s),'');assert.equal(s.m.get('nurim.test'),'1');
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/'),s),''); // remembered in this browser
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/?test=0'),s),'https://ai.ustozimnurim.uz/?test=0');assert.equal(s.m.has('nurim.test'),false);
 for(const href of ['https://ai.ustozimnurim.uz/app/','https://localhost/index.html','http://127.0.0.1:8787/app/','https://ux7umid7.github.io.evil.example/NurimAI/'])assert.equal(target(at(href),memory()),'',href);
 assert.equal(target(at('https://ux7umid7.github.io/NurimAI/app/'),{getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');},removeItem(){}}),'https://ai.ustozimnurim.uz/app/'); // no storage: still a visitor
});
test('every page loads the gate first, and the phone app caches it',()=>{
 const root=path.join(__dirname,'..');
 for(const [page,src] of [['docs/index.html','app/lib/gate.js'],['docs/app/index.html','lib/gate.js'],['docs/app/live.html','lib/gate.js']]){
  const html=fs.readFileSync(path.join(root,page),'utf8');const first=html.indexOf('<script');assert.equal(html.indexOf(`<script src="${src}"></script>`),first,page);
 }
 const sw=fs.readFileSync(path.join(root,'docs/app/sw.js'),'utf8');assert.ok(sw.includes("'lib/gate.js'"));assert.ok(sw.includes("url.pathname.endsWith('/lib/gate.js')) { event.respondWith(fetch(event.request.url, { cache: 'no-cache' })")); // network first: a change reaches an installed app at once
});
