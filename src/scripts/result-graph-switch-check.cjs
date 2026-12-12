const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseCalculator}=require('./calculator-page.cjs');
const {setGraphVisible}=require('./graph-visibility.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();
   for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(viewport);
    for(const [name,resultSelector,graphSelector] of [['微积分','.calculus-results','#calculus-graph'],['方程求解','.equation-results','#equation-graph'],['函数展开','.expansion-workbench .analysis-results','#expansion-graph'],['傅里叶变换','.calculator-entry-column>.module-result','#fourier-graph']]){
     await chooseCalculator(page,name);await setGraphVisible(page,false);
     const result=page.locator(resultSelector),resultNode=await result.elementHandle(),before=await result.innerText();assert(await result.isVisible());
     const control=result.getByRole('switch',{name:'显示图像',exact:true});assert.equal(await control.locator('.glass-face').count(),1);assert.equal(await page.locator('.graph-toggle-row').count(),0);
     const resultBox=await result.boundingBox(),controlBox=await control.boundingBox();assert(controlBox.x>=resultBox.x&&controlBox.x+controlBox.width<=resultBox.x+resultBox.width+1);assert(controlBox.x+controlBox.width>=resultBox.x+resultBox.width-26);assert(controlBox.y>=resultBox.y&&controlBox.y<=resultBox.y+26);
     assert.equal(await page.getByRole('button',{name:'结果',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'图像',exact:true}).count(),0);assert.equal(await page.locator(graphSelector).count(),0);
     await setGraphVisible(page,true);assert(await page.locator(graphSelector).isVisible());assert(await result.isVisible());assert.equal(await result.innerText(),before);assert(await result.evaluate((element,node)=>element===node,resultNode));
     if(name==='微积分'){await page.getByRole('textbox',{name:'原始函数',exact:true}).fill('x^3');await page.getByRole('button',{name:'预览不定积分',exact:true}).click();assert.equal(await page.getByRole('switch',{name:'显示图像'}).getAttribute('aria-checked'),'true');assert((await result.innerText()).includes('x^3'));}
     if(name==='方程求解'){await page.getByRole('button',{name:'预览求解',exact:true}).click();assert.equal(await page.getByRole('switch',{name:'显示图像'}).getAttribute('aria-checked'),'true');}
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
     if(viewport.width===390){await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`artifacts/results-graph-${theme}-${name==='微积分'?'calculus':name==='方程求解'?'equations':name==='数列与级数'?'sequence':name==='函数展开'?'expansion':'fourier'}.png`});}
     const after=await result.innerText();await setGraphVisible(page,false);assert(await result.isVisible());assert.equal(await result.innerText(),after);assert.equal(await page.locator(graphSelector).count(),0);
    }
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: results remain mounted and visible; graph is an independent switch on all four applicable calculator pages; submissions retain graph choice; results/source survive toggles; portrait/landscape/desktop and all themes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
