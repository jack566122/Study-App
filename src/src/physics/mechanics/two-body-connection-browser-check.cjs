const assert = require('node:assert/strict');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
(async () => {
 const browser = await chromium.launch({headless:true, channel:'msedge'});
 try {
  for (const [width,height] of [[844,390],[390,844]]) for (const kind of ['spring','rope','rod']) {
   const page = await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
   const errors=[]; page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/?preview=1');
   const x=width>height?1:-1.5, y=width>height?3:6;
   await page.evaluate(async ({kind,x,y})=>{
    const {createScene,placeObject}=await import('/src/physics/mechanics/scene.ts');
    const {createHangingConnection}=await import('/src/physics/mechanics/connections.ts');
    const {saveExperiment}=await import('/src/physics/mechanics/experimentFiles.ts');
    const scene={...createScene(),ground:false,objects:[placeObject('particle',{x,y},false,'first'),placeObject('particle',{x:x+2.2,y},false,'second')],connections:kind==='spring'?[]:[createHangingConnection(kind,{x,y},1,'link',0)]};
    saveExperiment(localStorage,{id:'test',name:'两端连接',scene});
   },{kind,x,y});
   const home=page.getByRole('main',{name:'慧学 首页'});
   await home.getByRole('button',{name:'物理',exact:true}).tap(); await home.getByRole('button',{name:'力学',exact:true}).tap();
   const view=page.getByRole('main',{name:'二维力学实验'}), canvas=view.getByRole('group',{name:'二维力学画布'});
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();
   await page.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/两端连接/}).tap();
   const pos=async(a,b)=>{const r=await canvas.boundingBox();const[cx,cy,s]=(await canvas.getAttribute('data-camera')).split(',').map(Number);return{x:r.x+r.width/2+(a-cx)*s,y:r.y+r.height/2-(b-cy)*s};};
   const tap=async(a,b)=>{const p=await pos(a,b);await page.touchscreen.tap(p.x,p.y);};
   const cdp=await page.context().newCDPSession(page);
   const drag=async(a,b)=>{await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...a}]});for(let i=1;i<=12;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:a.x+(b.x-a.x)*i/12,y:a.y+(b.y-a.y)*i/12}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});};
   if(kind==='spring'){
    await view.getByRole('button', {name: '下一分类'}).tap();
    await view.getByRole('group',{name:'物品栏'}).getByRole('button',{name:'弹簧',exact:true}).tap(); await tap(x,y);
    const link=canvas.locator('[data-connection-id]');assert.equal(await link.count(),1);
    assert.equal(Number(await link.getAttribute('data-length')),Number(await canvas.getAttribute('data-grid-step')));
    const ends=(await link.getAttribute('data-endpoints')).split(',').map(Number);assert.equal(ends[1],ends[3]);
   }else{
    await tap(x+.5,y);await drag(await pos(x+.5,y),await pos(x+.5,y+.15));
    await view.getByRole('button',{name:'关闭参数面板'}).tap();
   }
   const prompt=view.getByRole('group',{name:'连接物体'});
   await prompt.getByText('连接起点？',{exact:true}).waitFor();
   await prompt.getByRole('button',{name:'连接',exact:true}).tap();
   await tap(x+2.2,y);
   await drag(await pos(x+2.2,y),await pos(x+1.5,y+.15));
   await prompt.getByText('连接末端？',{exact:true}).waitFor();await prompt.getByRole('button',{name:'连接',exact:true}).tap();await prompt.waitFor({state:'hidden'});
   await view.getByRole('button',{name:'关闭参数面板'}).tap();
   await view.getByRole('button',{name:'实验文件',exact:true}).tap();await page.getByRole('dialog').getByRole('button',{name:'保存实验',exact:true}).tap();await page.getByRole('dialog').getByRole('button',{name:'保存',exact:true}).tap();
   const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('mathspace.physics.mechanics.v1'))[0].scene);
   assert.equal(stored.connections[0].a.bodyId,'first');assert.equal(stored.connections[0].b.bodyId,'second');assert.equal(stored.connections[0].freeEnd,false);
   await view.getByRole('button',{name:'开始',exact:true}).tap();await page.waitForTimeout(250);await view.getByRole('button',{name:'暂停',exact:true}).tap();
   for(const id of ['first','second']){const yy=Number((await canvas.locator(`[data-object-id=${id}]`).getAttribute('data-position')).split(',')[1]);assert(yy<y-.1,'both bodies fall freely');}
   assert.deepEqual(errors,[]);await page.close();console.log(`PASS two-body ${kind} touch attachment ${width}×${height}`);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
