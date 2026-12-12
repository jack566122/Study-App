const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const {chooseModule}=require('./module-navigation.cjs');
const expressions=process.env.SURFACE_EXPRESSIONS?.split(';')||['tan(x)','tan(x+y)','1/x','1/(x^2+y^2)','e^x','x^3+y^3','a*tan(x+y)+b'];

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'}),report=[];
 try{
  for(const mobile of process.env.SURFACE_TOUCH_ONLY?[true]:[false,true])for(const expression of expressions){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1100,height:800},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1});
   await context.addInitScript(expression=>{
    const workspace={version:1,id:'singular-test',name:'3D test',objects:[{id:'f',name:'f',expression,parameters:expression.includes('a*')?{a:1,b:0}:undefined,color:'#587bea',visible:true}],pages:{},view:'3d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1};
    localStorage.setItem('mathspace.projects.v1',JSON.stringify([workspace]));
    localStorage.setItem('mathspace.active',workspace.id);
   },expression);
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.goto((process.env.MATHSPACE_TEST_URL||'http://127.0.0.1:5173')+'/?preview=1');
   await chooseModule(page,'函数与方程');
   const host=page.locator('.surface-canvas'),canvas=host.locator('canvas');
   await page.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>0);
   const stats=()=>host.evaluate(node=>({...node.dataset}));
   const initial=await stats(),box=await canvas.boundingBox();
   await page.evaluate(()=>{
    window.__surfaceFrames={blank:0,frames:0,maxTriangles:0};
    function record(){
     const el=document.querySelector('.surface-canvas'),count=Number(el?.dataset.drawnTriangles);
     const m=window.__surfaceFrames;m.frames++;m.maxTriangles=Math.max(m.maxTriangles,count);
     if(!count)m.blank++;
     window.__surfaceAnimation=requestAnimationFrame(record);
    }
    record();
   });
   if(expression.includes('a*')){
    const originalCanvas=await canvas.elementHandle();
    await page.getByRole('button',{name:'选择函数 f',exact:true}).click();
    const slider=page.getByRole('slider',{name:'f 参数 a 滑块',exact:true}),r=await slider.boundingBox(),client=await context.newCDPSession(page),y=r.y+r.height/2;
    const point=i=>({x:r.x+r.width*(.56+i*.008),y,id:1});
    const counts=new Set();
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(0)]});
    for(let i=1;i<=24;i++){
     await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(i)]});
     await page.waitForTimeout(20);counts.add((await stats()).surfaceGeneration);
    }
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert(Number(await slider.inputValue())>2,'parameter drag must change the value');
    if(counts.size<=2){
     console.error('Parameter updates',mobile,[...counts],await page.evaluate(()=>window.__surfaceFrames),await stats());
     await page.screenshot({path:'artifacts/surface-parameter-drag.png'});
    }
    assert(counts.size>2,'surface must update during drag');
    assert(await originalCanvas.evaluate(node=>node.isConnected),'parameter input must reuse the renderer');
    await page.waitForFunction(()=>{const d=document.querySelector('.surface-canvas')?.dataset;return d?.surfaceEpoch===d?.navigationEpoch;});
   }
   if(mobile){
    const client=await context.newCDPSession(page),x=box.x+box.width*.5,y=box.y+box.height*.28;
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    for(let i=1;i<=10;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+i*3,y:y+i,id:1}]});
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-60,y,id:1},{x:x+60,y,id:2}]});
    for(let i=1;i<=12;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-60+i*3,y,id:1},{x:x+60-i*3,y,id:2}]});
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   }else{
    await page.mouse.move(box.x+box.width*.45,box.y+box.height*.45);
    await page.mouse.down();await page.mouse.move(box.x+box.width*.6,box.y+box.height*.52,{steps:14});await page.mouse.up();
    for(let i=0;i<8;i++){await page.mouse.wheel(0,100);await page.waitForTimeout(20);}
   }
   await page.waitForFunction(g=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>g,Number(initial.surfaceGeneration)).catch(async error=>{
    console.error('Zoom failure',expression,mobile,initial,await stats(),errors);
    await page.screenshot({path:'artifacts/surface-singularity-failure.png'});throw error;
   });
   const zoomed=await stats();assert(Number(zoomed.drawnTriangles)>0);assert(Number(zoomed.surfaceTriangles)<80000);
   await page.getByRole('button',{name:'旁观者视角',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.surface-canvas')?.dataset.chunkCovered==='true').catch(async error=>{
    console.error('Chunk load failure',expression,mobile,await stats(),errors);
    await page.screenshot({path:'artifacts/surface-singularity-failure.png'});throw error;
   });
   const spectator=await stats();assert(Number(spectator.chunkBytes)<24*1024*1024);
   const right=page.getByRole('button',{name:'向右移动',exact:true}),button=await right.boundingBox();
   await page.mouse.move(button.x+button.width/2,button.y+button.height/2);
   await page.mouse.down();await page.waitForTimeout(250);await page.mouse.up();
   await page.getByRole('button',{name:'旁观者视角',exact:true}).click();
   await page.getByRole('button',{name:'恢复三维视图',exact:true}).click();
   await page.waitForTimeout(150);
   const final=await stats(),monitor=await page.evaluate(()=>{cancelAnimationFrame(window.__surfaceAnimation);return window.__surfaceFrames;});
   assert.equal(monitor.blank,0,expression+' blank frames');
   assert.equal(final.navigationMode,'orbit');assert.equal(final.orbitTarget,'0,0,0');
   assert.deepEqual(errors,[]);
   if(mobile&&expression==='tan(x+y)'){
    const client=await context.newCDPSession(page),r=await canvas.boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
    await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-30,y,id:1},{x:x+30,y,id:2}]});
    for(let i=0;i<10;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-30-i*2,y,id:1},{x:x+30+i*2,y,id:2}]});
    await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.equal(Number((await stats()).drawnTriangles)>0,true);
   }
   await page.screenshot({path:'artifacts/surface-singularity-'+(mobile?'touch':'desktop')+'-'+expressions.indexOf(expression)+'.png'});
   report.push({expression,mobile,initial,zoomed,spectator,final,monitor});
   await context.close();
   console.log('PASS',mobile?'touch-emulated':'desktop',expression,'triangles',final.surfaceTriangles);
  }
  fs.writeFileSync('artifacts/surface-singularity-report.json',JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
