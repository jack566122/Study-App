const assert = require('node:assert/strict');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
(async () => {
 const browser = await chromium.launch({headless:true, channel:'msedge'});
 try {for (const [width,height] of [[844,390],[390,844]]) {
  const page = await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(8000);const errors=[];page.on('pageerror', e=>errors.push(e.message));page.on('dialog', d=>d.accept());
  await page.goto(origin+'/?preview=1');
  await page.evaluate(async()=>{
   const {createScene,placeObject}=await import('/src/physics/mechanics/scene.ts');
   const {createField}=await import('/src/physics/mechanics/fields.ts');
   const {saveExperiment}=await import('/src/physics/mechanics/experimentFiles.ts');
   saveExperiment(localStorage,{id:'fields',name:'场回归',scene:{...createScene(),ground:false,gravityEnabled:false,
    objects:[{...placeObject('particle',{x:0,y:4},false,'p'),charge:2}],
    fields:[{...createField('electricField',{x:0,y:4},'e'),width:8,height:8,fx:'2',fy:'0'}],
    forceAnalysis:{p:{enabled:true,resultant:true}}}});
  });
  const home=page.getByRole('main',{name:'慧学 首页'});
  await home.getByRole('button',{name:'物理',exact:true}).tap();await home.getByRole('button',{name:'力学',exact:true}).tap();
  const view=page.getByRole('main',{name:'二维力学实验'}), canvas=view.getByRole('group',{name:'二维力学画布'});
  await view.getByRole('button',{name:'实验文件',exact:true}).tap();
  await view.getByRole('dialog',{name:'打开实验'}).getByRole('button',{name:/场回归/}).tap();
  const choose=async name=>{if(!await view.getByRole('region',{name:'场景物品列表'}).isVisible())await view.getByRole('button',{name:'场景物品',exact:true}).tap();try{await view.getByRole('region',{name:'场景物品列表'}).getByRole('button',{name}).tap({timeout:4000});}catch(e){console.error(await page.locator('body').innerText());throw e;}};
  await choose(/^#1 质点小球/);
  assert.equal(await view.getByRole('textbox',{name:'电荷量 q',exact:true}).inputValue(),'2');
  await view.getByRole('button',{name:'关闭参数面板'}).tap();
  await view.getByRole('button',{name:'单步推进',exact:true}).evaluate(async button=>{for(let i=0;i<120;i++){button.click();await new Promise(requestAnimationFrame);}});
  const pos=(await canvas.locator('[data-object-id=p]').getAttribute('data-position')).split(',').map(Number);
  assert(Math.abs(pos[0]-2)<1e-9 && pos[1]===4,`${width}: actual electric parabola ${pos}`);
  const f=await canvas.locator('[data-force-body=p][data-force-kind=electric]').getAttribute('data-force-vector');
  assert.equal(f,'4,0');
  await choose(/^#2 电场/);
  const fieldPanel=view.getByRole('complementary',{name:'场参数'});
  assert.equal(await fieldPanel.getByRole('textbox',{name:/^水平分量 Ex/}).inputValue(),'2');
  await fieldPanel.getByRole('textbox',{name:/^水平分量 Ex/}).fill('sin(');
  await fieldPanel.getByRole('textbox',{name:/^水平分量 Ex/}).blur();
  assert(await fieldPanel.getByRole('alert').count()>0,'invalid draft is visible');
  await fieldPanel.getByRole('textbox',{name:/^水平分量 Ex/}).tap();
  const keyboard=page.getByRole('dialog',{name:'水平分量 Ex数学键盘'});
  await keyboard.getByRole('button',{name:'清空',exact:true}).tap();
  await keyboard.getByRole('button',{name:'3',exact:true}).tap();
  await keyboard.locator('.reference-keys').getByRole('button',{name:'应用参数',exact:true}).tap();
  assert.equal(await fieldPanel.getByRole('alert').count(),0);
  await fieldPanel.getByRole('switch',{name:'区域显示',exact:true}).tap();
  await view.getByRole('button',{name:'关闭参数面板'}).tap();
  // Deselecting a hidden field removes its drawing; its force still acts.
  await choose(/^#1 质点小球/);await view.getByRole('button',{name:'关闭参数面板'}).tap();
  assert.equal(await canvas.locator('[data-field-id=e]').count(),0);
  await view.getByRole('button',{name:'单步推进',exact:true}).tap();
  assert.equal(await canvas.locator('[data-force-body=p][data-force-kind=electric]').getAttribute('data-force-vector'),'6,0');
  await view.getByRole('button',{name:'重置实验',exact:true}).tap();
  await view.getByRole('button', {name: '上一分类'}).tap();
  for(const kind of ['electricField','magneticField','forceField']) assert.equal(await view.locator(`.mechanics-palette [data-kind=${kind}]`).count(),1);
  await view.getByRole('group',{name:'物品栏'}).getByRole('button',{name:'磁场',exact:true}).tap();
  const point=async(x,y)=>{const r=await canvas.boundingBox();const[cx,cy,s]=(await canvas.getAttribute('data-camera')).split(',').map(Number);return {x:r.x+r.width/2+(x-cx)*s,y:r.y+r.height/2-(y-cy)*s};};
  let target=await point(1,3);await page.touchscreen.tap(target.x,target.y);
  assert.equal(await canvas.locator('.mechanics-field-region').count(),2);
  assert.equal(await view.getByRole('complementary',{name:'场参数'}).count(),0,'placement does not open edit panel');
  await choose(/^#3 磁场/);
  await view.getByRole('button',{name:'关闭参数面板'}).tap();
  const cdp=await page.context().newCDPSession(page);
  const from=await point(1,3),to=await point(1.5,3.5);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...from}]});
  for(let i=1;i<=10;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:from.x+(to.x-from.x)*i/10,y:from.y+(to.y-from.y)*i/10}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await canvas.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await choose(/^#3 磁场/);
  assert(Math.abs(Number(await view.getByRole('textbox',{name:'中心 x',exact:true}).inputValue())-1.5)<1e-7);
  assert(Math.abs(Number(await view.getByRole('textbox',{name:'中心 y',exact:true}).inputValue())-3.5)<1e-7);
  const shape=async label=>{await view.getByRole('combobox',{name:'场区域形状',exact:true}).tap();await page.getByRole('option',{name:label,exact:true}).tap();};
  for(const label of ['圆形','椭圆','正方形','正三角形','三角形','多边形','数学区域']) {
    await shape(label);
    assert.equal(await view.getByRole('combobox',{name:'场区域形状',exact:true}).innerText(),label);
  }
  const predicate=view.getByRole('textbox',{name:'条件 1',exact:true});
  await predicate.fill('x^2+y^2<=4');await predicate.press('Enter');
  await view.getByRole('button',{name:'添加条件',exact:true}).tap();
  assert.equal(await view.getByRole('textbox',{name:'条件 2',exact:true}).inputValue(),'x >= 0');
  await view.getByRole('combobox',{name:'条件 2 的组合方式',exact:true}).tap();
  await page.getByRole('option',{name:'差集 · 扣除',exact:true}).tap();
  await view.getByRole('button',{name:'删除条件 2',exact:true}).tap();
  await view.getByRole('button',{name:'删除条件 1',exact:true}).tap();
  await shape('自由绘制');
  await view.getByRole('button',{name:'重新绘制',exact:true}).tap();
  const drawing=await Promise.all([[0,2],[1,2],[1,3],[0,3],[0,2]].map(([x,y])=>point(x,y)));
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,...drawing[0]}]});
  for(const p of drawing.slice(1))await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,...p}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await canvas.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await choose(/^#3 磁场/);
  assert.equal(await view.getByRole('combobox',{name:'场区域形状',exact:true}).innerText(),'自由绘制');
  assert.equal((await view.getByRole('textbox',{name:/局部顶点坐标/}).inputValue()).split('\n').length,5);
  await view.getByRole('button',{name:'关闭参数面板'}).tap();
  await view.getByRole('button',{name:'实验文件',exact:true}).tap();
  await view.getByRole('button',{name:'保存实验',exact:true}).tap();
  await view.getByRole('button',{name:'保存',exact:true}).tap();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('mathspace.physics.mechanics.v1')).find(record=>record.id==='fields').scene);
  assert.equal(saved.fields.length,2);assert.equal(saved.fields[1].shape,'freehand');assert.equal(saved.objects[0].charge,2);
  if(process.env.MATHSPACE_MECHANICS_SCREENSHOTS)await page.screenshot({path:process.env.MATHSPACE_MECHANICS_SCREENSHOTS+`/fields-${width}.png`});
  assert.deepEqual(errors,[]);console.log(`PASS field catalog, qE trajectory and force, expressions, hidden physics, reset and touch movement ${width}×${height}`);
  await page.close();
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
