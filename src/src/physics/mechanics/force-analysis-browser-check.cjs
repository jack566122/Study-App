const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.MATHSPACE_PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.MATHSPACE_MECHANICS_ORIGIN||'http://127.0.0.1:5173',out=process.env.MATHSPACE_MECHANICS_SCREENSHOTS;
const near=(a,b,t=.035)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});
try{if(out)fs.mkdirSync(out,{recursive:true});
for(const[width,height,theme]of[[844,390,'minimal'],[390,844,'minimal'],[844,390,'cyber'],[390,844,'jelly']]){
 const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.addInitScript(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme})),theme);await page.goto(origin+'/?preview=1');
 await page.evaluate(async()=>{const{createScene,placeObject}=await import('/src/physics/mechanics/scene.ts');const{saveExperiment}=await import('/src/physics/mechanics/experimentFiles.ts');
 const arc=placeObject('arcPlatform',{x:0,y:0},false,'arc');
 const {center}= (await import('/src/physics/mechanics/arcPlatform.ts')).arcPlatformGeometry(arc);
 const angle=-10*Math.PI/180, distance=arc.radius-.2;
 const slider={...placeObject('circle',{x:center.x+distance*Math.cos(angle),y:center.y+distance*Math.sin(angle)},false,'slider'),radius:.2};
 saveExperiment(localStorage,{id:'curve',name:'下滑验证',scene:{...createScene(),ground:false,forceAnalysis:{slider:{enabled:true,resultant:false}},objects:[arc,slider]}});
 const launchAngle=-Math.PI/3;
 const flyer={...placeObject('circle',{x:center.x+distance*Math.cos(launchAngle),y:center.y+distance*Math.sin(launchAngle)},false,'flyer'),
   radius:.2,vx:-8*Math.sin(launchAngle),vy:8*Math.cos(launchAngle)};
 saveExperiment(localStorage,{id:'flight',name:'圆弧往返验证',scene:{...createScene(),ground:false,
   forceAnalysis:{flyer:{enabled:true,resultant:false}},objects:[{...arc,friction:0},flyer]}});
 saveExperiment(localStorage,{id:'flush',name:'贴合验证',scene:{...createScene(),objects:[
   placeObject('box',{x:-.5,y:.5},false,'base'),placeObject('box',{x:-.5,y:1.5},false,'stack'),
   placeObject('circle',{x:.5,y:.5},false,'flushBall')]}});
 saveExperiment(localStorage,{id:'impact',name:'冲击验证',scene:{...createScene(),groundRestitution:.8,forceScale:.05,forceAnalysis:{ball:{enabled:true,resultant:true,values:true,leverArm:true}},objects:[{...placeObject('circle',{x:0,y:.8},false,'ball'),radius:.2,vx:1,vy:-8,restitution:.8}]}});
 saveExperiment(localStorage,{id:'force',name:'受力验证',scene:{...createScene(),objects:[placeObject('box',{x:-1,y:.515},false,'b1'),{...placeObject('circle',{x:1,y:.515},false,'b2'),mass:2}]}});});
 const home=page.getByRole('main',{name:'慧学 首页'});await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();
 const view=page.getByRole('main',{name:'二维力学实验'}),canvas=view.getByRole('group',{name:'二维力学画布'});
 const open=async()=>{await view.getByRole('button',{name:'实验文件',exact:true}).tap();await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/受力验证/}).tap();};await open();
 const select=async number=>{await view.getByRole('button',{name:'场景物品',exact:true}).tap();await view.getByRole('region',{name:'场景物品列表'}).getByRole('button',{name:new RegExp('^#'+number+' ')}).tap();};
 const close=()=>view.getByRole('button',{name:'关闭参数面板'}).tap();
 const forces=(body,kind)=>canvas.locator(`[data-force-body=${body}][data-force-kind=${kind}]:not([data-force-event])`);
 const values=async locator=>(await locator.getAttribute('data-force-vector')).split(',').map(Number);
 assert.equal(await canvas.locator('[data-force-body]').count(),0);
 await select(1);await view.getByRole('switch',{name:'受力分析',exact:true}).tap();await view.getByRole('switch',{name:'显示合力',exact:true}).tap();await close();
 assert.equal(await canvas.locator('.mechanics-force-label,.mechanics-force-label-bg,.mechanics-force-leader').count(),0,'default is arrows only');
 await select(1);assert.equal(await view.getByRole('switch',{name:'显示数值',exact:true}).getAttribute('aria-checked'),'false');
 assert.equal(await view.getByRole('switch',{name:'显示力臂',exact:true}).count(),0);
 await view.getByRole('switch',{name:'显示数值',exact:true}).tap();await close();assert(await canvas.locator('.mechanics-force-label').count()>0);
 assert.equal(await forces('b1','gravity').count(),1);assert.equal(await forces('b1','normal').count(),0);assert.equal(await forces('b1','resultant').count(),0,'unknown pre-solve contact does not become a false net force');
 await select(2);await view.getByRole('switch',{name:'受力分析',exact:true}).tap();
 assert.equal(await view.getByRole('switch',{name:'显示数值',exact:true}).getAttribute('aria-checked'),'false');
 assert.equal(await view.getByRole('switch',{name:'显示力臂',exact:true}).getAttribute('aria-checked'),'false');
 await view.getByRole('switch',{name:'显示力臂',exact:true}).tap();await view.getByRole('switch',{name:'显示数值',exact:true}).tap();await close();assert.equal(await canvas.locator('[data-force-kind=gravity]').count(),2);
 await view.getByRole('button',{name:'开始',exact:true}).tap();
 await select(2);assert.equal(await view.getByRole('switch',{name:'受力分析',exact:true}).isEnabled(),true);
 await view.getByRole('switch',{name:'受力分析',exact:true}).tap();assert.equal(await canvas.locator('[data-force-body=b2]').count(),0);
 await view.getByRole('switch',{name:'受力分析',exact:true}).tap();await close();
 await page.waitForTimeout(1250);await view.getByRole('button',{name:'暂停',exact:true}).tap();
 near((await values(forces('b1','gravity')))[1],-9.81);near((await values(forces('b2','gravity')))[1],-19.62);
 const normals=await forces('b1','normal').evaluateAll(items=>items.map(item=>({v:item.getAttribute('data-force-vector').split(',').map(Number),p:item.getAttribute('data-force-point').split(',').map(Number)})));
 assert.equal(normals.length,1);near(normals[0].v[1],9.81);
 const centre=(await canvas.locator('[data-object-id=b1]').getAttribute('data-position')).split(',').map(Number);
 near(normals[0].p[0],centre[0],.00001);near(normals[0].p[1],centre[1],.00001);
 assert((await forces('b2','normal').getAttribute('data-force-point')).split(',').map(Number)[1]<.025,'rigid ball keeps actual contact point');
 const net=await values(forces('b1','resultant'));near(Math.hypot(...net),0);
 const g1=Number(await forces('b1','gravity').getAttribute('data-force-pixels')),g2=Number(await forces('b2','gravity').getAttribute('data-force-pixels'));near(g2/g1,2,.00001);
 const frozen=await canvas.locator('[data-force-body]').evaluateAll(items=>items.map(item=>item.getAttribute('data-force-vector')));await page.waitForTimeout(120);
 assert.deepEqual(await canvas.locator('[data-force-body]').evaluateAll(items=>items.map(item=>item.getAttribute('data-force-vector'))),frozen,'pause retains current forces');
 const labelBoxes=await canvas.locator('.mechanics-force-label-bg').evaluateAll(items=>items.map(item=>({x:+item.getAttribute('x'),y:+item.getAttribute('y'),w:+item.getAttribute('width'),h:+item.getAttribute('height')})));
 for(let i=0;i<labelBoxes.length;i++)for(let j=i+1;j<labelBoxes.length;j++){const a=labelBoxes[i],b=labelBoxes[j];assert(!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y),'force labels do not overlap');}
 if(out)await page.screenshot({path:path.join(out,`force-values-${theme}-${width}.png`)});
 for(const number of [1,2]){await select(number);await view.getByRole('switch',{name:'显示数值',exact:true}).tap();await close();}
 assert.equal(await canvas.locator('.mechanics-force-label,.mechanics-force-label-bg').count(),0,'numeric labels can be hidden for all bodies');
 if(out)await page.screenshot({path:path.join(out,`force-analysis-${theme}-${width}.png`)});
 for(const number of [1,2]){await select(number);await view.getByRole('switch',{name:'显示数值',exact:true}).tap();await close();}
 // Shared display scale updates every body without stepping or moving it.
 const time=await view.locator('.mechanics-time').textContent(),positions=await canvas.locator('[data-object-id]').evaluateAll(items=>items.map(item=>item.getAttribute('data-position')));
 await view.getByRole('button',{name:'力学设置',exact:true}).tap();const scale=view.getByRole('textbox',{name:'力矢量比例尺',exact:true});await scale.fill('10');await scale.press('Enter');await close();
 near(Number(await forces('b1','gravity').getAttribute('data-force-pixels')),2*g1,.00001);assert.equal(await view.locator('.mechanics-time').textContent(),time);assert.deepEqual(await canvas.locator('[data-object-id]').evaluateAll(items=>items.map(item=>item.getAttribute('data-position'))),positions);
 // Touch zoom changes projection, while N/px and the underlying solved values stay fixed.
 const cdp=await page.context().newCDPSession(page),startScale=Number((await canvas.getAttribute('data-camera')).split(',')[2]);
 const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 await touch('touchStart',[{id:1,x:width/2-40,y:130},{id:2,x:width/2+40,y:130}]);
 await touch('touchMove',[{id:1,x:width/2-65,y:130},{id:2,x:width/2+65,y:130}]);await touch('touchEnd',[]);
 assert(Number((await canvas.getAttribute('data-camera')).split(',')[2])>startScale*1.4);
 near(Number(await forces('b1','gravity').getAttribute('data-force-pixels')),2*g1,.00001);
 assert.deepEqual(await canvas.locator('[data-force-body]').evaluateAll(items=>items.map(item=>item.getAttribute('data-force-vector'))),frozen);
 // A paused geometry edit invalidates the old contact solution, without resetting the clock.
 await select(1);const y=view.getByRole('textbox',{name:'竖直位置 y',exact:true});await y.fill('4');await y.press('Enter');await close();
 assert.equal(await canvas.locator('[data-force-kind=normal]').count(),0);assert.equal(await forces('b1','resultant').count(),0);
 assert.equal(await view.locator('.mechanics-time').textContent(),time);
 // Turning gravity off invalidates solved contacts and never leaves an old G arrow.
 await view.getByRole('button',{name:'力学设置',exact:true}).tap();await view.getByRole('switch',{name:'启用重力',exact:true}).tap();await close();assert.equal(await canvas.locator('[data-force-kind=gravity]').count(),0);assert.equal(await canvas.locator('[data-force-kind=normal]').count(),0);
 // Re-enable on the physical world; the scene settings persist independently.
 await view.getByRole('button',{name:'力学设置',exact:true}).tap();await view.getByRole('switch',{name:'启用重力',exact:true}).tap();await close();
 await select(1);await view.getByRole('switch',{name:'受力分析',exact:true}).tap();await close();assert.equal(await canvas.locator('[data-force-body=b1]').count(),0);assert(await canvas.locator('[data-force-body=b2]').count()>0);
 await select(1);await view.getByRole('switch',{name:'受力分析',exact:true}).tap();await close();
 await view.getByRole('button',{name:'实验文件',exact:true}).tap();await view.getByRole('dialog').getByRole('button',{name:'保存实验',exact:true}).tap();await view.getByRole('dialog').getByRole('button',{name:'保存',exact:true}).tap();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('mathspace.physics.mechanics.v1'))[0].scene);assert.equal(saved.forceScale,10);assert.equal(saved.forceAnalysis.b1.enabled,true);assert.equal(saved.forceAnalysis.b1.resultant,true);assert.equal(saved.forceAnalysis.b2.enabled,true);assert.equal(saved.forceAnalysis.b1.values,true);assert.equal(saved.forceAnalysis.b2.leverArm,true);
 await page.reload();await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();await open();assert.equal(await canvas.locator('[data-force-kind=gravity]').count(),2);assert.equal(await canvas.locator('[data-force-kind=normal]').count(),0);
 await view.getByRole('button',{name:'实验文件',exact:true}).tap();await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/冲击验证/}).tap();
 for(let i=0;i<24&&await canvas.locator('[data-force-impact]').count()===0;i++)await view.getByRole('button',{name:'单步推进',exact:true}).tap();
 assert.equal(await forces('ball','kineticFriction').locator('[data-force-lever]').count(),1,'friction on a rigid ball has a real moment arm');
 const impact=canvas.locator('[data-force-kind=normal][data-force-impact]');assert.equal(await impact.count(),1);assert.match(await impact.textContent(),/碰撞/);
 assert.equal(await impact.locator('.mechanics-force-shaft').getAttribute('stroke-dasharray'),'4 3');
 // Even long collision labels fit their backgrounds on a narrow mobile viewport.
 for(const label of await canvas.locator('.mechanics-force-label').all())assert(await label.evaluate(el=>el.getComputedTextLength()<=+el.previousElementSibling.getAttribute('width')-10));
 if(out)await page.screenshot({path:path.join(out,`force-impact-${theme}-${width}.png`)});
 await view.getByRole('button',{name:'单步推进',exact:true}).tap();await view.getByRole('button',{name:'单步推进',exact:true}).tap();
 assert(await canvas.locator('[data-force-event]').count()>0);assert.match(await canvas.locator('[data-force-event]').first().textContent(),/@/);
 assert.equal(await canvas.locator('[data-force-kind=normal]:not([data-force-event])').count(),0,'historical impact is not continuous support');
 await view.getByRole('button',{name:'实验文件',exact:true}).tap();
 await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/下滑验证/}).tap();
 const samples=await view.getByRole('button',{name:'单步推进',exact:true}).evaluate(async button=>{
   const readings=[];
   for(let i=0;i<80;i++){
     button.click();await new Promise(requestAnimationFrame);
     if(i<12)continue;
     const normals=[...document.querySelectorAll('[data-force-body=slider][data-force-kind=normal]')];
     readings.push({visible:normals.length>0,dashed:normals.some(n=>n.querySelector('.mechanics-force-shaft').hasAttribute('stroke-dasharray'))});
   }
   return readings;
 });
 assert(samples.filter(s=>s.visible).length>40);assert(!samples.some(s=>s.dashed),'sliding support arrows stay solid');
 if(out)await page.screenshot({path:path.join(out,`force-arc-slide-${theme}-${width}.png`)});
 if(theme==='minimal'){
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();
   await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/贴合验证/}).tap();
   const flush=async()=>canvas.locator('[data-object-id]').evaluateAll(items=>items.map(item=>
     item.getAttribute('data-position').split(',').map(Number)));
   const before=await flush();
   await view.getByRole('button',{name:'开始',exact:true}).tap();
   for(let frame=0;frame<12;frame++){
     await page.evaluate(()=>new Promise(requestAnimationFrame));
     const current=await flush();
     for(let i=0;i<before.length;i++){
       near(current[i][0],before[i][0],1e-5);
       near(current[i][1],before[i][1],1e-5);
     }
   }
   await view.getByRole('button',{name:'暂停',exact:true}).tap();
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();
   await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/圆弧往返验证/}).tap();
   const flight=await view.getByRole('button',{name:'单步推进',exact:true}).evaluate(async button=>{
     const positions=[];
     for(let i=0;i<200;i++){
       button.click();await new Promise(requestAnimationFrame);
       const [x,y]=document.querySelector('[data-object-id=flyer]').getAttribute('data-position').split(',').map(Number);
       const supporting=!!document.querySelector('[data-force-body=flyer][data-force-kind=normal]:not([data-force-event])');
       positions.push({x,y,supporting});
     }
     return positions;
   });
   const firstAirborne=flight.findIndex(sample=>sample.y>2.501);
   assert(firstAirborne>=0,'the ball rises above the endpoint');
   const airborne=flight.filter(sample=>sample.y>2.501);
   assert(airborne.every(sample=>Math.abs(sample.x-.55)<1e-9),'the airborne ball does not drift sideways');
   // The first airborne sample may include contact during part of its step.
   assert(airborne.slice(1).every(sample=>!sample.supporting),'fully airborne steps have no arc support');
   assert(flight.slice(firstAirborne+1).some(sample=>sample.y<2.49&&sample.supporting),'the ball returns to the arc');
 }
 assert.deepEqual(errors,[]);await page.close();console.log(`PASS multi-body forces, real points, scale, pause, running toggles, pinch, edit invalidation, persistence and impact events ${width}×${height} ${theme}`);
}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
