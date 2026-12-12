const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'方程求解');
 await page.getByRole('combobox',{name:'方程类型',exact:true}).click();await page.getByRole('option',{name:'微分方程',exact:true}).click();
 const input=page.getByRole('textbox',{name:'方程 1',exact:true});await input.click();
 const keyboard=page.getByRole('region',{name:'方程输入键盘',exact:true}),grid=keyboard.locator('.numeric-standard');
 const expected=['x','y','π','e','7','8','9','×','÷','x 平方','数的平方','数的 n 次方','平方根','4','5','6','+','−','(',')','阶乘','绝对值','1','2','3','=','删除字符','插入 y′','插入 y″','插入 y⁽ⁿ⁾','t','0','.','光标左移','光标右移','完成方程输入'];
 for(const viewport of [{width:390,height:844},{width:844,height:390},{width:1100,height:800}]){
  await page.setViewportSize(viewport);await grid.waitFor();
  assert.deepEqual(await grid.locator(':scope>button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),expected);
  assert.equal(await grid.getByRole('button',{name:'分数',exact:true}).count(),0);
  for(const letter of ['a','b','c'])assert.equal(await grid.getByRole('button',{name:letter,exact:true}).count(),0);
  const columns=await grid.evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);assert.equal(columns,9);
 }
 await grid.getByRole('button',{name:'插入 y′',exact:true}).click();assert.match(await page.locator('input[data-equation-id]').first().inputValue(),/y['′]/);
 console.log('PASS standard 4x9 digit/operator/delete/cursor/enter positions, no a/b/c/fraction keys, derivative insertion, portrait/landscape/desktop.');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
