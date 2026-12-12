const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true}),undo=button('撤销几何操作');assert(await undo.isDisabled());
 assert.equal(await button('快速识别').locator('svg').count(),2);
 async function add(){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'线段',exact:true}).click();await button('完成添加').click();}
 async function length(value){await root.locator('[data-parameter="length:0"] .formula-field-display').click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(value);await button('完成输入').click();}
 await add();assert.equal(await root.locator('.geometry-object-row').count(),3);await undo.click();assert.equal(await root.locator('.geometry-object-row').count(),0);
 await add();await button('选择线段 2').click();await button('编辑元素').click();const original=await root.locator('[data-parameter="length:0"]').getAttribute('data-value');await length('5');await undo.click();assert.equal(await root.locator('[data-parameter="length:0"]').getAttribute('data-value'),original);
 const beforeMove=await root.locator('[data-parameter="vertex:0"]').getAttribute('data-value'),handle=await root.locator('.geometry-sketch-handle[data-geometry-handle="move"]').boundingBox();
 await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.mouse.move(handle.x+handle.width/2-20,handle.y+handle.height/2-25,{steps:10});await page.mouse.up();
 assert.notEqual(await root.locator('[data-parameter="vertex:0"]').getAttribute('data-value'),beforeMove);await undo.click();assert.equal(await root.locator('[data-parameter="vertex:0"]').getAttribute('data-value'),beforeMove,'one undo restores an entire drag');
 await length('7');await button('保存编辑').click();await undo.click();
 const points=await root.locator('[data-point-position]').evaluateAll(nodes=>nodes.map(n=>n.dataset.pointPosition.split(',').map(Number)));
 assert(Math.abs(Math.hypot(...points[0].map((v,i)=>v-points[1][i]))-Number(original))<1e-6);
 await button('选择线段 2').click();await button('删除线段 2').click();assert.equal(await root.locator('.geometry-object-row').count(),2);await undo.click();assert.equal(await root.locator('.geometry-object-row').count(),3);
 await page.screenshot({path:'artifacts/geometry-undo-pencil.png'});console.log('PASS pencil/bolt icon, undo add with endpoints, draft edits, saved edits and deletion.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
