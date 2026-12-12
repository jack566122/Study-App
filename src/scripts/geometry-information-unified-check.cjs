const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(9000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded',timeout:30000});await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true});
 const manager=root.getByRole('region',{name:'信息管理',exact:true}),draft=root.getByRole('group',{name:'添加信息设置',exact:true});
 async function field(key,value){await root.locator(`[data-parameter="${key}"] .formula-field-display`).click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(value);await button('完成输入').click();}
 async function add(type){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();}
 for(const [a,b] of [['(0,0)','(4,0)'],['(0,0)','(0,3)']]){await add('线段');await field('vertex:0',a);await field('vertex:1',b);await button('完成添加').click();}
 const serials=await root.locator('.geometry-element-number').allTextContents();assert.equal(new Set(serials).size,5,'every object and shared endpoint has a distinct number');
 await button('信息显示').click();await manager.waitFor();assert.equal(await root.getByRole('group',{name:'选择信息图形',exact:true}).count(),0,'opening information does not activate picking');

 async function start(){await button('添加信息').click();await draft.waitFor();assert.equal(await draft.locator('.module-field').count(),1);assert.equal(await manager.getByRole('combobox').count(),0);assert.equal(await manager.getByRole('textbox',{name:'信息名称',exact:true}).count(),0);assert.equal(await manager.locator('.geometry-information-functions').count(),0);}
 async function formula(value){await draft.locator('.formula-field-display').click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(value);await button('完成输入').click();}
 await start();await draft.locator('.formula-field-display').click();const kb=root.locator('.geometry-information-keyboard');await kb.waitFor();
 for(const name of ['S','C','L','X','Y','K'])assert(await kb.getByRole('button',{name,exact:true}).isVisible());
 await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('L(AB)/L(AC)');await button('完成输入').click();await button('确认显示信息').click();
 const ratio=root.locator('[data-info-expression="L(AB)/L(AC)"]');assert(Math.abs(Number(await ratio.getAttribute('data-info-number'))-4/3)<1e-9);
 assert.equal(await root.locator('.geometry-information-card').count(),1,'results stay in original glass panel');assert(await manager.locator('[data-info-expression]').count()===1);
 await start();await formula('C(ABC)+X(B)+Y(C)');await button('确认显示信息').click();assert.equal(Number(await manager.locator('[data-info-expression="C(ABC)+X(B)+Y(C)"]').getAttribute('data-info-number')),13);assert.equal(await root.locator('.geometry-information-card').count(),1);
 await start();await formula('L(unknown)');assert(await button('确认显示信息').isDisabled());await button('取消').click();
 await button('修改信息 2').click();await formula('X(B)+Y(C)');await button('确认显示信息').click();assert.equal(Number(await manager.locator('[data-info-expression="X(B)+Y(C)"]').getAttribute('data-info-number')),7);
 await page.screenshot({path:'artifacts/geometry-information-unified-mobile.png'});
 await button('关闭信息界面').click();assert(await ratio.isVisible());assert.equal(await root.locator('.geometry-information-card').count(),1);
 await button('选择B').click();await button('编辑元素').click();await root.getByRole('textbox',{name:'坐标',exact:true}).fill('(6,0)');await button('保存编辑').click();assert.equal(Number(await ratio.getAttribute('data-info-number')),2);
 await button('信息显示').click();await button('移除信息 2').click();assert.equal(await manager.locator('[data-info-expression]').count(),1);
 await start();await formula('L(AB)');await draft.locator('.formula-field-display').click();
 for(const viewport of [{width:320,height:568},{width:844,height:390}]){await page.setViewportSize(viewport);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert(await button('确认显示信息').evaluate(node=>{const b=node.getBoundingClientRect();return node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));}));}
 await button('确认显示信息').click();await page.screenshot({path:'artifacts/geometry-information-unified-landscape.png'});assert.deepEqual(errors,[]);
 console.log('PASS one glass panel, single formula entry, keyboard functions, live geometry, edit/delete, validation and portrait/landscape confirmation');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
