const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseCalculator}=require('./calculator-page.cjs');
const {setGraphVisible}=require('./graph-visibility.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  const select=async(label,value)=>{await page.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();};
  for(const theme of ['minimal','cyber','jelly']){
   await page.evaluate(theme=>localStorage.setItem('mathspace.display',JSON.stringify({theme,grid:true,axes:true,reducedMotion:true})),theme);await page.reload({waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();
   for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(viewport);
    for(const [name,label,panel] of [['微积分','选择运算','.calculus-inputs .module-input-panel'],['函数展开','展开类型','.expansion-workbench .analysis-entry'],['方程求解','方程类型','.equation-entry'],['傅里叶变换','变换方向','.calculator-entry-column .module-input-panel']]){
     await chooseCalculator(page,name);await setGraphVisible(page,false);
     const owner=page.locator(panel),control=page.getByRole('combobox',{name:label,exact:true});assert.equal(await owner.getByRole('combobox',{name:label,exact:true}).count(),1);
     assert.equal(await page.locator('.calculator-workbench .module-result h2').count(),0);
     const bounds=await owner.boundingBox(),choice=await control.boundingBox();assert(choice.width<bounds.width*.7,name+' selector width');assert(choice.y<bounds.y+65,name+' selector vertical position');assert(choice.x>bounds.x+bounds.width*.4,name+' selector right position');
     if(['微积分','函数展开','傅里叶变换'].includes(name)){const sourceBox=await owner.locator('.corner-math-field>input, .corner-expression>input').boundingBox();assert(choice.y+choice.height<=sourceBox.y,name+' selector overlaps expression input');}
     await control.click();const popup=page.getByRole('listbox',{name:label,exact:true});const popupBox=await popup.boundingBox();assert(popupBox.x>=0&&popupBox.x+popupBox.width<=viewport.width+1);await control.press('Escape');
     if(name==='微积分'){
      for(const op of ['不定积分','定积分','二重积分','三重积分']){
       await select('选择运算',op);const frame=page.locator('.calculus-inputs .corner-math-field'),variable=page.getByRole('textbox',{name:'积分变量',exact:true});assert.equal(await frame.getByRole('textbox',{name:'积分变量',exact:true}).count(),1);const f=await frame.boundingBox(),v=await variable.boundingBox();assert(v.x<f.x+f.width*.5);assert(v.y+v.height<=f.y+f.height&&v.y+v.height>f.y+f.height-16);assert.equal(await page.locator('.calculus-inputs .module-fields input[aria-label="积分变量"]').count(),0);
      }
      await select('选择运算','不定积分');await page.getByRole('textbox',{name:'积分变量',exact:true}).fill('t');await select('选择运算','定积分');await select('选择运算','不定积分');assert.equal(await page.getByRole('textbox',{name:'积分变量',exact:true}).inputValue(),'t');
     }
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
     if(viewport.width===390){await page.locator('.module-host:not([hidden])').evaluate(el=>el.scrollTop=0);await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`artifacts/input-corner-${theme}-${name==='微积分'?'calculus':name==='函数展开'?'expansion':name==='数列与级数'?'sequence':name==='方程求解'?'equations':'fourier'}.png`});}
    }
   }
  }
  assert.deepEqual(errors,[]);console.log('PASS: compact upper-right input selectors; no result titles; integral variable inside lower-left input corner without duplicate form row; popup fit and draft retention at 320/390/844/1280 in three themes.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1)});
