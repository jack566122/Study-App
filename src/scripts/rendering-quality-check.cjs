const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const workspace=(expression,view)=>({version:1,id:'render-quality',name:'Render quality',objects:[{id:'f',name:'f',expression,color:'#587bea',visible:true}],pages:{},view,bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1});
(async()=>{fs.mkdirSync('artifacts',{recursive:true});const browser=await chromium.launch({headless:true,channel:'msedge'}),report=[];
 try{
  async function check(expression,view,mobile=false,url='http://localhost:5173',label='current'){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1000,height:850},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1});
   await context.addInitScript(project=>{localStorage.setItem('mathspace.projects.v1',JSON.stringify([project]));localStorage.setItem('mathspace.active',project.id);window.__frames=[];window.__blank=0;window.__watch=false;let last=0;
    function tick(t){if(window.__watch){if(last)window.__frames.push(t-last);const e=document.querySelector('.surface-canvas');if(e&&Number(e.dataset.drawnTriangles)===0)window.__blank++;last=t;}else last=0;requestAnimationFrame(tick);}requestAnimationFrame(tick);
   },workspace(expression,view));
   const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&/WebGL|shader|THREE/.test(m.text()))errors.push(m.text());});
   await p.goto(url+'/?preview=1');await chooseModule(p,'函数与方程');
   const canvas=view==='3d'?p.locator('.surface-canvas'):p.getByRole('img',{name:'二维数学绘图画布'});
   if(view==='3d')await p.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>0);
   else await p.waitForFunction(()=>document.querySelector('svg[data-plot-ready="true"]'));
   await p.waitForTimeout(700);const initial=await canvas.evaluate(e=>({...e.dataset})),r=await canvas.boundingBox();
   await p.evaluate(()=>window.__watch=true);
   if(mobile){const cdp=await context.newCDPSession(p),x=r.x+r.width*.48,y=r.y+r.height*.5;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-65,y,id:1},{x:x+65,y,id:2}]});
    for(let i=0;i<20;i++){const d=65-i*1.7;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-d,y,id:1},{x:x+d,y,id:2}]});await p.waitForTimeout(16);}
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{
    await p.mouse.move(r.x+r.width*.48,r.y+r.height*.55);for(let i=0;i<12;i++){await p.mouse.wheel(0,70);await p.waitForTimeout(25);}
    await p.mouse.down();await p.mouse.move(r.x+r.width*.58,r.y+r.height*.58,{steps:24});await p.mouse.up();
   }
   await p.waitForTimeout(650);await p.evaluate(()=>window.__watch=false);
   const moved=await canvas.evaluate(e=>({...e.dataset}));
   const frames=await p.evaluate(()=>({times:window.__frames,blank:window.__blank}));frames.times.sort((a,b)=>a-b);
   const perf={samples:frames.times.length,medianMs:frames.times[Math.floor(frames.times.length*.5)],p95Ms:frames.times[Math.floor(frames.times.length*.95)],blank:frames.blank};
   assert.equal(frames.blank,0);assert.deepEqual(errors,[]);
   const stem=`artifacts/render-quality-${label}-${report.length}-${mobile?'touch':'desktop'}`;
   await p.screenshot({path:stem+'.png'});
   let spectator;
   if(view==='3d'){
    assert(Number(moved.surfaceTriangles)>0);assert(Number(moved.surfaceTriangles)<210000);
    await p.getByRole('button',{name:'恢复三维视图',exact:true}).click();await p.waitForTimeout(400);
    const pose=(await canvas.evaluate(e=>e.dataset.cameraPosition));
    await p.getByRole('button',{name:'旁观者视角',exact:true}).click();
    if(!expression.includes('z'))await p.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.chunkReady)>0);else await p.waitForTimeout(800);
    const back=p.getByRole('button',{name:'向后移动',exact:true}),box=await back.boundingBox();await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await p.waitForTimeout(700);await p.mouse.up();await p.waitForTimeout(700);
    spectator=await canvas.evaluate(e=>({...e.dataset}));assert(Number(spectator.drawnTriangles)>0);
    await p.screenshot({path:stem+'-spectator.png'});
    await p.getByRole('button',{name:'旁观者视角',exact:true}).click();await p.waitForTimeout(300);const restored=await canvas.evaluate(e=>e.dataset.cameraPosition);assert(Math.hypot(...restored.split(',').map((v,i)=>Number(v)-Number(pose.split(',')[i])))<1e-8);
   }else{
    const paths=await p.locator('.graph-curve').evaluateAll(es=>es.map(e=>e.getAttribute('d')||''));assert(paths.some(d=>d.length>100));assert(!paths.some(d=>/NaN|Infinity/.test(d)));
   }
   report.push({expression,view,mobile,label,initial,moved,spectator,perf});console.log('PASS',label,mobile?'touch emulation':'desktop',expression,JSON.stringify(perf));await context.close();
  }
  if(process.argv.includes('--compare'))for(const mobile of [false,true])await check('1/(x^2+y^2)','3d',mobile,'http://localhost:5174','baseline');
  const peakOnly=process.argv.includes('--peak-only');
  for(const expression of peakOnly?['1/(x^2+y^2)']:['1/(x^2+y^2)','x^2+y^2','sin(x)+cos(y)','x^2+2*y^2+3*z^2=1'])await check(expression,'3d');
  await check('1/(x^2+y^2)','3d',true);
  if(!peakOnly){for(const expression of ['sin(x)=sin(y)','x^2+2*y^2=4'])await check(expression,'2d');await check('sin(x)=sin(y)','2d',true);}
  fs.writeFileSync(`artifacts/render-quality${peakOnly?'-peak':''}-report.json`,JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
