const {chromium}=require('playwright');const assert=require('node:assert/strict'),fs=require('fs');const report=[];
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{
 async function setup(expression,{mobile=false,fallback=false,plot}={}){const c=await b.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:800},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1});await c.addInitScript(({expression,plot,fallback})=>{localStorage.setItem('mathspace.projects.v1',JSON.stringify([{version:1,id:'chunk-lod',name:'chunk-lod',objects:[{id:'f',name:'f',expression,plot,color:'#587bea',visible:true}],pages:{},view:'3d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1}]));localStorage.setItem('mathspace.active','chunk-lod');if(fallback)window.Worker=class{constructor(){throw Error('Test no worker')}};},{expression,plot,fallback});const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',e=>{if(e.type()==='error'&&!e.text().includes('404'))errors.push(e.text())});await p.goto('http://localhost:5173/?preview=1');await p.waitForFunction(()=>+document.querySelector('.surface-canvas')?.dataset.drawnTriangles>0);const stats=()=>p.locator('.surface-canvas').evaluate(e=>({...e.dataset}));return {c,p,errors,stats};}
 if(!process.env.CHUNK_MOBILE_ONLY&&!process.env.CHUNK_LEGACY_ONLY){
 const {c,p,errors,stats}=await setup('sin(x)+cos(y)');
 await p.getByRole('button',{name:'Z 轴视图',exact:true}).click();
 await p.getByRole('button',{name:'旁观者视角',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('.surface-canvas').dataset.chunkCovered==='true');
 const fly=async(key,altitude,ascending)=>{
  await p.locator('.surface-canvas canvas').focus();await p.keyboard.down(key);
  try{await p.waitForFunction(({altitude,ascending})=>{
   const z=+document.querySelector('.surface-canvas').dataset.cameraPosition.split(',')[2];return ascending?z>altitude:z<altitude;
  },{altitude,ascending});}finally{await p.keyboard.up(key);}
  await p.waitForFunction(()=>document.querySelector('.surface-canvas').dataset.chunkPending==='0');
 };
 await fly('Space',110,true);
 await p.waitForFunction(()=>+document.querySelector('.surface-canvas').dataset.chunkCoarse>0);
 const far=await stats();assert.equal(far.cameraZoom,'1');await p.screenshot({path:'artifacts/chunks-lod-wide.png'});
 await fly('ShiftLeft',15,false);
 await p.waitForFunction(count=>+document.querySelector('.surface-canvas').dataset.chunkCoarse<count,+far.chunkCoarse);
 const near=await stats();assert.equal(near.cameraZoom,'1');await p.screenshot({path:'artifacts/chunks-lod-close.png'});
 assert.deepEqual(errors,[]);report.push({lod:true,far,near});await c.close();console.log('PASS projected coarse/fine selection with fixed FOV',far.chunkCoarse,near.chunkCoarse);
 }
 if(!process.env.CHUNK_LEGACY_ONLY){
 const {c,p,errors,stats}=await setup('sin(x)+cos(y)',{mobile:true});await p.getByRole('button',{name:'旁观者视角',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.surface-canvas').dataset.chunkCovered==='true');await p.waitForTimeout(400);const before=await stats(),client=await c.newCDPSession(p),pad=await p.getByRole('button',{name:'向右移动',exact:true}).boundingBox(),canvas=await p.locator('.surface-canvas canvas').boundingBox();const x=pad.x+pad.width/2,y=pad.y+pad.height/2;
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});await p.waitForTimeout(1500);await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(200);const moved=await stats();assert.notEqual(moved.cameraPosition,before.cameraPosition);assert(+moved.chunkComputed>+before.chunkComputed);
 const px=canvas.x+canvas.width*.5,py=canvas.y+canvas.height*.35;
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:px-30,y:py,id:1},{x:px+30,y:py,id:2}]});
 for(let d=35;d<=70;d+=5)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:px-d,y:py,id:1},{x:px+d,y:py,id:2}]});
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(300);
 const afterPinch=await stats();assert.equal(afterPinch.cameraPosition,moved.cameraPosition);assert.equal(afterPinch.cameraZoom,'1');assert.equal(afterPinch.flightMoving,'false');assert(+afterPinch.chunkBytes<16*1024*1024);
 const ratio=await p.locator('.surface-canvas').evaluate(e=>e.querySelector('canvas').width/e.clientWidth);assert(ratio<=1.51);assert.deepEqual(errors,[]);await p.screenshot({path:'artifacts/chunks-mobile-touch.png'});report.push({mobile:true,before,moved,afterPinch,ratio});await c.close();console.log('PASS mobile touch travel, fixed FOV and buffer budget');
 }
 if(!process.env.CHUNK_MOBILE_ONLY){
 if(!process.env.CHUNK_LEGACY_ONLY){const {c,p,errors,stats}=await setup('sin(x)+cos(y)',{fallback:true});await p.getByRole('button',{name:'旁观者视角',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.surface-canvas').dataset.chunkCovered==='true',null,{timeout:30000});assert(+((await stats()).drawnTriangles)>0);assert.deepEqual(errors,[]);report.push({fallback:true,stats:await stats()});await c.close();console.log('PASS no Worker fallback');}
 for(const [expression,plot] of [['x^2+y^2+z^2=1',undefined],['参数曲面',{kind:'parametric',variables:['u','v'],expressions:['u','v','sin(u)+cos(v)'],ranges:[[-4,4],[-4,4]]}]]){const {c,p,errors,stats}=await setup(expression,{plot}),initial=await stats();await p.getByRole('button',{name:'旁观者视角',exact:true}).click();await p.waitForTimeout(700);assert(+((await stats()).drawnTriangles)>0,expression);await p.getByRole('button',{name:'旁观者视角',exact:true}).click();await p.waitForTimeout(250);assert(Math.hypot(...(await stats()).cameraPosition.split(',').map((v,i)=>+v-initial.cameraPosition.split(',').map(Number)[i]))<1e-8);assert.deepEqual(errors,[]);report.push({legacy:expression,initial,back:await stats()});await c.close();console.log('PASS preserved existing representation',expression);}
 }
 fs.writeFileSync('artifacts/spectator-chunk-lod-'+(process.env.CHUNK_LEGACY_ONLY?'legacy':process.env.CHUNK_MOBILE_ONLY?'mobile':'full')+'-report.json',JSON.stringify(report,null,2));
 }finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
