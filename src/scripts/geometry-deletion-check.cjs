const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  await chooseModule(page,'几何与向量');
  page.setDefaultTimeout(5000);
  const root=page.getByRole('region',{name:'几何与向量工作区'});
  const button=name=>root.getByRole('button',{name,exact:true});
  const rows=root.locator('.geometry-object-row');
  const scene=root.getByRole('region',{name:'几何画布'});
  const shapes=scene.locator('[data-geometry-object]');
  const count=async(rowsCount,shapeCount=rowsCount)=>{
   await rows.last().waitFor({state:rowsCount?'visible':'detached'});
   assert.equal(await rows.count(),rowsCount);
   assert.equal(await shapes.count(),shapeCount);
  };
  async function add(type){
   await button('添加几何对象').click();
   await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();
   await button('完成添加').click();
  }
  async function dimension(value){
   await page.getByRole('combobox',{name:'选择维度',exact:true}).click();
   await page.getByRole('option',{name:value,exact:true}).click();
  }
  const cdp=await page.context().newCDPSession(page);
  async function swipe(row,dx,dy){
   await row.scrollIntoViewIfNeeded();
   const rect=await row.boundingBox(),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
   const dispatch=(type,ratio)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:type==='touchEnd'?[]:[{x:x+dx*ratio,y:y+dy*ratio}],
   });
   await dispatch('touchStart',0);
   for(const step of [.25,.5,.75,1])await dispatch('touchMove',step);
   await dispatch('touchEnd',1);
  }
  await add('点');await add('圆形');await add('矩形');
  await swipe(rows.first(),130,0);await count(3);
  await button('删除模式').click();
  await swipe(rows.first(),-120,0);await count(3);
  await swipe(rows.first(),45,-100);await count(3);
  await swipe(rows.first(),30,0);await count(3);
  await swipe(rows.first(),130,4);await count(2);
  assert.equal(await rows.filter({hasText:'点 1'}).count(),0);
  await button('撤销删除').click();await count(3);
  assert.match(await rows.first().innerText(),/点 1/);
  await button('退出删除模式').click();
  await button('隐藏矩形 3').click();await count(3,2);
  await dimension('3D');await add('球体');await count(1);
  await dimension('2D');await button('删除模式').click();await button('一键删除').click();await count(0);
  assert.equal(await button('一键删除').isDisabled(),true);
  await dimension('3D');await count(0);
  await button('撤销删除').click();await count(1);
  await dimension('2D');await count(3,2);
  await button('删除模式').click();await button('删除圆形 2').click();await count(2,1);
  await page.keyboard.press('Escape');
  assert.equal(await button('退出删除模式').count(),0);

  for(let i=0;i<5;i++)await add('点');
  await button('删除模式').click();
  const scroll=root.locator('.geometry-panel-scroll');
  await scroll.evaluate(node=>{node.scrollTop=0;});
  await swipe(rows.first(),8,-110);
  await page.waitForFunction(()=>document.querySelector('.geometry-panel-scroll').scrollTop>30);
  await count(7,6);
  assert.deepEqual(errors,[]);
  console.log('PASS: geometry right-swipe, vertical scrolling, direction and distance thresholds, individual deletion, 2D/3D clear, and undo.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
