const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {chooseModule}=require('./module-navigation.cjs');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5173/?preview=1');await chooseModule(page,'微积分');
 const root=page.getByRole('region',{name:'微积分工作区',exact:true});
 const select=async(label,value)=>{await root.getByRole('combobox',{name:label,exact:true}).click();await page.getByRole('option',{name:value,exact:true}).click();};
 for(const type of ['第一类曲线积分','第二类曲线积分','第一类曲面积分','第二类曲面积分']){
  await select('选择运算',type);await root.getByRole('button',{name:'添加积分对象输入项',exact:true}).click();
  assert.equal(await root.getByRole('menu').count(),0);
  const row=root.getByRole('textbox',{name:'积分区域 2',exact:true}),id=await row.getAttribute('id');
  await row.fill(type.includes('曲线')?'x>=0':'z>=0');
  const condition=root.getByRole('textbox',{name:'约束条件 1',exact:true});assert.equal(await condition.getAttribute('id'),id);
  if(type.startsWith('第一类')){
   await root.getByRole('textbox',{name:'原始函数',exact:true}).fill('1');
   await root.getByRole('button',{name:`计算${type}`,exact:true}).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');
   assert.equal(await root.getByRole('alert').count(),0,await root.getByRole('alert').allTextContents());
   const expected=type.includes('曲线')?2*Math.PI:18*Math.PI;
   assert(Math.abs(Number(await root.getByLabel('微积分计算结果',{exact:true}).innerText())-expected)<1e-5);
  }
  await condition.fill('z=0');assert.equal(await root.getByRole('textbox',{name:'积分区域 2',exact:true}).getAttribute('id'),id);
 }
 await chooseModule(page,'几何与向量');await page.getByRole('button',{name:'添加几何对象',exact:true}).click();
 await page.getByRole('region',{name:'选择几何对象'}).getByRole('button',{name:'动点',exact:true}).click();
 const motion=page.getByRole('region',{name:'动点轨迹输入',exact:true});await motion.getByRole('button',{name:'添加轨迹输入项',exact:true}).click();
 assert.equal(await motion.getByRole('menu').count(),0);await motion.getByRole('textbox',{name:'轨迹方程 2',exact:true}).fill('0<=x<=2');
 await motion.getByRole('textbox',{name:'轨迹约束 1',exact:true}).waitFor();
 const upright=await page.evaluate(async()=>{
  await document.fonts.load('italic 40px "MathSpace Upright Tokens"','()[]123');await document.fonts.load('40px "STIX Two Math"','()[]123');
  const pixels=font=>{const canvas=document.createElement('canvas');canvas.width=260;canvas.height=70;const ctx=canvas.getContext('2d');ctx.font=font;ctx.fillText('()[]123',10,50);return Array.from(ctx.getImageData(0,0,260,70).data);};
  const a=pixels('italic 40px "MathSpace Upright Tokens"'),b=pixels('40px "STIX Two Math"');return a.every((v,i)=>v===b[i]);
 });assert(upright,'parentheses and digits must use genuinely upright glyphs');
 assert.deepEqual(errors,[]);console.log('PASS four integral input modes, direct additions, stable row reclassification, half-circle/hemisphere integrals, motion input and pixel-identical upright punctuation.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
