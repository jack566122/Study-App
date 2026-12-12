const {chromium}=require('playwright');
const {chooseCalculator}=require('./calculator-page.cjs');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const enter=async()=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');};
 const choose=async name=>{await page.getByRole('combobox',{name:'选择运算',exact:true}).click();await page.getByRole('option',{name,exact:true}).click();};
 const compute=async name=>{await page.getByRole('button',{name,exact:true}).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');};
 const root=page.getByRole('region',{name:'微积分工作区',exact:true}),card=root.locator('.calculus-results'),original=root.getByRole('textbox',{name:'原始函数',exact:true});
 for(const [theme,width,height] of [['minimal',390,844],['minimal',844,390],['cyber',390,844],['jelly',390,844]]){
  await page.goto('http://localhost:5173/?preview=1');await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload();await page.setViewportSize({width,height});await enter();
  await compute('计算不定积分');assert.equal(await root.getByRole('alert').count(),0);
  assert(!/已计算|各连通实定义域|C 为任意常数|估计绝对误差/.test(await card.innerText()));assert.equal(await card.locator('.calculus-feedback').count(),0);
  assert.match(await root.getByLabel('微积分计算结果',{exact:true}).innerText(),/cos.*C/);
  const source=card.locator('.calculus-result-source>.math'),answer=root.getByLabel('微积分计算结果',{exact:true}),toggle=root.getByRole('switch',{name:'显示图像',exact:true});
  assert(await source.evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=24);assert(await answer.evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=30);assert(await original.evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=28);
  const s=await source.boundingBox(),t=await toggle.boundingBox(),a=await answer.boundingBox();assert(s.x+s.width<=t.x+1||s.y>=t.y+t.height,'source must not overlap graph switch');assert(a.y>=t.y+t.height,'result must sit below floating graph switch');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert(await card.evaluate(e=>e.scrollHeight<=e.clientHeight+1),'a short source and result should fit without internal clipping');await card.evaluate(e=>{for(let p=e;p;p=p.parentElement)p.scrollTop=0;});await page.screenshot({path:`artifacts/calculus-result-ui-${theme}-${width}.png`});
 }
 await choose('求导');await original.fill('x^3');await compute('求一阶导数');assert(await card.locator('.derivative-previews output').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=30);
 await original.fill('x^8+2*x^7+3*x^6+4*x^5+5*x^4+6*x^3+7*x^2+8*x+9');await compute('求一阶导数');assert.equal(await root.getByRole('alert').count(),0);assert(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);console.log('PASS clean result text, larger source/input/result/derivative type, nonoverlapping graph switch, portrait/landscape, three themes, long formulas, no browser errors');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
