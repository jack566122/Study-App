const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1024,height:768}});page.setDefaultTimeout(8000);const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true}),rows=root.locator('.geometry-object-row');
 async function field(key,value){await root.locator(`[data-parameter="${key}"] .formula-field-display`).click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(value);await button('完成输入').click();}
 for(const [a,b] of [['(0,0)','(4,0)'],['(0,0)','(0,3)'],['(4,0)','(0,3)']]){
  await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'线段',exact:true}).click();await field('vertex:0',a);await field('vertex:1',b);await button('完成添加').click();
 }
 assert.equal(await rows.count(),6,'three sides have exactly three shared vertices');assert((await button('添加几何对象').boundingBox()).height<=38,'object count must not squeeze the add label into multiple lines');
 for(let i=0;i<3;i++){await button('选择线段 1').click();assert.equal(await rows.count(),6,'selection is idempotent');}
 await button('连接').click();for(const name of ['A','B','C'])await button(`选取${name}`).click();await button('添加图像').click();assert.equal(await rows.count(),7,'adding triangle adds only the triangle');
 const parts=root.getByRole('group',{name:'三角形 4组成元素',exact:true});assert.equal(await parts.getByRole('button').count(),6);
 await button('连接').click();for(const name of ['C','B','A'])await button(`选取${name}`).click();await button('添加图像').click();assert.equal(await rows.count(),7,'same triangle in reverse order is reused');
 await button('选择A').click();await button('编辑元素').click();await root.getByRole('textbox',{name:'坐标',exact:true}).fill('(1,1)');await button('保存编辑').click();
 const a=root.locator('[data-point-position="1,1,0"]');await a.waitFor();assert.equal(await rows.count(),7,'editing shared nodes preserves element identity');
 await page.screenshot({path:'artifacts/geometry-reused-triangle.png'});assert.deepEqual(errors,[]);console.log('PASS three shared vertices/sides, idempotent selection, triangle construction without duplicates, reversed duplicate reuse and shared-point editing.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
