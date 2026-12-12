const {chromium}=require('playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
const mouse=process.argv.includes('--mouse')||process.env.DRAG_POINTER==='mouse',fallback=process.argv.includes('--fallback')||process.env.PLOT_FALLBACK==='1',delay=Number(process.argv.find(s=>s.startsWith('--delay='))?.slice(8)??process.env.PLOT_DELAY??80);
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'}),results=[];try{
 for(const source of ['a*sin(x)','a*x^2','sin(b*x)','a*tan(x)']){
  const p=await browser.newPage({viewport:{width:mouse?1280:390,height:844},hasTouch:!mouse});
  // Real plot Worker, with controlled response latency to expose the Android timing race.
  await p.addInitScript(({delay,fallback})=>{
   const NativeWorker=window.Worker;window.__plotJobs={sent:[],completed:[],maxInFlight:0};
   window.Worker=class {
    constructor(url,options){if(!String(url).includes('plot.worker'))return new NativeWorker(url,options);if(fallback)throw Error('test unavailable module Worker');this.worker=new NativeWorker(url,options);
     this.worker.onmessage=e=>setTimeout(()=>{window.__plotJobs.completed.push(e.data.id);this.onmessage?.(e);},delay);
     this.worker.onerror=e=>this.onerror?.(e);
    }
    postMessage(data){window.__plotJobs.sent.push({id:data.id,parameters:data.input.objects.map(o=>o.parameters)});window.__plotJobs.maxInFlight=Math.max(window.__plotJobs.maxInFlight,window.__plotJobs.sent.length-window.__plotJobs.completed.length);this.worker.postMessage(data);}
    terminate(){this.worker.terminate();}
   };
  },{delay,fallback});
  await p.goto('http://localhost:5173/?preview=1');await p.getByRole('button',{name:'添加本页函数',exact:true}).click();
  await p.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(source);await p.getByRole('button',{name:'确认函数',exact:true}).click();await p.locator('.plot-editor-dock').waitFor({state:'hidden'});
  const card=p.locator('.object-card').last(),name=(await card.getByRole('button',{name:/^选择函数 /}).getAttribute('aria-label')).replace('选择函数 ','');
  await card.getByRole('button',{name:`选择函数 ${name}`,exact:true}).click();
  const variable=source.includes('b')?'b':'a',slider=card.getByRole('slider',{name:`${name} 参数 ${variable} 滑块`,exact:true});
  await p.waitForFunction(()=>document.querySelector('.main-workspace svg[data-world-view]')?.dataset.plotReady==='true');
  const curve=p.locator('[data-curve]').last(),id=await curve.getAttribute('data-curve');
  await p.evaluate(id=>{window.__dragSamples=[];window.__watchDrag=true;function tick(){if(!window.__watchDrag)return;const path=document.querySelector(`[data-curve="${id}"] path`);window.__dragSamples.push({d:path?.getAttribute('d')??'',ready:document.querySelector('.main-workspace svg[data-world-view]')?.dataset.plotReady});requestAnimationFrame(tick);}requestAnimationFrame(tick);},id);
  const rect=await slider.boundingBox(),cdp=await p.context().newCDPSession(p),y=rect.y+rect.height/2;
  const point=t=>({x:rect.x+8+(rect.width-16)*t,y,id:1});
  if(mouse){const q=point(.55);await p.mouse.move(q.x,q.y);await p.mouse.down();}else await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(.55)]});
  for(let i=1;i<=36;i++){if(mouse){const q=point(.55+i*.004);await p.mouse.move(q.x,q.y);}else await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(.55+i*.004)]});await p.waitForTimeout(18);}
  const during=await p.evaluate(()=>window.__dragSamples);
  if(mouse)await p.mouse.up();else await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const value=Number(await slider.inputValue());assert(value>2,'native touch must actually change the parameter');
  assert(during.length>12);assert(during.every(s=>s.d.length>0),`${source}: blank frame during touch drag`);
  assert(new Set(during.map(s=>s.d)).size>2,`${source}: curve must update before releasing the thumb`);
  await p.waitForFunction(()=>document.querySelector('.main-workspace svg[data-world-view]')?.dataset.plotReady==='true');
  const final=await curve.locator('path').first().getAttribute('d');
  await p.waitForTimeout(220);assert.equal(await curve.locator('path').first().getAttribute('d'),final,'stale response overwrote final curve');
  await p.evaluate(()=>window.__watchDrag=false);
  const jobs=await p.evaluate(()=>window.__plotJobs);if(!fallback){assert.equal(jobs.sent.at(-1).parameters.at(-1)[variable],value);assert(jobs.maxInFlight<=1);}
  const svg=p.locator('.main-workspace svg[data-world-view]'),r=await svg.boundingBox(),camera=(await svg.getAttribute('data-world-view')).split(',').map(Number),sy=Number((await svg.getAttribute('data-axis-scale')).split(',')[1]);
  const coords=final.split(/[ML,\s]+/).filter(Boolean).map(Number);let checks=0,maxError=0;
  for(let i=0;i<coords.length;i+=2){const px=coords[i],py=coords[i+1];if(px<5||px>r.width-5||py<5||py>r.height-5)continue;
   const x=camera[0]+(px-r.width/2)/camera[2],y=camera[1]+(r.height/2-py)/sy;
   const expected=source==='a*sin(x)'?value*Math.sin(x):source==='a*x^2'?value*x*x:source==='sin(b*x)'?Math.sin(value*x):value*Math.tan(x);
   const error=Math.abs(y-expected)*sy;maxError=Math.max(maxError,error);checks++;assert(error<2,'final curve does not match final parameter');
  }
  assert(checks>2);
  results.push({source,value,frames:during.length,updates:new Set(during.map(s=>s.d)).size,blankFrames:during.filter(s=>!s.d).length,jobs:jobs.sent.length,maxError,checks,maxInFlight:jobs.maxInFlight});
  console.log('PASS visible, updating, final geometry correct',mouse?'mouse':fallback?'fallback-touch':'delayed-worker-touch',source);await p.close();
 }
 fs.writeFileSync(`artifacts/parameter-drag-${fallback?'fallback':mouse?'mouse':'touch'}-browser.json`,JSON.stringify(results,null,2));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
