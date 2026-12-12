const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true}),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),scene=root.getByRole('region',{name:'几何画布',exact:true}),svg=scene.locator('svg[data-geometry-view-center]'),button=name=>root.getByRole('button',{name,exact:true});
 for(const expression of ['y=x^2','y=a*x+1']){
  await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'函数 / 方程',exact:true}).click();await root.getByRole('textbox',{name:'函数或方程',exact:true}).fill(expression);
  const input=root.getByRole('spinbutton',{name:'函数 / 方程 参数 a 数值',exact:true});if(await input.count())await input.fill('0');await button('完成添加').click();
 }
 await button('快速构造').click();await require('./geometry-tool-picker.cjs').chooseGeometryTool(page,root,'交点');
 async function tap(world){const position=await svg.evaluate((node,[wx,wy])=>{const [x,y]=node.dataset.geometryViewCenter.split(',').map(Number),[sx,sy]=node.dataset.geometryAxisScale.split(',').map(Number),p=new DOMPoint((wx-x)*sx,(y-wy)*sy).matrixTransform(node.getScreenCTM());return [p.x,p.y];},world);await page.touchscreen.tap(...position);}
 await tap([-1,1]);await tap([1,1]);assert.equal(await root.locator('.geometry-object-row').count(),4);await button('取消交点构造').click();
 const point=name=>scene.locator(`[data-geometry-object][aria-label="在图像中选择${name}"]`);
 async function read(name){return (await point(name).getAttribute('data-point-position')).split(',').map(Number);}
 async function verify(a){const left=await read('交点 3'),right=await read('交点 4');for(const [p,sign] of [[left,-1],[right,1]]){const x=(a+sign*Math.sqrt(a*a+4))/2;assert(Math.abs(p[0]-x)<1e-5,`branch ${sign}: a=${a} got ${p} expected x=${x}`);assert(Math.abs(p[1]-x*x)<1e-4);}assert(left[0]<right[0]);}
 await verify(0);await button('选择表达式 2').click();
 const number=root.getByRole('spinbutton',{name:'表达式 2 参数 a 数值',exact:true}),slider=root.getByRole('slider',{name:'表达式 2 参数 a 滑块',exact:true});
 for(const a of [3,10,-10,0,4,-4,0]){await number.fill(String(a));await verify(a);}
 await page.setViewportSize({width:390,height:844});const cdp=await page.context().newCDPSession(page),box=await slider.boundingBox();assert(box&&box.width>50);
 const samples=[];let previous;
 for(let i=0;i<=32;i++){
  const fraction=.08+.84*(i<=16?i/16:(32-i)/16);await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:box.x+box.width*fraction,y:box.y+box.height/2,id:1}]});
  await page.evaluate(()=>new Promise(requestAnimationFrame));const a=Number(await number.inputValue());await verify(a);const p=await read('交点 4');if(previous)assert(Math.abs(p[0]-previous[0])<2,'nearby slider updates stay on a continuous branch');previous=p;samples.push(a);
 }
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});assert(new Set(samples).size>12,'touch drag updates continuously');
 await number.fill('3');await verify(3);await button('选择交点 4').click();await button('编辑元素').click();await root.getByRole('region',{name:'交点来源设置',exact:true}).getByRole('button',{name:'保存构造',exact:true}).click();await verify(3);
 await button('选择表达式 2').click();await number.fill('0');await verify(0);const before=[await read('交点 3'),await read('交点 4')];
 await page.screenshot({path:'artifacts/geometry-intersection-continuity-mobile.png'});await page.setViewportSize({width:1024,height:768});
 await page.mouse.move(850,250);await page.mouse.down();await page.mouse.move(875,270,{steps:6});await page.mouse.up();await page.mouse.wheel(0,-120);await page.evaluate(()=>new Promise(requestAnimationFrame));
 assert.deepEqual([await read('交点 3'),await read('交点 4')],before,'view operations do not alter branch identities');await page.screenshot({path:'artifacts/geometry-intersection-continuity-desktop.png'});
 assert.deepEqual(errors,[]);console.log(`PASS quick picking of both intersections, large jumps, ${new Set(samples).size} touch-slider states, reverse dragging, branch-preserving edit/save, pan/zoom and portrait/landscape.`);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
