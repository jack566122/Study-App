const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 for(const theme of ['minimal','cyber','jelly']){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true})),theme);
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});await chooseModule(page,'几何与向量');
  const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true});
  async function checkCards(panel,first){
   const names=await panel.locator('.geometry-type-grid>button').allTextContents();assert.equal(names[0],first);assert(names.indexOf('线段')<names.indexOf('内心')||first==='空间点');assert(names.indexOf('外心')>names.indexOf('中点'));
   const sizes=await panel.locator('.geometry-type-grid>button').evaluateAll(buttons=>buttons.map(b=>[b.offsetWidth,b.offsetHeight]));for(const [w,h] of sizes){assert(Math.abs(w-sizes[0][0])<=1);assert.equal(h,sizes[0][1]);}
  }
  await button('添加几何对象').click();const add=root.getByRole('region',{name:'选择几何对象',exact:true});await checkCards(add,'点');
  assert.equal(await add.getByRole('button',{name:'函数 / 方程',exact:true}).evaluate(b=>getComputedStyle(b).gridColumn),'auto');await page.screenshot({path:`artifacts/geometry-object-cards-${theme}.png`});
  await add.getByRole('button',{name:'函数 / 方程',exact:true}).click();await root.getByRole('textbox',{name:'函数或方程',exact:true}).waitFor();await button('返回对象选择').click();await button('关闭对象选择').click();
  await button('快速构造').click();const quick=root.getByRole('region',{name:'选择构造工具',exact:true});await checkCards(quick,'点');await quick.getByRole('button',{name:'线段',exact:true}).click();assert.equal(await quick.count(),0);
  await button('构造工具').click();await quick.getByRole('button',{name:'线段',exact:true}).waitFor();assert.equal(await quick.getByRole('button',{name:'线段',exact:true}).getAttribute('aria-pressed'),'true');await quick.getByRole('button',{name:'交点',exact:true}).click();await root.getByRole('region',{name:'交点来源设置',exact:true}).waitFor();
  await button('构造工具').click();await quick.getByRole('button',{name:'点',exact:true}).click();await page.screenshot({path:`artifacts/geometry-quick-cards-${theme}.png`});
  await button('快速构造').click();assert.equal(await button('快速构造').getAttribute('aria-pressed'),'false');
  await page.setViewportSize({width:1024,height:768});await page.getByRole('combobox',{name:'选择维度',exact:true}).click();await page.getByRole('option',{name:'3D',exact:true}).click();await button('添加几何对象').click();await checkCards(add,'空间点');await button('关闭对象选择').click();
  await button('快速构造').click();await checkCards(quick,'点');await page.screenshot({path:`artifacts/geometry-quick-cards-landscape-${theme}.png`});assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS uniform function/object cards, basic-before-derived ordering, quick-tool card selection/reopening/active state, cancellation, 2D/3D, portrait/landscape and three themes.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
