const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(9000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true});
 const button=name=>root.getByRole('button',{name,exact:true});
 async function add(type){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();}
 await add('圆形');await root.locator('[data-parameter="radius"] .formula-field-display').click();
 await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('a');
 const draft=root.getByRole('region',{name:'自动参数识别',exact:true});await draft.waitFor();
 assert.equal(await draft.locator('.inline-parameter-row').count(),1,'composer also reuses the function slider');
 await button('完成添加').click();await button('选择圆形 1').click();
 const panel=root.getByRole('region',{name:'圆形 1调参',exact:true});await panel.waitFor();
 assert.equal(await button('调整表达式参数').count(),0,'no extra parameter tool click');
 const slider=panel.getByRole('slider',{name:'圆形 1 参数 a 滑块',exact:true}),number=panel.getByRole('spinbutton',{name:'圆形 1 参数 a 数值',exact:true});
 assert.equal(await slider.getAttribute('max'),'10');
 await panel.getByRole('button',{name:'圆形 1 参数 a 增加上限',exact:true}).click();assert.equal(await slider.getAttribute('max'),'20');
 await panel.getByRole('button',{name:'圆形 1 参数 a 减小上限',exact:true}).click();assert.equal(await slider.getAttribute('max'),'10');
 await button('信息显示').click();await button('添加信息').click();await button('选择图形').click();await button('在图像上选择').click();await button('选择圆形 1').click();
 const chooser=root.getByRole('group',{name:'添加信息设置',exact:true});await chooser.getByRole('checkbox',{name:'面积',exact:true}).check();await chooser.getByRole('button',{name:'确认显示信息',exact:true}).click();
 const metric=root.getByRole('group',{name:'圆形 1信息',exact:true}).locator('[data-info-key="area"]');
 await button('关闭信息界面').click();
 if(!await panel.isVisible())await button('选择圆形 1').click();
 await number.fill('3');assert(Math.abs(Number(await metric.getAttribute('data-info-number'))-9*Math.PI)<1e-8,'manual entry changes real geometry');
 const box=await slider.boundingBox();assert(box&&box.width>60);
 const cdp=await page.context().newCDPSession(page),samples=[];
 for(let i=0;i<=8;i++){
  await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:box.x+box.width*(.55+.25*i/8),y:box.y+box.height/2,id:1}]});
  await page.evaluate(()=>new Promise(requestAnimationFrame));samples.push(Number(await metric.getAttribute('data-info-number')));
 }
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert(new Set(samples.map(x=>x.toFixed(5))).size>4,'geometry updates during touch dragging');
 const value=Number(await number.inputValue());assert(Math.abs(Number(await metric.getAttribute('data-info-number'))-Math.PI*value*value)<1e-8);
 await number.fill('25');assert.equal(await slider.getAttribute('max'),'25');
 await panel.getByRole('button',{name:'圆形 1 参数 a 减小上限',exact:true}).click();assert.equal(await number.inputValue(),'12.5');
 await number.fill('2');await button('修改颜色').click();assert(await panel.isVisible(),'parameter controls remain available with other tools');
 await page.screenshot({path:'artifacts/geometry-auto-parameters-portrait.png'});
 await page.setViewportSize({width:1024,height:768});
 const left=await root.getByRole('region',{name:'几何对象工作区',exact:true}).boundingBox();
 for(const control of await panel.locator('input,button,small').all()){
  const bounds=await control.boundingBox();assert(bounds&&bounds.x>=left.x&&bounds.x+bounds.width<=left.x+left.width+1,'controls fit landscape sidebar');
 }
 await page.screenshot({path:'artifacts/geometry-auto-parameters-landscape.png'});
 await add('点');await root.getByRole('textbox',{name:'坐标',exact:true}).fill('(b,0)');await button('完成添加').click();await button('选择点 2').click();
 const point=root.getByRole('region',{name:'点 2调参',exact:true});await point.waitFor();
 await point.getByRole('spinbutton',{name:'点 2 参数 b 数值',exact:true}).fill('4');
 assert.equal(await root.locator('[data-point-position]').getAttribute('data-point-position'),'4,0,0');
 await button('选择圆形 1').click();assert.equal(await number.inputValue(),'2','element parameters stay independent');
 await add('圆形');await root.getByRole('textbox',{name:'半径',exact:true}).fill('2');await button('完成添加').click();await button('选择圆形 3').click();assert.equal(await root.locator('.geometry-object-parameters .inline-parameter-row').count(),0,'parameterless geometry stays compact');
 assert.deepEqual(errors,[]);console.log('PASS automatic selection expansion, shared function slider, manual values, range +/- and clamping, live touch-driven geometry, independent objects, parameterless rows, portrait and landscape.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
