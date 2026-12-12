const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(9000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:5173/?preview=1',{waitUntil:'domcontentloaded'});await page.getByRole('main',{name:'慧学 首页'}).waitFor();await chooseModule(page,'数学变换');
  const result=page.getByRole('region',{name:'数学变换结果'}),input=page.getByRole('region',{name:'数学变换输入'}),answer=result.locator('output');
  const source=input.getByRole('textbox',{name:'时域函数 f(t)',exact:true});
  async function run(){await result.getByRole('button',{name:'执行变换',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.transform-result')?.getAttribute('aria-busy')==='false');assert.equal(await result.getByRole('alert').count(),0);}
  async function select(label,value){await page.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();}
  await source.fill('e^(it)');await run();assert.match(await answer.innerText(),/δ/);assert.doesNotMatch(await answer.innerText(),/dirac|pv\(/);
  await result.getByRole('switch',{name:'显示图像',exact:true}).click();
  const graph=page.getByRole('img',{name:'变换函数图像',exact:true});await graph.locator('[data-transform-impulse="1"]').waitFor();
  assert.equal(await graph.locator('[data-transform-impulse]').count(),1);assert.match(await graph.locator('[data-transform-impulse="1"]').textContent(),/π/);
  assert(await page.locator('.transform-spectrum-control .theme-select-trigger>span').evaluateAll(labels=>labels.every(label=>label.scrollWidth<=label.clientWidth+1)),'graph control text must remain fully visible');
  await page.screenshot({path:'artifacts/transform-distribution-tone.png'});
  await page.getByRole('combobox',{name:'频谱显示',exact:true}).click();assert.equal(await page.getByRole('option',{name:'幅值平方',exact:true}).count(),0);await page.keyboard.press('Escape');
  await select('图像内容','输入信号');await page.waitForFunction(()=>document.querySelector('[data-transform-trace="real"]')?.getAttribute('d')?.includes('L'));
  await source.fill('cos(2t)+δ(t)');await run();await graph.locator('[data-transform-impulse="2"]').waitFor();assert.equal(await graph.locator('[data-transform-impulse]').count(),2);
  await page.waitForFunction(()=>document.querySelector('[data-transform-trace="real"]')?.getAttribute('d')?.includes('L'));
  await source.fill('u(t)');await run();assert.match(await answer.innerText(),/PV/);await graph.locator('[data-transform-impulse="0"]').waitFor();
  await select('图像内容','输入信号');await page.waitForFunction(()=>document.querySelector('[data-transform-trace="real"]')?.getAttribute('d')?.includes('L'));
  const stepped=await graph.locator('[data-transform-trace="real"]').getAttribute('d');assert((stepped.match(/M/g)||[]).length>=2,'step is split at its jump');
  for(const [key,symbol] of [['单位冲激 δ','δ'],['一阶冲激导数','δ′'],['二阶冲激导数','δ″']]){
   await source.fill('');await source.click();await page.getByRole('tab',{name:'函数键盘',exact:true}).click();await page.getByRole('button',{name:key,exact:true}).click();
   await page.keyboard.press('t');await page.getByRole('button',{name:'完成输入',exact:true}).click();assert((await source.inputValue()).includes(symbol));await run();
  }
  await select('图像内容','输入信号');await graph.locator('[data-transform-impulse="0"][data-impulse-order="2"]').waitFor();
  await page.screenshot({path:'artifacts/transform-distribution-impulses.png'});
  await select('变换类型','拉普拉斯变换');await input.getByRole('textbox',{name:'输入函数',exact:true}).fill('δ(t-2)');await run();assert.match(await answer.innerText(),/s/);
  await select('变换类型','Z 变换');await input.getByRole('textbox',{name:'数列表达式',exact:true}).fill('δ[n-2]');await run();assert.match(await result.innerText(),/Kronecker/);
  await select('变换类型','傅里叶变换');await source.fill('exp(t)');await result.getByRole('button',{name:'执行变换',exact:true}).click();await result.getByRole('alert').waitFor();assert.match(await result.getByRole('alert').innerText(),/不收敛/);
  assert.deepEqual(errors,[]);console.log('PASS: generalized Fourier formulas/arrows/PV and input step; scoped delta/derivative keyboard; Laplace impulses, discrete Z and divergent-growth rejection.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
