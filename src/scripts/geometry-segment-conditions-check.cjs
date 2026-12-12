const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true});
 const row=key=>root.locator(`[data-parameter="${key}"]`),value=key=>row(key).getAttribute('data-value');
 const near=(actual,expected)=>assert(Math.abs(Number(actual)-expected)<1e-6,`${actual} != ${expected}`);
 async function edit(key,text){await row(key).locator('.formula-field-display').click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(text);await button('完成输入').click();}
 async function add(type){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();}
 await add('线段');await edit('vertex:0','(0,0)');await edit('length:0','');await edit('vertex:1','(2,0)');
 near(await value('length:0'),2);near(await value('rotation'),0);assert.equal(await root.locator('[aria-invalid=true]').count(),0);
 await button('完成添加').click();assert.equal(await root.locator('.geometry-object-row').count(),3,'two endpoints suffice without a length entry');
 await add('线段');await edit('length:0','-2');assert(await root.locator('.analysis-field-error').count());await edit('vertex:1','(2,0)');
 assert.equal(await root.locator('.analysis-field-error').count(),0,'a fresh endpoint definition clears superseded length errors');
 await edit('length:0','5');await edit('rotation','30');await edit('vertex:0','(1,2)');
 const end=(await value('vertex:1')).match(/[-\d.]+/g).map(Number);near(end[0],1+5*Math.sqrt(3)/2);near(end[1],4.5);
 await button('锁定长度').click();assert(await row('length:0').locator('input').isEnabled());await edit('length:0','7');near(await value('length:0'),7);assert.equal(await row('length:0').getAttribute('data-locked'),'true');
 await button('锁定倾斜角（°）').click();await edit('rotation','90');near(await value('rotation'),90);await edit('vertex:0','(3,4)');assert.equal(await value('vertex:1'),'(3, 11)');near(await value('length:0'),7);
 await button('锁定起点坐标').click();assert(await row('vertex:0').locator('input').isEnabled());await edit('vertex:0','(4,5)');assert.equal(await value('vertex:1'),'(4, 12)');
 await button('锁定终点坐标').click();assert.equal(await row('vertex:1').getAttribute('data-locked'),'false');assert((await root.locator('.geometry-error').first().innerText()).includes('重复约束'));
 await edit('vertex:1','(9,9)');assert.equal(await value('vertex:1'),'(4, 12)');assert((await root.locator('.analysis-field-error').innerText()).includes('冲突'));
 await edit('vertex:1','(4,12)');await button('完成添加').click();assert.equal(await root.locator('.geometry-object-row').count(),6);
 await add('圆形');await button('锁定半径').click();await edit('radius','3');assert.equal(await row('radius').getAttribute('data-locked'),'true');await edit('position','(1,1)');near(await value('radius'),3);
 await page.screenshot({path:'artifacts/geometry-editable-protected-parameters.png'});
 await button('取消添加').click();await page.setViewportSize({width:1024,height:768});await add('线段');await edit('vertex:0','(0,0)');await edit('vertex:1','(2,0)');near(await value('length:0'),2);await button('完成添加').click();
 await add('线段');await root.getByRole('combobox',{name:'线段确定条件',exact:true}).click();await page.getByRole('option',{name:'终点＋长度＋角度',exact:true}).click();
 await edit('vertex:1','(2,0)');await edit('length:0','2');await edit('rotation','90');assert.equal(await value('vertex:0'),'(2, -2)');assert.equal(await value('vertex:1'),'(2, 0)');
 assert.deepEqual(errors,[]);console.log('PASS two-endpoint definition, automatic length/angle, clearing obsolete errors, point/length/angle definition in varying order, editable protected values, dependent updates, conflict rejection, circle locks and landscape.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
