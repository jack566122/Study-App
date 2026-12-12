const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseCalculator}=require('./calculator-page.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  const enter=async()=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');};await enter();
  const root=page.getByRole('region',{name:'微积分工作区'}),source=root.getByRole('textbox',{name:'原始函数',exact:true}),text=name=>root.getByRole('textbox',{name,exact:true});
  const choose=async name=>{await root.getByRole('combobox',{name:'选择运算'}).click();await root.getByRole('option',{name,exact:true}).click();};
  const useDomain=async()=>{await root.getByRole('combobox',{name:'积分域输入方式'}).click();await root.getByRole('option',{name:'积分域表达式',exact:true}).click();};
  const settle=async()=>{await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));};
  await source.fill('cos(x)+a');await choose('定积分');await text('积分变量').fill('x');assert.equal(await root.locator('.integral-glyph').innerText(),'∫');assert.equal(await root.getByRole('status',{name:'积分微分项'}).innerText(),'dx');
  await text('上限').click();await text('上限').fill('2*pi');await text('下限').fill('-pi');assert.equal(await root.getByRole('region',{name:'数学公式编辑器'}).count(),0);assert.equal(await source.inputValue(),'cos(x)+a');
  await text('下限').fill('');assert.equal(await text('下限').inputValue(),'');await text('下限').fill('−∞');await text('上限').fill('+∞');await root.getByRole('button',{name:'预览定积分'}).click();assert((await root.getByRole('region',{name:'定积分结果'}).innerText()).includes('UI 演示'));assert.equal(await source.inputValue(),'cos(x)+a');
  await text('积分变量').fill('t');assert.equal(await root.getByRole('status',{name:'积分微分项'}).innerText(),'dt');
  await root.locator('.calculus-bound-adjustment summary').click();assert(await root.getByRole('slider',{name:'上限滑动条'}).isDisabled());await text('上限').fill('3');assert.equal(await root.getByRole('slider',{name:'上限滑动条'}).inputValue(),'3');await root.getByRole('slider',{name:'上限滑动条'}).press('ArrowRight');assert.equal(await text('上限').inputValue(),'3.1');
  await choose('不定积分');assert.equal(await root.locator('.integral-limit').count(),0);await text('积分变量').fill('z');assert.equal(await root.getByRole('status',{name:'积分微分项'}).innerText(),'dz');await choose('定积分');assert.equal(await text('上限').inputValue(),'3.1');assert.equal(await text('下限').inputValue(),'−∞');assert.equal(await text('积分变量').inputValue(),'t');
  const kinds=[['二重积分','∬','dx dy','积分区域','u^2+v^2 ≤ 4'],['三重积分','∭','dx dy dz','积分区域','x^2+y^2+z^2 ≤ 9'],['第一类曲线积分','∫','ds','积分曲线 r(t)','(t,t^2,0)'],['第二类曲线积分','∫','· dr⃗','积分曲线 r(t)','(cos(t),sin(t),0)'],['第一类曲面积分','∬','dS','积分曲面 r(u,v)','(u,v,u+v)'],['第二类曲面积分','∬','· n⃗ dS','积分曲面 r(u,v)','(u,v,0)']];
  for(const [kind,glyph,suffix,label,value] of kinds){
   await choose(kind);if(kind==='二重积分')await useDomain();assert.equal(await root.locator('.integral-glyph').innerText(),glyph);assert.equal(await root.getByRole('status',{name:'积分微分项'}).innerText(),suffix);
   const trigger=root.getByRole('button',{name:'编辑'+label,exact:true});await trigger.click();await text(label).fill(value);await root.locator('.integral-region-editor').getByRole('button',{name:'完成',exact:true}).click();await trigger.click();assert.equal(await text(label).inputValue(),value);await text(label).press('Escape');assert.equal(await root.locator('.integral-region-editor').count(),0);assert.equal(await source.inputValue(),'cos(x)+a');
   if(kind==='二重积分'){await text('积分变量').fill('u, v');assert.equal(await root.getByRole('status',{name:'积分微分项'}).innerText(),'du dv');}
  }
  await choose('求导');assert.equal(await root.locator('.integral-notation,.integral-differential').count(),0);assert.equal(await source.inputValue(),'cos(x)+a');
  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});await enter();
   for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(viewport);
    for(const kind of ['定积分',...kinds.map(k=>k[0])]){
     await choose(kind);if(kind==='二重积分')await useDomain();await settle();assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const p=await root.locator('.integral-notation').boundingBox(),f=await source.boundingBox(),d=await root.locator('.integral-differential').boundingBox();assert(p.x+p.width<=f.x+1);assert(f.x+f.width<=d.x+1);assert(f.width>=40);
     if(viewport.width===390){await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);await page.screenshot({path:`artifacts/integral-notation-${theme}-${kind==='定积分'?'definite':kind==='二重积分'?'double':kind==='三重积分'?'triple':kind.includes('曲线')?'line'+(kind.startsWith('第一')?'1':'2'):'surface'+(kind.startsWith('第一')?'1':'2')}.png`});}
    }
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: integral prefix and directly editable bounds; infinity and slider sync; automatic differentials; all eight integral variants and editable domain/path/surface; independent drafts/source; no integral chrome on derivative; responsive layouts and three themes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
