const test=require('node:test');const assert=require('node:assert/strict');
// Ustozim Nurim platformasi: ready to connect, but off — nothing is shown or sent until PLATFORM.enabled / PLATFORM.api are set.
const P=require('../src/shared/platform.js');
test('the platform link is off for now: no course line, and the API client refuses without an address',async()=>{
 assert.equal(P.PLATFORM.enabled,false);assert.equal(P.PLATFORM.api,'');
 assert.equal(P.courseFor('Python’da ro‘yxat qanday tuziladi?'),null,'off: nothing under answers');
 await assert.rejects(P.client().me(),/hali ulanmagan/);assert.equal(P.client().ready,false);
});
test('once turned on, a question about a course topic gets the course link; other questions get none',()=>{
 const on={enabled:true};
 assert.equal(P.courseFor('Python’da ro‘yxat qanday tuziladi?',on).slug,'python-asoslari');
 assert.equal(P.courseFor('CSS’da flexbox nima?',on).slug,'html-css-asoslari');
 assert.equal(P.courseFor('JS da massiv qanday saralanadi?',on).slug,'javascript-asoslari');
 assert.equal(P.courseFor('Fotosintez nima?',on),null);assert.equal(P.courseFor('Jsonni tushuntir',on),null,'whole words only');
 assert.equal(P.courseLine(P.COURSES[0]),'🎓 Ustozim Nurim’da «Python asoslari» kursi: https://ustozimnurim.uz/kurslar/python-asoslari');
});
test('with an API address, the client calls the agreed endpoints with the learner\'s token',async()=>{
 const seen=[];const c=P.client({api:'https://api.example.uz/',token:'t',fetcher:async(url,init)=>{seen.push([url,init.method||'GET',init.headers.Authorization,init.body||'']);return Response.json({ok:true});}});
 assert.equal(c.ready,true);await c.courses();await c.me();await c.progress({kind:'quiz',topic:'Kasrlar',score:4,total:5,at:1});
 assert.deepEqual(seen.map(s=>s.slice(0,3)),[['https://api.example.uz/v1/courses','GET','Bearer t'],['https://api.example.uz/v1/me','GET','Bearer t'],['https://api.example.uz/v1/events','POST','Bearer t']]);
 assert.deepEqual(JSON.parse(seen[2][3]),{kind:'quiz',topic:'Kasrlar',score:4,total:5,at:1});
});
