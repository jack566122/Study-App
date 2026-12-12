const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseModule}=require('./module-navigation.cjs');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://localhost:5173/?preview=1',{waitUntil:'domcontentloaded'});
  const home=page.getByRole('main',{name:'慧学 首页'}),nav=home.getByRole('navigation',{name:'数学模块'});
  const cards=nav.getByRole('button'),button=name=>page.getByRole('button',{name,exact:true});
  const input=name=>page.getByRole('textbox',{name,exact:true}),region=name=>page.getByRole('region',{name,exact:true});
  const names=['函数与方程','几何与向量','数列与级数','微积分','科学计算','方程求解','复平面','函数展开','数学变换'];
  await home.waitFor();
  assert.deepEqual(await cards.allTextContents(),names);
  for(const [theme,name] of [['minimal','Modern Minimal'],['cyber','Neo Cyber'],['jelly','Slime Jelly']]){
   await home.getByRole('button',{name:'设置',exact:true}).click();
   await page.getByRole('dialog',{name:'设置'}).getByRole('radio',{name,exact:true}).click();
   await button('关闭窗口').click();
   assert.equal(await page.locator('.app').getAttribute('data-theme'),theme);
   for(const size of [{width:320,height:680},{width:390,height:620},{width:844,height:390},{width:1280,height:900}]){
    await page.setViewportSize(size);
    const rects=await cards.evaluateAll(nodes=>nodes.map(node=>{
     const {x,width,height}=node.getBoundingClientRect();
     return {x,width,height};
    }));
    assert.equal(new Set(rects.map(rect=>rect.x)).size,size.width<700?2:3);
    assert(rects.every(rect=>Math.abs(rect.width-rects[0].width)<1&&rect.height===rects[0].height));
    assert(rects.every(rect=>rect.x>=0&&rect.x+rect.width<=size.width));
    assert(await nav.locator('.module-home-card strong').evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().right<=node.parentElement.getBoundingClientRect().right)));
    assert(await home.evaluate(node=>node.scrollWidth<=node.clientWidth));
    await cards.last().scrollIntoViewIfNeeded();
    if(size.height<700)assert(await home.evaluate(node=>node.scrollTop>0));
    await home.evaluate(node=>{node.scrollTop=0;});
    if(process.env.MATHSPACE_HOME_SCREENSHOT&&(size.width===390||size.width===1280)){
     await page.evaluate(()=>document.fonts.ready);
     await page.screenshot({path:`artifacts/module-home-${theme}-${size.width}.png`});
    }
   }
  }
  await page.setViewportSize({width:390,height:844});
  for(const name of names){
   await chooseModule(page,name);
   if(name==='函数与方程')await button('添加本页函数').waitFor();
   else await region(`${name}工作区`).waitFor();
   assert.equal(await page.getByRole('combobox',{name:'选择计算器小模块'}).count(),0);
  }
  const select=async(name,value)=>{
   await page.getByRole('combobox',{name,exact:true}).click();
   await page.getByRole('option',{name:value,exact:true}).click();
  };
  await input('时域函数 f(t)').fill('cos(t)');
  await select('变换类型','拉普拉斯变换');
  await select('变换方向','逆变换');
  assert.equal(await input('输入变量').inputValue(),'s');
  await select('变换类型','Z 变换');
  assert.equal(await input('输出变量').inputValue(),'z');
  await select('变换类型','傅里叶变换');
  assert.equal(await input('时域函数 f(t)').inputValue(),'cos(t)');

  await chooseModule(page,'微积分');
  await input('原始函数').fill('x^3+a');
  await chooseModule(page,'科学计算');
  await input('公式槽 主表达式').fill('2+3');
  await button('计算').click();
  assert.equal(await page.getByRole('status',{name:'计算结果',exact:true}).innerText(),'= 5');
  await chooseModule(page,'微积分');
  assert.equal(await input('原始函数').inputValue(),'x^3+a');
  await input('原始函数').fill('');
  await input('原始函数').click();
  assert.equal(await page.locator('.calculus-keyboard input').count(),0);
  const calculusField=page.getByRole('group',{name:'原始函数',exact:true});
  const originalValue=page.locator('input[aria-label="原始函数"]');
  await button('平方根').filter({visible:true}).click();
  assert.equal(await originalValue.inputValue(),'sqrt()');
  await calculusField.locator('.formula-root').waitFor();
  await button('x').filter({visible:true}).click();
  assert.equal(await originalValue.inputValue(),'sqrt(x)');
  const plus=button('+').filter({visible:true});
  await plus.click();
  const tail=calculusField.locator('input').last();
  const plusStart=(await tail.boundingBox()).x;
  await button('2').filter({visible:true}).click();
  assert.equal(await originalValue.inputValue(),'sqrt(x)+2');
  assert(await tail.evaluate(el=>document.activeElement===el&&el.selectionStart===2&&el.selectionEnd===2));
  assert(Math.abs((await tail.boundingBox()).x-plusStart)<1,'typing after plus should preserve the existing gap');
  await button('删除字符').filter({visible:true}).click();
  assert.equal(await originalValue.inputValue(),'sqrt(x)+');
  await button('填写原始函数').click();
  await input('原始函数').fill('sqrt(x)+2');
  await input('原始函数').click();
  await calculusField.locator('.formula-root').waitFor();
  assert(await calculusField.locator('input').last().evaluate(el=>el.value==='+2'&&el.selectionStart===2&&document.activeElement===el));
  await button('填写原始函数').click();
  await input('原始函数').fill('x^4+b');
  await input('原始函数').click();
  await page.goBack();
  await home.waitFor();
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-module')==='calculus');
  await page.goForward();
  assert.equal(await originalValue.inputValue(),'x^4+b');
  await button('填写原始函数').click();
  assert.equal(await input('原始函数').inputValue(),'x^4+b');

  await chooseModule(page,'方程求解');
  await input('方程 1').fill('x^2');
  const equationInput=input('方程 1');
  const equationBox=await equationInput.boundingBox();
  await page.mouse.click(equationBox.x+equationBox.width-8,equationBox.y+equationBox.height/2);
  const equationField=page.getByRole('group',{name:'方程 1',exact:true});
  assert.equal(await equationField.locator('sup input').inputValue(),'2');
  assert(await equationField.locator('input').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=25));
  assert.equal(await page.locator('.equation-keyboard .structured-formula').count(),0);
  await button('+').filter({visible:true}).click();
  const equationTail=equationField.locator('input').last();
  const equationPlus=(await equationTail.boundingBox()).x;
  await button('2').filter({visible:true}).click();
  assert(await equationTail.evaluate(input=>input.selectionStart===2&&document.activeElement===input));
  assert(Math.abs((await equationTail.boundingBox()).x-equationPlus)<1);
  await equationField.locator('sup input').click();
  const editBox=await equationField.locator('.structured-formula').boundingBox();
  await page.mouse.click(editBox.x+editBox.width-8,editBox.y+editBox.height/2);
  assert(await equationTail.evaluate(el=>document.activeElement===el&&el.selectionStart===el.value.length));
  const equationTypeStyle=await equationField.locator('.structured-formula').evaluate(el=>{
   const {fontSize,color,fontFamily}=getComputedStyle(el);
   return {fontSize,color,fontFamily};
  });
  await button('完成方程输入').filter({visible:true}).click();
  const storedEquation=equationInput.locator('..').locator('.formula-field-notation .structured-formula');
  assert.deepEqual(await storedEquation.evaluate(el=>{
   const {fontSize,color,fontFamily}=getComputedStyle(el);
   return {fontSize,color,fontFamily};
  }),equationTypeStyle);
  assert.equal(await storedEquation.locator('sup').innerText(),'2');
  await equationInput.fill('');
  const emptyBox=await equationInput.boundingBox();
  await page.mouse.click(emptyBox.x+emptyBox.width-8,emptyBox.y+emptyBox.height/2);
  await equationField.getByRole('textbox',{name:'公式槽 主表达式'}).waitFor();
  await button('完成方程输入').filter({visible:true}).click();
  await input('方程 1').fill('x²−4=0');
  await button('求解').click();
  await region('方程求解结果').getByText('x = −2',{exact:false}).first().waitFor();
  await chooseModule(page,'微积分');
  await input('原始函数').fill('x^2');
  await select('选择运算','定积分');
  await input('下限').fill('0');await input('上限').fill('2');
  await button('计算定积分').click();
  await page.waitForFunction(()=>Math.abs(Number(document.querySelector('[aria-label="微积分计算结果"]')?.textContent)-8/3)<1e-6);

  await chooseModule(page,'数列与级数');
  await button('添加数列').click();
  await input('通项 aₙ').click();
  await input('公式槽 主表达式').fill('n+1');
  await chooseModule(page,'函数展开');
  await input('原函数').fill('cos(x)');
  await chooseModule(page,'数列与级数');
  assert.equal(await input('公式槽 主表达式').inputValue(),'n+1');
  await button('完成输入').click();
  assert.equal(await input('通项 aₙ').inputValue(),'n+1');

  await chooseModule(page,'函数与方程');
  await button('添加本页函数').click();
  const editor=page.locator('.structured-formula:visible');
  const key=name=>button(name).filter({visible:true});
  await key('x').click();await key('x 平方').click();
  await key('删除字符').click();await key('删除字符').click();
  assert.equal(await editor.locator('input').count(),1);
  assert.equal(await editor.locator('input').inputValue(),'x');
  await key('数的平方').click();
  const square=editor.locator('.formula-power');
  assert.equal(await square.locator('input').first().inputValue(),'x');
  assert.equal(await square.locator('sup input').inputValue(),'2');
  assert(await editor.locator('input').last().evaluate(el=>el===document.activeElement&&el.selectionStart===0));
  assert((await square.boundingBox()).width<30);
  await key('清空').click();
  await input('公式槽 主表达式').fill('x^4');
  await chooseModule(page,'科学计算');
  assert.equal(await input('公式槽 主表达式').inputValue(),'2+3');
  await chooseModule(page,'函数与方程');
  assert.equal(await input('公式槽 主表达式').inputValue(),'x^4');
  await button('关闭公式编辑器').click();
  await select('选择维度','3D');
  await chooseModule(page,'几何与向量');
  assert.equal(await page.getByRole('combobox',{name:'选择维度'}).innerText(),'2D');
  await button('添加几何对象').click();
  await region('选择几何对象').getByRole('button',{name:'圆形',exact:true}).click();
  await button('完成添加').click();
  await chooseModule(page,'函数与方程');
  assert.equal(await page.getByRole('combobox',{name:'选择维度'}).innerText(),'3D');
  await chooseModule(page,'几何与向量');
  await button('选择圆形 1').waitFor();
  await button('添加几何对象').click();
  await region('选择几何对象').getByRole('button',{name:'椭圆',exact:true}).click();
  await input('长半轴 a').click();
  await input('公式槽 主表达式').fill('7');
  await chooseModule(page,'复平面');
  await chooseModule(page,'几何与向量');
  assert.equal(await input('公式槽 主表达式').inputValue(),'7');
  await button('完成输入').click();
  assert.equal(await input('长半轴 a').inputValue(),'7');
  await button('取消添加').click();
  await button('返回首页').click();
  await home.waitFor();
  await home.getByRole('button',{name:'项目管理',exact:true}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),button('导出当前').click()]);
  assert(download.suggestedFilename().endsWith('.慧学.json'));
  await button('新建空间').click();
  await button('添加本页函数').waitFor();
  const legacyProject=JSON.parse(require('node:fs').readFileSync(await download.path(),'utf-8'));
  legacyProject.view='integral';legacyProject.objects=[];legacyProject.name='旧版积分项目';
  await button('项目管理').click();
  await page.getByRole('dialog',{name:'项目管理'}).locator('input[type=file]').setInputFiles({
   name:'legacy.mathspace.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacyProject)),
  });
  await button('← 返回微积分').click();
  assert.equal(await input('原始函数').inputValue(),'x^2');
  await page.reload({waitUntil:'domcontentloaded'});
  await home.waitFor();
  assert.equal(await page.locator('.app').getAttribute('data-theme'),'jelly');
  assert.deepEqual(errors,[]);
  console.log('PASS: nine direct modules, equal responsive cards in three themes, transform choices, drafts, browser history, focus, and project actions.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
