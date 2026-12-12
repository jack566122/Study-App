const {chromium}=require('playwright');const assert=require('node:assert/strict'),THREE=require('three'),fs=require('node:fs');
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'}),report=[];try{
 for(const [mobile,theme,axes] of [[false,'minimal',true],[true,'minimal',true],[true,'cyber',true],[false,'jelly',true],[false,'minimal',false]]){
  const context=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:800},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1});
  await context.addInitScript(({theme,axes})=>{localStorage.setItem('mathspace.projects.v1',JSON.stringify([{version:1,id:'cross',name:'cross',objects:['0','0.0001*x'].map((expression,i)=>({id:String(i),name:'f'+i,expression,color:['#587bea','#e7778d'][i],visible:true})),pages:{},view:'3d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1}]));localStorage.setItem('mathspace.active','cross');localStorage.setItem('mathspace.display',JSON.stringify({theme,axes}));},{theme,axes});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:5173/?preview=1');await p.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>0);await p.waitForTimeout(150);
  const initial=await p.locator('.surface-canvas').evaluate(e=>({...e.dataset})),axis=p.locator('.spatial-axes');assert(Number(initial.depthRatio)<=1000);
  assert.equal(await axis.getAttribute('data-enabled'),String(axes));
  if(axes){assert.equal(await axis.locator('[data-world-axis]').count(),3);assert.equal(await axis.evaluate(e=>getComputedStyle(e).pointerEvents),'none');const c=await axis.locator('[data-world-axis]').evaluateAll(es=>es.map(e=>getComputedStyle(e).color));assert.equal(new Set(c).size,3);assert(await axis.locator('.spatial-axis-number').filter({visible:true}).count()>=6);}
  const r=await p.locator('.surface-canvas').boundingBox(),step=Number(await axis.getAttribute('data-tick-step'));
  await p.screenshot({path:`artifacts/depth-axes-${mobile?'phone':'desktop'}-${theme}-${axes}.png`});
  if(!mobile&&theme==='minimal'&&axes){
   const camera=new THREE.PerspectiveCamera(38,r.width/r.height,.02*Number(initial.cameraDistance),12*Number(initial.cameraDistance));camera.up.set(0,0,1);camera.position.set(8,-10,8);camera.lookAt(0,0,.3);camera.updateMatrixWorld();const project=v=>{const q=new THREE.Vector3(...v).project(camera);return {x:r.x+(q.x+1)*r.width/2,y:r.y+(1-q.y)*r.height/2}};
   fs.writeFileSync('artifacts/intersection-color-reference.json',JSON.stringify({origin:project([0,0,0]),alongY:project([0,5,0]),rect:r}));
   await p.mouse.move(r.x+r.width*.5,r.y+r.height*.55);for(let i=0;i<16;i++){await p.mouse.wheel(0,200);await p.waitForTimeout(25);}await p.waitForTimeout(800);const zoom=await p.locator('.surface-canvas').evaluate(e=>({...e.dataset}));assert(Number(zoom.surfaceExtent)>Number(initial.surfaceExtent));assert(Number(await axis.getAttribute('data-tick-step'))>step);
   const before=await axis.locator('.spatial-axis-line').first().getAttribute('d');await p.mouse.down();await p.mouse.move(r.x+r.width*.65,r.y+r.height*.4,{steps:12});await p.mouse.up();await p.waitForTimeout(600);assert.notEqual(await axis.locator('.spatial-axis-line').first().getAttribute('d'),before);
   await p.screenshot({path:'artifacts/depth-axes-rotated-zoomed.png'});
  }
  assert.deepEqual(errors,[]);report.push({mobile,theme,axes,initial,step});console.log('PASS',mobile,theme,axes);await context.close();
 }
 fs.writeFileSync('artifacts/depth-axes-report.json',JSON.stringify(report,null,2));
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
