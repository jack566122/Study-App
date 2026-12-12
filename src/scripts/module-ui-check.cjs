const {chooseCalculator,calculatorOptions}=require('./calculator-page.cjs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded',timeout:60000});
 const select=async(label,value)=>{await page.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();};
 const module=async(value)=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog',{name:'选择数学模块',exact:true}).getByRole('button',{name:value,exact:true}).click();};
 const shot=async(name)=>{await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`artifacts/modules-${name}.png`,fullPage:true});};
 await module('高级计算器');await page.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('2+3*sin(pi/2)');await page.getByRole('button',{name:'计算',exact:true}).click();await page.getByRole('status',{name:'',exact:true}).count();assert.equal(await page.locator('.calculator-number-display output').innerText(),'= 5');
 await chooseCalculator(page,'微积分');await select('选择运算','定积分');await page.getByRole('textbox',{name:'原始函数',exact:true}).fill('x^3');await page.getByRole('textbox',{name:'上限',exact:true}).fill('2');await page.getByRole('button',{name:'预览定积分',exact:true}).click();await shot('calculator-desktop');
 await module('函数与方程');await select('选择维度','极坐标');await page.getByRole('textbox',{name:'r(θ)',exact:true}).waitFor();await select('选择维度','2D');
 await select('选择维度','3D');await page.locator('.surface-wrap canvas').waitFor();await shot('functions-3d');
 await module('几何与向量');await page.getByRole('button',{name:'添加几何对象',exact:true}).click();await page.getByRole('button',{name:'圆形',exact:true}).click();await page.getByRole('textbox',{name:'半径',exact:true}).fill('3');await page.getByRole('button',{name:'完成添加',exact:true}).click();await page.getByRole('button',{name:'选择圆形 1',exact:true}).waitFor();
 await select('选择维度','3D');await page.getByRole('button',{name:'添加几何对象',exact:true}).click();await page.getByRole('button',{name:'正方体',exact:true}).click();await page.getByRole('button',{name:'完成添加',exact:true}).click();await shot('geometry-desktop');
 await module('复平面');await page.getByRole('button',{name:'复函数',exact:true}).click();await page.getByRole('button',{name:'定义域着色',exact:true}).click();await shot('complex-desktop');
 await module('高级计算器');assert.equal(await page.getByRole('textbox',{name:'原始函数',exact:true}).inputValue(),'x^3');
 await page.getByRole('textbox',{name:'原始函数',exact:true}).click();await page.getByRole('region',{name:'数学公式编辑器',exact:true}).waitFor();await page.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('x^4');await page.getByRole('button',{name:'填写原始函数',exact:true}).click();assert.equal(await page.getByRole('textbox',{name:'原始函数',exact:true}).inputValue(),'x^4');
 await module('复平面');
 for(const category of ['复数','复函数','复分析']){
  await page.getByRole('button',{name:category,exact:true}).click();
  const options=await page.locator('.module-host:not([hidden]) .module-task-list>button').all();for(const option of options){await option.click();assert(await page.locator('.module-host:not([hidden]) .module-fields input').count()>0);}
 }
 for(const [theme,id] of [['Modern Minimal','minimal'],['Neo Cyber','cyber'],['Slime Jelly','jelly']]){
  await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('radio',{name:theme,exact:true}).click();await page.getByRole('button',{name:'关闭窗口',exact:true}).click();
  for(const m of ['高级计算器','几何与向量','复平面','函数与方程']){await module(m);assert.equal(await page.locator('.app').getAttribute('data-theme'),id);await shot(`${id}-${m==='高级计算器'?'calculator':m==='几何与向量'?'geometry':m==='复平面'?'complex':'functions'}`);}
 }
 for(const size of [{width:390,height:844},{width:844,height:390}]){
  await page.setViewportSize(size);
  for(const m of ['高级计算器','几何与向量','复平面','函数与方程']){
   await module(m);await page.evaluate(()=>document.fonts.ready);
   const bounds=await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).boundingBox();assert(bounds.x>=0&&bounds.x+bounds.width<=size.width);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${m} horizontal overflow`);
   await shot(`${m==='高级计算器'?'calculator':m==='几何与向量'?'geometry':m==='复平面'?'complex':'functions'}-${size.width}`);
  }
 }
 assert.deepEqual(errors,[]);console.log('PASS: module navigation, independent drafts, actual numeric result, demo result labels, operation drafts, input keyboard, 2D/3D, desktop/portrait/landscape; no page errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
