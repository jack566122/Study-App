const {chromium}=require('playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'}),results=[];try{
 for(const source of ['tan(x)','sec(x)^2','sin(x)','cos(x)','sin(x)^2','sec(x)','x^2']){
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto('http://localhost:5173/?preview=1');await p.getByRole('button',{name:'添加本页函数',exact:true}).click();
  await p.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(source);await p.getByRole('button',{name:'确认函数',exact:true}).click();await p.locator('.plot-editor-dock').waitFor({state:'hidden'});
  await p.getByRole('button',{name:'隐藏 f',exact:true}).click();
  const svg=p.locator('.main-workspace svg[data-world-view]'),last=p.locator('[data-curve]').last();
  async function ready(){await p.waitForFunction(()=>{const s=document.querySelector('.main-workspace svg[data-world-view]');return s.dataset.worldView===s.dataset.renderCamera;});}
  await ready();assert((await last.locator('path').first().getAttribute('d')).length>10);
  const name=source.replace(/[^a-z0-9]/gi,'');await p.screenshot({path:`artifacts/periodic-${name}-normal.png`});
  await p.getByRole('button',{name:'选择 X 轴',exact:true}).click();const minus=p.getByRole('button',{name:'X轴缩小',exact:true}),plus=p.getByRole('button',{name:'X轴放大',exact:true});
  let previousAlpha=0;
  for(let i=0;i<65;i++){await minus.click();if(i%5===4&&source!=='x^2'){await ready();const layer=p.locator('.periodic-density');const alpha=await layer.count()?Number(await layer.getAttribute('opacity')):0;assert(alpha>=previousAlpha-.001,'density blend must not jump backward');previousAlpha=alpha;}}
  await ready();
  const states=await p.evaluate(()=>{const s=document.querySelector('.main-workspace svg[data-world-view]'),r=s.getBoundingClientRect(),g=document.querySelector('.periodic-density');return {w:r.width,h:r.height,camera:s.dataset.worldView.split(',').map(Number),scales:s.dataset.axisScale.split(',').map(Number),alpha:g?Number(g.getAttribute('opacity')):0,rows:g?[...g.querySelectorAll('rect')].map(e=>({top:Number(e.getAttribute('y')),bottom:Number(e.getAttribute('y'))+Number(e.getAttribute('height')),alpha:Number(e.getAttribute('fill-opacity'))})):[],noninteractive:g?getComputedStyle(g).pointerEvents:null};});
  const origin=states.h/2+states.camera[1]*states.scales[1],sy=states.scales[1];
  if(source==='x^2')assert.equal(states.rows.length,0);
  else{
   assert(states.alpha>.99);assert(states.rows.length>0);assert.equal(states.noninteractive,'none');
   if(source==='sin(x)'||source==='cos(x)')assert(states.rows.every(r=>r.top>=origin-sy-1.51&&r.bottom<=origin+sy+1.51));
   if(source==='sec(x)^2')assert(states.rows.every(r=>r.bottom<=origin-sy+1.51));
   if(source==='sec(x)')assert(states.rows.every(r=>r.bottom<origin||r.top>origin));
   if(source==='tan(x)')assert(states.rows.some(r=>r.top<=0&&r.bottom>=states.h));
  }
  results.push({source,...states});await p.screenshot({path:`artifacts/periodic-${name}-dense.png`});
  for(let i=0;i<65;i++)await plus.click();await ready();
  assert((await last.locator('path').first().getAttribute('d')).length>10);
  assert.deepEqual(errors,[]);await p.close();console.log('PASS normal → dense → normal',source);
 }
 fs.writeFileSync('artifacts/periodic-density-browser.json',JSON.stringify(results,null,2));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
