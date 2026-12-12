const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
const screenshots = process.env.MATHSPACE_MECHANICS_SCREENSHOTS;
(async () => {
 const browser = await chromium.launch({headless:true,channel:'msedge'});
 try {
  if(screenshots)fs.mkdirSync(screenshots,{recursive:true});
  for(const [width,height] of [[844,390],[390,844]]) for(const stiff of [false,true]){
   const page = await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/?preview=1');
   const x=width>height?1:-1.5,y=width>height?2:5;
   const k=stiff?10000:20, mass=stiff?.1:1, rest=stiff?2.9:2;
   await page.evaluate(async({x,y,k,mass,rest})=>{
    const {createScene,placeObject}=await import('/src/physics/mechanics/scene.ts');
    const {createConnection}=await import('/src/physics/mechanics/connections.ts');
    const {saveExperiment}=await import('/src/physics/mechanics/experimentFiles.ts');
    const a={...placeObject('particle',{x,y},false,'a'),mass,radius:.18,number:1};
    const b={...a,id:'b',x:x+3,number:2};
    const spring={...createConnection('spring',{bodyId:'a',x:0,y:0},{bodyId:'b',x:0,y:0},[a,b],'s'),length:rest,stiffness:k,damping:0,number:3};
    saveExperiment(localStorage,{id:'spring',name:'胡克定律验证',scene:{...createScene(),ground:false,gravityEnabled:false,objects:[a,b],connections:[spring],readouts:['v(1)','v(2)','a(1)']}});
   },{x,y,k,mass,rest});
   const home=page.getByRole('main',{name:'慧学 首页'});
   await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();
   const view=page.getByRole('main',{name:'二维力学实验'}),canvas=view.getByRole('group',{name:'二维力学画布'});
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/胡克定律验证/}).tap();
   await view.getByRole('button',{name:'信息显示',exact:true}).tap();
   const initial=.5*k*(3-rest)**2;
   const verify=async()=>{
    const positions=await canvas.locator('[data-object-id]').evaluateAll(items=>items.map(item=>item.getAttribute('data-position').split(',').map(Number)));
    const va=Number(await view.locator('output[aria-label="v(1)"]').getAttribute('data-value'));
    const vb=Number(await view.locator('output[aria-label="v(2)"]').getAttribute('data-value'));
    const acceleration=Number(await view.locator('output[aria-label="a(1)"]').getAttribute('data-value'));
    assert(Number.isFinite(acceleration));
    const [[ax,ay],[bx,by]]=positions;
    assert(Math.abs(ay-y)<1e-8&&Math.abs(by-y)<1e-8,'horizontal spring stays horizontal');
    assert(Math.abs((ax+bx)/2-(x+1.5))<1e-6,'centre of mass stays fixed');
    const energy=.5*mass*(va*va+vb*vb)+.5*k*(bx-ax-rest)**2;
    assert(Math.abs(energy/initial-1)<.01,'undamped energy remains within one percent');
   };
   for(let i=0;i<12;i++){await view.getByRole('button',{name:'单步推进',exact:true}).tap();await verify();}
   await view.getByRole('button',{name:'继续',exact:true}).tap();await page.waitForTimeout(450);await view.getByRole('button',{name:'暂停',exact:true}).tap();await verify();
   if(screenshots&&!stiff)await page.screenshot({path:path.join(screenshots,`hooke-${width}.png`)});
   await view.getByRole('button',{name:'重置实验',exact:true}).tap();
   const reset=await canvas.locator('[data-object-id]').evaluateAll(items=>items.map(item=>item.getAttribute('data-position').split(',').map(Number)));
   assert.deepEqual(reset,[[x,y],[x+3,y]]);
   // Rest length and authored endpoint span remain independent through editing and storage.
   const bar=view.getByRole('group',{name:'物品栏'});
   await bar.getByRole('button', {name: '下一分类'}).tap();
   await bar.getByRole('button',{name:'弹簧',exact:true}).tap();
   const px=width>height?-2:-1.5,py=width>height?2:3;
   const tapWorld=async(x,y)=>{const r=await canvas.boundingBox();const[cx,cy,s]=(await canvas.getAttribute('data-camera')).split(',').map(Number);await page.touchscreen.tap(r.x+r.width/2+(x-cx)*s,r.y+r.height/2-(y-cy)*s);};
   await tapWorld(px,py);await tapWorld(px+.5,py);
   const input=name=>view.getByRole('textbox',{name,exact:true});
   const set=async(name,value)=>{await input(name).fill(String(value));await input(name).press('Enter');};
   assert.equal(Number(await input('弹簧原长').inputValue()),1);
   await set('弹簧实际长度',1.25);
   assert.equal(Number(await input('弹簧原长').inputValue()),1);
   const free=canvas.locator('[data-connection-id][data-free-end=true]');
   const endpoints=await free.getAttribute('data-endpoints');
   await set('弹簧原长',.6);assert.equal(await free.getAttribute('data-endpoints'),endpoints);
   await view.getByRole('button',{name:'关闭参数面板'}).tap();
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();
   await view.getByRole('dialog').getByRole('button',{name:'保存实验',exact:true}).tap();
   await view.getByRole('dialog').getByRole('button',{name:'保存',exact:true}).tap();
   await page.reload();await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();
   await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/胡克定律验证/}).tap();
   assert.equal(Number(await free.getAttribute('data-length')),.6);
   assert.equal(await free.getAttribute('data-endpoints'),endpoints);
   assert.deepEqual(errors,[]);
   await page.close();console.log(`PASS Hooke spring UI, telemetry, energy, pause/resume and reset ${width}×${height}, ${stiff?'stiff':'normal'}`);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
