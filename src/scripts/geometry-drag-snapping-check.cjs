const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(8000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),scene=root.getByRole('region',{name:'几何画布',exact:true});
 const svg=scene.locator('svg[data-geometry-view-center]'),button=name=>root.getByRole('button',{name,exact:true});
 async function add(type){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();}
 const value=key=>root.locator(`[data-parameter="${key}"]`).getAttribute('data-value');
 const tuple=async key=>(await value(key)).match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi).map(Number);
 const near=(actual,expected)=>assert(actual.length===expected.length&&actual.every((n,i)=>Math.abs(n-expected[i])<1e-5),`${actual} should equal ${expected}`);
 const cdp=await page.context().newCDPSession(page);
 async function drag(key,world,touch=true){
  const handle=await scene.locator(`.geometry-sketch-handle[data-geometry-handle="${key}"]`).boundingBox();assert(handle);
  assert(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('[data-geometry-handle]'),{x:handle.x+handle.width/2,y:handle.y+handle.height/2}),'confirmation panel must not cover the dragged control');
  const start=[handle.x+handle.width/2,handle.y+handle.height/2],end=await svg.evaluate((node,[wx,wy])=>{const [x,y]=node.dataset.geometryViewCenter.split(',').map(Number),[sx,sy]=node.dataset.geometryAxisScale.split(',').map(Number),p=new DOMPoint((wx-x)*sx,(y-wy)*sy).matrixTransform(node.getScreenCTM());return [p.x,p.y];},world);
  if(!touch){await page.mouse.move(...start);await page.mouse.down();await page.mouse.move(...end,{steps:12});await page.mouse.up();return;}
  for(let i=0;i<=12;i++){await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:start[0]+(end[0]-start[0])*i/12,y:start[1]+(end[1]-start[1])*i/12,id:1}]});await page.evaluate(()=>new Promise(requestAnimationFrame));}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 async function edit(key,next){await root.locator(`[data-parameter="${key}"] .formula-field-display`).click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(next);await button('完成输入').click();}
 await add('点');await root.getByRole('textbox',{name:'坐标',exact:true}).fill('(4.37,3.44)');await button('完成添加').click();
 await add('线段');await button('完成添加').click();await button('选择线段 2').click();await button('编辑元素').click();
 const length=Number(await value('length:0')),angle=Number(await value('rotation'));
 await drag('move',[.9,2.87]);near(await tuple('vertex:0'),[0,2.37]);near(await tuple('vertex:1'),[2,3.37]);
 await drag('move',[1.93,3.55]);near(await tuple('vertex:0'),[1,3]);near(await tuple('vertex:1'),[3,4]);
 await drag('move',[3.3,2.9]);near(await tuple('vertex:0'),[2.37,2.44]);near(await tuple('vertex:1'),[4.37,3.44]);
 assert(Math.abs(Number(await value('length:0'))-length)<1e-6);assert(Math.abs(Number(await value('rotation'))-angle)<1e-6);
 await page.screenshot({path:'artifacts/geometry-segment-endpoint-snapping.png'});await button('保存编辑').click();
 const points=await scene.locator('[data-point-position]').evaluateAll(nodes=>nodes.map(n=>n.dataset.pointPosition.split(',').map(Number)));
 assert(points.some(p=>Math.abs(p[0]-2.37)<1e-6&&Math.abs(p[1]-2.44)<1e-6),'saved endpoint follows the snapped preview');
 await add('椭圆');await edit('position','(0,0)');await edit('majorAxis','8');await edit('minorAxis','4');await edit('rotation','0');
 await drag('u',[4.92,.09]);assert.equal(await value('majorAxis'),'10');
 await drag('v',[.11,2.93],false);await page.screenshot({path:'artifacts/geometry-ellipse-axis-snapping.png'});assert.equal(await value('minorAxis'),'6');near(await tuple('position'),[0,0]);assert.equal(await value('rotation'),'0');
 await page.screenshot({path:'artifacts/geometry-ellipse-axis-snapping.png'});await button('完成添加').click();
 await button('选择椭圆 3').click();await button('编辑元素').click();await drag('u',[6.92,.1]);assert.equal(await value('majorAxis'),'14');assert.equal(await value('minorAxis'),'6');await button('保存编辑').click();
 assert.deepEqual(errors,[]);console.log('PASS saved segment endpoint snapping to axes/grid/existing points with rigid translation and synced endpoints; ellipse major/minor integer-axis snapping in add/edit, mouse/touch, preserved center and inclination.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
