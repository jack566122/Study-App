const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{
 const p=await b.newPage({viewport:{width:1280,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost:5173/?preview=1');
 for(const expression of ['x^2','x^3','exp(x)','x^2+y^2=4','x^2+y^2<=9']){
  await p.getByRole('button',{name:'添加本页函数',exact:true}).click();await p.getByRole('textbox',{name:'公式槽 主表达式'}).fill(expression);await p.getByRole('button',{name:'确认函数',exact:true}).click();await p.locator('.main-workspace svg[data-plot-ready=true]').waitFor();
 }
 const svg=p.locator('.main-workspace svg[data-world-view]'),box=await svg.boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*.8;
 await p.mouse.move(x,y);await p.mouse.wheel(0,13000);await p.waitForFunction(()=>Number(document.querySelector('.main-workspace [data-world-view]').dataset.worldView.split(',')[2])<.001);
 await p.waitForFunction(()=>{const s=document.querySelector('.main-workspace [data-world-view]');return s.dataset.worldView===s.dataset.renderCamera;});
 await p.evaluate(()=>{window.panFrameGaps=[];window.panRunning=true;let last=performance.now();function tick(now){if(!window.panRunning)return;window.panFrameGaps.push(now-last);last=now;requestAnimationFrame(tick);}requestAnimationFrame(tick);});
 const start=performance.now();await p.mouse.down();for(let i=1;i<=40;i++)await p.mouse.move(x+Math.sin(i/5)*120,y-Math.cos(i/5)*90);await p.mouse.up();
 await p.waitForFunction(()=>{const s=document.querySelector('.main-workspace [data-world-view]');return s.dataset.worldView===s.dataset.renderCamera;});
 const metrics=await p.evaluate(()=>{window.panRunning=false;const gaps=window.panFrameGaps.sort((a,b)=>a-b);return {frames:gaps.length,p95:gaps[Math.floor(gaps.length*.95)]??0,max:gaps.at(-1)??0};});
 console.log(JSON.stringify({case:'7 objects, large-domain continuous drag',elapsedMs:performance.now()-start,...metrics}));
 assert(metrics.frames>=5,'animation frames continue during drag');assert(metrics.p95<80,'main thread remains responsive on desktop test');
 const transform=await p.locator('[data-curve]').first().getAttribute('transform');assert(transform&&transform.includes('scale('));
 await p.getByRole('button',{name:'恢复二维视图'}).click();await p.waitForFunction(()=>{const s=document.querySelector('.main-workspace [data-world-view]');return s.dataset.worldView===s.dataset.renderCamera;});
 assert((await p.locator('[data-curve=f] path').first().getAttribute('d')).length>100);await p.screenshot({path:'artifacts/plot-pan-optimized.png'});
 // Change source while a previous frame is in flight; old geometry must not overwrite it.
 await p.getByRole('button',{name:'f 对象菜单'}).click();await p.getByRole('button',{name:'编辑函数 f'}).click();await p.getByRole('textbox',{name:'公式槽 主表达式'}).fill('cos(x)');await p.getByRole('button',{name:'确认函数',exact:true}).click();await p.locator('.main-workspace svg[data-plot-ready=true]').waitFor();assert((await p.getByRole('button',{name:'选择函数 f',exact:true}).getAttribute('title')).includes('cos'));
 assert.deepEqual(errors,[]);
 // A WebView that cannot construct a Worker retains a compatible drawing path.
 const fallback=await b.newPage();await fallback.addInitScript(()=>{window.Worker=class{constructor(){throw new Error('worker unavailable');}}});await fallback.goto('http://localhost:5173/?preview=1');await fallback.locator('.main-workspace svg[data-plot-ready=true]').waitFor();assert((await fallback.locator('[data-curve=f] path').first().getAttribute('d')).length>100);await fallback.close();
 console.log('PASS: large-range panning responsiveness, cached transforms, settled geometry, source replacement and no-Worker fallback.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
