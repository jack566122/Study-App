const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{
 for(const width of [390,844]){
 const p=await b.newPage({viewport:{width,height:width===390?844:560}});
 await p.goto('http://localhost:5173/?preview=1');
 await p.getByRole('button',{name:'添加本页函数',exact:true}).click();
 const key=n=>p.getByRole('button',{name:n,exact:true}).filter({visible:true});
 await key('平方根').click();await key('清空').click();
 await p.locator('.reference-keyboard').filter({visible:true}).evaluate(e=>e.getAnimations({subtree:true}).forEach(a=>a.finish()));
 await p.waitForTimeout(1000);
 const names=await p.locator('.reference-keys:visible>button').evaluateAll(es=>es.map(e=>e.getAttribute('aria-label')));
 assert.deepEqual(names.slice(names.indexOf('x 平方'),names.indexOf('x 平方')+5),['x 平方','数的平方','数的 n 次方','平方根','绝对值']);
 const power=key('数的 n 次方'),base=await power.locator('.key-power>svg').boundingBox(),exponent=await power.locator('sup svg').boundingBox();
 assert(base.x<exponent.x&&base.y>exponent.y);assert.equal(await power.locator('.key-power>svg rect').count(),12);
 const slotStyle=await power.locator('.key-power>svg').evaluate(e=>getComputedStyle(e).borderWidth);assert.equal(slotStyle,'0px');
 await p.screenshot({path:`artifacts/keyboard-dots-${width}.png`});
 await p.getByRole('tab',{name:'函数键盘',exact:true}).click();
 const functions=await p.locator('.reference-keys:visible>button').evaluateAll(es=>es.map(e=>e.getAttribute('aria-label')));
 assert.deepEqual(functions.slice(0,4),['sin','cos','tan','ln']);
 for(const name of ['x','y','e','π'])assert(!functions.includes(name));
 assert.equal(await key('积分模板').count(),1);assert.equal(await key('求导模板').count(),1);
 await key('自定义底数对数').click();
 await p.locator('.formula-logbase sub input').fill('2');await p.locator('.formula-logbase>span:last-child input').fill('8');
 await p.screenshot({path:`artifacts/keyboard-functions-${width}.png`});
 await key('清空').click();await key('求导模板').click();assert.equal(await p.locator('.formula-derivative input').count(),2);
 await key('清空').click();await key('积分模板').click();assert(await p.locator('.formula-integral').count());
 await p.close();console.log(`PASS ${width}: dotted templates/order, common functions first, no duplicate constants, editable log/derivative/integral`);
 }
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
