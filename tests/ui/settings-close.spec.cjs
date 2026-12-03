const {test,expect,_electron:electron}=require('@playwright/test');const path=require('node:path');const fs=require('node:fs');const os=require('node:os');
// Settings: small round hero pictures inside the dialog; ✕, a click outside and Escape close it from any scroll position;
// it opens again at the top; on a narrow window the two heroes sit side by side under the label.
test('Settings: hero pictures stay small and inside, the dialog closes every way and reopens at the top, the picker fits narrow windows',async()=>{
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'nurim-ui-'));
 const app=await electron.launch({args:[path.resolve(__dirname,'../..'),'--qa'],env:{...process.env,NURIMAI_QA_PROFILE:profile},timeout:30000});
 try{
  await expect.poll(()=>app.windows().some(w=>w.url().endsWith('/index.html')),{timeout:20000}).toBeTruthy();const page=app.windows().find(w=>w.url().endsWith('/index.html'));await page.locator('#question').waitFor();
  const dialog=page.locator('#settings-dialog'),scroll=page.locator('#settings-dialog .settings-scroll');
  const inside=async()=>{const d=await dialog.boundingBox();for(const img of await page.locator('#character-choice img').all()){const b=await img.boundingBox();expect(b.width).toBeLessThanOrEqual(42);expect(b.y).toBeGreaterThanOrEqual(d.y);expect(b.y+b.height).toBeLessThanOrEqual(d.y+d.height);}};
  await page.locator('#settings').click();await expect(dialog).toBeVisible();await inside();
  // A real mouse on a frameless window: the title bar and sidebar are Windows drag areas; nothing in a dialog may be one.
  for(const sel of ['#settings-dialog','#close-settings','#close-jobs','#close-history']){const region=await page.locator(sel).evaluate(el=>getComputedStyle(el).getPropertyValue('-webkit-app-region')||getComputedStyle(el).getPropertyValue('app-region'));expect(region,sel).toBe('no-drag');}
  await scroll.evaluate(el=>el.scrollTop=el.scrollHeight);await page.locator('#close-settings').click();await expect(dialog).toBeHidden(); // ✕ at the bottom
  await page.locator('#settings').click();expect(await scroll.evaluate(el=>el.scrollTop)).toBe(0);await inside(); // reopens at the top
  await page.mouse.click(5,5);await expect(dialog).toBeHidden(); // a click outside
  await page.locator('#settings').click();await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
  await page.setViewportSize({width:520,height:640});await page.locator('#settings').click();
  const [a,b]=await Promise.all((await page.locator('#character-choice .char').all()).map(c=>c.boundingBox()));
  expect(Math.abs(a.y-b.y)).toBeLessThan(2);expect(Math.abs(a.width-b.width)).toBeLessThan(2); // side by side, equal
  const label=await page.locator('#character-choice > span').boundingBox();expect(label.y+label.height).toBeLessThanOrEqual(a.y+1); // the label above them
  await page.locator('#character-choice').screenshot({path:'test-results/desktop-picker-narrow.png'});
 }finally{await app.close();fs.rmSync(profile,{recursive:true,force:true});}
});
