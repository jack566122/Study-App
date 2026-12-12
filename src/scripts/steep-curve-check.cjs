const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const baseline=process.argv.find(a=>a.startsWith('--baseline='))?.slice(11);
if(baseline){
 const fs=require('node:fs'),{execFileSync}=require('node:child_process');fs.mkdirSync('artifacts/steep-baseline',{recursive:true});
 for(const name of ['plotRuntime.ts','plotRenderer.ts']){
  let source=execFileSync('git',['show',`${baseline}:src/${name}`],{encoding:'utf8'}).replaceAll("from './","from '../../src/");
  if(name==='plotRenderer.ts')source=source.replace("from '../../src/plotRuntime'","from './plotRuntime'");
  fs.writeFileSync(`artifacts/steep-baseline/${name}`,source);
 }
}
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 const page=await browser.newPage({viewport:{width:1000,height:950}});await page.goto('http://localhost:5173/');
 const result=await page.evaluate(async compare=>{
  async function run(module){
   const url=URL.createObjectURL(new Blob([`import {createPlotRenderer} from '${location.origin}${module}';const render=createPlotRenderer();onmessage=e=>{const start=performance.now();const frame=render(e.data);postMessage({frame,ms:performance.now()-start});}`],{type:'text/javascript'}));
   const worker=new Worker(url,{type:'module'}),frames=[],times=[];
   const cases=[['1/x^2',{x:.17,y:1e10,s:60}],['1/(x-.137)^2',{x:-.29,y:0,s:1e-5}],['1/(x-.137)^4',{x:.17,y:0,s:1e-9}],['exp(1/(x-.137)^2)',{x:-.29,y:0,s:.001}],['1/(sin(x)^2+x^2)',{x:.17,y:0,s:1e-5}],['exp(x)',{x:23,y:1e10,s:60}],['x^2',{x:0,y:0,s:60}],['ln(x)',{x:.17,y:-150,s:60}],['tan(x)',{x:0,y:0,s:60}],['1/x',{x:.17,y:0,s:60}]];
   for(let i=0;i<80;i++){
    const [expression,camera]=cases[i%cases.length];const input={objects:[{id:'f',name:'f',expression,color:'#5775d8',visible:true}],view:'2d',camera,size:{w:390,h:844}};
    const r=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('worker timeout')),15000);worker.onmessage=e=>{clearTimeout(timer);resolve(e.data)};worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};worker.postMessage(input)});
    if(i<cases.length)frames.push({expression,...r.frame});else times.push(r.ms);
   }
   worker.terminate();URL.revokeObjectURL(url);times.sort((a,b)=>a-b);return {frames,median:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)]};
  }
  const before=compare?await run('/artifacts/steep-baseline/plotRenderer.ts'):null;
  const after=await run('/src/plotRenderer.ts');return {before,after};
 },Boolean(baseline));
 const points=frame=>[...frame.paths.f.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[+x,+y]);
 for(const frame of result.after.frames){assert.deepEqual(frame.errors,[]);const pts=points(frame);assert(pts.length>1,frame.expression);assert(pts.every(p=>p.every(Number.isFinite)));assert(Math.min(...pts.map(p=>p[1]))<=0,`top edge ${frame.expression}`);}
 const far=result.after.frames[0];assert.equal((far.paths.f.match(/M/g)||[]).length,2,'both far branches');
 const metrics=r=>r&&{medianMs:r.median,p95Ms:r.p95,firstFive:r.frames.slice(0,5).map(f=>({source:f.expression,segments:(f.paths.f.match(/M/g)||[]).length,reachesTop:points(f).some(p=>p[1]<=0)}))};
 console.log(JSON.stringify({before:metrics(result.before),after:metrics(result.after)}));
 // Render the actual Worker SVG output at normal and large scales for visual inspection.
 await page.evaluate(frames=>{
  document.body.innerHTML='';document.body.style.cssText='background:#eef1f7;margin:16px;display:grid;grid-template-columns:repeat(3,1fr);gap:14px;font:14px sans-serif;color:#26314a';
  for(const f of frames){const card=document.createElement('div');card.style.cssText='background:white;padding:12px;border-radius:12px';const title=document.createElement('div');title.textContent=f.expression+'   y='+f.camera.y+'   scale='+f.camera.s;card.append(title);
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 390 844');svg.style.cssText='width:100%;height:390px';
   const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',f.paths.f);path.setAttribute('fill','none');path.setAttribute('stroke','#5775d8');path.setAttribute('stroke-width','3');svg.append(path);card.append(svg);document.body.append(card);
  }
 },[result.after.frames[0],result.after.frames[1],result.after.frames[3],result.after.frames[6],result.after.frames[8],result.after.frames[9]]);
 await page.screenshot({path:'artifacts/steep-curve-worker.png'});
 console.log('PASS: browser Worker viewport coverage, both branches, normal curves and bounded repeated frame rendering.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
