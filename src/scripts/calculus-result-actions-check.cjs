const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(7000);
  await page.goto('http://127.0.0.1:5173/?preview=1',{waitUntil:'domcontentloaded'});await page.getByRole('main',{name:'慧学 首页'}).waitFor();await chooseModule(page,'微积分');
  const root=page.getByRole('region',{name:'微积分工作区'}),card=root.locator('.calculus-results');
  const choose=async name=>{await root.getByRole('combobox',{name:'选择运算',exact:true}).click();await page.getByRole('option',{name,exact:true}).click();};
  await root.getByRole('combobox',{name:'选择运算',exact:true}).click();const operations=await page.getByRole('option').allTextContents();await page.keyboard.press('Escape');
  for(const name of operations){
   await choose(name);const box=await card.boundingBox(),action=card.locator('button[type="submit"]');
   assert(box.height>=219,`${name}: reserved result space`);assert.equal(await action.count(),1);
   const b=await action.boundingBox();assert(b.x+b.width>box.x+box.width*.7&&b.y>box.y+box.height*.5,`${name}: action is bottom right`);
   assert.equal(await root.locator('form button[type="submit"]').count(),0);
  }
  await choose('不定积分');await root.getByRole('textbox',{name:'原始函数',exact:true}).fill('x^2');
  await card.getByRole('button',{name:'计算不定积分',exact:true}).click();await root.getByLabel('微积分计算结果',{exact:true}).waitFor();
  assert.equal(await root.getByRole('alert').count(),0);assert.match(await root.getByLabel('微积分计算结果',{exact:true}).innerText(),/C/);
  await choose('求导');await card.getByRole('button',{name:'求一阶导数',exact:true}).click();await card.getByRole('button',{name:'求二阶导数',exact:true}).waitFor();
  await card.getByRole('button',{name:'求二阶导数',exact:true}).click();await card.getByRole('button',{name:'求三阶导数',exact:true}).waitFor();
  assert.equal(await root.locator('.derivative-previews li').count(),2);
  await page.screenshot({path:'artifacts/calculus-result-actions.png'});
  await page.setViewportSize({width:844,height:390});assert((await card.boundingBox()).height>=219);
  console.log(`PASS: ${operations.length} operation result cards reserve space; bottom-right form actions compute integrals and successive derivatives; portrait/landscape.`);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
