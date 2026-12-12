const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const expressions=['x^2+y^2','sin(x)+cos(y)','sin(x*y)','sin(sqrt(x^2+y^2))','1/(x^2+y^2)'];
const project=expression=>({version:1,id:'surface-test',name:'3D regression',objects:[{id:'f',name:'f',expression,color:'#587bea',visible:true}],pages:{},view:'3d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1});
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});const report=[];try{
 async function setup(expression,mobile=false,fallback=false,theme='minimal'){
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:800},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1,...(mobile?{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36'}:{})});
  await context.addInitScript(({workspace,fallback,theme})=>{localStorage.setItem('mathspace.projects.v1',JSON.stringify([workspace]));localStorage.setItem('mathspace.active',workspace.id);localStorage.setItem('mathspace.display',JSON.stringify({theme}));if(fallback)window.Worker=class{constructor(){throw Error('test worker unavailable')}};
   window.__monitor=[];window.__times=[];let last=0;function watch(t){const e=document.querySelector('.surface-canvas');if(e&&Number(e.dataset.surfaceGeneration)>0){window.__monitor.push({generation:Number(e.dataset.surfaceGeneration),triangles:Number(e.dataset.drawnTriangles),geometries:Number(e.dataset.gpuGeometries)});if(last)window.__times.push(t-last);last=t;}requestAnimationFrame(watch)}requestAnimationFrame(watch);
  },{workspace:project(expression),fallback,theme});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:5174/?preview=1');await p.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>0,null,{timeout:30000});
  const stats=()=>p.locator('.surface-canvas').evaluate(e=>({...e.dataset}));return {p,context,errors,stats};
 }
 async function settle(p){await p.waitForTimeout(200);await p.waitForFunction(()=>{const e=document.querySelector('.surface-canvas');const k=e?.dataset.surfaceKey;if(!k)return false;window.__stableKey??={k,t:performance.now()};if(window.__stableKey.k!==k)window.__stableKey={k,t:performance.now()};return performance.now()-window.__stableKey.t>400;},null,{timeout:30000});await p.waitForTimeout(400);}
 for(let index=0;index<expressions.length;index++){
  const expression=expressions[index],{p,context,errors,stats}=await setup(expression);const initial=await stats();const r=await p.locator('.surface-canvas').boundingBox();await p.mouse.move(r.x+r.width*.5,r.y+r.height*.55);
  for(let i=0;i<36;i++){await p.mouse.wheel(0,300);await p.waitForTimeout(25);}await settle(p);const far=await stats();assert(Number(far.surfaceExtent)>Number(initial.surfaceExtent)*8,expression+' did not expand');assert(Number(far.surfaceTriangles)>0);assert(Number(far.surfaceTriangles)<210000);assert(Number(far.gpuGeometries)<=4);
  await p.screenshot({path:`artifacts/surface-${index}-far.png`});
  await p.mouse.down({button:'right'});await p.mouse.move(r.x+r.width*.75,r.y+r.height*.75,{steps:16});await p.mouse.up({button:'right'});await settle(p);const pan=await stats();assert.notEqual(pan.surfaceCenter,far.surfaceCenter,'pan did not move sampling center');
  await p.mouse.down();await p.mouse.move(r.x+r.width*.5,r.y+r.height*.5,{steps:12});await p.mouse.up();await settle(p);const rotate=await stats();assert(Number(rotate.surfaceTriangles)>0);
  await p.getByRole('button',{name:'恢复三维视图',exact:true}).click();await settle(p);const near=await stats();assert(Number(near.surfaceExtent)<=Number(initial.surfaceExtent)*2);assert(Number(near.gpuGeometries)<=4);await p.screenshot({path:`artifacts/surface-${index}-near.png`});
  const monitor=await p.evaluate(()=>({samples:window.__monitor.length,blank:window.__monitor.filter(v=>!v.triangles).length,maxGeometries:Math.max(...window.__monitor.map(v=>v.geometries))}));assert.equal(monitor.blank,0);assert.deepEqual(errors,[]);report.push({expression,initial,far,pan,rotate,near,monitor});await context.close();console.log('PASS desktop',expression,far.surfaceExtent,far.surfaceTriangles);
 }
 for(const [mobile,fallback,theme] of [[true,false,'minimal'],[false,true,'cyber'],[true,false,'jelly']]){
  const {p,context,stats,errors}=await setup('sin(x)+cos(y)',mobile,fallback,theme),initial=await stats();
  if(mobile){const client=await context.newCDPSession(p),r=await p.locator('.surface-canvas').boundingBox(),x=r.x+r.width*.5,y=r.y+r.height*.5;
   for(let gesture=0;gesture<3;gesture++){await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-100,y,id:1},{x:x+100,y,id:2}]});for(let i=0;i<14;i++){const d=100-i*5;await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-d,y,id:1},{x:x+d,y,id:2}]});}await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  }else{const r=await p.locator('.surface-canvas').boundingBox();await p.mouse.move(r.x+r.width*.5,r.y+r.height*.5);for(let i=0;i<20;i++)await p.mouse.wheel(0,300);}
  await settle(p);const far=await stats();assert(Number(far.surfaceExtent)>Number(initial.surfaceExtent));if(mobile){assert(Number(far.surfaceTriangles)<=80000);const ratio=await p.locator('.surface-canvas').evaluate(e=>e.querySelector('canvas').width/e.clientWidth);assert(ratio<=1.51);}
  const monitor=await p.evaluate(()=>({samples:window.__monitor.length,blank:window.__monitor.filter(v=>!v.triangles).length,maxGeometries:Math.max(...window.__monitor.map(v=>v.geometries))}));assert.equal(monitor.blank,0);assert.deepEqual(errors,[]);await p.screenshot({path:`artifacts/surface-${theme}-${mobile?'touch':'fallback'}.png`});report.push({mobile,fallback,theme,initial,far,monitor});console.log('PASS',mobile?'touch emulation':'worker fallback',theme,far.surfaceExtent,far.surfaceTriangles);await context.close();
 }
 fs.writeFileSync('artifacts/surface-dynamic-report.json',JSON.stringify(report,null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
