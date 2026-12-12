const {chromium}=require('playwright');
const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});const results=[];
try{for(const width of [390,844]){
 const p=await browser.newPage({viewport:{width,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://localhost:5173/?preview=1');
 await p.getByRole('button',{name:'添加本页函数',exact:true}).click();
 await p.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('tan(x)');
 await p.getByRole('button',{name:'确认函数',exact:true}).click();await p.locator('.plot-editor-dock').waitFor({state:'hidden'});
 await p.getByRole('button',{name:'隐藏 f',exact:true}).click();
 const svg=p.locator('.main-workspace svg[data-world-view]');
 const camera=async()=>(await svg.getAttribute('data-world-view')).split(',').map(Number);
 async function ready(){await p.waitForFunction(()=>{const s=document.querySelector('.main-workspace svg[data-world-view]');return s?.dataset.plotReady==='true'&&s.dataset.worldView===s.dataset.renderCamera;});}
 for(const span of [40,100,300,1000,3000,10000,100,40]){
  const rect=await svg.boundingBox(),before=await camera();
  await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await p.mouse.wheel(0,Math.log(span*before[2]/rect.width)*1000);
  await p.waitForFunction(s=>Math.abs(Number(document.querySelector('.main-workspace svg[data-world-view]').dataset.worldView.split(',')[2])/s-1)<.001,rect.width/span);await ready();
  const cam=await camera(),d=await p.locator('[data-curve]').last().locator('path').first().getAttribute('d');
  assert(d&&!/NaN|Infinity/.test(d));
  if(span>=1000)assert(await p.locator('.periodic-density').count()>0,'unresolved tangent branches need the value-tested density layer');
  const lines=d.split('M').filter(Boolean).map(chunk=>chunk.split(/[L,\s]+/).filter(Boolean).map(Number)).map(values=>Array.from({length:values.length/2},(_,i)=>[values[2*i],values[2*i+1]]));
  const bins=Array(8).fill(0);
  for(const l of lines){const min=Math.min(l[0][0],l.at(-1)[0]),max=Math.max(l[0][0],l.at(-1)[0]);if(max<0||min>rect.width)continue;
   const mid=(min+max)/2;bins[Math.min(7,Math.max(0,Math.floor(mid/rect.width*8)))]++;
   // Rounded SVG x may move endpoints by .005px. Test interior poles only.
   const lo=cam[0]+(min+.006-rect.width/2)/cam[2],hi=cam[0]+(max-.006-rect.width/2)/cam[2];
   if(lo<hi)assert.equal(Math.ceil((lo-Math.PI/2)/Math.PI)>Math.floor((hi-Math.PI/2)/Math.PI),true,'SVG bridge over pole');
  }
  assert(Math.min(...bins)>0,`empty viewport section: ${bins}`);
  results.push({width,span,bins,branches:lines.length});
  if(span===40||span===1000||span===10000)await p.screenshot({path:`artifacts/tangent-zoom-${width}-${span}.png`});
 }
 const rect=await svg.boundingBox();await p.mouse.move(rect.x+rect.width*.4,rect.y+rect.height*.5);await p.mouse.down();await p.mouse.move(rect.x+rect.width*.4+70,rect.y+rect.height*.5+20,{steps:12});await p.mouse.up();await ready();
 assert.deepEqual(errors,[]);await p.close();
}fs.writeFileSync('artifacts/tangent-zoom-browser.json',JSON.stringify(results,null,2));console.log('PASS real Worker zoom out/in spans40–10000, full left/right coverage, no cross-pole SVG chords, pan, 390/844 widths.');}
finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
