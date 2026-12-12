const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');

const object=(id,expression,plot)=>({id,name:id,expression,plot,color:'#587bea',visible:true});
function workspace(view,objects){
 return {version:1,id:'curve-test',name:'曲线验证',objects,pages:{},view,bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1};
}

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  async function start(data){
   const page=await browser.newPage({viewport:{width:860,height:760}}),errors=[];
   page.setDefaultTimeout(10000);
   page.on('pageerror',error=>errors.push(error.message));
   await page.addInitScript(project=>{
    localStorage.setItem('mathspace.projects.v1',JSON.stringify([project]));
    localStorage.setItem('mathspace.active',project.id);
   },data);
   await page.goto('http://localhost:5173/?preview=1');
   await chooseModule(page,'函数与方程');
   return {page,errors};
  }
  const {page,errors}=await start(workspace('2d',[
   object('circle','x^2+y^2=4'),object('contour','x^4+y^4=1'),object('reciprocal','1/x^2'),
  ]));
  const waitFrame=()=>page.waitForFunction(()=>{
   const svg=document.querySelector('svg[data-world-view]');
   return svg?.dataset.plotReady==='true'&&svg.dataset.worldView===svg.dataset.renderCamera;
  });
  await waitFrame();
  const path=id=>page.locator(`[data-curve="${id}"] .graph-curve`);
  assert.equal((await path('circle').getAttribute('d')).match(/A/g)?.length,4);
  assert.equal((await path('contour').getAttribute('d')).match(/M/g)?.length,1);
  assert.equal((await path('reciprocal').getAttribute('d')).match(/M/g)?.length,2);
  const error=await path('circle').evaluate(arc=>{
   const svg=arc.ownerSVGElement,{width,height}=svg.getBoundingClientRect();
   const [x,y,s]=svg.dataset.worldView.split(',').map(Number);
   const length=arc.getTotalLength();
   return Math.max(...Array.from({length:128},(_,i)=>{
    const p=arc.getPointAtLength(length*i/128);
    return Math.abs(Math.hypot((p.x-width/2)/s+x,(height/2-p.y)/s+y)-2)*s;
   }));
  });
  assert(error<.2,`Rendered circle error ${error} CSS px`);
  for(let i=0;i<4;i++)await page.getByRole('button',{name:'放大',exact:true}).click();
  await waitFrame();
  assert.equal((await path('circle').getAttribute('d')).match(/A/g)?.length,4);
  assert.deepEqual(errors,[]);
  await page.close();

  const spatial=await start(workspace('3d',[object('space','空间曲线',{
   kind:'parametric',expressions:['3*cos(t)','3*sin(t)','sin(2*t)'],variables:['t'],ranges:[[0,2*Math.PI]],
  })]));
  const surface=spatial.page.locator('.surface-canvas');
  await spatial.page.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.curveSegments)>0);
  const before=Number(await surface.getAttribute('data-curve-segments'));
  const box=await surface.boundingBox();
  await spatial.page.mouse.move(box.x+box.width*.55,box.y+box.height*.5);
  for(let i=0;i<24;i++)await spatial.page.mouse.wheel(0,-160);
  await spatial.page.waitForFunction(previous=>{
   const segments=Number(document.querySelector('.surface-canvas')?.dataset.curveSegments);
   return segments>0&&segments!==previous;
  },before);
  assert.deepEqual(spatial.errors,[]);
  console.log('PASS browser circle screen error, continuous implicit curve, pole separation and WebGL curve refinement');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
