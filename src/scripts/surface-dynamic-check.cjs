const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const expressions=['x^2+y^2','sin(x)+cos(y)','sin(x*y)','sin(sqrt(x^2+y^2))','1/(x^2+y^2)'];
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{
 const p=await b.newPage({viewport:{width:1100,height:800}});const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log('PAGEERROR',e.message)});p.on('console',m=>console.log('CONSOLE',m.type(),m.text()));
 await p.addInitScript(({expression})=>{localStorage.setItem('mathspace.projects.v1',JSON.stringify([{version:1,id:'surface-test',name:'surface test',objects:[{id:'f',name:'f',expression,color:'#587bea',visible:true}],pages:{},view:'3d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1}]));localStorage.setItem('mathspace.active','surface-test');},{expression:expressions[1]});
 await p.goto('http://127.0.0.1:5173/?preview=1');await p.waitForFunction(()=>Number(document.querySelector('.surface-canvas')?.dataset.surfaceGeneration)>0,null,{timeout:30000}).catch(async e=>{console.log(await p.locator('body').innerText());await p.screenshot({path:'artifacts/surface-debug.png'});throw e;});
 const stats=()=>p.locator('.surface-canvas').evaluate(e=>({...e.dataset,w:e.clientWidth,h:e.clientHeight}));
 console.log('initial',await stats());await p.screenshot({path:'artifacts/surface-dynamic-initial.png'});
 const r=await p.locator('.surface-canvas').boundingBox();await p.mouse.move(r.x+r.width*.55,r.y+r.height*.5);
 for(let i=0;i<12;i++){await p.mouse.wheel(0,200);await p.waitForTimeout(40);}
 await p.waitForTimeout(2000);console.log('zoomout',await stats());await p.screenshot({path:'artifacts/surface-dynamic-far.png'});
 for(let i=0;i<12;i++){await p.mouse.wheel(0,-200);await p.waitForTimeout(40);}
 await p.waitForTimeout(2000);console.log('zoomin',await stats());await p.screenshot({path:'artifacts/surface-dynamic-near.png'});
 assert.deepEqual(errors,[]);console.log('PASS smoke');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});


