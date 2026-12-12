const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const p=await browser.newPage({viewport:{width:1280,height:844}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost:5173/?preview=1');
 async function add(source){
  await p.getByRole('button',{name:'添加本页函数',exact:true}).click();
  await p.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill(source);
  await p.getByRole('button',{name:'确认函数',exact:true}).click();
  await p.locator('.plot-editor-dock').waitFor({state:'hidden'});
  await p.locator('.main-workspace svg[data-plot-ready=true]').waitFor();
  const card=p.locator('.object-card').last();
  const name=(await card.getByRole('button',{name:/^选择函数 /}).getAttribute('aria-label')).replace('选择函数 ','');
  return {card,name};
 }
 for(const letter of ['a','b']){
  const {card,name}=await add(`${letter}sin（x）`);
  assert((await card.getByRole('button',{name:`选择函数 ${name}`,exact:true}).getAttribute('title')).endsWith(`${letter}·sin(x)`));
  await card.getByRole('button',{name:`${name} 对象菜单`,exact:true}).click();
  await card.getByRole('button',{name:`${name} 函数工具`,exact:true}).click();
  await card.getByRole('button',{name:`选择函数 ${name}`,exact:true}).click();
  const input=card.getByRole('spinbutton',{name:`${name} 参数 ${letter} 数值`,exact:true});
  await input.waitFor();
  const before=await p.locator('[data-curve]').last().locator('path').first().getAttribute('d');
  await input.fill('3');
  await p.waitForFunction(before=>document.querySelector('[data-curve]:last-of-type path')?.getAttribute('d')!==before,before);
  assert((await p.locator('[data-curve]').last().locator('path').first().getAttribute('d')).length>100);
 }
 const {card,name}=await add('arcsin(x)');
 await card.getByRole('button',{name:`${name} 对象菜单`,exact:true}).click();
 await card.getByRole('button',{name:`${name} 函数工具`,exact:true}).click();
 assert.equal(await card.getByRole('button',{name:`${name} 调参`,exact:true}).count(),0);
 await p.getByRole('button',{name:'添加本页函数',exact:true}).click();
 await p.getByRole('tab',{name:'函数键盘',exact:true}).click();
 await p.getByRole('button',{name:'arcsin',exact:true}).click();
 assert.equal(await p.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).inputValue(),'arcsin()');
 assert.equal(await p.getByRole('button',{name:'asin',exact:true}).count(),0);
 for(const width of [320,390]){
  await p.setViewportSize({width,height:844});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert(await p.getByRole('button',{name:'arcsin',exact:true}).isVisible());
 }
 await p.screenshot({path:'artifacts/parameter-function-keyboard-390.png'});
 assert.deepEqual(errors,[]);
 console.log('PASS: asin/bsin save, parameter controls redraw real curves; arcsin has no parameter; inverse keyboard inserts explicit names; 320/390 mobile layout; no page errors.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
