const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {chooseCalculator}=require('./calculator-page.cjs');

async function main(){
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(7000);
  await page.addInitScript(()=>{
   window.geometricInspections=0;
   const post=Worker.prototype.postMessage;
   Worker.prototype.postMessage=function(message,...rest){
    if(message.request?.action==='inspect'&&message.request.source.formula==='a^n')window.geometricInspections++;
    return post.call(this,message,...rest);
   };
  });
  await page.goto('http://localhost:5173/?preview=1');
  await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();
  await chooseCalculator(page,'数列与级数');
  await page.getByRole('button',{name:'添加数列',exact:true}).click();
  await page.getByRole('textbox',{name:'通项 aₙ',exact:true}).fill('A*sin(n)');
  await page.getByRole('button',{name:'完成添加',exact:true}).click();
  await page.getByRole('button',{name:'aₙ 对象菜单',exact:true}).click();
  await page.getByRole('button',{name:'求和函数',exact:true}).click();
  await page.locator('[data-scatter-point="1-sums:2"]').waitFor();
  const slider=page.getByRole('slider',{name:'aₙ 参数 A 滑块'});
  const observed=await slider.evaluate(async input=>{
   const read=(id)=>document.querySelector(`[data-scatter-point="1-${id}:2"] button`)?.getAttribute('aria-label')?.split('=').at(-1);
   const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
   const values=new Set();
   let missing=false,mismatch=false;
   for(let i=0;i<48;i++){
    set.call(input,String(1+(i<24?i:48-i)*.025));
    input.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,12));
    const term=read('terms'),sum=read('sums');
    if(term===undefined||sum===undefined){missing=true;continue;}
    values.add(term);
    mismatch ||= Math.abs(Number(term)/Math.sin(2)-Number(sum)/(Math.sin(1)+Math.sin(2)))>1e-8;
   }
   return {frames:values.size,missing,mismatch};
  });
  console.log('Slider observations:',observed);
  assert(observed.frames>=8,'continuous input must update the plot before the drag ends');
  assert.equal(observed.missing,false);
  assert.equal(observed.mismatch,false);
  await page.getByRole('spinbutton',{name:'aₙ 参数 A 数值'}).fill('2');
  await page.waitForFunction(()=>{
   const number=id=>Number(document.querySelector(`[data-scatter-point="1-${id}:2"] button`)?.getAttribute('aria-label')?.split('=').at(-1));
   return Math.abs(number('terms')-2*Math.sin(2))<1e-8&&Math.abs(number('sums')-2*(Math.sin(1)+Math.sin(2)))<1e-8;
  });
  const canvas=page.locator('svg[aria-label="数列散点画布"]');
  const box=await canvas.boundingBox();
  const [scale]=(await canvas.getAttribute('data-axis-scale')).split(',').map(Number);
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.wheel(0,Math.log(scale/1.8)*1000);
  await page.locator('[data-sequence-coverage="1-sums"]').waitFor({state:'attached'});
  const coverage=await slider.evaluate(async input=>{
   const path=trace=>document.querySelector(`[data-sequence-coverage="1-${trace}"]`)?.getAttribute('d');
   const termPaths=new Set(),sumPaths=new Set();
   const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
   let missing=false;
   for(let i=0;i<16;i++){
    set.call(input,String(i<8?1+i*.9:8-(i-8)*1.9));
    input.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,32));
    const terms=path('terms'),sums=path('sums');
    if(!terms||!sums){missing=true;continue;}
    termPaths.add(terms);
    sumPaths.add(sums);
   }
   return {terms:termPaths.size,sums:sumPaths.size,missing};
  });
  assert(coverage.terms>=5&&coverage.sums>=5,'both coverage layers update during slower input');
  assert.equal(coverage.missing,false);
  console.log('Dense coverage observations:',coverage);

  await page.getByRole('button',{name:'添加数列',exact:true}).click();
  await page.getByRole('textbox',{name:'通项 bₙ',exact:true}).fill('n^a');
  await page.getByRole('button',{name:'完成添加',exact:true}).click();
  await page.getByRole('button',{name:'bₙ 对象菜单',exact:true}).click();
  await page.getByRole('button',{name:'数列分析',exact:true}).click();
  await page.getByRole('button',{name:'数列极限',exact:true}).click();
  const limit=page.getByRole('region',{name:'数列工具：数列极限'});
  await limit.getByText('+∞',{exact:true}).waitFor();
  await page.getByRole('spinbutton',{name:'bₙ 参数 a 数值'}).fill('0');
  await limit.getByText('正在分析…',{exact:true}).waitFor();
  await limit.getByText('1',{exact:true}).waitFor();

  await page.getByRole('button',{name:'添加数列',exact:true}).click();
  await page.getByRole('textbox',{name:'通项 cₙ',exact:true}).fill('a^n');
  await page.getByRole('button',{name:'完成添加',exact:true}).click();
  await page.getByRole('button',{name:'cₙ 对象菜单',exact:true}).click();
  await page.getByRole('button',{name:'求和函数',exact:true}).click();
  const geometric=page.getByRole('slider',{name:'cₙ 参数 a 滑块'});
  const during=await geometric.evaluate(async input=>{
   await new Promise(resolve=>setTimeout(resolve,250));
   const before=window.geometricInspections;
   const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
   const coverage=new Set();
   const pointerId=11;
   input.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId}));
   for(const value of [.97,.99,1,1.01,1.03,1.01,1,.99,.97]){
    set.call(input,String(value));
    input.dispatchEvent(new Event('input',{bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,215));
    const path=document.querySelector('[data-sequence-coverage="3-sums"]')?.getAttribute('d');
    if(path)coverage.add(path);
   }
   const inspections=window.geometricInspections-before;
   window.dispatchEvent(new PointerEvent('pointerup',{button:0,pointerId}));
   return {inspections,coverage:coverage.size};
  });
  console.log('Slow drag across the convergence boundary:',during);
  assert.equal(during.inspections,0,'a held slider must not start analysis between slow steps');
  assert(during.coverage>=4,'partial-sum drawing updates during the drag');
  await page.getByRole('button',{name:'数列分析',exact:true}).click();
  await page.getByRole('button',{name:'收敛性',exact:true}).click();
  const convergence=page.getByRole('region',{name:'数列工具：收敛性'});
  await convergence.getByText('收敛',{exact:true}).first().waitFor();
 }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exit(1);});
