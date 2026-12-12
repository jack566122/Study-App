const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 await p.goto('http://localhost:5173/?preview=1');
 const svg=p.locator('.main-workspace svg[data-world-view]'),camera=async()=>(await svg.getAttribute('data-world-view')).split(',').map(Number);
 const cdp=await p.context().newCDPSession(p);
 async function touch(type,points){await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map((point,i)=>({...point,id:i+1}))});}
 async function gestures(label){
  const r=await svg.boundingBox(),before=await camera(),x=r.x+r.width*.5,y=r.y+r.height*.5;
  await touch('touchStart',[{x,y}]);await touch('touchMove',[{x:x+45,y:y+25}]);await touch('touchEnd',[]);
  await p.waitForFunction(before=>{const c=document.querySelector('.main-workspace svg[data-world-view]').dataset.worldView.split(',').map(Number);return Math.abs(c[0]-before[0])>1e-5||Math.abs(c[1]-before[1])>1e-5;},before,{timeout:3000});
  const scale=(await camera())[2];
  await touch('touchStart',[{x:x-25,y},{x:x+25,y}]);await touch('touchMove',[{x:x-70,y},{x:x+70,y}]);await touch('touchEnd',[]);
  await p.waitForFunction(scale=>Number(document.querySelector('.main-workspace svg[data-world-view]').dataset.worldView.split(',')[2])>scale*1.5,scale,{timeout:3000});
  console.log('PASS touch drag and pinch starting on '+label);
 }
 await gestures('sin curve');
 await p.getByRole('button',{name:'添加本页函数',exact:true}).click();await p.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('tan(x)');await p.getByRole('button',{name:'确认函数',exact:true}).click();await p.locator('.plot-editor-dock').waitFor({state:'hidden'});
 const r=await svg.boundingBox(),c=await camera();await p.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.mouse.wheel(0,Math.log(1000*c[2]/r.width)*1000);
 await p.waitForFunction(s=>Number(document.querySelector('.main-workspace svg[data-world-view]').dataset.worldView.split(',')[2])<s,c[2]);
 await p.waitForFunction(()=>{const s=document.querySelector('.main-workspace svg[data-world-view]');return s.dataset.worldView===s.dataset.renderCamera;});
 await gestures('dense tan curves');
 await p.getByRole('button',{name:'选择函数 f',exact:true}).click();assert(await p.getByRole('button',{name:'选择函数 f',exact:true}).getAttribute('aria-expanded')==='true');
 console.log('PASS workspace selection remains available');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
