const fillDifferential=async(root,values)=>{const units=await root.locator('.differential-unit').allTextContents();for(let i=0;i<units.length;i++)await root.getByRole('textbox',{name:`${units[i]} 系数 ${['P','Q','R'][i]}`,exact:true}).fill(values[i]);};
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
const {setGraphVisible}=require('./graph-visibility.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'}),checks=[];
 try{
  const context=await browser.newContext({viewport:{width:1100,height:800}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const enter=()=>chooseModule(page,'微积分');
  await page.goto('http://localhost:5173/?preview=1');await enter();
  const root=page.getByRole('region',{name:'微积分工作区',exact:true}),original=root.getByRole('textbox',{name:'原始函数',exact:true});
  const button=name=>root.getByRole('button',{name,exact:true}),field=name=>root.getByRole('textbox',{name,exact:true});
  const select=async(label,value)=>{await root.getByRole('combobox',{name:label,exact:true}).click();await root.getByRole('option',{name:value,exact:true}).click();};
  const choose=operation=>select('选择运算',operation);
  const compute=async name=>{await button(name).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');assert.equal(await root.getByRole('alert').count(),0,await root.getByRole('alert').allTextContents());};
  const numeric=async expected=>{assert.equal(await root.locator('.calculus-results').getAttribute('aria-busy'),'false');const actual=Number(await root.getByLabel('微积分计算结果',{exact:true}).innerText());assert(Math.abs(actual-expected)<1e-6*(1+Math.abs(expected)),`${actual} vs ${expected}`);};
  const region=async(label,value)=>{await field(label).fill(value);};

  await compute('计算不定积分');assert.match(await root.getByLabel('微积分计算结果',{exact:true}).innerText(),/cos\(x\).*C/);assert.equal(await original.inputValue(),'sin(x)');checks.push('real antiderivative');
  await choose('求导');await original.fill('x^3');
  for(const [index,name] of ['一阶','二阶','三阶'].entries()){await compute(`求${name}导数`);assert.equal(await root.locator('.derivative-previews li').count(),index+1);}
  assert.equal(await root.locator('.derivative-previews output').last().innerText(),'6');assert.equal(await original.inputValue(),'x^3');
  await choose('不定积分');assert.match(await root.locator('.calculus-stale').innerText(),/已修改/);await choose('求导');assert.equal(await root.locator('.derivative-previews li').count(),3);checks.push('higher derivative history, preserved input and independent results');

  await choose('定积分');await original.fill('x^2');await field('下限').fill('0');await field('上限').fill('1');await compute('计算定积分');await numeric(1/3);
  await setGraphVisible(root,true);await root.locator('[data-curve="source"] .graph-curve').waitFor();assert((await root.locator('[data-curve="source"] .graph-curve').getAttribute('d')).length>10);
  assert.equal(await root.locator('.boundary').count(),2);assert.equal(await root.locator('.calculator-diagram').count(),0);
  await root.getByText('区间调节',{exact:true}).click();const upper=root.getByRole('slider',{name:'上限滑动条',exact:true});await upper.focus();await upper.press('ArrowRight');
  const expectedIntegral=Number(await upper.inputValue())**3/3;
  await page.waitForFunction(expected=>Math.abs(Number(document.querySelector('[aria-label="微积分计算结果"]')?.textContent)-expected)<1e-6,expectedIntegral);
  await numeric(expectedIntegral);assert((await root.locator('[data-curve="source"] .graph-curve').getAttribute('d')).length>10);checks.push('finite quadrature, real shading and automatic bound slider result');
  await page.screenshot({path:'artifacts/calculus-functional-area-1100.png'});
  await original.fill('1/(1+x^2)');await field('下限').fill('-Infinity');await field('上限').fill('Infinity');await compute('计算定积分');await numeric(Math.PI);assert.equal(await root.getByRole('spinbutton').count(),0);
  await original.fill('1/x');await field('下限').fill('-1');await field('上限').fill('1');await button('计算定积分').click();await root.getByRole('alert').waitFor();assert.match(await root.getByRole('alert').innerText(),/奇点|收敛|定义/);checks.push('improper integral and rejection of principal-value cancellation');

  await choose('极限');await original.fill('sin(x)/x');await compute('计算极限');await numeric(1);
  await original.fill('abs(x)/x');await button('计算极限').click();await root.getByRole('alert').waitFor();assert.match(await root.getByRole('alert').innerText(),/左右/);await select('趋近方向','右侧');await compute('计算极限');await numeric(1);checks.push('two-sided/one-sided limits');
  await choose('零点');await original.fill('x^2-1');await field('搜索区间起点').fill('-2');await field('搜索区间终点').fill('2');await compute('查找零点');assert.match(await root.getByLabel('微积分计算结果',{exact:true}).innerText(),/-1.*1/);
  await choose('驻点');await original.fill('x^3');await compute('查找驻点');assert.match(await root.getByLabel('微积分计算结果',{exact:true}).innerText(),/\(0, 0\)/);checks.push('zeros and stationary inflection');
  await choose('偏导');await original.fill('x^2*y');await field('求导变量').fill('y');await compute('计算偏导');assert.match(await root.getByLabel('微积分计算结果',{exact:true}).innerText(),/x/);assert.equal(await root.locator('[data-calculus-graph-dimension="3"]').count(),1);await setGraphVisible(root,false);checks.push('partial derivatives and actual 3D graph');

  await choose('二重积分');await original.fill('x+y');await field('内层上限').fill('y');await compute('计算二重积分');await numeric(.5);
  await select('积分域输入方式','积分域表达式');await original.fill('1');await compute('计算二重积分');await numeric(Math.PI);checks.push('iterated bounds and disk domain integral');
  await choose('三重积分');await compute('计算三重积分');await numeric(4*Math.PI/3);await setGraphVisible(root,true);await root.locator('.surface-canvas canvas').waitFor();await page.screenshot({path:'artifacts/calculus-functional-domain3.png'});await setGraphVisible(root,false);checks.push('triple ball integral and genuine boundary geometry');
  await choose('第一类曲线积分');await select('积分对象输入方式','参数输入');await compute('计算第一类曲线积分');await numeric(2*Math.PI);
  await choose('第二类曲线积分');await select('积分对象输入方式','参数输入');await fillDifferential(root,['-y','x','0']);await compute('计算第二类曲线积分');await numeric(2*Math.PI);await select('曲线方向','反向');await compute('计算第二类曲线积分');await numeric(-2*Math.PI);checks.push('arc length and oriented circulation');
  await choose('第一类曲面积分');await select('积分对象输入方式','参数输入');await original.fill('1');await region('积分曲面 r(u,v)','(u,v,0)');await compute('计算第一类曲面积分');await numeric(1);
  await choose('第二类曲面积分');await select('积分对象输入方式','参数输入');await fillDifferential(root,['0','0','1']);await region('积分曲面 r(u,v)','(u,v,0)');await compute('计算第二类曲面积分');await numeric(1);await select('法向方向','向下');await compute('计算第二类曲面积分');await numeric(-1);checks.push('surface Jacobian and oriented flux');

  await choose('求导');await original.fill('a*sin(x)');await root.getByRole('spinbutton',{name:'参数 a',exact:true}).fill('3');await compute('求一阶导数');assert.match(await root.locator('.derivative-previews output').innerText(),/a.*cos|cos.*a/);assert.equal(await original.inputValue(),'a*sin(x)');checks.push('explicit parameter controls and original input retained');
  // Slow only the next Worker startup, then change source while it is pending.
  let delayed=false;await context.route('**/assets/math.worker*.js',async route=>{if(!delayed){delayed=true;await new Promise(resolve=>setTimeout(resolve,600));}await route.continue().catch(()=>{});});
  await original.fill('x^4');await button('求一阶导数').click();await button('取消计算').waitFor();await original.fill('x^5');await page.waitForTimeout(900);assert.equal(await button('取消计算').count(),0);assert.equal(await original.inputValue(),'x^5');assert.equal(await root.locator('.derivative-previews li').count(),1);await context.unroute('**/assets/math.worker*.js');checks.push('source change cancels Worker and stale response cannot replace results');

  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload();await enter();
   for(const viewport of [{width:390,height:844},{width:844,height:390}]){
    await page.setViewportSize(viewport);await choose('定积分');await original.fill('x^2');await compute('计算定积分');await setGraphVisible(root,true);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${theme} horizontal overflow`);
    assert(await root.getByRole('switch',{name:'显示图像'}).isVisible());await page.screenshot({path:`artifacts/calculus-functional-${theme}-${viewport.width}.png`});
   }
  }
  assert.deepEqual(errors,[]);checks.push('portrait/landscape, three themes, no browser errors');
  fs.writeFileSync('artifacts/calculus-functional-report.json',JSON.stringify({checks,errors},null,2));console.log('PASS',checks.length,'calculus workflow checks:',checks.join('; '));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});



