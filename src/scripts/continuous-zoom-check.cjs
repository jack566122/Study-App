const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{const p=await b.newPage({viewport:{width:1280,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost:5173/?preview=1');
 const svg=p.getByRole('img',{name:'二维数学绘图画布'}),scale=async()=>Number((await svg.getAttribute('data-world-view')).split(',')[2]);
 for(let i=0;i<18;i++)await p.getByRole('button',{name:'放大',exact:true}).click();assert(await scale()>1000,'zoom buttons pass old upper stop');
 await p.getByRole('button',{name:'恢复二维视图'}).click();for(let i=0;i<18;i++)await p.getByRole('button',{name:'缩小',exact:true}).click();assert(await scale()<2,'zoom buttons pass old lower stop');
 let rect=await svg.boundingBox();await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await p.mouse.wheel(0,-16000);await p.waitForFunction(()=>Number(document.querySelector('[data-world-view]').dataset.worldView.split(',')[2])>1e6);
 assert((await svg.locator('[data-grid-step] line').count())<60);await p.screenshot({path:'artifacts/zoom-large.png'});
 await p.mouse.wheel(0,32000);await p.waitForFunction(()=>Number(document.querySelector('[data-world-view]').dataset.worldView.split(',')[2])<1e-6);assert((await svg.locator('[data-grid-step] line').count())<60);assert(!/NaN|Infinity/.test(await svg.textContent()));await p.screenshot({path:'artifacts/zoom-small.png'});
 await p.getByRole('button',{name:'恢复二维视图'}).click();assert(Math.abs(await scale()-60)<1e-8);
 const touch=await p.context().newCDPSession(p),y=rect.y+rect.height*.55,x=rect.x+rect.width*.5;
 async function fingers(kind,spread){await touch.send('Input.dispatchTouchEvent',{type:kind,touchPoints:kind==='touchEnd'?[]:[{x:x-spread/2,y,id:1},{x:x+spread/2,y,id:2}]});}
 await fingers('touchStart',40);await fingers('touchMove',700);await fingers('touchEnd',0);await p.waitForFunction(()=>Number(document.querySelector('[data-world-view]').dataset.worldView.split(',')[2])>600);
 await p.getByRole('button',{name:'恢复二维视图'}).click();await fingers('touchStart',700);await fingers('touchMove',40);await fingers('touchEnd',0);await p.waitForFunction(()=>Number(document.querySelector('[data-world-view]').dataset.worldView.split(',')[2])<5);await p.getByRole('button',{name:'恢复二维视图'}).click();
 await p.getByRole('combobox',{name:'选择维度'}).click();await p.getByRole('option',{name:'3D',exact:true}).click();const canvas=p.locator('.surface-canvas canvas');await canvas.waitFor();rect=await canvas.boundingBox();await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);
 for(let i=0;i<16;i++)await p.mouse.wheel(0,2500);await p.waitForFunction(()=>Number(document.querySelector('[data-camera-distance]').dataset.cameraDistance)>1000);await p.screenshot({path:'artifacts/zoom-3d-far.png'});
 await p.getByRole('button',{name:'恢复三维视图'}).click();await p.mouse.move(rect.x+rect.width*.5,rect.y+rect.height*.5);for(let i=0;i<10;i++)await p.mouse.wheel(0,-2500);await p.waitForFunction(()=>Number(document.querySelector('[data-camera-distance]').dataset.cameraDistance)<.01);await p.getByRole('button',{name:'恢复三维视图'}).click();await p.waitForFunction(()=>Number(document.querySelector('[data-camera-distance]').dataset.cameraDistance)>10);
 assert.deepEqual(errors,[]);console.log('PASS: zoom buttons, wheel, real two-touch pinch, adaptive ticks, very large/small 2D scales, 3D distances beyond old stops and reset; no page errors.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
