const test=require('node:test');const assert=require('node:assert/strict');
// The answer comes in the question's language: Russian and English questions get a note for the AI (the eval showed a
// Russian question answered in Uzbek); Uzbek in Latin or Cyrillic letters stays Uzbek.
const P=require('../src/shared/prompt.js');const {Router}=require('../src/router.cjs');const {defaults}=require('../src/store.cjs');
test('the language of the answer follows the question; Uzbek in either alphabet stays Uzbek',()=>{
 for(const [q,lang] of [['Привет! Что такое фотосинтез? Ответь коротко','ru'],['Почему небо голубое?','ru'],['What is photosynthesis? Please answer briefly','en'],['How do I solve this equation?','en'],
  ['Фотосинтез нима? Тушунтириб беринг',null],['Салом, қандай ёрдам берасан?',null],['Fotosintez nima?',null],["'Book' so'zini o'zbekchaga tarjima qil",null],["'I goes to school' gapidagi xatoni tuzat",null],['2+2',null],['Ok',null],['Salom!',null]])
  assert.equal(P.replyLanguage(q),lang,q);
 assert.equal(P.withLanguage('Savol','Fotosintez nima?'),'Savol');assert.equal(P.withLanguage('Почему небо голубое?'),'Почему небо голубое?\n\n(Ответь на русском языке.)');
 assert.match(P.INSTRUCTION,/ruscha savolga — ruscha, inglizcha savolga — inglizcha/);
});
test('the router adds the note after memory and help notes, and decides it from the user\'s own words',async()=>{
 const sent=[];const router=new Router({fetcher:async(_u,o)=>{sent.push(JSON.parse(o.body).contents.at(-1).parts.at(-1).text);return Response.json({candidates:[{content:{parts:[{text:'Ответ'}]},finishReason:'STOP'}]});}});
 const settings={...defaults(),keys:{Gemini:'g',Groq:'',OpenRouter:''},free:{Gemini:true}};
 await router.ask(settings,[],'Что такое дробь?',undefined,[],{memory:['8-sinf']});assert.ok(sent[0].endsWith('(Ответь на русском языке.)'));assert.match(sent[0],/8-sinf/);
 await router.ask(settings,[],'Kasr nima?');assert.equal(sent[1],'Kasr nima?');
});
test('only Uzbek, Russian and English: any other language gets an Uzbek answer, an Uzbek question quoting one stays Uzbek',()=>{
 for(const q of ['Fotosentez nedir? Nasıl olur?','Was ist Photosynthese und warum ist sie wichtig?','Pourquoi le ciel est bleu?','¿Qué es la fotosíntesis?','Фотосинтез дегеніміз не? Түсіндіріп беріңіз','ما هو التمثيل الضوئي؟','光合作用是什么？'])
  assert.equal(P.languageNote(q),'(Bu savol o‘zbek, rus yoki ingliz tilida emas: javobni o‘zbek tilida yoz.)',q);
 for(const [q,note] of [['你好 nima degani?',''],['Фотосинтез нима? Тушунтириб беринг',''],['Почему небо голубое?','(Ответь на русском языке.)'],['What is the difference between a café and a restaurant?','(Answer in English.)'],['Salom!','']])assert.equal(P.languageNote(q),note,q);
 assert.match(P.INSTRUCTION,/faqat uch tilda javob berasan: o‘zbek, rus va ingliz/);assert.match(P.INSTRUCTION,/Bitta javob ichida tilni almashtirma/);
 // A voice question: what was heard first, then the answer in the language spoken (one text for the apps and the bot).
 assert.match(P.VOICE_QUESTION,/«Savolingiz: …»/);assert.match(P.VOICE_QUESTION,/ruscha bo‘lsa — ruscha, inglizcha bo‘lsa — inglizcha; boshqa tilda bo‘lsa — o‘zbekcha/);
 assert.equal(P.HEARD.exec('**Savolingiz:** «Chorsuga qancha vaqtda boraman?»')[1],'Chorsuga qancha vaqtda boraman?');
});
test('a time or date question gets NurimAI\'s clock as a file and never comes from the answer cache',async()=>{
 const sent=[];const now=Date.parse('2026-12-05T06:41:00Z');const router=new Router({now:()=>now,answers:require('../src/router.cjs').memoryAnswers(),fetcher:async(_u,o)=>{sent.push(JSON.parse(o.body).contents.at(-1).parts.at(-1).text);return Response.json({candidates:[{content:{parts:[{text:'Shanba.'}]},finishReason:'STOP'}]});}});
 const settings={...defaults(),keys:{Gemini:'g',Groq:'',OpenRouter:''},free:{Gemini:true}};
 for(let i=0;i<2;i++)assert.equal((await router.ask(settings,[],'Bugun qaysi kun?',undefined,[],{cache:true,search:false})).cached,undefined);
 assert.equal(sent.length,2);assert.match(sent[0],/Biriktirilgan fayl: Hozirgi vaqt \(NurimAI soati\)[\s\S]*Toshkent: 2026-yil 5-dekabr, shanba, soat 11:41/);
 await router.ask(settings,[],'Kasr nima?',undefined,[],{search:false});assert.doesNotMatch(sent[2],/NurimAI soati/);
});
test('tiniq javob: one Uzbek apostrophe style, no "Albatta!" opener or "Yana savol bo‘lsa" closer; code, links and tool calls untouched',()=>{
 assert.equal(P.polish("Albatta! Fotosintez — o'simliklar oziqlanishi. Ma'lumot uchun: kislorod ajraladi.\n\nYana savollaringiz bo'lsa, bemalol so'rang!",'Fotosintez nima?'),'Fotosintez — o‘simliklar oziqlanishi. Ma’lumot uchun: kislorod ajraladi.');
 assert.equal(P.polish('Ajoyib savol! O`zbekistonda 12 ta viloyat bor.','Nechta viloyat?'),'O‘zbekistonda 12 ta viloyat bor.');
 assert.equal(P.polish("Albatta, bunday emas: g'isht qizil.",'?'),'Bunday emas: g‘isht qizil.');
 for(const kept of ["```js\nconst s = 'o'zbek';\n```","Havola: https://example.com/o'z","<nurim-tool>{\"tool\":\"read\",\"path\":\"Maktab/o'quv.txt\"}</nurim-tool>","`o'zgaruvchi`"])assert.equal(P.polish(kept,'savol'),kept);
 assert.equal(P.polish("Of course! It's simple.",'What is photosynthesis? Please explain'),"Of course! It's simple.",'English answers keep their own punctuation');
 assert.equal(P.polish('Albatta!','?'),'Albatta!','an answer that is only the opener stays');
});
test('the router polishes chat answers, but not document plans or a game\'s JSON',async()=>{
 const answer="Albatta! O'simlik.\n\nYana savol bo'lsa, so'rang.";const router=new Router({fetcher:async()=>Response.json({candidates:[{content:{parts:[{text:answer}]},finishReason:'STOP'}]})});
 const settings={...defaults(),keys:{Gemini:'g',Groq:'',OpenRouter:''},free:{Gemini:true}};
 assert.equal((await router.ask(settings,[],'Nima bu?')).text,'O‘simlik.');
 assert.equal((await router.ask(settings,[],'Reja tuz',undefined,[],{long:true,search:false})).text,answer.trim());
 assert.equal((await router.ask(settings,[],'Savol tuz',undefined,[],{polish:false,search:false})).text,answer.trim());
});
