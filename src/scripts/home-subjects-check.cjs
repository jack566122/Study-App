const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5173/?preview=1');
  const home=page.getByRole('main',{name:'慧学 首页'}),dock=home.getByRole('navigation',{name:'学科导航'});
  await dock.waitFor();
  assert.equal(await page.title(),'慧学');
  assert.equal(await home.locator('h1').innerText(),'慧学');
  assert.deepEqual(await dock.getByRole('button').allTextContents(),['数学','物理','英语','AI']);
  for(const name of ['物理','英语','AI','数学']){
   await dock.getByRole('button',{name,exact:true}).click();
   assert.equal(await dock.getByRole('button',{name,exact:true}).getAttribute('aria-pressed'),'true');
   assert.equal(await home.getByRole('navigation',{name:'数学模块'}).isVisible(),name==='数学');
   if(name==='物理')await home.getByRole('navigation',{name:'物理模块'}).waitFor();
   else if(name!=='数学')await home.getByRole('region',{name:`${name}预留页面`}).waitFor();
  }
  for(const viewport of [{width:320,height:684},{width:844,height:390},{width:390,height:844}]){
   await page.setViewportSize(viewport);
   const box=await dock.boundingBox();assert(box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width&&box.y+box.height<=viewport.height);
   await home.locator('.module-home-content').evaluate(el=>el.scrollTop=el.scrollHeight);
   const last=await home.locator('[data-module]').last().boundingBox();assert(last.y+last.height<=box.y,'last card clears dock');
  }
  await home.locator('.module-home-content').evaluate(el=>el.scrollTop=0);
  await page.screenshot({path:'artifacts/home-subject-dock.png'});
  await home.getByRole('button',{name:'函数与方程',exact:true}).click();
  assert.equal(await dock.isVisible(),false);
  await page.getByRole('button',{name:'返回首页',exact:true}).click();await dock.waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: four subject selections, placeholders, math navigation, portrait/landscape, scroll clearance.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
