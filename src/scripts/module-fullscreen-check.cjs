const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844},{width:844,height:390}]){
  const page=await browser.newPage({viewport});await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  for(const name of ['科学计算','数列与级数','几何与向量','复平面','数学变换']){
   await chooseModule(page,name);
   const host=page.locator('.module-host:not([hidden])');const box=await host.boundingBox();assert.equal(box.x,0);assert.equal(box.y,0);assert.equal(box.width,viewport.width);assert.equal(box.height,viewport.height);
   assert.equal(await host.locator('.module-section-heading').count(),0);
   const visuals={'几何与向量':'.geometry-scene','复平面':'.module-visual-area','数列与级数':'.sequence-stage'};
   if(visuals[name]){const visual=await host.locator(visuals[name]).boundingBox();assert.equal(visual.y,0);if(viewport.width===390)assert.equal(visual.x,0);}
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.close();
 }
 console.log('PASS: workbench hosts fill the viewport; geometry, complex and sequence visuals begin behind the toolbar.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
