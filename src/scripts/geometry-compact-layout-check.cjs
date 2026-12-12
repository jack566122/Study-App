const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(9000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'几何与向量');
 const root=page.getByRole('region',{name:'几何与向量工作区',exact:true}),button=name=>root.getByRole('button',{name,exact:true});
 for(const [width,height] of [[390,844],[320,740],[1024,768]]){
  await page.setViewportSize({width,height});
  const header=root.locator('.geometry-panel-header'),add=await button('添加几何对象').boundingBox(),quick=await button('快速构造').boundingBox(),bounds=await header.boundingBox();
  assert(quick.x>=add.x+add.width&&Math.abs(quick.y-add.y)<4,'quick construction sits beside add');
  for(const control of await header.getByRole('button').all()){
   const b=await control.boundingBox();assert(b.x>=bounds.x&&b.x+b.width<=bounds.x+bounds.width+1,'header buttons fit');
  }
  await button('快速构造').click();assert.equal(await button('快速构造').getAttribute('aria-pressed'),'true');await root.getByRole('button',{name:'构造工具',exact:true}).waitFor();await button('快速构造').click();
  await button('添加几何对象').click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'线段',exact:true}).click();
  const fields=root.getByRole('group',{name:'线段参数',exact:true});
  for(const field of await fields.locator('.module-field').all()){
   const label=await field.locator(':scope>span').first().boundingBox(),input=await field.locator('.formula-field-display').boundingBox();
   assert(input.x>=label.x+label.width&&input.y<label.y+label.height&&input.y+input.height>label.y,'label and field are horizontal');
   assert(input.width>=40&&input.height<=42,'compact input keeps usable space');
   assert(await field.locator('.formula-field-notation').evaluate(node=>parseFloat(getComputedStyle(node).fontSize)<=18),'read-only notation also uses the compact font size');
  }
  await page.screenshot({path:`artifacts/geometry-compact-layout-${width}.png`});
  await root.getByRole('region',{name:'画布图形编辑',exact:true}).getByRole('button',{name:'取消添加',exact:true}).click();
 }
 assert.deepEqual(errors,[]);console.log('PASS adjacent add/construct actions, active construction toggle, inline parameter labels and compact inputs at 320px, 390px and landscape.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
