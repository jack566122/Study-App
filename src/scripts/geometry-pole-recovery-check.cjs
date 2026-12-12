const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true}),errors=[];page.setDefaultTimeout(9000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),scene=root.getByRole('region',{name:'几何画布',exact:true}),svg=scene.locator('svg[data-geometry-view-center]'),button=name=>root.getByRole('button',{name,exact:true});
 for(const expression of ['y=x^2','y=x/a']){
  await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'函数 / 方程',exact:true}).click();await root.getByRole('textbox',{name:'函数或方程',exact:true}).fill(expression);
  const input=root.getByRole('spinbutton',{name:'函数 / 方程 参数 a 数值',exact:true});if(await input.count())await input.fill('1');await button('完成添加').click();
 }
 await button('快速构造').click();await require('./geometry-tool-picker.cjs').chooseGeometryTool(page,root,'交点');
 async function tap(world){const position=await svg.evaluate((node,[wx,wy])=>{const [x,y]=node.dataset.geometryViewCenter.split(',').map(Number),[sx,sy]=node.dataset.geometryAxisScale.split(',').map(Number),p=new DOMPoint((wx-x)*sx,(y-wy)*sy).matrixTransform(node.getScreenCTM());return [p.x,p.y];},world);await page.touchscreen.tap(...position);}
 await tap([0,0]);await tap([1,1]);assert.equal(await root.locator('.geometry-object-row').count(),4);await button('取消交点构造').click();
 const point=name=>scene.locator(`[data-geometry-object][aria-label="在图像中选择${name}"]`);
 async function read(name){return (await point(name).getAttribute('data-point-position')).split(',').map(Number);}

 await button('选择表达式 2').click();
 const number=root.getByRole('spinbutton',{name:'表达式 2 参数 a 数值',exact:true});
 for(const a of [1,.1,0,-.1,-1,0,2]){
  await number.fill(String(a));const zero=await read('交点 3');assert(Math.abs(zero[0])+Math.abs(zero[1])<1e-6);
  if(a===0){assert.equal(await point('交点 4').count(),0);assert((await scene.innerText()).includes('极限直线'));}
  else{const p=await read('交点 4');assert(Math.abs(p[0]-1/a)<1e-5&&Math.abs(p[1]-1/a**2)<1e-4);}
 }
 await number.fill('0');await page.screenshot({path:'artifacts/geometry-pole-limit.png'});await number.fill('-1');await read('交点 4');
 assert.deepEqual(errors,[]);console.log('PASS reciprocal line limit, fixed intersection, escaping intersection and repeated recovery across zero.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
