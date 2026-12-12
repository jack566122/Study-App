const {setGraphVisible}=require('./graph-visibility.cjs');
const {chooseCalculator,calculatorOptions}=require('./calculator-page.cjs');
const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 for(const viewport of [{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
 const page=await browser.newPage({viewport});await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');
 const source=page.getByRole('textbox',{name:'原始函数',exact:true});const relative=async()=>{const box=await source.boundingBox(),root=await page.locator('.calculus-workbench').boundingBox();return {...box,y:box.y-root.y};};const before=await relative();assert(before.height>=76);assert((await page.locator('.calculus-results').boundingBox()).height<=180);await source.fill('cos(x)+x^2');await page.getByRole('button',{name:'预览不定积分',exact:true}).click();const afterResult=await relative();assert.equal(afterResult.y,before.y);await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);await page.screenshot({path:`artifacts/calculus-compact-result-${viewport.width}.png`});
 await setGraphVisible(page,true);const graph=await relative();assert(graph.y>before.y+70);assert.equal(await source.inputValue(),'cos(x)+x^2');await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);await page.screenshot({path:`artifacts/calculus-expanded-graph-${viewport.width}.png`});await setGraphVisible(page,false);assert.equal((await relative()).y,before.y);assert.equal(await source.inputValue(),'cos(x)+x^2');await page.close();
 }
 console.log('PASS: enlarged input; compact result does not push input down; graph view moves input down and result view restores it; source retained at portrait, landscape and desktop sizes.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
