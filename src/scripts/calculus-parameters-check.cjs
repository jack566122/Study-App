const {chromium}=require('playwright');
const {chooseCalculator}=require('./calculator-page.cjs');
const {setGraphVisible}=require('./graph-visibility.cjs');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1000,height:800}});await page.goto('http://localhost:5173/?preview=1');
 await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');
 const root=page.getByRole('region',{name:'微积分工作区',exact:true}),original=root.getByRole('textbox',{name:'原始函数',exact:true});
 const choose=async name=>{await root.getByRole('combobox',{name:'选择运算',exact:true}).click();await root.getByRole('option',{name,exact:true}).click();};
 const compute=async(name,expected)=>{await root.getByRole('button',{name,exact:true}).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');assert.equal(await root.getByRole('alert').count(),0);assert(Math.abs(Number(await root.getByLabel('微积分计算结果',{exact:true}).innerText())-expected)<1e-7);};
 await choose('定积分');await original.fill('x*t');await root.getByRole('textbox',{name:'积分变量',exact:true}).fill('t');await root.getByRole('spinbutton',{name:'参数 x',exact:true}).fill('2');await compute('计算定积分',1);await setGraphVisible(root,true);
 const path=await root.locator('[data-curve="source"] .graph-curve').getAttribute('d'),points=[...path.matchAll(/[ML]([\d.-]+),([\d.-]+)/g)].map(m=>[+m[1],+m[2]]);
 assert(points.length>2);assert(Math.abs((points[1][1]-points[0][1])/(points[1][0]-points[0][0])+2)<.01,'actual plot must be 2t rather than t²');await setGraphVisible(root,false);
 await choose('第一类曲面积分');await original.fill('1');await root.getByRole('button',{name:'编辑积分曲面 r(u,v)',exact:true}).click();await root.getByRole('textbox',{name:'积分曲面 r(u,v)',exact:true}).fill('(u,v,0)');await root.getByRole('textbox',{name:'积分曲面 r(u,v)',exact:true}).press('Enter');
 await root.getByRole('textbox',{name:'参数区域',exact:true}).fill('0<=u<=1,0<=v<=1,u+v<=x');await root.getByRole('spinbutton',{name:'参数 x',exact:true}).fill('.5');await compute('计算第一类曲面积分',.125);
 console.log('PASS parameter x survives t→plot-x remapping with actual SVG slope=2; domain-only parameter x controls a triangular surface region area=1/8');
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exit(1);});
