const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.MATHSPACE_PREVIEW_URL??'http://127.0.0.1:5173/?preview=1');
  await page.getByRole('main',{name:'慧学 首页'}).waitFor();await chooseModule(page,'复平面');
  const root=page.getByRole('region',{name:'复平面工作区'});
  const select=async(label,name)=>{
   await root.getByRole('combobox',{name:label,exact:true}).click();
   await root.getByRole('option',{name,exact:true}).click();
  };
  const mark=(panel,id)=>panel.locator('[data-complex-mark="'+id+'"]');
  const plot=root.getByRole('region',{name:'复平面图',exact:true});
  const element=id=>root.getByRole('textbox',{name:`复数或区域 ${id}`,exact:true});
  const expression=element(1);
  const addElement=root.getByRole('button',{name:'添加元素',exact:true});
  async function add(id){
   await addElement.click();
   await root.getByRole('button',{name:'完成输入',exact:true}).click();
   await element(id).waitFor();
  }
  async function assertLayout(region,mapping){
   const canvas=region.locator('.complex-plane');
   const scene=await canvas.boundingBox();
   const toolbar=await region.getByRole('toolbar',{name:'图像工具'}).boundingBox();
   assert(Math.abs(scene.x)<1&&Math.abs(scene.y)<1);
   assert(scene.width>=await page.evaluate(()=>document.documentElement.clientWidth)-2);
   const half=await page.evaluate(()=>innerHeight/2);
   assert(scene.height>=half-2&&scene.height<=half+24);
   assert(toolbar.x>scene.x+scene.width-85&&toolbar.y>scene.y&&toolbar.y+toolbar.height<=scene.y+scene.height);
   assert.equal(await region.locator('.floating-glass-toolbar .liquid-glass-button').count(),3);
   assert.equal(await region.getByRole('heading').count(),0);
   const mode=root.getByRole('combobox',{name:'复平面模式',exact:true});
   assert.equal(await mode.count(),1);
   const field=await mode.locator(`xpath=ancestor::*[contains(@class,"${mapping?'corner-math-field':'complex-input-panel'}")][1]`).boundingBox();
   const right=await mode.boundingBox();
   assert(field.y>=scene.height&&right.x>field.x+field.width/2&&right.y<field.y+16);
   if(mapping){
    const left=await root.getByRole('combobox',{name:'映射对象',exact:true}).boundingBox();
    assert(left.x<field.x+20&&Math.abs(left.y-right.y)<2);
   }
  }
  await assertLayout(plot,false);
  assert.equal(await expression.count(),0);
  await add(1);
  const boundary=plot.locator('[data-complex-boundary="1"]');
  const fill=plot.locator('[data-complex-area="plot"][data-complex-element="1"]');
  assert.equal(await expression.inputValue(),'');
  assert.equal(await plot.locator('[data-complex-mark]').count(),0);
  assert.equal(await root.getByRole('combobox',{name:'复数运算',exact:true}).count(),0);
  await expression.fill('2+3i');
  assert.equal(await mark(plot,'1').getAttribute('data-value'),'2,3');
  const collapse=root.getByRole('button',{name:'收起输入区',exact:true});
  const expand=root.getByRole('button',{name:'展开输入区',exact:true});
  async function checkDrawer(region,field){
   const panel=root.locator('.complex-input-panel:visible');
   const box=await panel.boundingBox();
   const canvas=region.locator('.complex-plane');
   assert(box.x<1&&box.width>=await page.evaluate(()=>document.documentElement.clientWidth)-2);
   const down=await collapse.boundingBox();
   assert(down.x>box.width-54&&Math.abs(down.y-box.y-9)<2);
   assert.equal(await panel.locator('> :is(.corner-math-field,.complex-element-list)').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
   const stroke=region===plot?panel.locator('.complex-element .formula-field-display>input.math').first():panel.locator('.corner-formula-line');
   assert.equal(await stroke.evaluate(el=>getComputedStyle(el).borderTopWidth),'1px');
   await collapse.click();
   assert.equal(await field.isVisible(),false);
   assert.equal(await expand.getAttribute('aria-expanded'),'false');
   const scene=await canvas.boundingBox(),up=await expand.boundingBox();
   assert(scene.height>=await page.evaluate(()=>innerHeight)-1);
   assert(up.x>scene.width-54&&up.y+up.height<=scene.height&&up.y+up.height>=scene.height-30);
   await expand.click();
   await field.waitFor();
   assert.equal(await collapse.getAttribute('aria-expanded'),'true');
  }
  await expression.click();
  const keyboard=root.getByRole('button',{name:'完成输入',exact:true});
  await keyboard.waitFor();
  await checkDrawer(plot,expression);
  assert.equal(await keyboard.count(),0);
  assert.equal(await expression.inputValue(),'2+3i');
  await expression.fill('a+bi');
  await root.getByRole('slider',{name:'参数 a滑动条'}).fill('2.5');
  await root.getByRole('textbox',{name:'参数 b',exact:true}).fill('-2');
  assert.equal(await mark(plot,'1').getAttribute('data-value'),'2.5,-2');
  const fillSamples=()=>fill.evaluate(path=>{
   const {width,height}=path.ownerSVGElement.getBoundingClientRect();
   return [
    path.isPointInFill(new DOMPoint(width/2,height/2)),
    path.isPointInFill(new DOMPoint(width/2+80,height/2)),
   ];
  });
  await expression.fill('|z|=1');
  assert.equal(await fill.count(),0);
  assert.equal(await boundary.getAttribute('stroke-dasharray'),null);
  await expression.fill('|z|<1');
  assert.deepEqual(await fillSamples(),[true,false]);
  assert.equal(await boundary.getAttribute('stroke-dasharray'),'5 4');
  await expression.fill('|z|>r');
  assert.deepEqual(await fillSamples(),[false,true]);
  assert.equal(await boundary.getAttribute('stroke-dasharray'),'5 4');
  const oldRadius=Number(await boundary.getAttribute('r'));
  await root.getByRole('slider',{name:'参数 r滑动条'}).fill('2');
  assert.equal(Number(await boundary.getAttribute('r')),2*oldRadius);
  await expression.fill('|z-(a+i)|≥r');
  assert.equal(await boundary.getAttribute('stroke-dasharray'),null);
  assert.equal(await root.getByRole('textbox',{name:'参数 a',exact:true}).inputValue(),'2.5');
  assert.deepEqual(await fillSamples(),[true,false]);
  await expression.fill('|z|>30');
  assert.equal(await fill.count(),0);
  await expression.fill('|z-30|>1');
  assert.deepEqual(await fillSamples(),[true,true]);
  await expression.fill('');
  await expression.click();
  await root.getByRole('tab',{name:'符号键盘',exact:true}).click();
  for(const name of ['绝对值','z','>'])await root.getByRole('button',{name,exact:true}).click();
  await root.getByRole('tab',{name:'数字键盘',exact:true}).click();
  await root.getByRole('button',{name:'1',exact:true}).click();
  await root.getByRole('button',{name:'完成输入',exact:true}).click();
  assert.equal(await expression.inputValue(),'abs(z)>1');
  assert.deepEqual(await fillSamples(),[false,true]);
  await add(2);
  await element(2).fill('a+i');
  await add(3);
  await element(3).fill('|z|<a');
  await add(4);
  await element(4).fill('-2-i');
  assert.equal(await plot.locator('[data-complex-mark]').count(),2);
  assert.equal(await plot.locator('[data-complex-area="plot"]').count(),2);
  assert.notEqual(await mark(plot,'2').evaluate(el=>getComputedStyle(el).fill),await mark(plot,'4').evaluate(el=>getComputedStyle(el).fill));
  await root.getByRole('slider',{name:'参数 a滑动条'}).fill('4');
  const third=plot.locator('[data-complex-boundary="3"]');
  assert.equal(await mark(plot,'2').getAttribute('data-value'),'4,1');
  assert.equal(Number(await third.getAttribute('r')),4*Number(await boundary.getAttribute('r')));
  await element(3).fill('|z|<');
  assert.equal(await element(3).getAttribute('aria-invalid'),'true');
  assert.equal(await third.count(),0);
  assert.equal(await boundary.count(),1);
  await root.getByRole('button',{name:'删除元素 3',exact:true}).click();
  assert.equal(await element(3).count(),0);
  assert.equal(await element(4).inputValue(),'-2-i');
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,coordinates)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:coordinates.map(([x,y],i)=>({x,y,id:i+1}))});
  await select('复平面模式','函数映射');
  const plane=root.getByRole('region',{name:'映射图',exact:true});
  await assertLayout(plane,true);
  await checkDrawer(plane,root.getByRole('textbox',{name:'映射函数 w = f(z)',exact:true}));
  const sourceLayer=plane.locator('[data-complex-layer="source"]'),imageLayer=plane.locator('[data-complex-layer="image"]');
  const sourceArea=plane.locator('[data-complex-area="source"]'),imageArea=plane.locator('[data-complex-area="image"]');
  const f=root.getByRole('textbox',{name:'映射函数 w = f(z)',exact:true});
  const z=root.getByRole('textbox',{name:'原像 z',exact:true});
  await f.fill('z^2');await z.fill('1+i');
  assert.equal(await mark(plane,'image').getAttribute('data-value'),'0,2');
  assert.equal(await mark(plane,'source').locator('text').textContent(),'z');
  assert.equal(await mark(plane,'image').locator('text').textContent(),'w');
  assert.equal(await mark(plane,'source').locator('line').count(),1);
  assert.equal(await mark(plane,'image').locator('line').count(),1);
  await f.fill('az²+b');
  assert(await root.getByRole('slider',{name:'参数 a滑动条'}).evaluate(slider=>{
   const controls=slider.closest('.complex-inline-parameters');
   return controls.previousElementSibling.querySelector('input[aria-label="映射函数 w = f(z)"]')!==null;
  }));
  await root.getByRole('slider',{name:'参数 a滑动条'}).fill('2');
  assert.equal(await mark(plane,'image').getAttribute('data-value'),'1,4');
  await f.fill('1/z');await z.fill('0');
  await root.getByText('w 未定义',{exact:true}).waitFor();
  assert.equal(await mark(plane,'image').count(),0);
  await z.fill('1+i');
  const before=await mark(plane,'image').getAttribute('data-value');
  const sourceMark=mark(plane,'source').locator('[data-complex-handle]');
  await sourceMark.scrollIntoViewIfNeeded();
  const point=await sourceMark.boundingBox();
  await page.mouse.move(point.x+point.width/2,point.y+point.height/2);
  await page.mouse.down();await page.mouse.move(point.x+point.width/2+24,point.y+point.height/2,{steps:4});await page.mouse.up();
  assert.notEqual(await mark(plane,'image').getAttribute('data-value'),before);
  await f.fill('z+1');
  await z.fill('|z|=1');
  assert.equal(await mark(plane,'source').count(),0);
  assert.equal(await sourceLayer.locator('[data-complex-path]').count(),1);
  assert.equal(await imageLayer.locator('[data-complex-path]').count(),1);
  assert.equal(await sourceArea.count(),0);
  assert.equal(await imageArea.count(),0);
  assert.notEqual(await sourceLayer.locator('path').first().getAttribute('d'),await imageLayer.locator('path').first().getAttribute('d'));
  await z.fill('');
  await z.click();
  await root.getByRole('tab',{name:'符号键盘',exact:true}).click();
  for(const name of ['绝对值','z','≤'])await root.getByRole('button',{name,exact:true}).click();
  await root.getByRole('tab',{name:'数字键盘',exact:true}).click();
  await root.getByRole('button',{name:'1',exact:true}).click();
  await root.getByRole('button',{name:'完成输入',exact:true}).click();
  assert.equal(await z.inputValue(),'abs(z)≤1');
  assert((await sourceArea.getAttribute('d')).endsWith('Z'));
  assert((await imageArea.getAttribute('d')).endsWith('Z'));
  const hatch=plane.locator('pattern.complex-image-hatch');
  assert.equal(await imageArea.getAttribute('fill'),`url(#${await hatch.getAttribute('id')})`);
  assert.equal(await hatch.getAttribute('patternUnits'),'userSpaceOnUse');
  assert.equal(await hatch.getAttribute('patternTransform'),'rotate(45)');
  assert.equal(await imageArea.evaluate(path=>getComputedStyle(path).fillOpacity),'1');
  assert.notEqual(await sourceArea.evaluate(el=>getComputedStyle(el).fill),await imageArea.evaluate(el=>getComputedStyle(el).fill));
  async function addDefinition(kind){
   await root.getByRole('button',{name:'添加原像输入项',exact:true}).click();
   assert.equal(await root.getByRole('menu').count(),0);
   await root.getByRole('button',{name:'完成输入',exact:true}).click();
  }
  let equation2=root.getByRole('textbox',{name:'原像输入 3',exact:true});
  const constraint=i=>root.getByRole('textbox',{name:`原像输入 ${i===1?2:4}`,exact:true});
  const includesPoint=(area,x,y)=>area.evaluate((path,[x,y])=>{
   const svg=path.ownerSVGElement,[cx,cy,s]=svg.dataset.complexCamera.split(',').map(Number);
   const box=svg.getBoundingClientRect();
   return path.isPointInFill(new DOMPoint(box.width/2+(x-cx)*s,box.height/2-(y-cy)*s));
  },[x,y]);
  await z.fill('|z|≤2');
  await addDefinition('添加约束');
  await constraint(1).fill('Rez>=0');
  assert.equal(await includesPoint(sourceArea,-1,0),false);
  assert.equal(await includesPoint(sourceArea,1,0),true);
  await addDefinition('添加方程');
  await equation2.fill('|z|≥1');
  assert.equal(await includesPoint(sourceArea,.2,.2),false);
  assert.equal(await includesPoint(sourceArea,1.2,.3),true);
  assert.equal(await includesPoint(imageArea,2.2,.3),true);
  await addDefinition('添加约束');
  await constraint(2).fill('0≤Im(z)≤h');
  assert(await root.getByRole('slider',{name:'参数 h滑动条'}).evaluate(slider=>
   slider.closest('.complex-definition-row').querySelector('input[aria-label="原像输入 4"]')!==null));
  const addPosition=await root.getByRole('button',{name:'添加原像输入项',exact:true}).boundingBox();
  const lastPosition=await constraint(2).locator('xpath=ancestor::*[contains(@class,"complex-definition-row")][1]').boundingBox();
  assert(addPosition.y>=lastPosition.y+lastPosition.height&&Math.abs(addPosition.x-lastPosition.x)<2);
  assert.equal(await root.getByText('各行同时满足',{exact:true}).count(),0);
  assert.equal(await root.getByText('开方、对数和非整数幂取主值。图像在奇点或分支切线处断开。',{exact:true}).count(),0);
  assert.equal(await includesPoint(sourceArea,1.2,-.3),false);
  assert.equal(await includesPoint(sourceArea,1.2,.3),true);
  await root.getByRole('textbox',{name:'参数 h',exact:true}).fill('.5');
  assert.equal(await includesPoint(sourceArea,1.2,.7),false);
  await root.getByRole('textbox',{name:'参数 h',exact:true}).fill('1');
  assert.equal(await includesPoint(sourceArea,1.2,.7),true);
  await constraint(2).click();
  await root.getByRole('region',{name:'数学公式编辑器',exact:true}).waitFor();
  await root.getByRole('button',{name:'完成输入',exact:true}).click();
  const rowLayout=await constraint(2).evaluate(input=>{
   const row=input.closest('.complex-definition-row'),button=row.querySelector('button');
   const box=input.getBoundingClientRect(),remove=button.getBoundingClientRect();
   return {input:box.toJSON(),button:remove.toJSON()};
  });
  assert(rowLayout.button.x>=rowLayout.input.right&&rowLayout.button.width<=32&&Math.abs(rowLayout.button.y-rowLayout.input.y)<20,JSON.stringify(rowLayout));
  if(process.env.MATHSPACE_MAPPING_CONSTRAINT_SCREENSHOT){
   await root.evaluate(element=>{element.closest('.module-host').scrollTop=0;});
   await page.screenshot({path:process.env.MATHSPACE_MAPPING_CONSTRAINT_SCREENSHOT});
  }
  await constraint(2).fill('Im(z)>');
  assert.equal(await constraint(2).getAttribute('aria-invalid'),'true');
  assert.equal(await imageArea.count(),0);
  await root.getByRole('button',{name:'删除原像输入 4',exact:true}).click();
  await root.getByRole('button',{name:'删除原像输入 2',exact:true}).click();
  await z.fill('|z|=1');
  equation2=root.getByRole('textbox',{name:'原像输入 2',exact:true});
  await equation2.fill('|z-1|=1');
  assert.equal(await plane.locator('[data-complex-mark]').count(),4);
  const common=(await mark(plane,'source1').getAttribute('data-value')).split(',').map(Number);
  assert(Math.abs(common[0]-.5)<1e-10&&Math.abs(Math.abs(common[1])-Math.sqrt(3)/2)<1e-10);
  await root.getByRole('button',{name:'删除原像输入 2',exact:true}).click();
  await z.fill('|z|≤1');
  for(const [name,min] of [['线段',2],['圆',1],['参数曲线',1],['圆形区域',1],['矩形区域',4],['网格',5]]){
   await select('映射对象',name);
   await f.fill(name==='线段'?'1/z':name==='网格'?'z':'z^2');
   await imageLayer.locator('[data-complex-path]').first().waitFor({state:'attached'});
   assert((await imageLayer.locator('[data-complex-path]').count())>=min,name);
  }
  await select('映射对象','数学表达式');
  const inCamera=plane.locator('[data-complex-camera]');
  const initialInput=await inCamera.getAttribute('data-complex-camera');
  const waitForCamera=async(camera,before)=>{
   await page.waitForFunction(({label,before})=>document.querySelector(`[aria-label="${label}"]`).dataset.complexCamera!==before,
    {label:await camera.getAttribute('aria-label'),before});
   return (await camera.getAttribute('data-complex-camera')).split(',').map(Number);
  };
  await plane.getByRole('button',{name:'映射图 放大'}).click();
  await waitForCamera(inCamera,initialInput);
  assert.equal(await hatch.getAttribute('width'),'9','hatch spacing stays fixed in screen pixels during zoom');
  await plane.getByRole('button',{name:'映射图 重置视图'}).click();
  assert.equal(await inCamera.getAttribute('data-complex-camera'),initialInput);
  await inCamera.scrollIntoViewIfNeeded();
  const plotBox=await inCamera.boundingBox(),centerX=plotBox.x+plotBox.width/2,centerY=plotBox.y+plotBox.height/2;
  await touch('touchStart',[[centerX-36,centerY]]);
  await touch('touchStart',[[centerX-36,centerY],[centerX+36,centerY]]);
  await touch('touchMove',[[centerX-66,centerY],[centerX+66,centerY]]);await touch('touchEnd',[]);
  assert((await waitForCamera(inCamera,initialInput))[2]>Number(initialInput.split(',')[2]));
  const zoomed=await inCamera.getAttribute('data-complex-camera');
  await touch('touchStart',[[centerX,centerY]]);
  await touch('touchMove',[[centerX+32,centerY-20]]);await touch('touchEnd',[]);
  assert((await waitForCamera(inCamera,zoomed))[0]<Number(zoomed.split(',')[0]));
  for(const size of [{width:390,height:844},{width:844,height:390},{width:1280,height:840}]){
   await page.setViewportSize(size);
   await root.evaluate(element=>{element.closest('.module-host').scrollTop=0;});
   await assertLayout(plane,true);
   if(size.height<size.width)await checkDrawer(plane,f);
   assert.equal(await root.locator('.complex-plane:visible').count(),1);
   assert(await root.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  }
  const backgrounds=new Set();
  for(const name of ['Neo Cyber','Slime Jelly','Modern Minimal']){
   await page.getByRole('button',{name:'设置',exact:true}).click();
   await page.getByRole('radio',{name,exact:true}).click();
   await page.getByRole('button',{name:'关闭窗口',exact:true}).click();
   backgrounds.add(await plane.evaluate(element=>getComputedStyle(element).backgroundColor));
  }
  assert.equal(backgrounds.size,3);
  if(process.env.MATHSPACE_COMPLEX_SCREENSHOT){
   await page.setViewportSize({width:390,height:844});
   await plane.getByRole('button',{name:'映射图 重置视图'}).click();
   await f.fill('z+1');
   await root.evaluate(element=>{element.closest('.module-host').scrollTop=0;});
   await page.screenshot({path:process.env.MATHSPACE_COMPLEX_SCREENSHOT});
   await f.fill('z');
  }
  await page.getByRole('button',{name:'返回首页',exact:true}).click();
  await chooseModule(page,'复平面');
  assert.equal(await f.inputValue(),'z');
  await select('复平面模式','复数与区域');
  assert.equal(await expression.inputValue(),'abs(z)>1');
  assert.deepEqual(errors,[]);
  console.log('PASS edge-to-edge plot, glass tools, corner menus, complex plotting and mapping, gestures, three themes and navigation state');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
