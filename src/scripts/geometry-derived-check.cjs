const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});page.setDefaultTimeout(9000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://localhost:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),scene=root.getByRole('region',{name:'几何画布',exact:true});
 const svg=scene.locator('svg[data-geometry-view-center]'),rows=root.locator('.geometry-object-row'),button=name=>root.getByRole('button',{name,exact:true});
 const names=async()=>(await rows.locator('.geometry-object-copy>strong').allTextContents()).map(name=>name.replace(/[₀-₉]/g,d=>String('₀₁₂₃₄₅₆₇₈₉'.indexOf(d))));
 const lastName=async()=>(await names()).at(-1);
 const row=name=>rows.filter({has:page.getByRole('button',{name:`选择${name}`,exact:true})});
 async function pointPosition(name){const id=await row(name).locator('[data-object-trigger]').getAttribute('data-object-trigger');return (await scene.locator(`[data-geometry-object="${id}"]`).getAttribute('data-point-position'))?.split(',').map(Number);}
 const near=(actual,expected)=>assert(actual?.length===expected.length&&actual.every((value,i)=>Math.abs(value-expected[i])<1e-5),`${actual} should equal ${expected}`);
 async function choose(label,value){if(label==='构造工具')return require('./geometry-tool-picker.cjs').chooseGeometryTool(page,root,value);await root.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();}
 async function add(type){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();}
 async function field(key,value){await root.locator(`[data-parameter="${key}"] .formula-field-display`).click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(value);if(await button('完成输入').isVisible())await button('完成输入').click();else assert(await root.getByRole('region',{name:'自动参数识别',exact:true}).isVisible(),'symbolic entry switches to the parameter form');}
 async function line(type,a,b){await add(type);await field('vertex:0',a);await field('vertex:1',b);await button('完成添加').click();const name=(await names()).findLast(name=>name.startsWith(type+' '));assert(name);return name;}
 async function point(value){await add('点');await root.getByRole('textbox',{name:'坐标',exact:true}).fill(value);await button('完成添加').click();return lastName();}
 async function manual(kind,sources,mode){await add(kind);if(mode)await choose('来源方式',mode);for(let i=0;i<sources.length;i++)await choose(`源对象 ${i+1}`,sources[i]);const panel=root.getByRole('region',{name:`${kind}来源设置`,exact:true});await panel.getByRole('button',{name:'完成添加',exact:true}).click();return lastName();}
 async function quick(kind){if(await button('快速构造').getAttribute('aria-pressed')!=='true')await button('快速构造').click();await choose('构造工具',kind);}
 const screen=world=>svg.evaluate((node,[wx,wy])=>{const [x,y]=node.dataset.geometryViewCenter.split(',').map(Number),[sx,sy]=node.dataset.geometryAxisScale.split(',').map(Number),p=new DOMPoint((wx-x)*sx,(y-wy)*sy).matrixTransform(node.getScreenCTM());return [p.x,p.y];},world);
 const tap=async world=>page.touchscreen.tap(...await screen(world));
 await button('添加几何对象').click();for(const kind of ['交点','垂线','中点','垂直平分线','切线','重心','垂心','内心','外心','角平分线'])await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:kind,exact:true}).waitFor();await button('关闭对象选择').click();
 const first=await line('线段','(0,0)','(4,0)'),mid=await manual('中点',[first]);near(await pointPosition(mid),[2,0,0]);
 await button(`选择${first}`).click();await button('编辑元素').click();await field('vertex:1','(6,2)');await button('保存编辑').click();near(await pointPosition(mid),[3,1,0]);
 const second=await line('直线','(0,2)','(2,0)');await quick('交点');const beforePan=await rows.count(),beforeView=await svg.getAttribute('data-geometry-view-center');
 await page.mouse.move(680,180);await page.mouse.down();await page.mouse.move(720,200,{steps:8});await page.mouse.up();assert.equal(await rows.count(),beforePan,'panning while picking never constructs');assert.notEqual(await svg.getAttribute('data-geometry-view-center'),beforeView);
 await tap([1.5,.5]);assert.equal(await rows.count(),beforePan+1);const intersection=await lastName();near(await pointPosition(intersection),[1.5,.5,0]);
 await quick('垂线');await scene.getByRole('button',{name:`选择来源${mid}`,exact:true}).click();await tap([4,4/3]);assert.equal(await rows.count(),beforePan+2,'point followed by line creates a perpendicular');
 const a=(await names()).find(name=>name==='A'),b=(await names()).find(name=>name==='B');assert(a&&b);
 await quick('中点');await scene.getByRole('button',{name:`选择来源${a}`,exact:true}).click();await scene.getByRole('button',{name:`选择来源${b}`,exact:true}).click();near(await pointPosition(await lastName()),[3,1,0]);
 const c=await point('(0,4)');const center=await manual('重心',[a,b,c],'选择三个点');near(await pointPosition(center),[2,2,0]);
 const bisector=await manual('角平分线',[a,b,c]);assert(bisector.startsWith('角平分线 '));
 await add('圆形');await field('position','(0,0)');await field('radius','a');await root.getByRole('spinbutton',{name:'圆形 参数 a 数值',exact:true}).fill('2');await button('完成添加').click();const circle=await lastName();
 let before=await rows.count();await manual('交点',[circle,second]);assert.equal(await rows.count(),before+2,'manual circle/line adds both verified intersection branches');const circleIntersections=(await names()).slice(-2);
 const external=await point('(5,0)');before=await rows.count();await manual('切线',[external,circle]);assert.equal(await rows.count(),before+2,'external point creates both tangent branches');
 await button(`选择${circle}`).click();await root.getByRole('spinbutton',{name:`${circle} 参数 a 数值`,exact:true}).fill('3');
 for(const name of circleIntersections){const [x,y]=await pointPosition(name);assert(Math.abs(x*x+y*y-9)<1e-6&&Math.abs(x+y-2)<1e-6,'derived intersections follow the current source parameter');}
 await page.screenshot({path:'artifacts/geometry-derived-desktop.png'});await page.setViewportSize({width:390,height:844});await add('内心');
 const panel=root.getByRole('region',{name:'内心来源设置',exact:true});assert((await panel.boundingBox()).width<390);await page.screenshot({path:'artifacts/geometry-derived-mobile.png'});await button('取消内心构造').click();
 const saved=await pointPosition(circleIntersections[1]);await button(`选择${circleIntersections[1]}`).click();await button('编辑元素').click();await root.getByRole('region',{name:'交点来源设置',exact:true}).getByRole('button',{name:'保存构造',exact:true}).click();near(await pointPosition(circleIntersections[1]),saved);
 await button(`选择${circle}`).click();await button(`删除${circle}`).click();
 for(const name of circleIntersections){const id=await row(name).locator('[data-object-trigger]').getAttribute('data-object-trigger');assert.equal(await scene.locator(`[data-geometry-object="${id}"]`).count(),0,'deleted sources invalidate derived points instead of freezing');}
 assert.deepEqual(errors,[]);console.log('PASS manual live midpoint, quick intersection with pan suppression, quick perpendicular/two-point midpoint, three-point centroid and angle bisector, all circle/line intersections and tangent branches, portrait/landscape UI.');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
