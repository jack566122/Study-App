const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage();
 for(const width of [320,390,430])for(const theme of ['minimal','cyber','jelly']){
  await page.setViewportSize({width,height:844});await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('.sidebar .portrait-panel-toggle').click();const restore=page.getByRole('button',{name:'展开工作区',exact:true});const box=await restore.boundingBox();assert(box.x>width/2,`restore must be on right: ${JSON.stringify(box)}`);assert(Math.abs(width-box.x-box.width-12)<=1);assert(Math.abs(844-box.y-box.height-12)<=1);await restore.click();await page.locator('.sidebar').waitFor();
  await page.locator('.sidebar .portrait-panel-toggle').click();const again=await restore.boundingBox();assert.equal(again.x,box.x);if(width===390&&theme==='minimal')await page.screenshot({path:'artifacts/workspace-restore-bottom-right.png'});await restore.click();
 }
 console.log('PASS: collapsed workspace restore is 12px from bottom/right; reopens and stays in place across repeats, 320/390/430 portrait widths and all three themes.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
