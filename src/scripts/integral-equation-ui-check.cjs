const fillDifferential=async(root,values)=>{const units=await root.locator('.differential-unit').allTextContents();for(let i=0;i<units.length;i++)await root.getByRole('textbox',{name:`${units[i]} 系数 ${['P','Q','R'][i]}`,exact:true}).fill(values[i]);};
const {chromium}=require('playwright');
const {chooseCalculator}=require('./calculator-page.cjs');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,channel:'msedge'});try{
 const page=await browser.newPage({viewport:{width:1100,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://localhost:5173/?preview=1');await page.getByRole('button',{name:'主菜单：选择数学模块',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'高级计算器',exact:true}).click();await chooseCalculator(page,'微积分');const root=page.getByRole('region',{name:'微积分工作区',exact:true});
 const select=async(label,value)=>{await root.getByRole('combobox',{name:label,exact:true}).click();await root.getByRole('option',{name:value,exact:true}).click();};
 const add=async name=>{await root.getByRole('button',{name:'添加积分对象输入项',exact:true}).click();await root.getByRole('menuitem',{name,exact:true}).click();};const field=name=>root.getByRole('textbox',{name,exact:true});const button=name=>root.getByRole('button',{name,exact:true});
 const compute=async(name,value)=>{await button(name).click();await page.waitForFunction(()=>document.querySelector('.calculus-results')?.getAttribute('aria-busy')==='false');assert.equal(await root.getByRole('alert').count(),0,await root.getByRole('alert').allTextContents());assert(Math.abs(Number(await root.getByLabel('微积分计算结果',{exact:true}).innerText())-value)<1e-5);};
 await select('选择运算','第一类曲线积分');await field('原始函数').fill('1');assert.equal(await root.getByRole('combobox',{name:'积分对象输入方式'}).innerText(),'方程输入');await root.getByRole('combobox',{name:'积分曲线空间维度'}).click();assert.deepEqual(await root.getByRole('option').allTextContents(),['2D','3D']);await page.keyboard.press('Escape');assert.equal(await root.getByRole('button',{name:/数学式/}).count(),0);assert.equal(await root.getByRole('combobox',{name:'积分对象方向'}).count(),0);
 await add('添加条件');await field('约束条件 1').fill('y>=0');await add('添加条件');await field('约束条件 2').fill('x>=0');await compute('计算第一类曲线积分',Math.PI);await root.locator('[data-curve="source"] path').waitFor();await button('删除约束条件 2').click();await compute('计算第一类曲线积分',2*Math.PI);
 await field('积分区域 1').click();await root.getByRole('button',{name:'完成对象表达式'}).click();assert.equal(await field('积分区域 1').inputValue(),'x^2+y^2=4');
 await select('选择运算','第二类曲线积分');await select('积分对象方向','逆时针');
 await field('积分区域 1').fill('x²+y²=4');await add('添加积分区域');await field('积分区域 2').fill('z=0');
 await select('积分曲线空间维度','3D');await fillDifferential(root,['-y','x','0']);
 assert.equal(await root.getByRole('combobox',{name:'积分对象方向',exact:true}).innerText(),'从 +Z 方向看逆时针');
 await compute('计算第二类曲线积分',8*Math.PI);
 await select('积分对象方向','从 +Z 方向看顺时针');await compute('计算第二类曲线积分',-8*Math.PI);
 await fillDifferential(root,['x','x²','y']);await compute('计算第二类曲线积分',0);
 await select('积分对象方向','从 +Z 方向看逆时针');await compute('计算第二类曲线积分',0);
 await page.waitForFunction(()=>Number(document.querySelector('.calculus-real-plot .surface-canvas')?.dataset.drawCalls)>1);await root.locator('.calculus-graph').screenshot({path:'artifacts/integral-equation-intersection.png'});
 await select('积分对象输入方式','参数输入');await field('积分曲线 r(t)').fill('(cos(t),sin(t),0)');await fillDifferential(root,['-y','x','0']);await compute('计算第二类曲线积分',2*Math.PI);await select('积分对象输入方式','方程输入');assert.equal(await field('积分区域 2').inputValue(),'z=0');
 await field('积分区域 2').fill('2*x^2+2*y^2=8');await page.waitForTimeout(700);assert((await root.getByRole('alert').allTextContents()).join('').includes('参数法'));await field('积分区域 2').fill('z=0');
 if(process.argv.includes('--curve-only')){assert.deepEqual(errors,[]);console.log('PASS scalar curve, 3D circle orientation, both vector fields, preview and parameter-mode fallback');return;}
 await select('选择运算','第一类曲面积分');await field('原始函数').fill('1');await add('添加条件');await field('约束条件 1').fill('z>=0');await compute('计算第一类曲面积分',18*Math.PI);
 await select('选择运算','第二类曲面积分');await fillDifferential(root,['x','y','z']);await select('积分对象方向','向外');await compute('计算第二类曲面积分',108*Math.PI);await select('积分对象方向','向内');await compute('计算第二类曲面积分',-108*Math.PI);
 await page.waitForFunction(()=>Number(document.querySelector('.calculus-real-plot .surface-canvas')?.dataset.drawnTriangles)>0);await root.locator('.calculus-graph').screenshot({path:'artifacts/integral-equation-sphere.png'});for(const [width,height] of [[390,844],[844,390]]){await page.setViewportSize({width,height});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`artifacts/integral-equation-ui-${width}.png`});}
 assert.deepEqual(errors,[]);console.log('PASS equation defaults, condition CRUD, independent equations, real-time geometry, spatial circulation, scalar area/oriented flux, math keyboard, parametric preservation, unsupported errors and responsive layout');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});






