const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseCalculator}=require('./calculator-page.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  const pages=['普通计算器','微积分','方程求解','数列与级数','函数展开','傅里叶变换'];
  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();
   const picker=page.getByRole('combobox',{name:'选择计算器小模块',exact:true});
   assert.equal(await page.locator('.calculator-pages > button').count(),0);assert(await picker.locator('.glass-face').count());
   for(const size of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(size);await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);
    for(const name of pages){
     await picker.click();assert.deepEqual(await page.getByRole('option').allTextContents(),pages);
     const trigger=await picker.boundingBox(),popup=await page.getByRole('listbox',{name:'选择计算器小模块'}).boundingBox();assert(Math.abs(trigger.width-popup.width)<=1);assert(popup.x>=0&&popup.x+popup.width<=size.width+1);
     assert(await page.getByRole('listbox',{name:'选择计算器小模块'}).evaluate(el=>el.scrollWidth<=el.clientWidth+1),'option text overflows');
     await page.getByRole('option',{name,exact:true}).click();assert.equal(await picker.innerText(),name);assert.equal(await picker.getAttribute('aria-expanded'),'false');
    }
    await picker.click();await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`artifacts/calculator-picker-${theme}-${size.width}.png`});await picker.press('Escape');
    assert.equal(await picker.getAttribute('aria-expanded'),'false');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
   await picker.focus();await picker.press('Enter');await picker.press('Home');await picker.press('ArrowDown');await picker.press('Enter');assert.equal(await picker.innerText(),'微积分');
   await page.getByRole('textbox',{name:'原始函数',exact:true}).fill('x^3+a');await chooseCalculator(page,'数列与级数');await chooseCalculator(page,'微积分');assert.equal(await page.getByRole('textbox',{name:'原始函数',exact:true}).inputValue(),'x^3+a');
   await picker.click();await page.locator('.calculus-results .module-panel-heading > span').click();assert.equal(await picker.getAttribute('aria-expanded'),'false');
  }
  assert.deepEqual(errors,[]);console.log('PASS: one liquid-glass calculator picker; six complete choices; popup geometry/text at 320/390/844/1280 in three themes; all page switches; keyboard/Escape/outside dismissal and draft retention.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
