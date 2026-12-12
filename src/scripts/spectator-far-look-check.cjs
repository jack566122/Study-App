const {chromium}=require('playwright');
const assert=require('node:assert/strict');

async function check(browser,mobile){
 const viewport=mobile?{width:420,height:850}:{width:1100,height:800};
 const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.addInitScript(()=>{
   const object={id:'f',name:'f',expression:'z=x^2+y^2',color:'#587bea',visible:true};
   const region={kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]};
   localStorage.setItem('mathspace.projects.v1',JSON.stringify([{version:1,id:'bowl',name:'bowl',objects:[object],pages:{},view:'3d',bounds:[0,1],region,order:5,surface:'wave',amplitude:1}]));
   localStorage.setItem('mathspace.active','bowl');
   window.bowlFrames=null;
   const sample=()=>{
    const data=document.querySelector('.surface-canvas')?.dataset;
    if(window.bowlFrames&&data?.navigationMode==='spectator')window.bowlFrames.push(+data.drawnTriangles);
    requestAnimationFrame(sample);
   };
   requestAnimationFrame(sample);
  });
  await page.goto('http://localhost:5173/?preview=1');
  const host=page.locator('.surface-canvas'),canvas=host.locator('canvas');
  const toggle=page.getByRole('button',{name:'旁观者视角',exact:true});
  const stats=()=>host.evaluate(element=>({...element.dataset}));
  await page.waitForFunction(()=>+document.querySelector('.surface-canvas')?.dataset.surfaceGeneration>0);
  const orbit=await stats();
  await toggle.click();
  await page.waitForFunction(()=>document.querySelector('.surface-canvas')?.dataset.chunkCovered==='true');
  const box=await canvas.boundingBox(),x=box.x+box.width*.53,y=box.y+box.height*.45;
  const touch=mobile?await page.context().newCDPSession(page):null;
  const dispatch=(type,touchPoints=[])=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
  const pinch=gap=>[{x:x-gap,y,id:1},{x:x+gap,y,id:2}];
  const initial=await stats();
  if(touch){
   await dispatch('touchStart',pinch(90));
   for(const gap of [78,64,50,40,30,20])await dispatch('touchMove',pinch(gap));
   await dispatch('touchEnd');
  }else{
   await page.mouse.move(x,y);
   for(let i=0;i<3;i++)await page.mouse.wheel(0,500);
  }
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const fixed=await stats();
  assert.equal(fixed.cameraZoom,'1');assert.equal(fixed.cameraPosition,initial.cameraPosition);assert.equal(fixed.cameraDirection,initial.cameraDirection);
  await page.evaluate(()=>{window.bowlFrames=[];});
  if(touch){
   const pad=await page.getByRole('button',{name:'向后移动',exact:true}).boundingBox();
   await dispatch('touchStart',[{x:pad.x+pad.width/2,y:pad.y+pad.height/2,id:1}]);
  }else{await canvas.focus();await page.keyboard.down('KeyS');}
  try{
   await page.waitForFunction(()=>Math.hypot(...document.querySelector('.surface-canvas').dataset.cameraPosition.split(',').map(Number))>105);
  }finally{if(touch)await dispatch('touchEnd');else await page.keyboard.up('KeyS');}
  await page.waitForFunction(()=>document.querySelector('.surface-canvas')?.dataset.chunkPending==='0');
  const distant=await stats();assert(+distant.drawnTriangles>0,'the distant paraboloid is in view');
  if(touch){
   await dispatch('touchStart',[{x,y,id:1}]);
   for(const dx of [10,20,30,40,50])await dispatch('touchMove',[{x:x+dx,y,id:1}]);
   await dispatch('touchEnd');
  }else{
   await page.mouse.move(x,y);await page.mouse.down();
   await page.mouse.move(x+50,y,{steps:12});await page.mouse.up();
  }
  await page.waitForFunction(before=>document.querySelector('.surface-canvas').dataset.cameraDirection!==before,distant.cameraDirection);
  await page.waitForFunction(()=>document.querySelector('.surface-canvas')?.dataset.chunkPending==='0');
  const side=await stats();assert(+side.drawnTriangles>0,'the paraboloid remains visible away from the center ray');
  assert.equal(side.cameraPosition,distant.cameraPosition);
  const frameStats=await page.evaluate(()=>{
   const frames=window.bowlFrames;window.bowlFrames=null;
   return {frames:frames.length,blank:frames.filter(value=>value===0).length};
  });
  assert(frameStats.frames>10);assert.equal(frameStats.blank,0);
  await host.screenshot({path:`artifacts/open-bowl-far-${mobile?'mobile':'desktop'}.png`});
  await page.getByRole('button',{name:'Z 轴视图',exact:true}).click();
  await page.waitForFunction(()=>+document.querySelector('.surface-canvas')?.dataset.drawnTriangles===0);
  assert.equal((await stats()).cameraPosition,side.cameraPosition);
  await page.getByRole('button',{name:'恢复三维视图',exact:true}).click();
  await page.waitForFunction(()=>{
   const data=document.querySelector('.surface-canvas')?.dataset;
   return data?.cameraPosition==='8,-10,8'&&+data.drawnTriangles>0;
  });
  const reset=await stats();assert.equal(reset.navigationMode,'spectator');assert.equal(reset.cameraZoom,'1');
  await toggle.click();
  await page.waitForFunction(()=>document.querySelector('.surface-canvas')?.dataset.navigationMode==='orbit');
  const restored=await stats();assert.equal(restored.orbitTarget,'0,0,0');
  assert.equal(restored.surfaceGeneration,orbit.surfaceGeneration);assert.deepEqual(errors,[]);
  console.log('PASS fixed view, distant flight and reset',mobile?'mobile viewport':'desktop',{...frameStats,triangles:+side.drawnTriangles,distance:Math.hypot(...side.cameraPosition.split(',').map(Number)),resetTriangles:+reset.drawnTriangles});
 }finally{await page.close();}
}

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{for(const mobile of [false,true])await check(browser,mobile);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
