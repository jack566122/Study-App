const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');

async function main(){
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/?preview=1',{waitUntil:'domcontentloaded'});
  await chooseModule(page,'复平面');
  await page.getByRole('combobox',{name:'复平面模式',exact:true}).click();
  await page.getByRole('option',{name:'函数映射',exact:true}).click();
  const root=page.getByRole('region',{name:'复平面工作区',exact:true});
  const f=root.getByRole('textbox',{name:'映射函数 w = f(z)',exact:true});
  const z=root.getByRole('textbox',{name:'原像 z',exact:true});
  const svg=root.locator('svg[aria-label="映射图画布"]');
  const ready=root.locator('svg[aria-label="映射图画布"][data-complex-ready="true"]');
  const area=root.locator('[data-complex-area="image"]');
  const zoom=root.getByRole('button',{name:'映射图 放大',exact:true});
  const reset=()=>root.getByRole('button',{name:'映射图 重置视图',exact:true}).click();
  async function coveredDisk(){
   await ready.waitFor({state:'visible'});
   return area.evaluate(path=>{
    const svg=path.ownerSVGElement,[x,y,s]=svg.dataset.complexCamera.split(',').map(Number);
    const rect=svg.getBoundingClientRect(),radius=Math.min(2,.6*rect.height/(2*s));
    const local=path.getScreenCTM().inverse().multiply(svg.getScreenCTM());
    return Array.from({length:32},(_,i)=>{
     const angle=(i+.27)*Math.PI/16;
     const px=rect.width/2+(radius*Math.cos(angle)-x)*s,py=rect.height/2-(radius*Math.sin(angle)-y)*s;
     return path.isPointInFill(new DOMPoint(px,py).matrixTransform(local));
    }).every(Boolean);
   });
  }
  await f.fill('z^2');await z.fill('|z|≤2');
  for(let i=0;i<18;i++){
   if([0,4,9,14,17].includes(i))assert(await coveredDisk(),`mapped disk has no holes at zoom ${i}`);
   await zoom.click();
  }
  await reset();assert(await coveredDisk());
  if(process.env.MATHSPACE_REGION_SCREENSHOT)await page.screenshot({path:process.env.MATHSPACE_REGION_SCREENSHOT});
  await f.fill('z-10');await z.fill('|z-10|≤1');
  await root.getByRole('button',{name:'添加原像输入项',exact:true}).click();
  await page.keyboard.insertText('re(z)≥9');
  await root.getByRole('button',{name:'关闭公式编辑器',exact:true}).click();
  await ready.waitFor({state:'visible'});
  assert(await area.evaluate(path=>{
   const svg=path.ownerSVGElement,box=svg.getBoundingClientRect();
   const local=path.getScreenCTM().inverse().multiply(svg.getScreenCTM());
   return path.isPointInFill(new DOMPoint(box.width/2,box.height/2).matrixTransform(local));
  }),'offscreen source still produces its visible image');
  await f.fill('z^2');await z.fill('|z|≤2');
  await root.getByRole('textbox',{name:'原像输入 2',exact:true}).fill('re(z)≥0');
  for(let i=0;i<10;i++){await zoom.click();assert(await coveredDisk(),`half disk covers the full squared image at zoom ${i}`);}
  await reset();
  await root.getByRole('button',{name:'删除原像输入 2',exact:true}).click();
  await f.fill('1/(z-3)');await z.fill('|z|<4');
  const exteriorCovered=()=>area.evaluate(path=>{
   const svg=path.ownerSVGElement,[x,y,s]=svg.dataset.complexCamera.split(',').map(Number),box=svg.getBoundingClientRect();
   return Array.from({length:32},(_,i)=>{
    const angle=(i+.31)*Math.PI/16,radius=70/s;
    const w={x:x+radius*Math.cos(angle),y:y+radius*Math.sin(angle)};
    if(Math.abs(Math.hypot(w.x-3/7,w.y)-4/7)*s<2)return true;
    const expected=Math.hypot(w.x-3/7,w.y)>4/7;
    return path.isPointInFill(new DOMPoint(box.width/2+70*Math.cos(angle),box.height/2-70*Math.sin(angle)))===expected;
   }).every(Boolean);
  });
  for(const target of [20,.2,.002,.00002,.0000002]){
   await svg.evaluate((node,target)=>{
    const s=Number(node.dataset.complexCamera.split(',')[2]),box=node.getBoundingClientRect();
    node.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:Math.log(s/target)/.002,clientX:box.x+box.width/2,clientY:box.y+box.height/2}));
   },target);
   await page.waitForFunction(target=>Math.abs(Number(document.querySelector('svg[aria-label="映射图画布"]').dataset.complexCamera.split(',')[2])/target-1)<1e-6,target);
   assert(await exteriorCovered(),`the shifted-pole exterior is stable at scale ${target}`);
  }
  const box=await svg.boundingBox();
  await page.mouse.move(box.x+box.width/2-25,box.y+box.height/2);
  await page.mouse.down();await page.mouse.move(box.x+box.width/2+30,box.y+box.height/2+25,{steps:4});await page.mouse.up();
  assert(await exteriorCovered(),'unbounded coverage remains correct after panning');
  await reset();assert(await exteriorCovered());
  // Composite maps must display their image domain, including its clip,
  // instead of forward-mapping just the source's visible boundary.
  await f.fill('exp(-iπ/(z-1))');
  await z.fill('Re(z)<1');
  for(const expression of ['Im(z)>0','|z-1/2|>1/2']){
   await root.getByRole('button',{name:'添加原像输入项',exact:true}).click();
   await page.keyboard.insertText(expression);
   await root.getByRole('button',{name:'关闭公式编辑器',exact:true}).click();
  }
  await ready.waitFor({state:'visible'});
  assert.equal(await root.getByRole('slider').count(),0,'iπ produces no free parameter slider');
  await root.getByText('像域表达式',{exact:true}).click();
  assert.match(await root.locator('.complex-region-analysis').innerText(),/arg/);
  async function halfDisk(){
   return area.evaluate(path=>{
    const svg=path.ownerSVGElement,[x,y,s]=svg.dataset.complexCamera.split(',').map(Number),box=svg.getBoundingClientRect();
    const clipId=path.getAttribute('clip-path')?.slice(5,-1);
    const clip=clipId?svg.ownerDocument.getElementById(clipId).querySelector('path'):null;
    const samples=[[.4,.3],[-.4,.3],[.4,-.3],[1.3,.3],[.3/s,.4/s],[-.3/s,-.4/s]];
    return samples.every(([re,im])=>{
     const p=new DOMPoint(box.width/2+(re-x)*s,box.height/2-(im-y)*s);
     if(p.x<0||p.y<0||p.x>box.width||p.y>box.height)return true;
     const inside=path.isPointInFill(p.matrixTransform(path.getScreenCTM().inverse().multiply(svg.getScreenCTM())))&&(!clip||clip.isPointInFill(p));
     return inside===(Math.hypot(re,im)<1&&im>0);
    });
   });
  }
  for(const target of [85,1,1e5]){
   await svg.evaluate((node,target)=>{
    const s=Number(node.dataset.complexCamera.split(',')[2]),box=node.getBoundingClientRect();
    node.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY:Math.log(s/target)/.002,clientX:box.x+box.width/2,clientY:box.y+box.height/2}));
   },target);
   await page.waitForFunction(target=>Math.abs(Number(document.querySelector('svg[aria-label="映射图画布"]').dataset.complexCamera.split(',')[2])/target-1)<1e-6,target);
   await ready.waitFor({state:'visible'});
   assert(await halfDisk(),'composite half disk at scale '+target);
  }
  await f.fill('exp(-4*i*pi/(z-1))');
  await reset();await ready.waitFor({state:'visible'});
  assert(await area.evaluate(path=>{
   const svg=path.ownerSVGElement,box=svg.getBoundingClientRect();
   return path.isPointInFill(new DOMPoint(box.width/2,box.height/2+12));
  }),'multiple exponential periods also cover the lower half');
  if(process.env.MATHSPACE_UNBOUNDED_SCREENSHOT)await page.screenshot({path:process.env.MATHSPACE_UNBOUNDED_SCREENSHOT});
  assert(await svg.isVisible());
  assert.deepEqual(errors,[]);
  console.log('PASS: finite/unbounded SVG coverage, 18 zoom steps, shifted pole to scale 2e-7, composite exact half disk to scale 1e5, periods, pan/reset.');
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exit(1);});
