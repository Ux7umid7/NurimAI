const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
// The hero picker: Lumi (default) or Nurlee; each mood picture comes from the hero's own folder, or its main picture when it has none.
// The corner hero's look: 2D pictures (default) or 3D clips.
function load(stored){const store=new Map(stored?[['nurim.character',stored]]:[]);const ctx={localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v))}};ctx.window=ctx;vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/shared/character.js'),'utf8'),ctx);return {C:ctx.NurimCharacter,store};}
test('Lumi is the default; a picked hero is kept; unknown names are ignored',()=>{
 const {C,store}=load();assert.equal(C.get(),'pufak');assert.equal(C.set('ustoz'),'ustoz');assert.equal(store.get('nurim.character'),'ustoz');assert.equal(C.get(),'ustoz');
 assert.equal(C.set('dragon'),'ustoz');assert.equal(load('dragon').C.get(),'pufak');assert.deepEqual([C.info().name,C.info('pufak').name],['Nurlee','Lumi']);
});
test('the corner hero is 2D by default; 3D plays the clips of the picked hero; unknown looks are ignored',()=>{
 const {C,store}=load();assert.equal(C.look(),'2d');assert.equal(C.clips(),'');assert.equal(C.clips('ustoz'),'');
 assert.equal(C.setLook('3d'),'3d');assert.equal(store.get('nurim.look'),'3d');assert.equal(C.clips(),'nur');assert.equal(C.clips('ustoz'),'ustoz3d');
 assert.equal(C.setLook('4d'),'3d');store.set('nurim.look','vr');assert.equal(C.look(),'2d');assert.equal(C.get(),'pufak'); // the look never changes the hero
});
test('pictures come from the hero\'s folder, and a mood it has no picture for shows its main one',()=>{
 const {C}=load('ustoz');
 assert.equal(C.src('avatar','../assets/'),'../assets/ustoz/avatar.webp');assert.equal(C.src('think'),'ustoz/think.webp');assert.equal(C.src('hero'),'ustoz/ustoz.webp');assert.equal(C.src('nonsense'),'ustoz/ustoz.webp');
 assert.equal(C.src('think','','pufak'),'pufak/think.webp');assert.equal(C.src('hero','','pufak'),'pufak/pufak.webp');assert.equal(C.src('nonsense','','pufak'),'pufak/pufak.webp');
});
test('Nurlee has a sticker for every mood Lumi has',()=>{const {C}=load();assert.deepEqual([...C.info('ustoz').moods],[...C.info('pufak').moods]);});
test('every picture a hero lists exists in the desktop assets and in the phone app, and the phone caches them',()=>{
 const {C}=load();const root=path.join(__dirname,'..');const sw=fs.readFileSync(path.join(root,'docs/app/sw.js'),'utf8');
 for(const h of Object.values(C.LIST))for(const m of [...h.moods,'hero']){const rel=C.src(m,'',h.id);assert.ok(fs.existsSync(path.join(root,'assets',rel)),rel);assert.ok(fs.existsSync(path.join(root,'docs/app',rel)),rel);}
 for(const f of ['lib/character.js','ustoz/ustoz.webp','ustoz/avatar.webp'])assert.ok(sw.includes(`'${f}'`),f);
 for(const m of ['think','happy','wave','talk','sad'])for(const h of ['pufak','ustoz'])assert.ok(sw.includes(`'${h}/${m}.webp'`),`${h}/${m}`); // the moods the phone shows first work offline for both heroes
 for(const h of Object.values(C.LIST))for(const f of ['still.png',...['idle','think','happy','wave','sleep','sad','catch','talk','listen'].map(m=>`${m}.webm`)])assert.ok(fs.existsSync(path.join(root,'assets',h.clips,f)),`${h.clips}/${f}`); // the pet's 3D clips
});
test('every hero\'s pictures and clips are packed into the desktop app',()=>{
 const {C}=load();const builder=fs.readFileSync(path.join(__dirname,'../electron-builder.cjs'),'utf8');
 for(const h of Object.values(C.LIST))for(const dir of [h.art,h.clips].filter(Boolean))assert.ok(builder.includes(`'assets/${dir}/**/*'`),`assets/${dir} must be in electron-builder files`);
});
