const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true});
 await root.getByRole('button',{name:'添加几何对象',exact:true}).click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'线段',exact:true}).click();
 const row=key=>root.locator(`[data-parameter="${key}"]`),value=key=>row(key).getAttribute('data-value');
 async function edit(key,input){await row(key).locator('.formula-field-display').click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(input);await root.getByRole('button',{name:'完成输入',exact:true}).click();}
 await root.getByRole('button',{name:'锁定长度',exact:true}).click();
 assert(await row('length:0').locator('input').isEnabled());
 const length=await value('length:0');await edit('vertex:0','(1,2)');
 assert.equal(await value('length:0'),length);assert.equal(await value('vertex:1'),'(3, 3)');
 await root.getByRole('button',{name:'锁定起点坐标',exact:true}).click();
 await root.getByRole('button',{name:'锁定倾斜角（°）',exact:true}).click();
 assert.equal(await root.getByRole('button',{name:'解锁倾斜角（°）',exact:true}).getAttribute('aria-pressed'),'true');
 await root.getByRole('button',{name:'锁定终点坐标',exact:true}).click();
 assert((await root.locator('.geometry-error').first().innerText()).includes('重复约束'));
 await root.getByRole('button',{name:'解锁起点坐标',exact:true}).click();await root.getByRole('button',{name:'解锁长度',exact:true}).click();
 assert(await row('length:0').locator('input').isEnabled());await edit('length:0','5');assert.equal(Number(await value('length:0')),5);
 await root.getByRole('button',{name:'锁定起点坐标',exact:true}).click();await edit('rotation','90');assert.equal(await value('vertex:0'),'(1, 2)');
 await page.screenshot({path:'artifacts/geometry-parameter-locks.png'});assert.deepEqual(errors,[]);
 console.log('PASS parameter protection/unlock, editable protected input, linked endpoint adjustment, fixed rotation pivot and redundant-constraint prevention.');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
