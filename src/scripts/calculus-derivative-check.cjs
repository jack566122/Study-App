const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/?preview=1',{waitUntil:'domcontentloaded'});await chooseModule(page,'微积分');
  const root=page.getByRole('region',{name:'微积分工作区',exact:true}),original=root.getByRole('textbox',{name:'原始函数',exact:true});
  const choose=async value=>{await root.getByRole('combobox',{name:'选择运算',exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();};
  async function compute(name){await root.getByRole('button',{name,exact:true}).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');assert.equal(await root.getByRole('alert').count(),0,await root.getByRole('alert').allTextContents());}
  await choose('求导');await original.fill('sqrt(1-x^2)');
  for(const [index,name] of ['一阶','二阶','三阶','4 阶','5 阶','6 阶','7 阶'].entries()){
   await compute(`求${name}导数`);assert.equal(await root.locator('.derivative-previews li').count(),index+1);
   assert.equal(await original.inputValue(),'sqrt(1-x^2)');
  }
  const answers=await root.locator('.derivative-previews output').allTextContents();assert(answers[1].includes('3')&&answers[1].includes('2'));assert(answers[2].includes('5'));
  assert(answers[4].includes('15')&&answers[4].includes('9'));assert(answers[4].length<45,'fifth derivative must show a collected/factored result');
  assert(answers[5].includes('45')&&answers[5].length<75,'sixth derivative must remain a collected quotient');
  assert(answers[6].includes('315')&&answers[6].length<75,'seventh derivative must remain a collected quotient');
  assert.doesNotMatch(answers.join(' '),/sqrt|未通过|NaN|Infinity/);
  await root.getByRole('switch',{name:'显示图像',exact:true}).click();
  const curve=root.locator('[data-curve="result"] .graph-curve');await curve.waitFor();assert((await curve.getAttribute('d')).length>20);
  await root.locator('.derivative-previews li').last().scrollIntoViewIfNeeded();await page.screenshot({path:'artifacts/calculus-derivative-radical.png'});
  await choose('不定积分');assert.equal(await original.inputValue(),'sqrt(1-x^2)');await choose('求导');assert.equal(await root.locator('.derivative-previews li').count(),7);
  await original.fill('exp(sin(x^2))');await compute('求一阶导数');await compute('求二阶导数');assert.equal(await original.inputValue(),'exp(sin(x^2))');
  await choose('偏导');await original.fill('sqrt(4-x^2)*y^3');await root.getByRole('textbox',{name:'求导变量',exact:true}).fill('y');await compute('计算偏导');
  assert((await root.getByLabel('微积分计算结果',{exact:true}).textContent()).includes('y'));
  for(const viewport of [{width:844,height:390},{width:390,height:844}]){
   await page.setViewportSize(viewport);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'derivative formulas must not overflow the page');
  }
  await choose('求导');await original.fill('sqrt(-1-x^2)');await root.getByRole('button',{name:'求一阶导数',exact:true}).click();await root.getByRole('alert').waitFor();assert.match(await root.getByRole('alert').textContent(),/实定义域/);
  assert.deepEqual(errors,[]);console.log('PASS: collected radical derivatives 1–7, live graph, preserved source/history, compound derivatives, partial derivatives, real-domain error, portrait/landscape and no browser errors.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
