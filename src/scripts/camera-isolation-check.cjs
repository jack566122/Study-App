const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const report=[],vec=s=>s.split(',').map(Number),delta=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 async function setup(expression,mobile=false){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:800},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1});
  await context.addInitScript(expression=>{localStorage.setItem('mathspace.projects.v1',JSON.stringify([{version:1,id:'rig-test',name:'rig',objects:[{id:'f',name:'f',expression,color:'#587bea',visible:true}],pages:{},view:'3d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1}]));localStorage.setItem('mathspace.active','rig-test');},expression);
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:5173/?preview=1');
  await p.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>0);
  const stats=()=>p.locator('.surface-canvas').evaluate(e=>({...e.dataset})),frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const mode=async next=>{await p.getByRole('button',{name:'旁观者视角',exact:true}).click();await p.waitForFunction(m=>document.querySelector('.surface-canvas').dataset.navigationMode===m,next)};
  return {p,context,errors,stats,frame,mode};
 }
 for(const expression of ['sin(x)+cos(y)','x^2+y^2','sin(x*y)','sin(sqrt(x^2+y^2))'].filter(e=>!process.env.CAMERA_ONLY||process.env.CAMERA_ONLY===e)){
  const {p,context,errors,stats,frame,mode}=await setup(expression),canvas=p.locator('.surface-canvas canvas'),r=await canvas.boundingBox();
  await canvas.evaluate(e=>e.dataset.testIdentity='persistent');
  // Adjust the original orbit, then wait for damping to settle before saving it.
  await p.mouse.move(r.x+r.width*.45,r.y+r.height*.45);await p.mouse.down();await p.mouse.move(r.x+r.width*.52,r.y+r.height*.48,{steps:8});await p.mouse.up();await p.mouse.wheel(0,-60);
  await p.mouse.down({button:'right'});await p.mouse.move(r.x+r.width*.48,r.y+r.height*.5,{steps:5});await p.mouse.up({button:'right'});
  await p.waitForFunction(()=>{const e=document.querySelector('.surface-canvas'),p=e.dataset.cameraPosition.split(',').map(Number),previous=e._testPose; e._testPose=p;return previous&&Math.hypot(...p.map((v,i)=>v-previous[i]))<1e-8},{},{timeout:15000});
  const orbit=await stats();assert.deepEqual(vec(orbit.orbitTarget),[0,0,0]);
  await mode('spectator');const enter=await stats();assert(delta(vec(enter.cameraPosition),vec(orbit.cameraPosition))<.0001);
  await canvas.focus();await p.keyboard.down('KeyD');await p.keyboard.down('Space');await p.waitForTimeout(1800);await p.keyboard.up('KeyD');await p.keyboard.up('Space');await frame();const moved=await stats();assert(delta(vec(moved.cameraPosition),vec(enter.cameraPosition))>10,JSON.stringify({enter,moved}));
  await p.mouse.move(r.x+r.width*.5,r.y+r.height*.4);for(let i=0;i<6;i++){await p.mouse.wheel(0,i%2?-240:360);await frame();}
  const afterWheel=await stats();assert.deepEqual(vec(afterWheel.cameraPosition),vec(moved.cameraPosition));assert.equal(afterWheel.cameraZoom,'1');assert.equal(afterWheel.flightSpeedScale,moved.flightSpeedScale);
  await p.mouse.down();await p.mouse.move(r.x+r.width*.54,r.y+r.height*.44,{steps:8});await p.mouse.up();await frame();const looked=await stats();assert.deepEqual(vec(looked.cameraPosition),vec(moved.cameraPosition));assert(delta(vec(looked.cameraDirection),vec(moved.cameraDirection))>.03);
  for(let cycle=0;cycle<4;cycle++){
   await mode('orbit');const back=await stats();assert(delta(vec(back.cameraPosition),vec(orbit.cameraPosition))<.0001);assert(delta(vec(back.cameraDirection),vec(orbit.cameraDirection))<.0001);assert.deepEqual(vec(back.orbitTarget),[0,0,0]);
   // Includes time for previously queued worker generations to finish.
   await p.waitForTimeout(150);const settled=await stats();assert.equal(settled.navigationEpoch,settled.surfaceEpoch);assert.deepEqual(vec(settled.orbitTarget),[0,0,0]);
   await mode('spectator');const again=await stats();assert.deepEqual(vec(again.cameraPosition),vec(looked.cameraPosition));assert.equal(again.cameraZoom,looked.cameraZoom);assert(delta(vec(again.cameraDirection),vec(looked.cameraDirection))<1e-8);
  }
  // Plane changes and axis look shortcuts cannot move a spectator.
  await p.getByRole('button',{name:'坐标平面',exact:true}).click();for(const axis of ['X','Y','Z'])await p.getByRole('button',{name:`显示 ${axis} 坐标平面`,exact:true}).click();await frame();assert.equal((await stats()).coordinatePlanes,'111');assert.deepEqual(vec((await stats()).cameraPosition),vec(looked.cameraPosition));
  await p.getByRole('button',{name:'坐标平面',exact:true}).click();await p.getByRole('button',{name:'Z 轴视图',exact:true}).click();await p.waitForTimeout(400);const down=await stats();assert.deepEqual(vec(down.cameraPosition),vec(looked.cameraPosition));assert(Number(down.surfaceTriangles)>0||down.precisionLimited==='true');assert.equal(Number(down.surfacePoints),0);assert(Number(down.planeTriangles)<=14);
  await p.screenshot({path:`artifacts/camera-isolation-${expression.startsWith('x')?'bowl':expression.includes('+')?'wave':expression.includes('sqrt')?'radial':'xy'}.png`});
  assert.equal(await canvas.getAttribute('data-test-identity'),'persistent');assert.deepEqual(errors,[]);report.push({expression,orbit,moved,afterWheel,down});await context.close();console.log('PASS independent mode, fixed FOV, drag, queued epochs, planes:',expression);
 }
 {
  const {p,context,errors,stats,frame,mode}=await setup('sin(x)+cos(y)',true);await mode('spectator');const canvas=p.locator('.surface-canvas canvas'),r=await canvas.boundingBox(),client=await context.newCDPSession(p);
  const pad=await p.getByRole('button',{name:'向右移动',exact:true}).boundingBox();const start=await stats();await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:pad.x+pad.width/2,y:pad.y+pad.height/2,id:1}]});await p.waitForTimeout(600);await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await frame();const moved=await stats();assert(delta(vec(moved.cameraPosition),vec(start.cameraPosition))>1);
  const x=r.x+r.width*.5,y=r.y+r.height*.38;const pinch=async gap=>client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-gap,y,id:1},{x:x+gap,y,id:2}]});
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-30,y,id:1},{x:x+30,y,id:2}]});for(let gap=32;gap<=80;gap+=4){await pinch(gap);await p.waitForTimeout(20)}await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await frame();const afterPinch=await stats();assert.deepEqual(vec(afterPinch.cameraPosition),vec(moved.cameraPosition));assert.equal(afterPinch.cameraZoom,'1');assert.equal(afterPinch.flightMoving,'false');
  await p.screenshot({path:'artifacts/camera-isolation-touch.png'});assert.deepEqual(errors,[]);report.push({touchEmulation:true,start,moved,afterPinch});await context.close();console.log('PASS mobile touch hold and fixed FOV during pinch');
 }
 fs.writeFileSync('artifacts/camera-isolation-browser.json',JSON.stringify(report,null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
