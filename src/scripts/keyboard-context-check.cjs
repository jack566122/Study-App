const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto('http://localhost:5173/?preview=1');
  const module=async name=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name,exact:true}).click();};
  await module('高级计算器');
  const ordinary=page.locator('.ordinary-calculator');
  for(const viewport of [{width:390,height:844},{width:844,height:390}]){
   await page.setViewportSize(viewport);
   const rows=await ordinary.locator('.reference-keys:visible>button').evaluateAll(elements=>elements.map(e=>({name:e.getAttribute('aria-label'),x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y})));
   for(const [a,b,c] of [['7','8','9'],['4','5','6'],['1','2','3']]){const keys=[a,b,c].map(n=>rows.find(k=>k.name===n));assert(keys.every(k=>k&&Math.abs(k.y-keys[0].y)<1));}
  }
  await module('几何与向量');
  await page.getByRole('combobox',{name:'选择维度',exact:true}).click();await page.getByRole('option',{name:'3D',exact:true}).click();
  await page.getByRole('button',{name:'添加几何对象',exact:true}).click();
  await page.getByRole('region',{name:'选择几何对象',exact:true}).getByRole('button',{name:'函数 / 方程',exact:true}).click();
  await page.getByRole('textbox',{name:'函数或方程',exact:true}).click();
  const keyboard=page.locator('.analysis-keyboard:visible');
  assert.equal(await keyboard.getByRole('button',{name:'z',exact:true}).filter({visible:true}).count(),1,'3D geometry must also expose z');
  await keyboard.getByRole('button',{name:'清空',exact:true}).click();await keyboard.getByRole('button',{name:'z',exact:true}).click();
  assert.equal(await keyboard.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).inputValue(),'z');
  await keyboard.getByRole('button',{name:'完成输入',exact:true}).click();
  assert.equal(await page.getByRole('textbox',{name:'函数或方程',exact:true}).inputValue(),'z');
  for(const theme of ['cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.setViewportSize({width:390,height:844});await page.reload();
   await page.getByRole('button',{name:'添加本页函数',exact:true}).click();
   const keys=await page.locator('.numeric-standard:visible>button').evaluateAll(elements=>elements.map(e=>({name:e.getAttribute('aria-label'),y:e.getBoundingClientRect().y})));
   assert.equal(keys.length,36);for(const row of [['7','8','9'],['4','5','6'],['1','2','3']])assert(row.every(n=>Math.abs(keys.find(k=>k.name===n).y-keys.find(k=>k.name===row[0]).y)<1));
   await page.locator('.reference-keyboard:visible').evaluate(e=>e.getAnimations({subtree:true}).forEach(a=>a.finish()));
   await page.screenshot({path:`artifacts/keyboard-layout-${theme}-390.png`});
  }
  console.log('PASS ordinary calculator numeric cluster, 3D geometry z input/save, cyber/jelly layouts');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
