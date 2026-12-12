const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');

(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'}),failures=[],results=[];
 const check=(condition,message)=>{if(!condition)failures.push(message);};
 try{
  for(const view of ['2d','3d']){
   const context=await browser.newContext({viewport:{width:390,height:844}});
   await context.addInitScript(view=>{
    localStorage.setItem('mathspace.projects.v1',JSON.stringify([{version:1,id:'keyboard-check',name:'Keyboard check',objects:[],pages:{},view,bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1}]));
    localStorage.setItem('mathspace.active','keyboard-check');
   },view);
   const page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.goto('http://localhost:5173/?preview=1');
   await page.getByRole('button',{name:'添加本页函数',exact:true}).click();
   for(const [width,height] of [[390,844],[844,390],[1280,800],[320,740]]){
    await page.setViewportSize({width,height});
    await page.locator('.reference-keyboard').filter({visible:true}).evaluate(e=>e.getAnimations({subtree:true}).forEach(a=>a.finish()));
    const layout=await page.locator('.reference-keys:visible>button').evaluateAll(elements=>elements.map(e=>{const r=e.getBoundingClientRect();return {key:e.getAttribute('aria-label'),x:r.x,y:r.y,width:r.width,height:r.height};}));
    const digit=n=>layout.find(key=>key.key===String(n)),tag=`${view} ${width}×${height}`;
    for(const row of [[7,8,9],[4,5,6],[1,2,3]]){
     const keys=row.map(digit);
     check(keys.every(Boolean)&&keys.every(key=>Math.abs(key.y-keys[0].y)<1),`${tag}: ${row.join(' ')} must share a row`);
     if(keys.every(Boolean))check(keys.every((key,i)=>i===0||Math.abs(key.x-keys[i-1].x-keys[i-1].width-4)<3),`${tag}: ${row.join(' ')} must be adjacent`);
    }
    for(const column of [[7,4,1,0],[8,5,2],[9,6,3]]){
     const keys=column.map(digit);
     check(keys.every(Boolean)&&keys.every(key=>Math.abs(key.x-keys[0].x)<1),`${tag}: ${column.join(' ')} must share a column`);
    }
    check(layout.every(key=>key.width>=24&&key.x>=0&&key.x+key.width<=width+1),`${tag}: keys must fit viewport`);
    check(layout.length===36,`${tag}: standard keyboard keeps four rows of nine keys`);
    if(view==='3d')check(layout.some(key=>key.key==='z'),`${tag}: z must be on numeric keyboard`);
    results.push({view,width,height,rows:Object.values(Object.groupBy(layout,key=>Math.round(key.y))).map(keys=>keys.map(key=>key.key))});
    if((width===390||width===844)&&!process.env.KEYBOARD_BASELINE)await page.screenshot({path:`artifacts/keyboard-layout-${view}-${width}.png`});
   }
   if(view==='3d'&&await page.getByRole('button',{name:'z',exact:true}).filter({visible:true}).count()){
    await page.getByRole('button',{name:'z',exact:true}).filter({visible:true}).click();
    check(await page.getByRole('textbox',{name:'公式槽 主表达式',exact:true}).inputValue()==='z','3D z key must insert z');
   }
   await page.getByRole('tab',{name:'字母键盘',exact:true}).click();
   check(await page.getByRole('button',{name:'e',exact:true}).filter({visible:true}).count()===1,`${view}: e remains available in letters`);
   check(errors.length===0,`${view}: browser errors ${errors.join('; ')}`);
   await context.close();
  }
  fs.writeFileSync(`artifacts/keyboard-layout-${process.env.KEYBOARD_BASELINE?'before':'after'}.json`,JSON.stringify({results,failures},null,2));
  assert.deepEqual(failures,[]);
  console.log('PASS numeric cluster alignment at 320/390/844/1280 px, live rotation, 3D z insertion and letters; no browser errors');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
