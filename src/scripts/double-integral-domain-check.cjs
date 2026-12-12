const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseCalculator}=require('./calculator-page.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  const enter=async()=>{await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');};await enter();
  const root=page.getByRole('region',{name:'微积分工作区'}),text=name=>root.getByRole('textbox',{name,exact:true});
  const select=async(label,name)=>{await root.getByRole('combobox',{name:label,exact:true}).click();await root.getByRole('option',{name,exact:true}).click();};
  await select('选择运算','二重积分');await text('原始函数').fill('x+y');assert.equal(await root.locator('.iterated-integrals .integral-glyph').count(),2);
  const fields={'外层下限':'-1','外层上限':'1','内层下限':'0','内层上限':'sqrt(1-y^2)'};
  for(const [name,value] of Object.entries(fields))await text(name).fill(value);
  assert.equal(await root.getByRole('status',{name:'积分微分项'}).innerText(),'dx dy');assert((await text('外层上限').getAttribute('title')).includes('y'));assert((await text('内层上限').getAttribute('title')).includes('x'));
  await text('内层下限').fill('');await root.getByRole('button',{name:'预览二重积分'}).click();assert(await root.getByRole('alert').isVisible());await text('内层下限').fill('0');
  await select('积分域输入方式','积分域表达式');assert.equal(await root.locator('.iterated-integrals').count(),0);assert.equal(await root.locator('.integral-glyph').innerText(),'∬');await root.getByRole('button',{name:'编辑积分区域',exact:true}).click();await text('积分区域').fill('x^2+y^2 <= 1, x >= 0');await root.locator('.integral-region-editor').getByRole('button',{name:'完成',exact:true}).click();await root.getByRole('button',{name:'预览二重积分'}).click();assert((await root.getByRole('region',{name:'二重积分结果'}).innerText()).includes('未执行数学计算'));
  await select('积分域输入方式','分别填上下限');for(const [name,value] of Object.entries(fields))assert.equal(await text(name).inputValue(),value);
  await select('选择运算','定积分');await select('选择运算','二重积分');for(const [name,value] of Object.entries(fields))assert.equal(await text(name).inputValue(),value);assert.equal(await text('原始函数').inputValue(),'x+y');
  await select('积分域输入方式','积分域表达式');await root.getByRole('button',{name:'编辑积分区域',exact:true}).click();assert.equal(await text('积分区域').inputValue(),'x^2+y^2 <= 1, x >= 0');await text('积分区域').press('Escape');
  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});await enter();await select('选择运算','二重积分');
   for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(viewport);
    for(const mode of ['分别填上下限','积分域表达式']){
     await select('积分域输入方式',mode);await page.evaluate(()=>document.fonts.ready);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));const source=await text('原始函数').boundingBox();assert(source.width>=40);const footer=await root.locator('.corner-math-footer').boundingBox(),frame=await root.locator('.corner-math-field').boundingBox();assert(footer.x+footer.width<=frame.x+frame.width);
     if(mode==='分别填上下限'){const outer=await root.getByRole('group',{name:'外层积分记号'}).boundingBox(),inner=await root.getByRole('group',{name:'内层积分记号'}).boundingBox();assert(outer.x+outer.width<=inner.x+1);assert(inner.x+inner.width<=source.x+1);}
     else{await root.getByRole('button',{name:'编辑积分区域',exact:true}).click();const box=await root.locator('.integral-region-editor').boundingBox();assert(box.x>=0&&box.x+box.width<=viewport.width);await text('积分区域').press('Escape');}
     if(viewport.width===390){await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);await page.screenshot({path:`artifacts/double-integral-${theme}-${mode==='分别填上下限'?'bounds':'domain'}.png`});}
    }
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: two separate bounded integral signs with four editable limits; expression-domain alternative; active-mode validation; correct variable-order hints/differentials; independent drafts/source; responsive and themed views.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
