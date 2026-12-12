const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 for(const theme of ['minimal','cyber','jelly']){
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true})),theme);
  await page.goto('http://localhost:5173/?preview=1');await chooseModule(page,'几何与向量');
  const root=page.getByRole('region',{name:'几何与向量工作区',exact:true});
  const styles=await root.locator('.geometry-view-tools button').evaluateAll(buttons=>buttons.map(button=>{
   const s=getComputedStyle(button),face=getComputedStyle(button.querySelector('.glass-face'));
   return {w:s.width,h:s.height,radius:s.borderRadius,background:face.background,border:face.border,shadow:face.boxShadow,blur:face.backdropFilter};
  }));
  assert(styles.length>=6);for(const style of styles)assert.deepEqual(style,styles[0],'all right-side buttons share one material and geometry');
  assert.equal(styles[0].blur,'none','buttons reuse their toolbar backdrop');
  await root.getByRole('button',{name:'信息显示',exact:true}).click();await root.getByRole('button',{name:'添加信息',exact:true}).click();await root.getByRole('button',{name:'选择图形',exact:true}).click();await root.getByRole('button',{name:'在图像上选择',exact:true}).click();
  assert.equal(await root.locator('.geometry-information-hint>.glass-face').evaluate(face=>getComputedStyle(face).zIndex),'-1','the hint background must be behind text');
  await page.screenshot({path:`artifacts/geometry-glass-${theme}-hint.png`});
  await root.getByRole('button',{name:'取消信息选择',exact:true}).click();await root.getByRole('button',{name:'关闭信息界面',exact:true}).click();
  await root.getByRole('button',{name:'添加几何对象',exact:true}).click();await root.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'椭圆',exact:true}).click();
  const inspector=root.getByRole('region',{name:'画布图形编辑',exact:true});
  assert.equal(await inspector.locator(':scope > .glass-face').evaluate(face=>getComputedStyle(face).zIndex),'-1');
  await inspector.getByRole('button',{name:/显示对称轴/}).click();
  await page.screenshot({path:`artifacts/geometry-glass-${theme}-preview.png`});
  await inspector.getByRole('button',{name:'完成添加',exact:true}).click();
  await root.getByRole('button',{name:'信息显示',exact:true}).click();await root.getByRole('button',{name:'添加信息',exact:true}).click();await root.getByRole('button',{name:'选择图形',exact:true}).click();await root.getByRole('button',{name:'在图像上选择',exact:true}).click();await root.getByRole('button',{name:'选择椭圆 1',exact:true}).click();
  await root.getByRole('checkbox',{name:'面积',exact:true}).check();await root.getByRole('button',{name:'确认显示信息',exact:true}).click();await root.getByRole('button',{name:'关闭信息界面',exact:true}).click();
  assert.equal(await root.locator('.geometry-information-card>.glass-face').evaluate(face=>getComputedStyle(face).zIndex),'-1');
  await page.setViewportSize({width:844,height:390});
  const sizes=await root.locator('.geometry-view-tools button').evaluateAll(buttons=>buttons.map(button=>[button.offsetWidth,button.offsetHeight]));
  for(const size of sizes)assert.deepEqual(size,[29,29]);
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS minimal/cyber/jelly: uniform transparent controls, clear hint/preview/information foreground layers, working popups and compact landscape sizes.');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
