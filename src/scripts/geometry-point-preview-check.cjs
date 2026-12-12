const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto('http://127.0.0.1:5173/?preview=1',{waitUntil:'domcontentloaded'});await page.getByRole('main',{name:'慧学 首页'}).waitFor();await chooseModule(page,'几何与向量');
  const root=page.getByRole('region',{name:'几何与向量工作区'}),scene=root.getByRole('region',{name:'几何画布'});
  const cdp=await page.context().newCDPSession(page);
  for(const spatial of [false,true]){
   if(spatial){await page.getByRole('combobox',{name:'选择维度'}).click();await page.getByRole('option',{name:'3D',exact:true}).click();}
   await root.getByRole('button',{name:'添加几何对象',exact:true}).click();
   await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:spatial?'空间点':'点',exact:true}).click();
   const label=scene.locator('[data-point-coordinate]'),input=root.getByRole('textbox',{name:'坐标',exact:true});
   await label.waitFor();await input.fill(spatial?'(1,2,3)':'(1,2)');
   const original=await label.getAttribute('data-point-coordinate');assert.equal(original,spatial?'(1, 2, 3)':'(1, 2)');
   const handle=scene.locator('[data-geometry-add-preview] [data-geometry-handle="move"]');
   const box=await handle.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
   for(let i=0;i<=6;i++)await cdp.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x:x+i*3,y:y-i*2,id:1}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await page.waitForFunction(before=>document.querySelector('[data-point-coordinate]')?.getAttribute('data-point-coordinate')!==before,original);
   assert.equal(await input.inputValue(),await label.getAttribute('data-point-coordinate'));
   await label.click();await root.locator('.analysis-keyboard').waitFor();
   await root.getByRole('button',{name:'完成输入',exact:true}).click();
   await input.fill(spatial?'(0,1,2)':'(0,1)');
   assert.equal(await label.getAttribute('data-point-coordinate'),spatial?'(0, 1, 2)':'(0, 1)');
   if(!spatial)await page.screenshot({path:'artifacts/geometry-point-preview.png'});
   await scene.getByRole('button',{name:'完成添加',exact:true}).click();
   assert.equal(await root.locator('.geometry-object-row').count(),1);
  }
  assert.deepEqual(errors,[]);console.log('PASS: 2D/3D point coordinate label, math keyboard, touch translation and exact coordinate replacement.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
