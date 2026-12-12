const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(7000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),scene=root.getByRole('region',{name:'几何画布',exact:true});
 const svg=scene.locator('svg[data-geometry-view-center]'),rows=root.locator('.geometry-object-row'),button=name=>root.getByRole('button',{name,exact:true});
 const cdp=await page.context().newCDPSession(page);
 async function touch(type,points){await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});await page.evaluate(()=>new Promise(requestAnimationFrame));}
 async function drag(){await touch('touchStart',[[130,200]]);for(let i=1;i<=8;i++)await touch('touchMove',[[130+i*7,200+i*3]]);await touch('touchEnd',[]);}
 async function pinch(){await touch('touchStart',[[130,220]]);await touch('touchStart',[[130,220],[210,220]]);for(let i=1;i<=8;i++)await touch('touchMove',[[130-i*4,220-i],[210+i*4,220+i]]);await touch('touchEnd',[[98,212]]);await touch('touchMove',[[103,215]]);await touch('touchEnd',[]);}
 async function choose(name,value){if(name==='构造工具')return require('./geometry-tool-picker.cjs').chooseGeometryTool(page,root,value);await page.getByRole('combobox',{name,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();}
 const view=()=>svg.getAttribute('data-geometry-view-center'),scale=()=>svg.getAttribute('data-geometry-axis-scale');
 await button('快速构造').click();const initial=await view();await drag();assert.notEqual(await view(),initial,'touch drag pans while construction remains enabled');assert.equal(await rows.count(),0,'drag never places a point');
 const beforePinch=await scale();await pinch();assert.notEqual(await scale(),beforePinch,'two fingers zoom during construction');assert.equal(await rows.count(),0,'pinch and remaining-finger release never place points');
 const beforeWheel=await scale();await page.mouse.move(160,220);await page.mouse.wheel(0,180);await page.waitForFunction(old=>document.querySelector('svg[data-geometry-axis-scale]').dataset.geometryAxisScale!==old,beforeWheel);assert.equal(await rows.count(),0);
 await page.mouse.move(120,210);await page.mouse.down();await page.mouse.move(200,250,{steps:8});await page.mouse.up();assert.equal(await rows.count(),0,'mouse drag never places a point');
 const expected=await svg.evaluate(node=>{const p=new DOMPoint(150,220).matrixTransform(node.getScreenCTM().inverse()),[x,y]=node.dataset.geometryViewCenter.split(',').map(Number),[sx,sy]=node.dataset.geometryAxisScale.split(',').map(Number);return [x+p.x/sx,y-p.y/sy];});
 await page.touchscreen.tap(150,220);await button('选择点 1').waitFor();
 const position=(await scene.locator('[data-point-position]').getAttribute('data-point-position')).split(',').map(Number);
 assert(position.slice(0,2).every((v,i)=>Math.abs(v-expected[i])<.7),'tap uses current view coordinates, including snapping');
 await choose('构造工具','线段');await page.mouse.move(150,220);await scene.locator('[data-snap-label="点 1"]').waitFor();await page.touchscreen.tap(150,220);const count=await rows.count();await drag();await pinch();assert.equal(await rows.count(),count,'navigation preserves the unfinished construction without committing');
 await page.touchscreen.tap(230,300);await button('选择线段 2').waitFor();
 await page.screenshot({path:'artifacts/geometry-construction-navigation.png'});
 await button('退出绘图').click();await choose('选择维度','3D');await button('快速构造').click();await choose('构造工具','点');await choose('构造平面','XY 平面');
 await button('平移视图').click();const spatialView=await view();await drag();assert.notEqual(await view(),spatialView,'3D pan remains available');const spatialScale=await scale();await pinch();assert.notEqual(await scale(),spatialScale,'3D pinch remains available');assert.equal(await rows.count(),0);
 await page.touchscreen.tap(180,240);assert.equal(await rows.count(),1,'3D click still constructs on the selected plane');
 const point=scene.locator('[data-point-position]'),world=await point.getAttribute('data-point-position'),projection=()=>point.locator('circle').first().evaluate(node=>[node.getAttribute('cx'),node.getAttribute('cy')].join(','));
 const beforeRotation=await projection();await button('平移视图').click();await drag();assert.notEqual(await projection(),beforeRotation,'3D orbit rotation is available during construction');assert.equal(await point.getAttribute('data-point-position'),world,'view rotation never moves the constructed point');assert.equal(await rows.count(),1);
 await button('退出绘图').click();await choose('选择维度','2D');await button('精确识别').click();const sketchView=await view(),sketchScale=await scale();
 await touch('touchStart',[[220,230]]);for(let i=1;i<=48;i++){const t=i*Math.PI/24;await touch('touchMove',[[180+40*Math.cos(t),230+40*Math.sin(t)]]);}await touch('touchEnd',[]);
 await scene.locator('[data-sketch-preview]').waitFor();assert.equal(await view(),sketchView,'handwriting still owns its stroke');assert.equal(await scale(),sketchScale);
 assert.deepEqual(errors,[]);console.log('PASS construction touch/mouse pan, pinch and remaining-finger suppression, wheel zoom, real tap placement, unfinished segment retention, 3D plane construction and 2D sketch isolation.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
