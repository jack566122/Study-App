const {chromium}=require('playwright');const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({headless:true,channel:'msedge'});try{const p=await b.newPage({viewport:{width:390,height:844}});await p.goto('http://localhost:5173/?preview=1');await p.getByRole('button',{name:'添加本页函数',exact:true}).click();const field=p.getByRole('textbox',{name:'公式槽 主表达式',exact:true});
for(const key of ['1','+','2','+','3'])await p.getByRole('button',{name:key,exact:true}).filter({visible:true}).click();
const m=await field.evaluate(e=>({value:e.value,width:e.clientWidth,scroll:e.scrollWidth}));console.log(m);assert(m.scroll<=m.width+1,'formula text is clipped after two plus signs');
await p.getByRole('button',{name:'清空',exact:true}).click();await p.getByRole('button',{name:'x 的 n 次方',exact:true}).filter({visible:true}).click();assert.equal(await p.locator('.formula-power input[placeholder="□"]').count(),0,'power placeholder box remains');
await p.getByRole('button',{name:'3',exact:true}).filter({visible:true}).click();await p.screenshot({path:'artifacts/editor-power-clean.png'});
await p.getByRole('button',{name:'清空',exact:true}).click();
for(const width of [320,390,844]){await p.setViewportSize({width,height:844});await field.fill(('1+2+3+4+5+6+7+8+9+1234567890+').repeat(6)+width);
const layout=await field.evaluate(e=>{const box=e.closest('.structured-formula'),r=box.getBoundingClientRect(),q=e.getBoundingClientRect();return {fits:e.scrollWidth<=e.clientWidth+1,caret:q.right,right:r.right-parseFloat(getComputedStyle(box).paddingRight),scroll:box.scrollLeft};});
console.log(width,layout);assert(layout.fits,'long input is internally clipped');assert(layout.scroll>0);assert(layout.caret<=layout.right+12,'caret/digits hidden by right controls');
}
console.log('PASS plus signs, empty exponent, long formula caret, 320/390/844 sizes');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
