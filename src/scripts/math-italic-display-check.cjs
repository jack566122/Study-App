const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(8000);
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'微积分');
 const original=page.getByRole('textbox',{name:'原始函数',exact:true});await original.fill('x^2+sin(x)');
 await page.getByRole('combobox',{name:'选择运算',exact:true}).click();await page.getByRole('option',{name:'求导',exact:true}).click();
 await page.getByRole('button',{name:'求一阶导数',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');
 const answer=page.locator('.derivative-previews output');
 assert.equal(await answer.locator('.math-variable').first().evaluate(e=>getComputedStyle(e).fontStyle),'italic');
 assert.equal(await answer.locator('.math-upright').filter({hasText:'cos'}).evaluate(e=>getComputedStyle(e).fontStyle),'normal');
 await original.click();const active=page.locator('.structured-formula input:visible').first();
 assert.equal(await active.evaluate(e=>getComputedStyle(e).fontStyle),'italic');
 await page.getByRole('button',{name:'填写原始函数',exact:true}).click();
 assert.equal(await original.inputValue(),'x^2+sin(x)');
 for(const theme of ['minimal','cyber','jelly']){
  await page.locator('.themed-workspace').evaluate((el,theme)=>el.dataset.theme=theme,theme);
  assert.equal(await answer.locator('.math-variable').first().evaluate(e=>getComputedStyle(e).fontStyle),'italic');
 }
 await page.screenshot({path:'artifacts/shared-italic-formulas.png'});
 console.log('PASS italic result/preview/editing, upright formatted function names, original expression preserved and three theme surfaces.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
