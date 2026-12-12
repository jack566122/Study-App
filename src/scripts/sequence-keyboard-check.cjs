const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');

async function main(){
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(7000);
  await page.goto(process.env.MATHSPACE_URL||'http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded',timeout:20000});
  await chooseModule(page,'数列与级数');
  await page.getByRole('button',{name:'添加数列',exact:true}).click();
  const source=page.getByRole('textbox',{name:'通项 aₙ',exact:true});
  assert.equal(await source.inputValue(),'');
  assert(await source.evaluate(input=>{
   const style=getComputedStyle(input);
   return style.borderTopStyle==='solid'&&parseFloat(style.borderTopWidth)>0;
  }),'the sequence formula has a visible input border');
  const panel=page.getByRole('region',{name:'数列工作区',exact:true});
  const closedTop=(await panel.boundingBox()).y;
  await page.evaluate(()=>{
   const original=HTMLElement.prototype.showPopover;
   HTMLElement.prototype.showPopover=function(...args){
    const result=original.apply(this,args);
    if(this.getAttribute('aria-label')==='数列输入方式'){
     const rect=this.getBoundingClientRect();
     window.sequencePickerFirstPosition={x:rect.x,y:rect.y};
    }
    return result;
   };
  });
  const modePicker=page.getByRole('combobox',{name:'数列输入方式',exact:true});
  const modeOptions=page.getByRole('listbox',{name:'数列输入方式',exact:true});
  await modePicker.click();
  await modeOptions.waitFor();
  const firstPosition=await page.evaluate(()=>window.sequencePickerFirstPosition);
  const settledPosition=await modeOptions.boundingBox();
  assert(Math.abs(firstPosition.x-settledPosition.x)<1&&Math.abs(firstPosition.y-settledPosition.y)<1,
   `the input-mode popup opens at its final position (${JSON.stringify(firstPosition)} → ${JSON.stringify(settledPosition)})`);
  assert.equal((await panel.boundingBox()).y,closedTop);
  await modePicker.press('Escape');
  await source.click();
  const editor=page.getByRole('group',{name:'通项 aₙ',exact:true});
  const keyboard=page.getByRole('region',{name:'数列输入键盘',exact:true});
  const key=name=>keyboard.locator('.reference-keys').getByRole('button',{name,exact:true});
  await keyboard.waitFor();
  assert.equal(await editor.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).inputValue(),'');
  for(const viewport of [{width:390,height:844},{width:844,height:390}]){
   await page.setViewportSize(viewport);
   await page.waitForFunction(()=>{
    const field=document.querySelector('.sequence-entry .inline-formula-field').getBoundingClientRect();
    const scroll=document.querySelector('.sequence-collection-scroll').getBoundingClientRect();
    const dock=document.querySelector('.sequence-collection .analysis-keyboard').getBoundingClientRect();
    return field.top>=scroll.top-1&&field.bottom<=Math.min(scroll.bottom,dock.top)+1;
   });
   if(viewport.width===390){
    const field=await editor.boundingBox();
    const dock=await keyboard.boundingBox();
    assert((await panel.boundingBox()).y>viewport.height/3,'opening the keyboard preserves the upper plot area');
    assert(dock.y-field.y-field.height<55,'the input stays close to the keyboard');
   }
   for(const group of [['7','8','9'],['4','5','6'],['1','2','3']]){
    const boxes=await Promise.all(group.map(digit=>key(digit).boundingBox()));
    assert(boxes.every(box=>box&&Math.abs(box.y-boxes[0].y)<1),'digits share a row');
   }
  }
  for(const label of ['数列函数键盘','数列字母键盘','数列符号键盘','数列模板键盘','数列数字键盘']){
   await keyboard.getByRole('tab',{name:label,exact:true}).click();
   if(label==='数列字母键盘')await key('切换字母大小写').click();
   for(const letter of ['y','z','Y','Z'])assert.equal(await key(letter).count(),0);
   if(label==='数列模板键盘')await key('a(n+1)').waitFor();
  }
  await key('n').click();
  await key('∑').click();
  await key('1').click();
  await key('÷').click();
  await key('n').click();
  await key('完成输入').click();
  assert.equal(await source.inputValue(),'sum(1,n,1/n)');
  await page.setViewportSize({width:390,height:844});
  assert.equal((await panel.boundingBox()).y,closedTop,'closing the keyboard restores the panel height');
  await page.getByRole('button',{name:'完成添加',exact:true}).click();
  await page.getByRole('button',{name:'数列点 n=2，aₙ=1.5',exact:true}).waitFor();
  await page.getByRole('button',{name:'aₙ 对象菜单',exact:true}).click();
  await page.getByRole('button',{name:'编辑数列 aₙ',exact:true}).click();
  assert.equal(await source.inputValue(),'sum(1,n,1/n)');
  await source.click();
  assert.equal(await editor.locator('.formula-integral').count(),1);
  assert.equal(await keyboard.locator('input').count(),0);
  console.log('PASS: sequence keyboard excludes y/z, keeps numeric groups, and inserts an editable finite sum.');
 }finally{await browser.close();}
}

main().catch(error=>{console.error(error);process.exit(1);});
