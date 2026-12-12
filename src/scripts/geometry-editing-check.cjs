const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
const {chromium}=require('playwright');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:950,height:790},hasTouch:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(4500);
  await page.goto('http://localhost:5173/?preview=1');
  await chooseModule(page,'几何与向量');
  const root=page.getByRole('region',{name:'几何与向量工作区'});
  const scene=root.getByRole('region',{name:'几何画布'});
  const canvas=scene.locator('svg').first();
  const screen=point=>canvas.evaluate((svg,[x,y])=>{
   const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
   return [p.x,p.y];
  },point);
  const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]];
  const moved=(p,d)=>[p[0]+d[0],p[1]+d[1]];
  const same=(a,b,tolerance=.08)=>assert(Math.hypot(...delta(a,b))<tolerance,`${a} differs from ${b}`);
  const handle=key=>canvas.locator(`.geometry-sketch-handle[data-geometry-handle="${key}"]`);
  const position=key=>handle(key).evaluate(node=>{
   const t=node.transform.baseVal.getItem(0).matrix;
   return [t.e,t.f];
  });
  const vertices=()=>Promise.all(['0','1','2'].map(position));
  const length=([a,b])=>Math.hypot(...delta(b,a));
  async function drag(key,d){
   const p=await position(key),from=await screen(p),to=await screen(moved(p,d));
   await page.mouse.move(...from);await page.mouse.down();
   await page.mouse.move(...to,{steps:5});await page.mouse.up();
  }
  await root.getByRole('button',{name:'精确识别',exact:true}).click();
  const outline=[[-114,65],[104,61],[14,-111],[-114,65]];
  const start=await screen(outline[0]);
  await page.mouse.move(...start);await page.mouse.down();
  for(const point of outline.slice(1))await page.mouse.move(...await screen(point),{steps:16});
  await page.mouse.up();
  await canvas.locator('[data-sketch-preview]').waitFor();

  const inspector=root.getByRole('region',{name:'画布图形编辑'});
  const labels=root.getByRole('group',{name:'图形参数'});
  assert.equal(await inspector.locator('[data-measurement]').count(),0,'the action toolbar contains no measurements');
  const side=i=>labels.locator(`[data-measurement="length:${i}"]`);
  assert.match(await side(0).innerText(),/^\d+(\.\d+)?$/,'the edge label displays only its length');
  assert.match(await labels.locator('[data-measurement="angle:0"]').innerText(),/^\d+(\.\d+)?°$/);
  assert.equal(await labels.locator('[data-measurement="position"], [data-measurement^="vertex:"]').count(),0);
  const sidePosition=i=>side(i).evaluate(node=>{const r=node.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];});
  const initialSide=await sidePosition(0);
  assert(length([initialSide,await sidePosition(1)])>45,'different edges have distinct labels');

  const initial=await vertices();
  await drag('0',[17,-13]);
  const vertexEdit=await vertices();
  same(vertexEdit[0],moved(initial[0],[17,-13]));same(vertexEdit[1],initial[1]);same(vertexEdit[2],initial[2]);
  await drag('edge:0',[9,23]);
  const edgeEdit=await vertices();
  same(edgeEdit[0],moved(vertexEdit[0],[9,23]));same(edgeEdit[1],moved(vertexEdit[1],[9,23]));same(edgeEdit[2],vertexEdit[2]);
  same(delta(edgeEdit[1],edgeEdit[0]),delta(vertexEdit[1],vertexEdit[0]));
  await drag('move',[23,-16]);
  const translation=await vertices();
  translation.forEach((point,i)=>same(point,moved(edgeEdit[i],[23,-16])));
  assert(length([initialSide,await sidePosition(0)])>8,'the label follows the edited edge');

  const cdp=await page.context().newCDPSession(page);
  const pivot=await position('move');
  const camera=await canvas.getAttribute('data-geometry-view-center');
  const scale=await canvas.getAttribute('data-geometry-axis-scale');
  async function twist(type,angle){
   const offsets=[[-33,8],[33,-8]].map(([x,y])=>[
    x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle),
   ]);
   const points=await Promise.all(offsets.map(p=>screen(moved(pivot,p))));
   await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:points.map(([x,y],id)=>({x,y,id}))});
  }
  await twist('touchStart',0);
  for(const angle of [.15,.35,.6,.92])await twist('touchMove',angle);
  await canvas.locator('[data-geometry-rotation]').waitFor({state:'attached'});
  await twist('touchEnd',.92);
  const rotated=await vertices();
  const before=delta(translation[0],pivot),after=delta(rotated[0],pivot);
  const angle=Math.atan2(before[0]*after[1]-before[1]*after[0],before[0]*after[0]+before[1]*after[1]);
  assert(Math.abs(angle-.92)<.02,`unexpected rotation ${angle}`);
  same(await position('move'),pivot);
  rotated.forEach((point,i)=>assert(Math.abs(length([point,rotated[(i+1)%3]])-length([translation[i],translation[(i+1)%3]]))<.08));
  await page.setViewportSize({width:390,height:844});
  await twist('touchStart',0);
  for(const angle of [-.21,-.47,-.75,-.92])await twist('touchMove',angle);
  await canvas.locator('[data-geometry-rotation]').waitFor({state:'attached'});
  await twist('touchEnd',-.92);
  const restored=await vertices();
  restored.forEach((point,i)=>same(point,translation[i],.2));
  same(await position('move'),pivot);
  assert.equal(await canvas.getAttribute('data-geometry-view-center'),camera);
  assert.equal(await canvas.getAttribute('data-geometry-axis-scale'),scale);

  async function precise(label,value,verify){
   await labels.getByRole('button',{name:label,exact:true}).click();
   await root.getByRole('textbox',{name:label,exact:true}).fill(value);
   await verify(await vertices());
   await root.getByRole('button',{name:'完成精确输入',exact:true}).click();
  }
  const coordinates=[-70,55];
  await page.touchscreen.tap(...await screen(await position('0')));
  const keyboard=root.locator('.analysis-keyboard');
  await keyboard.locator('.structured-formula input').fill('(-7/2, -11/4)');
  await keyboard.getByRole('button',{name:'完成输入',exact:true}).click();
  const [a,b,c]=await vertices();
  same(a,coordinates);same(b,restored[1]);same(c,restored[2]);
  await precise('边长 AB','8',([a,b,c])=>{
   assert(Math.abs(length([a,b])-160)<.08);
   same(a,coordinates);same(c,restored[2]);
  });
  await precise('内角 A（°）','50',([a,b,c])=>{
   const [u,v]=delta(b,a),[x,y]=delta(c,a);
   const degrees=Math.atan2(Math.abs(u*y-v*x),u*x+v*y)*180/Math.PI;
   assert(Math.abs(degrees-50)<.01);
   assert(Math.abs(length([a,b])-160)<.08);
   same(a,coordinates);same(c,restored[2]);
  });
  await inspector.getByRole('button',{name:'隐藏参数',exact:true}).click();
  assert.equal(await labels.locator('[data-measurement]').count(),0);
  assert.equal(await inspector.getByRole('button',{name:'确认添加',exact:true}).count(),1);
  await inspector.getByRole('button',{name:'显示参数',exact:true}).click();
  assert.equal(await side(0).count(),1);
  await inspector.getByRole('button',{name:'隐藏参数',exact:true}).click();

  const empty=await canvas.evaluate(svg=>[svg.viewBox.baseVal.x+65,svg.viewBox.baseVal.y+100]);
  const emptyFrom=await screen(empty),emptyTo=await screen(moved(empty,[21,14]));
  await page.mouse.move(...emptyFrom);await page.mouse.down();
  await page.mouse.move(...emptyTo,{steps:4});await page.mouse.up();
  assert.notEqual(await canvas.getAttribute('data-geometry-view-center'),camera,'blank-space drag still moves the viewport in edit mode');
  for(const [type,distance] of [['touchStart',24],['touchMove',34],['touchMove',42],['touchEnd',42]]){
   const points=await Promise.all([-distance,distance].map(offset=>screen(moved(empty,[offset,0]))));
   await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:points.map(([x,y],id)=>({x,y,id}))});
  }
  assert.notEqual(await canvas.getAttribute('data-geometry-axis-scale'),scale,'blank-space pinch still zooms the viewport in edit mode');

  await inspector.getByRole('button',{name:'确认添加',exact:true}).click();
  await page.setViewportSize({width:1050,height:780});
  await root.getByRole('button',{name:'恢复几何视图',exact:true}).click();
  await root.getByRole('button',{name:'添加几何对象',exact:true}).click();
  await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'圆形',exact:true}).click();
  await root.getByRole('textbox',{name:'中心坐标',exact:true}).fill('(11, 8)');
  await root.getByRole('button',{name:'完成添加',exact:true}).click();
  await root.getByRole('button',{name:'收起几何工作区',exact:true}).click();

  const tools=scene.getByRole('group',{name:'图形调整'});
  const translate=tools.getByRole('button',{name:'平移',exact:true});
  const rotate=tools.getByRole('button',{name:'旋转',exact:true});
  const parameters=tools.getByRole('button',{name:'参数',exact:true});
  const connection=scene.getByRole('button',{name:'连接',exact:true});
  for(const viewport of [{width:320,height:684},{width:844,height:390},{width:1050,height:780}]){
   await page.setViewportSize(viewport);
   const buttons=[connection,translate,rotate,parameters];
   for(const button of buttons)assert.equal((await button.innerText()).trim(),'');
   const boxes=await Promise.all(buttons.map(button=>button.boundingBox()));
   assert(boxes.every((box,i)=>Math.abs(box.x-boxes[0].x)<1&&box.width===boxes[0].width&&(!i||box.y>boxes[i-1].y)));
  }
  async function selectShape(name,touch=false){
   const path=scene.locator(`[aria-label="在图像中选择${name}"] [data-shape] > path`).first();
   const point=await path.evaluate(el=>{
    const hit=el.getPointAtLength(el.getTotalLength()*.2).matrixTransform(el.getScreenCTM());
    return [hit.x,hit.y];
   });
   if(touch)await page.touchscreen.tap(...point);else await page.mouse.click(...point);
  }
  const triangle=()=>inspector.getByRole('heading',{name:'三角形 1',exact:true}).waitFor();
  const previewVertices=()=>canvas.locator('[data-sketch-preview]').evaluate(el=>
   [...el.getAttribute('d').matchAll(/[ML]([^ ,]+),([^ ]+)/g)].map(([,x,y])=>[Number(x),Number(y)]));
  const activeHandles=()=>canvas.locator('.geometry-sketch-handle').evaluateAll(elements=>elements.map(el=>el.dataset.geometryHandle));
  const save=async name=>{
   await inspector.getByRole('button',{name,exact:true}).click();
   await inspector.waitFor({state:'hidden'});
  };

  await translate.click();await selectShape('三角形 1');await triangle();
  assert.equal(await translate.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await activeHandles(),['move']);
  assert.equal(await labels.count(),0);
  assert.equal(await root.getByRole('button',{name:'展开几何工作区',exact:true}).isVisible(),true);
  const original=await previewVertices();
  await drag('move',[20,-14]);
  const translated=await previewVertices();
  translated.forEach((point,i)=>same(point,moved(original[i],[20,-14])));
  await save('保存平移');

  await rotate.click();await selectShape('三角形 1');await triangle();
  assert.equal(await translate.getAttribute('aria-pressed'),'false');
  assert.equal(await rotate.getAttribute('aria-pressed'),'true');
  assert.deepEqual(await activeHandles(),['rotate']);
  assert.equal(await labels.count(),0);
  const center=translated.reduce(([x,y],p)=>[x+p[0]/3,y+p[1]/3],[0,0]);
  const rotateFrom=await position('rotate'),[u,v]=delta(rotateFrom,center);
  await page.mouse.move(...await screen(rotateFrom));await page.mouse.down();
  await page.mouse.move(...await screen(moved(center,[u*1.6,v*1.6])),{steps:5});
  (await previewVertices()).forEach((point,i)=>same(point,translated[i],.15));
  await page.mouse.move(...await screen(moved(center,[-v*1.6,u*1.6])),{steps:10});await page.mouse.up();
  const turned=await previewVertices();
  turned.forEach((point,i)=>{
   const [x,y]=delta(translated[i],center);
   same(point,moved(center,[-y,x]),.2);
  });
  await save('保存旋转');

  await parameters.click();await selectShape('三角形 1');await triangle();
  assert.equal(await rotate.getAttribute('aria-pressed'),'false');
  assert.equal(await parameters.getAttribute('aria-pressed'),'true');
  assert(!(await activeHandles()).some(key=>key==='move'||key==='rotate'));
  await side(0).waitFor();
  assert.equal(await labels.locator('[data-measurement="rotation"]').count(),0);
  assert.equal(await labels.locator('[data-measurement="position"]').count(),0);
  await selectShape('圆形 2');
  await inspector.getByRole('heading',{name:'圆形 2',exact:true}).waitFor();
  await labels.getByRole('button',{name:'半径',exact:true}).waitFor();
  await selectShape('三角形 1');await triangle();
  (await vertices()).forEach((point,i)=>same(point,turned[i]));
  await precise('边长 AB','6',points=>assert(Math.abs(length(points)-120)<.08));
  const saved=await vertices();
  await save('保存参数');
  await selectShape('三角形 1');await triangle();
  (await vertices()).forEach((point,i)=>same(point,saved[i]));
  await drag('0',[15,12]);
  await selectShape('圆形 2');
  await inspector.getByText('请先保存或取消当前图形的修改。',{exact:true}).waitFor();
  await parameters.click();
  assert.equal(await parameters.getAttribute('aria-pressed'),'false');
  await inspector.waitFor({state:'hidden'});
  await page.setViewportSize({width:320,height:684});
  assert(await tools.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}));
  await page.setViewportSize({width:390,height:844});
  assert(await parameters.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>innerWidth/2&&r.right<=innerWidth&&r.bottom<=innerHeight;}));
  await parameters.tap();await selectShape('三角形 1',true);await triangle();
  (await vertices()).forEach((point,i)=>same(point,saved[i]));
  await parameters.tap();
  await page.setViewportSize({width:1050,height:780});
  const choose=async(name,value)=>{
   await page.getByRole('combobox',{name,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();
  };
  const button=name=>root.getByRole('button',{name,exact:true});
  await choose('选择维度','3D');await button('展开几何工作区').click();
  await button('添加几何对象').click();await button('正方体').click();await button('完成添加').click();
  const cube='正方体 3',form=root.getByRole('region',{name:'几何参数编辑'});
  const field=name=>form.getByRole('textbox',{name,exact:true});
  await translate.click();await selectShape(cube);await form.waitFor();
  await field('Δx').fill('1');assert.equal(await field('边长').count(),0);assert.equal(await field('图形旋转角（°）').count(),0);
  await button('保存平移').click();await form.waitFor({state:'hidden'});
  await rotate.click();await selectShape(cube);await form.waitFor();
  await field('图形旋转角（°）').fill('30');await choose('旋转轴','X 轴');assert.equal(await field('Δx').count(),0);
  await button('保存旋转').click();await form.waitFor({state:'hidden'});
  await parameters.click();await selectShape(cube);await form.waitFor();
  await field('边长').fill('3');assert.equal(await field('Δx').count(),0);assert.equal(await field('图形旋转角（°）').count(),0);
  await button('保存参数').click();await form.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS: shape gestures, exact measurements, separate viewport gestures, and direct editing from the canvas toolbar.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
