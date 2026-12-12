const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
 const module=async name=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name,exact:true}).click();};await module('几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true}),text=name=>root.getByRole('textbox',{name,exact:true});
 assert.equal(await button('添加几何对象').count(),1,'one Add entry replaces standing input form');assert.equal(await root.locator('.geometry-object-row').count(),0);
 const select=async(label,value)=>{await page.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();};
 const add=async type=>{await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象',exact:true}).getByRole('button',{name:type,exact:true}).click();};
 await add('圆形');await text('半径').fill('');await button('完成添加').click();assert.equal(await root.getByRole('alert').count(),1);await text('半径').fill('3');await button('完成添加').click();assert.equal(await root.locator('.geometry-object-row').count(),1);assert.equal(await root.getByRole('region',{name:'几何参数编辑',exact:true}).count(),0);
 await button('选择圆形 1').click();await button('修改参数').click();assert.equal(await text('半径').inputValue(),'3');await text('半径').fill('5');await button('保存参数').click();assert((await button('选择圆形 1').innerText()).includes('5'));
 await button('修改参数').click();await text('半径').fill('9');await button('取消编辑').click();await button('修改参数').click();assert.equal(await text('半径').inputValue(),'5');await button('取消编辑').click();
 await button('修改颜色').click();await button('颜色：珊瑚').click();assert.equal(await root.locator('[data-geometry-object] [data-shape]').getAttribute('stroke'),'#e7778d');
 const circle=root.locator('[data-geometry-object] [data-shape]>path').first(); const circlePath=await circle.getAttribute('d');
 await button('平移对象').click();await text('Δx').fill('2');await button('应用平移').click();assert.match(circlePath,/^M100\.000,0\.000/);assert.match(await circle.getAttribute('d'),/^M140\.000,0\.000/);
 await button('缩放对象').click();await text('缩放比例').fill('0');await button('应用缩放').click();assert.equal(await root.getByRole('alert').count(),1);await text('缩放比例').fill('1.5');await button('应用缩放').click();assert.match(await circle.getAttribute('d'),/^M190\.000,0\.000/);
 await add('点');await select('点的状态','动点');await text('动点路径').fill('x^2+y^2=1');await button('完成添加').click();assert.equal(await root.locator('.geometry-object-row').count(),2);assert.equal(await root.locator('[data-geometry-object]').count(),2);
 await button('选择点 2').click();await button('修改参数').click();assert.equal(await text('动点路径').inputValue(),'x^2+y^2=1');await button('取消编辑').click();await button('隐藏点 2').click();assert.equal(await root.locator('[data-geometry-object]').count(),1);await button('显示点 2').click();
 await button('删除点 2').click();assert.equal(await root.locator('.geometry-object-row').count(),1);await button('撤销删除').click();assert.equal(await root.locator('.geometry-object-row').count(),2);
 await select('选择维度','3D');assert.equal(await root.locator('.geometry-object-row').count(),0);await add('球体');await text('半径').fill('4');await button('完成添加').click();assert.equal(await root.locator('.geometry-object-row').count(),1);await select('选择维度','2D');assert.equal(await root.locator('.geometry-object-row').count(),2);await button('选择圆形 1').click();await button('修改参数').click();assert.equal(await text('半径').inputValue(),'5');await button('取消编辑').click();
 await module('高级计算器');await module('几何与向量');assert.equal(await root.locator('.geometry-object-row').count(),2);await button('添加几何对象').click();await page.keyboard.press('Escape');assert.equal(await root.getByRole('region',{name:'选择几何对象',exact:true}).count(),0);
 for(const type of ['点','线段','直线','射线','三角形','正方形','矩形','圆形','椭圆','多边形','二维向量']){await add(type);assert(await root.getByRole('region',{name:'几何参数编辑'}).getByRole('textbox').count()>0,type+' inputs');await button('取消添加').click();}
 await select('选择维度','3D');for(const type of ['空间点','空间线段','空间向量','平面','正方体','长方体','球体','圆柱体','圆锥体','其他空间几何体']){await add(type);if(type==='长方体')for(const label of ['长度','宽度','高度'])assert.equal(await text(label).count(),1);await button('取消添加').click();}await select('选择维度','2D');
 for(const theme of ['minimal','cyber','jelly']){await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});await module('几何与向量');await add('三角形');await button('完成添加').click();await add('圆形');await button('完成添加').click();await button('选择圆形 2').click();await button('修改颜色').click();
  for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){await page.setViewportSize(viewport);await page.evaluate(()=>document.fonts.ready);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page overflow');const scene=await root.getByRole('region',{name:'几何画布'}).boundingBox(),panel=await root.getByRole('region',{name:'几何对象工作区'}).boundingBox();assert(scene.height>180);if(viewport.width<=650)assert(panel.y>=scene.y+scene.height-1);else assert(panel.x<scene.x);await page.screenshot({path:`artifacts/geometry-objects-${theme}-${viewport.width}.png`});}
 }
 await add('二维向量');
 await text('起点 A').fill('(1, 1)');await text('终点 B').fill('(3, 2)');await text('另一向量 v').fill('(4, -2)');
 await select('向量运算','数量积');assert.equal(await root.getByLabel('向量运算结果').innerText(),'6');
 await button('完成添加').click();await button('选择二维向量 3').click();await button('向量运算').click();
 await select('向量运算','向量加法');assert.equal(await root.getByLabel('向量运算结果').innerText(),'(6, -1)');
 assert.deepEqual(errors,[]);console.log('PASS: real coordinates, translation/scaling, vector results, object editing, deletion, dimensions, and responsive themes.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
