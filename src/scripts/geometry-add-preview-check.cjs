const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(4500);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://localhost:5173/?preview=1');await chooseModule(page,'几何与向量');
  const root=page.getByRole('region',{name:'几何与向量工作区'}),scene=root.getByRole('region',{name:'几何画布'});
  const rows=root.locator('.geometry-object-row'),preview=scene.locator('[data-geometry-add-preview]');
  const button=(name,area=root)=>area.getByRole('button',{name,exact:true});
  const tool=name=>button(name,scene.getByRole('group',{name:'图形调整'}));
  const field=name=>root.getByRole('region',{name:'几何参数编辑'}).getByRole('textbox',{name,exact:true});
  async function add(type){await button('添加几何对象').click();await button(type,root.getByRole('region',{name:'选择几何对象'})).click();await preview.waitFor();}
  const cdp=await page.context().newCDPSession(page);
  async function drag(key,dx,dy,touch=false){
   const handle=preview.locator(`.geometry-sketch-handle[data-geometry-handle="${key}"]`);
   const box=await handle.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
   if(touch){
    const dispatch=(type,t)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx*t,y:y+dy*t,id:1}]});
    await dispatch('touchStart',0);
    for(let i=1;i<=8;i++)await dispatch('touchMove',i/8);
    await dispatch('touchEnd',1);return;
   }
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:8});await page.mouse.up();
  }
  async function angle(vertex,value){
   const name=`内角 ${vertex}（°）`,parameters=scene.getByRole('group',{name:'图形参数'});
   await button(name,parameters).click();
   const input=parameters.getByRole('textbox',{name,exact:true});
   await input.fill(value);await input.press('Enter');
  }
  const outline=()=>preview.locator('[data-sketch-preview]').getAttribute('d');
  await add('三角形');assert.equal(await rows.count(),0);
  await preview.locator('[data-handle-kind="move"]').waitFor();
  const original=await outline();
  await drag('move',20,-15,true);
  const moved=await outline();assert.notEqual(moved,original);
  await tool('旋转').click();
  assert.equal(await preview.locator('[data-geometry-rotation]').getAttribute('data-geometry-rotation'),'0.0');
  await drag('rotate',-20,45,true);
  assert.notEqual(await outline(),moved);
  await tool('参数').click();
  assert.equal(await scene.locator('[data-measurement="area"],[data-measurement="perimeter"]').count(),0);
  await angle('A','50');await angle('B','70');
  const readAngle=async index=>Number(await scene.locator(`[data-measurement="angle:${index}"]`).getAttribute('data-value'));
  assert(Math.abs(await readAngle(0)-50)<1e-4&&Math.abs(await readAngle(1)-70)<1e-4);
  await field('顶点坐标').fill('(0, 0), (2, 0), (0, 3)');
  assert.match(await outline(),/L40,0 L0,-60/);
  await field('顶点坐标').press('Enter');
  assert.equal(await rows.count(),0);
  await button('完成添加',scene).click();await preview.waitFor({state:'detached'});
  assert.equal(await rows.count(),1);assert(await button('选择三角形 1').isVisible());
  await add('圆形');
  await field('半径').fill('');await button('完成添加',scene).click();
  assert.equal(await field('半径').getAttribute('aria-invalid'),'true');assert.equal(await rows.count(),1);
  await field('半径').fill('3');await preview.waitFor();
  await button('取消添加',scene).click();await preview.waitFor({state:'detached'});
  assert.equal(await rows.count(),1);
  await page.getByRole('combobox',{name:'选择维度'}).click();await page.getByRole('option',{name:'3D',exact:true}).click();
  await add('正方体');assert.equal(await rows.count(),0);
  const solid=()=>preview.locator('path').first().getAttribute('d');
  const initial=await solid();await drag('move',12,-10,true);const dragged=await solid();assert.notEqual(dragged,initial);
  await tool('参数').click();await field('边长').fill('3');const larger=await solid();assert.notEqual(larger,dragged);
  await tool('平移').click();await field('Δx').fill('1');const shifted=await solid();assert.notEqual(shifted,larger);
  await tool('旋转').click();await drag('rotate',-20,-20);const rotated=await solid();assert.notEqual(rotated,shifted);
  await field('图形旋转角（°）').fill('30');assert.notEqual(await solid(),rotated);
  await button('完成添加',scene).click();await preview.waitFor({state:'detached'});
  assert.equal(await rows.count(),1);assert(await button('选择正方体 2').isVisible());
  assert.deepEqual(errors,[]);
  console.log('PASS: 2D and 3D drafts render immediately, survive tool changes, and commit only on confirmation.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
