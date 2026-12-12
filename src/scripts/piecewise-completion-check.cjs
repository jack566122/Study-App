const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 for(const viewport of [{width:844,height:390},{width:390,height:844}]){
 const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
 await page.getByRole('button',{name:'添加本页函数',exact:true}).click();await page.getByRole('combobox',{name:'添加函数的输入形式',exact:true}).click();await page.getByRole('option',{name:'分段函数',exact:true}).click();
 assert.equal(await page.locator('.structured-formula').count(),0);assert.equal(await page.locator('.piecewise-branch').count(),1);
 await page.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await page.locator('.piecewise-object').count(),0);assert.equal(await page.getByRole('textbox',{name:'分支 1 表达式',exact:true}).getAttribute('aria-invalid'),'true');
 await page.getByRole('textbox',{name:'分支 1 表达式',exact:true}).fill('x');await page.getByRole('button',{name:'平方',exact:true}).click();assert.equal(await page.getByRole('textbox',{name:'分支 1 表达式',exact:true}).inputValue(),'x^2');
 await page.getByRole('button',{name:'确认当前方框',exact:true}).click();assert.equal(await page.locator('.piecewise-object').count(),0);assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'分支 1 定义域');
 await page.getByRole('textbox',{name:'分支 1 定义域',exact:true}).fill('x < 0');await page.getByRole('textbox',{name:'分支 1 定义域',exact:true}).press('Enter');assert.equal(await page.locator('.piecewise-object').count(),0);
 await page.getByRole('button',{name:'添加分支',exact:true}).click();await page.getByRole('textbox',{name:'分支 2 表达式',exact:true}).fill('sin(x)');await page.getByRole('textbox',{name:'分支 2 定义域',exact:true}).fill('x >= 0');await page.screenshot({path:`artifacts/piecewise-fields-${viewport.width}.png`});
 await page.getByRole('button',{name:'完成',exact:true}).click();assert.equal(await page.locator('.plot-editor-dock').count(),0);assert.equal(await page.locator('.piecewise-object').count(),1);assert((await page.locator('.piecewise-object').innerText()).includes('sin(x)'));assert((await page.locator('.piecewise-object').innerText()).includes('x >= 0'));await page.screenshot({path:`artifacts/piecewise-completed-${viewport.width}.png`});assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: no extra expression box; keyboard targets branch fields; virtual/hardware Enter do not complete; blank fields prevent completion; Finish builds one UI object with all latest branch values and closes the editor in both orientations.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
