const {test,expect,_electron:electron}=require('@playwright/test');const path=require('node:path');const fs=require('node:fs');const os=require('node:os');
// Ish topish on the computer (QA data, no network): set a spot, get a place beside the pet, a red badge, an offer and a status.
test('Ish topish: a nearby place without a website shows beside the pet, counts in the red badge and gets an offer and a status',async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'nurim-ui-'));
 const app=await electron.launch({args:[path.resolve(__dirname,'../..'),'--qa'],env:{...process.env,NURIMAI_QA_PROFILE:profile},timeout:30000});
 try{
  await expect.poll(()=>app.windows().some(w=>w.url().endsWith('/index.html')),{timeout:20000}).toBeTruthy();const page=app.windows().find(w=>w.url().endsWith('/index.html'));await page.locator('#question').waitFor();
  await expect(page.locator('#jobs-badge')).toBeHidden();
  await page.locator('#jobs').click();await expect(page.locator('#jobs-dialog')).toBeVisible();await expect(page.locator('#jobs-setup')).toHaveAttribute('open','');
  await page.locator('#jobs-save').click();await expect(page.locator('#jobs-error')).toBeHidden();
  await page.locator('#jobs-on').check();await page.locator('#jobs-save').click();await expect(page.locator('#jobs-error')).toContainText('manzilni kiriting');
  await page.locator('#jobs-address').fill('Toshkent, Chilonzor');await page.locator('#jobs-now').click();
  const card=page.locator('.job-card').first();await expect(card).toContainText(/Sinov (sartaroshxonasi|kafe)/);await expect(page.locator('.job-card')).toHaveCount(1);
  await expect(page.locator('#jobs-sub')).toContainText('2 ta joy topilgan');
  await expect.poll(()=>app.windows().some(w=>w.url().endsWith('/tip.html')),{timeout:10000}).toBeTruthy();
  const tip=app.windows().find(w=>w.url().endsWith('/tip.html'));await expect(tip.locator('#text')).toContainText('sayti ham, Telegram’i ham yo‘q');await expect.poll(()=>tip.evaluate(()=>window.innerHeight>=document.getElementById('tip').offsetHeight+10),{timeout:5000}).toBe(true);await tip.waitForTimeout(500);await tip.screenshot({path:'test-results/desktop-jobs-tip.png'}); // the window fits the card (no cut-off buttons)
  await expect(page.locator('#jobs-badge')).toHaveText('1');
  await card.getByRole('button',{name:/Taklif matni/}).click();await expect(card.locator('textarea')).toHaveValue(/sinov taklifi/);
  await card.locator('select').selectOption('contacted');await expect(page.locator('.job-card').first().locator('select')).toHaveValue('contacted');
  await page.screenshot({path:'test-results/desktop-jobs.png'});
  await page.locator('#close-jobs').click();await page.locator('#jobs').click();await expect(page.locator('#jobs-badge')).toBeHidden(); // opening the list reads it
  await page.locator('#jobs-now').click();await expect(page.locator('.job-card')).toHaveCount(2);
  await page.locator('#jobs-now').click();await expect(page.locator('#jobs-error')).toContainText('Yangi joy qolmadi');
  const saved=JSON.parse(fs.readFileSync(path.join(profile,'jobs.json'),'utf8'));expect(saved.settings.on).toBe(true);expect(saved.inbox.map(i=>i.place.name).sort()).toEqual(['Sinov kafe','Sinov sartaroshxonasi']);
 }finally{await app.close();fs.rmSync(profile,{recursive:true,force:true});}
});
