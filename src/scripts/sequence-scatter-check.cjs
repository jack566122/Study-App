const {chromium}=require('playwright');
const {chooseCalculator}=require('./calculator-page.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const open=async()=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'数列与级数');};
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});await open();
  const root=page.getByRole('region',{name:'数列与级数工作区',exact:true}),scene=root.getByRole('region',{name:'数列散点图像',exact:true}),canvas=root.locator('svg[aria-label="数列散点画布"]');
  const button=name=>root.getByRole('button',{name,exact:true}),text=name=>root.getByRole('textbox',{name,exact:true});
  const select=async value=>{await root.getByRole('combobox',{name:'数列输入方式'}).click();await root.getByRole('option',{name:value,exact:true}).click();};
  const tool=async name=>{await button('更多数列工具').click();await root.getByRole('region',{name:'选择数列工具',exact:true}).getByRole('button',{name,exact:true}).click();};
  const close=async()=>button('关闭数列工具').click();
  await canvas.waitFor();assert.equal(await root.locator('table').count(),0);assert.equal(await root.getByRole('switch',{name:'显示图像'}).count(),0);
  for(const label of ['项数 N','下标变量','起始下标','显示起始下标','显示结束下标'])assert.equal(await text(label).count(),0);
  assert((await scene.innerText()).includes('[0, +∞)'));assert((await scene.innerText()).includes('未根据输入计算'));
  const point=button('示例点 n=3，aₙ=-4');await point.click();assert.equal(await root.locator('.scatter-value-label').evaluate(el=>getComputedStyle(el).position),'absolute');assert((await root.locator('.scatter-value-label').innerText()).includes('n = 3 · aₙ = -4'));
  await button('示例点 n=4，aₙ=5').focus();await page.keyboard.press('Enter');assert((await root.locator('.scatter-value-label').innerText()).includes('aₙ = 5'));
  const before=await canvas.getAttribute('data-world-view'),box=await canvas.boundingBox();await page.mouse.move(box.x+box.width*.4,box.y+box.height*.55);await page.mouse.down();await page.mouse.move(box.x+box.width*.4+80,box.y+box.height*.55+35,{steps:10});await page.mouse.up();assert.notEqual(await canvas.getAttribute('data-world-view'),before);
  await canvas.focus();const beforeKey=await canvas.getAttribute('data-world-view');await page.keyboard.press('ArrowLeft');assert.notEqual(await canvas.getAttribute('data-world-view'),beforeKey);
  await button('放大').click();await button('恢复数列视图').click();assert.equal(await canvas.getAttribute('data-world-view'),before);
  assert.equal(await root.getByRole('region',{name:/数列工具：/}).count(),0);await button('求和函数').click();const sum=root.getByRole('region',{name:'数列工具：求和函数',exact:true});assert((await sum.innerText()).includes('S(n)'));await text('求和终点').fill('12');await page.keyboard.press('Escape');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='求和函数');assert.equal(await button('求和函数').evaluate(el=>el===document.activeElement),true);await button('求和函数').click();assert.equal(await text('求和终点').inputValue(),'12');await close();
  await text('通项 aₙ').fill('q/(n+a)');await tool('参数调整');await root.locator('.analysis-parameters summary').click();await text('参数 a').fill('2.5');assert.equal(await root.getByRole('slider',{name:'参数 a滑动条',exact:true}).inputValue(),'2.5');await close();
  await text('通项 aₙ').fill('');assert.equal(await root.locator('[data-scatter-point]').count(),0);assert((await scene.innerText()).includes('请输入通项公式'));await text('通项 aₙ').fill('q/(n+a)');
  await select('递推公式');await text('初始项 / 初始条件').fill('');assert.equal(await root.locator('[data-scatter-point]').count(),0);await text('初始项 / 初始条件').fill('a(0)=1');
  await select('通项公式');assert.equal(await text('通项 aₙ').inputValue(),'q/(n+a)');
  await select('自定义输入');await button('数列点 n=3，aₙ=8').waitFor();assert.equal(await root.locator('[data-scatter-point]').count(),4);await button('数列点 n=2，aₙ=4').click();assert((await root.locator('.scatter-value-label').innerText()).includes('输入值'));
  await text('数列项 a(2)').fill('6');await button('数列点 n=2，aₙ=6').click();assert((await root.locator('.scatter-value-label').innerText()).includes('aₙ = 6'));
  await button('添加数列项').click();await text('数列项 a(4)').fill('16');await button('恢复数列视图').click();assert.equal(await root.locator('[data-scatter-point]').count(),5);await button('删除数列项 a(4)').click();assert.equal(await root.locator('[data-scatter-point]').count(),4);
  await text('数列项 a(1)').fill('3/2');assert.equal(await root.locator('[data-scatter-point]').count(),3);assert((await scene.innerText()).includes('非数值项暂未绘制'));await text('数列项 a(1)').fill('2');
  await button('收敛性').click();assert((await root.getByRole('region',{name:'数列工具：收敛性'}).innerText()).includes('需确认无限延拓'));await close();
  await tool('候选规律');await button('等比候选示例').click();await button('确认采用此规律').click();assert.equal(await root.getByRole('alert').count(),1);await root.getByRole('checkbox',{name:'确认这是延拓假设而非已证明规律'}).check();await button('确认采用此规律').click();await close();await button('收敛性').click();assert(!(await root.getByRole('region',{name:'数列工具：收敛性'}).innerText()).includes('需确认无限延拓'));await close();await text('数列项 a(0)').fill('2');await button('收敛性').click();assert((await root.getByRole('region',{name:'数列工具：收敛性'}).innerText()).includes('需确认无限延拓'));await close();
  await text('数列项 a(0)').click();await page.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).fill('3');await button('完成输入').click();assert.equal(await text('数列项 a(0)').inputValue(),'3');
  await select('通项公式');
  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});await open();
   for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(viewport);await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'document overflow');assert(await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'module overflow');
    const c=await canvas.boundingBox(),entry=await root.getByRole('region',{name:'数列输入',exact:true}).boundingBox();assert(c.height>200,'graph too small');if(viewport.width<=650)assert(entry.y>=c.y+c.height-1,'portrait input below graph');else assert(entry.x<c.x,'landscape input left');
    await page.screenshot({path:`artifacts/sequence-scatter-${theme}-${viewport.width}.png`});
    await button('求和函数').click();const panel=await root.getByRole('region',{name:'数列工具：求和函数'}).boundingBox();assert(panel.x>=0&&panel.x+panel.width<=viewport.width+1);await close();
   }
  }
  await page.setViewportSize({width:390,height:844});await button('恢复数列视图').click();await button('示例点 n=6，aₙ=7').click();const tooltip=await root.locator('.scatter-value-label').boundingBox(),plotBox=await canvas.boundingBox();assert(tooltip.y>=plotBox.y&&tooltip.y+tooltip.height<=plotBox.y+plotBox.height,'point value visible within plot');await page.screenshot({path:'artifacts/sequence-scatter-selected.png'});
  // Embedded previews can report a transient tiny viewport before settling.
  await page.reload({waitUntil:'domcontentloaded'});await open();await page.setViewportSize({width:390,height:180});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>Number(document.querySelector('svg[aria-label="数列散点画布"]').getAttribute('data-world-view').split(',')[2])>5);
  // Native touch pan/pinch exercise the same camera path as the function view.
  await page.setViewportSize({width:390,height:844});const c=await canvas.boundingBox(),cdp=await page.context().newCDPSession(page),cx=c.x+c.width*.45,cy=c.y+c.height*.5;
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});let initial=await canvas.getAttribute('data-world-view');await touch('touchStart',[{x:cx,y:cy,id:1}]);await touch('touchMove',[{x:cx+55,y:cy+30,id:1}]);await touch('touchEnd',[]);assert.notEqual(await canvas.getAttribute('data-world-view'),initial);
  initial=await canvas.getAttribute('data-world-view');await touch('touchStart',[{x:cx-25,y:cy,id:1},{x:cx+25,y:cy,id:2}]);await touch('touchMove',[{x:cx-55,y:cy,id:1},{x:cx+55,y:cy,id:2}]);await touch('touchEnd',[]);assert.notEqual(await canvas.getAttribute('data-world-view').then(v=>v.split(',')[2]),initial.split(',')[2]);
  assert.deepEqual(errors,[]);console.log('PASS: automatic scatter; point values by pointer/keyboard; pan, touch pan/pinch, zoom/reset; zero-based domain; no N/index/table; on-demand tools; source drafts/keyboard; finite-data safeguard; responsive layouts and three themes.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
