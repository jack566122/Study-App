const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(7000);
  await page.goto('http://localhost:5173/?preview=1');
  const key=name=>page.getByRole('button',{name,exact:true}).filter({visible:true});
  const field=name=>page.getByRole('textbox',{name,exact:typeof name==='string'});
  const editor=page.locator('.structured-formula:has(input):visible');
  const root=editor.locator('.formula-root');
  const input=root.locator('.radicand input');
  const checkOutline=async outline=>assert(await outline.evaluate(el=>{
   const style=getComputedStyle(el),sheet=el.getBoundingClientRect(),body=el.parentElement.querySelector('.radicand').getBoundingClientRect();
   return style.clipPath.startsWith('polygon(')&&sheet.x<body.x&&sheet.right>=body.right-1&&sheet.y<body.y;
  }));
  const editRoot=async(symbol,viaHardware=false)=>{
   await key('平方根').tap();
   await checkOutline(key('平方根').locator('.radical-sign'));
   const initialWidth=(await root.boundingBox()).width;
   for(const character of ['2','+',symbol]){
    if(viaHardware)await page.keyboard.press(character);
    else await key(character).tap();
   }
   assert.equal(await input.inputValue(),`2+${symbol}`);
   assert(await input.evaluate(node=>node===document.activeElement));
   assert((await root.boundingBox()).width>initialWidth);
   await checkOutline(root.locator('.radical-sign'));
   if(viaHardware)await page.keyboard.press('ArrowRight');
   else await key('光标右移').tap();
   await key('+').tap(); await key('1').tap();
   assert.equal(await input.inputValue(),`2+${symbol}`);
   assert.equal(await editor.locator('input:focus').inputValue(),'+1');
  };
  const openField=async(label)=>{
   const textbox=field(label).first();
   await textbox.fill('');await textbox.tap();
   return textbox;
  };
  const cases=[
   ['函数与方程',async()=>key('添加本页函数').tap()],
   ['几何与向量',async()=>{
    await key('添加几何对象').tap();
    await page.getByRole('region',{name:'选择几何对象',exact:true}).getByRole('button',{name:'函数 / 方程',exact:true}).tap();
    return openField('函数或方程');
   }],
   ['数列与级数',async()=>{await key('添加数列').tap();return openField('通项 aₙ');},'n'],
   ['微积分',()=>openField('原始函数')],
   ['科学计算',async()=>{},'3'],
   ['方程求解',()=>openField('方程 1')],
   ['复平面',async()=>{
    await key('添加元素').tap();
    return page.locator('input[aria-label="复数或区域 1"]');
   },'z'],
   ['函数展开',()=>openField('原函数')],
   ['数学变换',()=>openField('时域函数 f(t)')],
  ];
  for(const [name,open,symbol='x'] of cases){
   await chooseModule(page,name);
   const textbox=await open();
   if(name==='函数与方程'){
    await key('绝对值').tap();
    await editor.locator('.formula-absolute input').fill('x+1');
    assert.equal(await editor.locator('.absolute-bar').count(),2);
    await key('清空').tap();
   }
   await editRoot(symbol,name==='微积分'||name==='复平面');
   if(name==='函数与方程'){
    await editor.screenshot({path:'artifacts/editor-root-connected.png'});
    const sizes=await page.locator('.reference-keys:visible .key-slot').evaluateAll(keys=>keys.map(k=>{
     const {width,height}=k.getBoundingClientRect();return [width,height];
    }));
    assert(sizes.length>=4&&sizes.every(([w,h])=>Math.abs(w-h)<.1&&[8,12].some(size=>Math.abs(w-size)<.5)));
   }else if(name==='科学计算'){
    await key('计算').tap();
    await checkOutline(page.getByLabel('计算结果',{exact:true}).locator('.radical-sign'));
    await key('计算历史').tap();
    await page.getByRole('button',{name:/^编辑历史算式/}).first().tap();
    assert.equal(await input.inputValue(),'2+3');
   }else if(textbox){
    await key(name==='方程求解'?'完成方程输入':name==='微积分'?'填写原始函数':'完成输入').tap();
    assert.equal(await textbox.inputValue(),`sqrt(2+${symbol})+1`,name);
   }
   console.log(`PASS ${name} radical input and outline`);
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
