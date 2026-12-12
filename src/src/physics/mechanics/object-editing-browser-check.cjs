const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.MATHSPACE_PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.MATHSPACE_MECHANICS_ORIGIN||'http://127.0.0.1:5173';
const out=process.env.MATHSPACE_MECHANICS_SCREENSHOTS;
const near=(a,b,t=.018)=>assert(Math.abs(a-b)<t,`${a} != ${b}`);
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});
try{if(out)fs.mkdirSync(out,{recursive:true});
for(const[width,height,theme]of [[844,390,'minimal'],[390,844,'minimal'],[844,390,'cyber'],[390,844,'jelly']]){
const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.addInitScript(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme})),theme);
await page.goto(origin+'/?preview=1');const x=width>height?2:0,y=width>height?2:6;
await page.evaluate(async({x,y})=>{
const {createScene,placeObject}=await import('/src/physics/mechanics/scene.ts');
const {saveExperiment}=await import('/src/physics/mechanics/experimentFiles.ts');
const box={...placeObject('box',{x,y},false,'b'),width:2};
const wall={...placeObject('wall',{x:x+3,y},false,'wall'),width:.4,height:3};
const support={...placeObject('platform',{x,y:y-1.25},false,'p'),width:8,height:.5};
saveExperiment(localStorage,{id:'edit',name:'手势编辑',scene:{...createScene(),ground:false,gravityEnabled:false,objects:[box,wall,support]}});
saveExperiment(localStorage,{id:'ball',name:'半径手势',scene:{...createScene(),ground:false,gravityEnabled:false,objects:[placeObject('circle',{x,y},false,'ball')]}});
saveExperiment(localStorage,{id:'ground-grid',name:'贴地网格吸附',scene:{...createScene(),gravityEnabled:false,
  objects:[placeObject('box',{x:x+.8,y:.5},false,'ground-grid')]}});
saveExperiment(localStorage,{id:'arc',name:'圆弧手势',scene:{...createScene(),objects:[placeObject('arcPlatform',{x,y:0},false,'arc',true)]}});
saveExperiment(localStorage,{id:'aligned',name:'同向边缘吸附',scene:{...createScene(),ground:false,gravityEnabled:false,objects:[
  {...placeObject('box',{x,y},false,'target'),height:1.4},placeObject('box',{x:x+1.4,y:y-.2},false,'aligned')]}});
const curve=placeObject('arcPlatform',{x,y:y-1.5},false,'curve');
saveExperiment(localStorage,{id:'seam-resize',name:'贴地上边缘接圆弧',scene:{...createScene(),gravityEnabled:false,objects:[
  placeObject('arcPlatform',{x,y:0},false,'curve'),
  {...placeObject('box',{x:x-2.25,y:.5},false,'seam-resize'),width:2}]}});
saveExperiment(localStorage,{id:'seams',name:'圆弧端点贴合',scene:{...createScene(),ground:false,gravityEnabled:false,objects:[curve,
  {...placeObject('box',{x:x-2.25,y:y-1.5-8/54},false,'horizontal'),width:2},
  {...placeObject('box',{x:x+1.25+8/54,y:y+2},false,'vertical'),height:2}]}});
saveExperiment(localStorage,{id:'tangent',name:'圆弧特殊吸附',scene:{...createScene(),ground:false,gravityEnabled:false,objects:[curve,
  {...placeObject('circle',{x:x+.25,y:y+.75},false,'tangent'),radius:.2}]}});
},{x,y});
const home=page.getByRole('main',{name:'慧学 首页'});
await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();
const view=page.getByRole('main',{name:'二维力学实验'}),canvas=view.getByRole('group',{name:'二维力学画布'});
const open=async name=>{await view.getByRole('button',{name:'实验文件',exact:true}).tap();await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:new RegExp(name)}).tap();};
await open('手势编辑');
const world=async(x,y)=>{const r=await canvas.boundingBox();const[cx,cy,s]=(await canvas.getAttribute('data-camera')).split(',').map(Number);return{x:r.x+r.width/2+(x-cx)*s,y:r.y+r.height/2-(y-cy)*s};};
const tap=async(x,y)=>{const p=await world(x,y);await page.touchscreen.tap(p.x,p.y);};
const cdp=await page.context().newCDPSession(page);
const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
const drag=async(from,to,cancel=false,inspect)=>{await touch('touchStart',[{id:1,...from}]);for(let i=1;i<=14;i++)await touch('touchMove',[{id:1,x:from.x+(to.x-from.x)*i/14,y:from.y+(to.y-from.y)*i/14}]);
await canvas.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));await inspect?.();await touch(cancel?'touchCancel':'touchEnd',[]);};
const body=canvas.locator('[data-object-id=b]');
const geom=async()=>({p:(await body.getAttribute('data-position')).split(',').map(Number),g:(await body.getAttribute('data-geometry')).split(',').map(Number)});
const input=name=>view.getByRole('textbox',{name,exact:true});
await tap(x,y);assert.equal(await canvas.locator('[data-object-controls=b] [data-object-handle]').count(),9);
await drag(await world(x+1,y),await world(x+2.74,y),false,async()=>{
near(Number(await input('宽度').inputValue()),3.8);assert(await canvas.locator('[data-snap-kind]').count()>0);
if(out)await page.screenshot({path:path.join(out,`direct-snap-${theme}-${width}.png`)});
});
let a=await geom();near(a.g[0],3.8);near(a.p[0]-a.g[0]/2,x-1);near(a.p[0]+a.g[0]/2,x+2.8);
assert.equal(await canvas.locator('[data-snap-kind]').count(),0,'guides disappear when the edit ends');
const toggleSnap=async enabled=>{await view.getByRole('button',{name:'力学设置',exact:true}).tap();await view.getByRole('checkbox',{name:'靠近时吸附边缘',exact:true}).setChecked(enabled);await view.getByRole('button',{name:'关闭参数面板'}).tap();};
await toggleSnap(false);
await drag(await world(x+2.8,y),await world(x+2.68,y));near((await geom()).g[0],3.68);
await drag(await world(x+2.68,y),await world(x+2.8,y));near((await geom()).g[0],3.8);
await toggleSnap(true);await tap(x+.9,y);
// A corner controls both dimensions and keeps the opposite corner stationary.
await drag(await world(x+2.8,y+.5),await world(x+2.4,y+1));
a=await geom();near(a.g[0],3.4);near(a.g[1],1.5);near(a.p[0]-a.g[0]/2,x-1);near(a.p[1]-a.g[1]/2,y-.5);
// Cancellation and a second finger never commit a partial edit.
const before=await geom();
await drag(await world(a.p[0]+a.g[0]/2,a.p[1]),await world(a.p[0]+a.g[0]/2+.3,a.p[1]),true);
assert.deepEqual(await geom(),before);near(Number(await input('宽度').inputValue()),before.g[0]);
let p=await world(a.p[0]+a.g[0]/2,a.p[1]);await touch('touchStart',[{id:1,...p}]);await touch('touchMove',[{id:1,x:p.x+8,y:p.y}]);
await touch('touchStart',[{id:1,x:p.x+8,y:p.y},{id:2,x:p.x-60,y:p.y+30}]);await touch('touchEnd',[]);
assert.deepEqual(await geom(),before);
// Closing numeric fields leaves the selected object's direct controls available.
await view.getByRole('button',{name:'关闭参数面板'}).tap();assert.equal(await canvas.locator('[data-object-controls=b]').count(),1);
a=await geom();const r=Number((await canvas.getAttribute('data-camera')).split(',')[2]);const radius=a.g[1]/2+32/r;
await drag(await world(a.p[0],a.p[1]+radius),await world(a.p[0]-radius*Math.sin(20*Math.PI/180),a.p[1]+radius*Math.cos(20*Math.PI/180)));
a=await geom();near(a.g[3],20,.3);
// Numeric editing and paused shape rebuilding retain time and mass.
await tap(a.p[0],a.p[1]);const heightInput=input('高度');await heightInput.fill('1.2');await heightInput.press('Enter');near((await geom()).g[1],1.2);
// An uncommitted numerical edit is committed on blur before the drag snapshot.
a=await geom();const theta=a.g[3]*Math.PI/180;
const startEdge=await world(a.p[0]+a.g[0]/2*Math.cos(theta),a.p[1]+a.g[0]/2*Math.sin(theta));
const targetEdge=await world(a.p[0]+(a.g[0]/2+.3)*Math.cos(theta),a.p[1]+(a.g[0]/2+.3)*Math.sin(theta));
await input('宽度').fill('2.6');await drag(startEdge,targetEdge);near((await geom()).g[0],2.9);
await view.getByRole('button',{name:'关闭参数面板'}).tap();
await view.getByRole('button',{name:'单步推进',exact:true}).tap();const clock=await view.locator('.mechanics-time').textContent();
a=await geom();await tap(a.p[0],a.p[1]);await input('宽度').fill('2');await input('宽度').press('Enter');assert.equal(await view.locator('.mechanics-time').textContent(),clock);
await view.getByRole('button',{name:'继续',exact:true}).tap();assert.equal(await canvas.locator('[data-object-controls]').count(),0);await view.getByRole('button',{name:'暂停',exact:true}).tap();
// Circle radius follows a direct handle; numerical fields track its value.
await open('半径手势');await tap(x,y);
await drag(await world(x+.5,y),await world(x+.85,y));near(Number(await input('半径').inputValue()),.85);
await view.getByRole('button',{name:'关闭参数面板'}).tap();
// Arc radius and angular endpoint controls lie on the real circular surface.
await open('圆弧手势');const arc=canvas.locator('[data-object-id=arc]');
await tap(x+.8,.25);await view.getByRole('button',{name:'关闭参数面板'}).tap();
const handle=canvas.locator('[data-object-handle=radius]');const h=await handle.boundingBox();
await drag({x:h.x+h.width/2,y:h.y+h.height/2},{x:h.x+h.width/2+15,y:h.y+h.height/2-10});
const geometry=(await arc.getAttribute('data-geometry')).split(',').map(Number);assert(Math.abs(geometry[2]-2)>.03);
assert.equal(await canvas.locator('[data-object-handle=arcStart]').count(),1);assert.equal(await canvas.locator('[data-object-handle=arcEnd]').count(),1);
const endHandle=canvas.locator('[data-object-handle=arcEnd]'),endBox=await endHandle.boundingBox();
await drag({x:endBox.x+endBox.width/2,y:endBox.y+endBox.height/2},{x:endBox.x+endBox.width/2-5,y:endBox.y+endBox.height/2+15});
const endAfter=await endHandle.boundingBox();await page.touchscreen.tap(endAfter.x+endAfter.width/2,endAfter.y+endAfter.height/2);
assert(Math.abs(Number(await input('圆弧结束角').inputValue())-360)>1);
await view.getByRole('button',{name:'关闭参数面板'}).tap();
const savedPath=await arc.locator('.mechanics-object-shape').getAttribute('d');
await view.getByRole('button',{name:'实验文件',exact:true}).tap();await view.getByRole('dialog').getByRole('button',{name:'保存实验',exact:true}).tap();await view.getByRole('dialog').getByRole('button',{name:'保存',exact:true}).tap();
await page.reload();await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();await open('圆弧手势');
assert.equal(await arc.locator('.mechanics-object-shape').getAttribute('d'),savedPath,'gesture-edited geometry survives reopening');
// Same-facing upper edges align while the side faces remain in contact.
await open('同向边缘吸附');await tap(x+1.4,y-.2);await view.getByRole('button',{name:'关闭参数面板'}).tap();
await drag(await world(x+1.4,y-.2),await world(x+1.06,y+.08),false,async()=>{
  assert(await canvas.locator('[data-snap-kind=alignment]').count()>0);
  if(out)await page.screenshot({path:path.join(out,`upper-edge-snap-${theme}-${width}.png`)});
});
const aligned=(await canvas.locator('[data-object-id=aligned]').getAttribute('data-position')).split(',').map(Number);
near(aligned[0],x+1,1e-9);near(aligned[1]+.5,y+.7,1e-9);
// The small ball locks to the exact vertical tangent of the analytic arc.
await open('圆弧特殊吸附');await tap(x+.25,y+.75);await view.getByRole('button',{name:'关闭参数面板'}).tap();
await drag(await world(x+.25,y+.75),await world(x+.55-3/54,y+1-5/54),false,async()=>{
  assert(await canvas.locator('[data-snap-kind=tangent]').count()>0);
  if(out)await page.screenshot({path:path.join(out,`cardinal-arc-snap-${theme}-${width}.png`)});
});
const tangent=canvas.locator('[data-object-id=tangent]');
let tangentPosition=(await tangent.getAttribute('data-position')).split(',').map(Number);
near(tangentPosition[0],x+.55,1e-9);near(tangentPosition[1],y+1,1e-9);
await view.getByRole('button',{name:'单步推进',exact:true}).tap();
assert.deepEqual((await tangent.getAttribute('data-position')).split(',').map(Number),tangentPosition,'the snapped pose survives the first physics step');
await toggleSnap(false);
await drag(await world(x+.55,y+1),await world(x+.45,y+.9));
tangentPosition=(await tangent.getAttribute('data-position')).split(',').map(Number);
near(tangentPosition[0],x+.45,1e-5);near(tangentPosition[1],y+.9,1e-5);
// Arc seams win over end-cap contact in both tangent directions.
await open('圆弧端点贴合');
for(const[id,from,to]of [
  ['horizontal',[x-2.25,y-1.5-8/54],[x-2.25,y-1.5]],
  ['vertical',[x+1.25+8/54,y+2],[x+1.25,y+2]]]){
  await tap(...from);await view.getByRole('button',{name:'关闭参数面板'}).tap();
  await drag(await world(...from),await world(...to),false,async()=>{
    assert(await canvas.locator('[data-snap-kind=tangent]').count()>0,`${id} seam: ${await canvas.locator(`[data-object-id=${id}]`).getAttribute('data-position')}, ${await canvas.locator(`[data-object-id=${id}]`).getAttribute('data-geometry')}`);
    if(out)await page.screenshot({path:path.join(out,`arc-seam-${id}-${theme}-${width}.png`)});
  });
  const position=(await canvas.locator(`[data-object-id=${id}]`).getAttribute('data-position')).split(',').map(Number);
  near(position[0],to[0],1e-12);near(position[1],to[1],1e-12);
}
await open('贴地上边缘接圆弧');await tap(x-2.25,.5);await view.getByRole('button',{name:'关闭参数面板'}).tap();
await drag(await world(x-2.25,1),await world(x-2.25,.5+5/54),false,async()=>{
  assert(await canvas.locator('[data-snap-kind=tangent]').count()>0,'upper resize acquires the actual horizontal arc tangent');
  if(out)await page.screenshot({path:path.join(out,`resize-arc-seam-${theme}-${width}.png`)});
});
const resized=canvas.locator('[data-object-id=seam-resize]');
const resizedPosition=(await resized.getAttribute('data-position')).split(',').map(Number);
const resizedGeometry=(await resized.getAttribute('data-geometry')).split(',').map(Number);
assert.equal(resizedGeometry[1],.5);assert.equal(resizedPosition[1],.25);assert.equal(resizedPosition[0],x-2.25);
await open('贴地网格吸附');await tap(x+.8,.5);await view.getByRole('button',{name:'关闭参数面板'}).tap();
const grounded=canvas.locator('[data-object-id=ground-grid]');
await drag(await world(x+.8,.5),await world(x+.57,.5));
let groundedPosition=(await grounded.getAttribute('data-position')).split(',').map(Number);
near(groundedPosition[0],x+.5,1e-10);near(groundedPosition[1],.5,1e-10);
await drag(await world(x+.5,.5),await world(x+.76,.5));
groundedPosition=(await grounded.getAttribute('data-position')).split(',').map(Number);
near(groundedPosition[0],x+.76,1e-6);near(groundedPosition[1],.5,1e-10);
assert.deepEqual(errors,[]);console.log(`PASS direct object controls, live parameters, geometric snap, rotate, cancel/pinch and paused edits ${width}×${height} ${theme}`);await page.close();
}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
