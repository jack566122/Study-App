const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(5000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/?preview=1');await page.getByRole('main',{name:'慧学 首页'}).waitFor();await chooseModule(page,'几何与向量');
  const root=page.getByRole('region',{name:'几何与向量工作区'}),scene=root.getByRole('region',{name:'几何画布'});
  const svg=scene.getByRole('group',{name:'二维几何对象图'}),preview=scene.locator('[data-geometry-add-preview]');
  const field=name=>root.getByRole('region',{name:'几何参数编辑'}).getByRole('textbox',{name,exact:true});
  const measurement=key=>scene.locator(`[data-measurement="${key}"]`);
  const cdp=await page.context().newCDPSession(page);
  async function add(type){
   await root.getByRole('button',{name:'添加几何对象',exact:true}).click();
   await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();
   await preview.waitFor();
  }
  async function edit(key,value){
   await measurement(key).click();
   const input=scene.locator('.geometry-measurement-editor input');
   await input.fill(value);await input.press('Enter');
   assert.equal(await scene.locator('.geometry-measurement-editor').count(),0);
  }
  async function touchDrag(key,world){
   const handle=scene.locator(`[data-handle-kind][data-geometry-handle="${key}"]`);
   const box=await handle.boundingBox(),start=[box.x+box.width/2,box.y+box.height/2];
   const end=await svg.evaluate((svg,p)=>{
    const [x,y]=svg.dataset.geometryViewCenter.split(',').map(Number),[sx,sy]=svg.dataset.geometryAxisScale.split(',').map(Number);
    const q=new DOMPoint((p[0]-x)*sx,(y-p[1])*sy).matrixTransform(svg.getScreenCTM());return [q.x,q.y];
   },world);
   for(let i=0;i<=6;i++){
    await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:start[0]+(end[0]-start[0])*i/6,y:start[1]+(end[1]-start[1])*i/6,id:1}]});
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  async function nearField(name,expected){
   await page.waitForFunction(({name,expected})=>{
    const input=[...document.querySelectorAll('.geometry-composer input')].find(input=>input.getAttribute('aria-label')===name);
    const values=input?.value.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
    return values&&expected.every((value,i)=>Math.abs(values[i]-value)<.001);
   },{name,expected});
  }
  await add('点');await field('坐标').fill('(3,2)');await scene.getByRole('button',{name:'完成添加',exact:true}).click();
  for(const type of ['线段','射线','直线']){
   await add(type);
   assert.equal(await preview.locator('[data-handle-kind="move"]').count(),1);
   assert.equal(await preview.locator('[data-handle-kind="rotate"]').count(),1);
   assert.equal(await preview.locator('[data-handle-kind="vertex"]').count(),2);
   await measurement('length:0').waitFor();await measurement('rotation').waitFor();
   const endpoints=await preview.locator('[data-handle-kind="vertex"]').all();
   const grip=await preview.locator('[data-handle-kind="rotate"]').boundingBox();
   for(const endpoint of endpoints){
    const box=await endpoint.boundingBox();assert(Math.hypot(grip.x-box.x,grip.y-box.y)>30,'rotation grip stays clear of endpoints');
   }
   if(type==='线段')await page.screenshot({path:'artifacts/geometry-segment-preview.png'});
   await edit('length:0','6');assert(Math.abs(Number(await measurement('length:0').getAttribute('data-value'))-6)<1e-5);
   await edit('rotation','90');assert(Math.abs(Number(await measurement('rotation').getAttribute('data-value'))-90)<1e-4);
   if(type==='线段')await page.screenshot({path:'artifacts/geometry-segment-rotation-before.png'});
   await touchDrag('rotate',[4,3]);
   assert(Math.abs(Number(await measurement('length:0').getAttribute('data-value'))-6)<1e-5,'rotation preserves length');
   assert(Math.abs(Number(await measurement('rotation').getAttribute('data-value'))-90)>1,'rotation grip turns the primitive');
   await field('起点 A').fill('(-2,-1)');await field('终点 B').fill('(2,1)');
   await touchDrag('1',[3.08,2.07]);await nearField('终点 B',[3,2]);
   await touchDrag('1',[2.37,.12]);await nearField('终点 B',[2.37,0]);
   if(type!=='线段'){
    const box=await preview.locator('[data-sketch-preview]').boundingBox();
    assert(box.width>150||box.height>150,`${type} preview extends beyond its direction reference`);
   }
   await scene.getByRole('button',{name:'完成添加',exact:true}).click();
  }
  for(const type of ['圆形','椭圆']){
   await add(type);await field('中心坐标').fill('(-2,1.3)');await field(type==='圆形'?'半径':'长半轴 a').fill('2');
   if(type==='椭圆')await field('短半轴 b').fill('1');
   await measurement('position').waitFor();await edit('position','(1,2)');await nearField('中心坐标',[1,2]);
   await edit('radius','3');assert.equal(await field(type==='圆形'?'半径':'长半轴 a').inputValue(),'3');
   if(type==='椭圆'){
    await edit('majorAxis','8');assert.equal(await field('长半轴 a').inputValue(),'4');
    await edit('minorAxis','4');assert.equal(await field('短半轴 b').inputValue(),'2');
    await edit('rotation','30');assert.equal(await field('旋转角（°）').inputValue(),'30');
   }
   await touchDrag('move',[-2.37,.12]);await nearField('中心坐标',[-2.37,0]);
   await touchDrag('move',[3.08,2.07]);await nearField('中心坐标',[3,2]);
   await page.screenshot({path:`artifacts/geometry-${type==='圆形'?'circle':'ellipse'}-preview.png`});
   await scene.getByRole('button',{name:'完成添加',exact:true}).click();
  }
  assert.equal(await root.locator('.geometry-object-row').count(),6);
  const ray=root.getByRole('button',{name:'选择射线 3',exact:true});await ray.click();
  await root.getByRole('button',{name:'修改参数',exact:true}).click();
  await measurement('rotation').waitFor();await edit('rotation','45');
  await scene.getByRole('button',{name:'保存参数',exact:true}).click();
  await root.getByRole('button',{name:'选择椭圆 6',exact:true}).click();
  await root.getByRole('button',{name:'修改参数',exact:true}).click();
  await touchDrag('move',[2.37,1.37]);
  assert.match(await measurement('position').getAttribute('data-value'),/2\.37, 1\.37/,'editing does not snap back to the saved center');
  assert.deepEqual(errors,[]);
  console.log('PASS: touch preview/edit, lengths, inclinations, conic centers/axes, axis and existing-point snapping; ray/line extents.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
