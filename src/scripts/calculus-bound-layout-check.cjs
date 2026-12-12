const {chromium}=require('playwright');
const {chooseCalculator}=require('./calculator-page.cjs');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}),page=await context.newPage();await page.goto('http://localhost:5173/?preview=1');
 await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');
 const root=page.getByRole('region',{name:'微积分工作区',exact:true});await root.getByRole('combobox',{name:'选择运算',exact:true}).click();await root.getByRole('option',{name:'定积分',exact:true}).click();await root.getByRole('textbox',{name:'原始函数',exact:true}).fill('x^2');await root.getByRole('button',{name:'计算定积分',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.calculus-results').getAttribute('aria-busy')==='false');
 for(const [width,height] of [[390,844],[844,390]]){
  await page.setViewportSize({width,height});const toggle=root.getByRole('button',{name:'区间调节',exact:true}),variable=root.getByRole('textbox',{name:'积分变量',exact:true}),input=root.getByRole('textbox',{name:'原始函数',exact:true});
  const t=await toggle.boundingBox(),v=await variable.boundingBox();assert(t.x>=v.x+v.width&&Math.abs(t.y-v.y)<6);assert((await toggle.getAttribute('class')).includes('liquid-glass-button'));
  const field=await input.boundingBox(),glyph=await root.locator('.integral-glyph').boundingBox(),dx=await root.getByLabel('积分微分项').boundingBox();assert(glyph.x+glyph.width<field.x);assert(dx.x>=field.x+field.width);assert.equal(await input.evaluate(e=>getComputedStyle(e).borderTopStyle),'solid');assert(await root.locator('.integral-glyph').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))<=42);
  if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();const slider=root.getByRole('slider',{name:'上限滑动条',exact:true});await slider.scrollIntoViewIfNeeded();assert.equal(await slider.evaluate(e=>getComputedStyle(e).touchAction),'none');
  await root.getByRole('button',{name:'上限增加上限',exact:true}).click();assert.equal(await slider.getAttribute('max'),'20');await root.getByRole('button',{name:'上限减小上限',exact:true}).click();assert.equal(await slider.getAttribute('max'),'10');const row=slider.locator('..');assert.equal(await row.locator('button').first().innerText(),'−∞');assert.equal(await row.locator('button').last().innerText(),'+∞');const before=await slider.boundingBox(),cardHeight=await root.locator('.calculus-results').evaluate(e=>e.getBoundingClientRect().height),cdp=await context.newCDPSession(page);
  const min=+(await slider.getAttribute('min')),max=+(await slider.getAttribute('max')),value=+(await slider.inputValue()),x=before.x+10+(before.width-20)*(value-min)/(max-min),y=before.y+before.height/2;
  const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});await touch('touchStart',x,y);
  for(let i=1;i<=10;i++){await touch('touchMove',Math.min(before.x+before.width-12,x+i*3),y+(i%2?2:-2));if(i%3===0)await page.waitForTimeout(250);const current=await slider.boundingBox();assert(Math.abs(current.y-before.y)<1.5,`slider drift ${current.y-before.y}`);assert(Math.abs((await root.locator('.calculus-results').evaluate(e=>e.getBoundingClientRect().height))-cardHeight)<1.5);}
  await touch('touchEnd',x,y);await page.waitForTimeout(500);assert(Math.abs((await slider.boundingBox()).y-before.y)<1.5);assert.equal(await root.locator('.calculus-stale').count(),0);assert.equal(await root.getByRole('alert').count(),0);await cdp.detach();
  await root.locator('.corner-math-field').screenshot({path:`artifacts/calculus-integral-input-${width}.png`});
 }
 console.log('PASS glass interval button beside variable; bordered integrand with external integral/dx; smaller glyph; touch dragging including async updates preserves slider/card geometry in portrait and landscape');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});

