const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(9000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://localhost:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),scene=root.getByRole('region',{name:'几何画布',exact:true}),button=name=>root.getByRole('button',{name,exact:true});
 for(const name of ['平移','旋转','调参'])assert.equal(await scene.locator('.geometry-view-tools').getByRole('button',{name,exact:true}).count(),0);
 async function add(type){await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:type,exact:true}).click();}
 async function edit(key,value){await root.locator(`[data-parameter="${key}"] .formula-field-display`).click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(value);await button('完成输入').click();}
 const point=async name=>(await scene.locator(`[aria-label="在图像中选择${name}"]`).getAttribute('data-point-position')).split(',').map(Number);
 async function drag(key,dx,dy){const box=await root.locator(`.geometry-sketch-handle[data-geometry-handle="${key}"]`).boundingBox();assert(box);await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+dx,box.y+box.height/2+dy,{steps:8});await page.mouse.up();}
 await add('三角形');for(const [key,value] of [['vertex:0','(0,0)'],['vertex:1','(4,0)'],['vertex:2','(0,3)']])await edit(key,value);await button('完成添加').click();
 assert.equal(await root.locator('.geometry-object-row').count(),7);await button('选择三角形 1').click();const parts=root.getByRole('group',{name:'三角形 1组成元素',exact:true});assert.equal(await parts.getByRole('button').count(),6);
 await button('信息显示').click();await button('添加信息').click();await button('选择图形').click();await button('在图像上选择').click();await button('选择三角形 1').click();await root.getByRole('checkbox',{name:'面积',exact:true}).check();await button('确认显示信息').click();await button('关闭信息界面').click();
 const area=()=>root.locator('[data-info-key="area"]').getAttribute('data-info-number').then(Number);assert.equal(await area(),6);
 await button('选择AB').click();await button('编辑元素').click();assert(await root.locator('.geometry-sketch-handle[data-geometry-handle="move"]').count());assert(await root.locator('.geometry-sketch-handle[data-geometry-handle="rotate"]').count());
 await edit('vertex:1','(6,0)');assert.equal(await area(),9,'edge editing updates the polygon during preview');assert.deepEqual(await point('C'),[0,3,0]);
 await button('取消编辑').click();assert.equal(await area(),6);assert.deepEqual(await point('B'),[4,0,0]);
 await button('编辑元素').click();await edit('vertex:1','(6,0)');await button('保存编辑').click();assert.deepEqual(await point('B'),[6,0,0]);assert.equal(await area(),9);
 await button('选择三角形 1').click();await root.getByRole('group',{name:'三角形 1组成元素',exact:true}).getByRole('button',{name:'选择组成元素A',exact:true}).click();await button('编辑元素').click();
 await root.getByRole('textbox',{name:'坐标',exact:true}).click();await root.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('(1,1)');await button('完成输入').click();assert.equal(await area(),4.5,'point editing updates shared edges and polygon during preview');await button('保存编辑').click();assert.deepEqual(await point('A'),[1,1,0]);
 await button('撤销几何操作').click();assert.deepEqual(await point('A'),[0,0,0]);assert.equal(await area(),9);
 await button('选择A').click();await button('编辑元素').click();await drag('move',20,-20);assert.equal(await area(),4.5,'dragging a component point updates the polygon without waiting for save');await button('取消编辑').click();assert.equal(await area(),9);
 await button('选择三角形 1').click();await button('编辑元素').click();assert(await root.locator('[data-geometry-handle="edge:0"]').count());
 const beforeRotate=await point('B');await drag('rotate',12,24);assert.notDeepEqual(await point('B'),beforeRotate,'rotation handle responds without a separate mode');assert(Math.abs(await area()-9)<1e-8);
 await edit('rotation','30');assert(Math.abs(await area()-9)<1e-8);await page.screenshot({path:'artifacts/geometry-unified-polygon-editor.png'});await button('保存编辑').click();
 await page.setViewportSize({width:1024,height:768});await page.screenshot({path:'artifacts/geometry-unified-editor-landscape.png'});
 await page.getByRole('combobox',{name:'选择维度',exact:true}).click();await page.getByRole('option',{name:'3D',exact:true}).click();
 await add('空间线段');assert(await root.locator('.geometry-sketch-handle[data-geometry-handle="move"]').count());assert(await root.locator('.geometry-sketch-handle[data-geometry-handle="rotate"]').count());await button('完成添加').click();
 await add('空间点');await root.getByRole('textbox',{name:'坐标',exact:true}).fill('(0,0,3)');await button('完成添加').click();
 await button('连接').click();for(const name of ['D','E','空间点 3'])await button('选取'+name).click();await button('添加图像').click();
 await button('编辑元素').click();await edit('rotation','30');await button('取消编辑').click();assert.deepEqual(await point('D'),[0,0,0]);assert.deepEqual(await point('E'),[2,1,2]);
 assert.deepEqual(errors,[]);console.log('PASS element-toolbar editor, removal of right editing modes, shared triangle vertices/edges, live point/edge/whole-object editing, rotation handles, cancel, undo and responsive layout.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
