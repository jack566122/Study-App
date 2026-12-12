const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{const p=await b.newPage({viewport:{width:390,height:844}}),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto('http://localhost:5173/?preview=1');
 for(const [theme,label] of [['minimal','Modern Minimal'],['cyber','Neo Cyber'],['jelly','Slime Jelly']]){
  await p.getByRole('button',{name:'设置',exact:true}).click();await p.getByRole('radio',{name:new RegExp(label)}).click();await p.getByRole('button',{name:'关闭窗口',exact:true}).click();
  await p.getByRole('button',{name:'f 对象菜单',exact:true}).click();await p.getByRole('button',{name:'f 调整颜色',exact:true}).click();const slider=p.getByRole('slider',{name:'f 颜色色相',exact:true});await slider.fill('215');await slider.press('ArrowRight');assert.equal(await slider.inputValue(),'216');
  const color=await p.locator('[data-curve=f] path').first().getAttribute('stroke');assert(/^#[0-9a-f]{6}$/.test(color));
  for(const width of [320,390,844,1280]){await p.setViewportSize({width,height:width===844?390:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const r=await slider.boundingBox();assert(r.x>=0&&r.x+r.width<=width);await p.screenshot({path:`artifacts/functions-color-${theme}-${width}.png`});}
  await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'f 对象菜单',exact:true}).click();
 }
 await p.getByRole('button',{name:'添加本页函数',exact:true}).click();await p.getByRole('tab',{name:'函数键盘',exact:true}).click();const keyboard=p.getByRole('region',{name:'数学公式编辑器'});const bounds=await keyboard.boundingBox();assert(bounds.y>=0&&bounds.y+bounds.height<=844.5);await p.screenshot({path:'artifacts/functions-extended-keyboard.png'});await p.getByRole('button',{name:'关闭公式编辑器'}).click();
 await p.getByRole('button',{name:'主菜单：选择数学模块'}).click();await p.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();assert(await p.getByRole('combobox',{name:'选择计算器小模块'}).isVisible());
 assert.deepEqual(errors,[]);console.log('PASS: continuous hue and keyboard adjustment across three themes/4 sizes; extended keyboard fits phone; calculator sibling navigation.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1)});
