const assert=require('node:assert/strict');
const {chromium}=require('playwright');

async function main(){
 const browser=await chromium.launch({headless:true,channel:'msedge'});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(6000);
  let attempts=0;
  await page.route(url=>url.pathname==='/src/sequence.worker.ts'&&url.searchParams.has('worker_file'),route=>{
   attempts++;
   // Fail the first start in each of the independent analysis and drawing lanes.
   return attempts===1||attempts===3?route.abort():route.continue();
  });
  await page.goto('http://localhost:5173/?ui=module-home');
  const preview=page.frameLocator('iframe[title="慧学 交互预览"]');
  const button=name=>preview.getByRole('button',{name,exact:true});
  await button('数列与级数').click();
  await button('添加数列').click();
  const formula=preview.getByRole('textbox',{name:'通项 aₙ',exact:true});
  await formula.fill('n^2');
  await button('完成添加').click();
  const saved=button('aₙ 对象菜单');
  const loadError=preview.getByText(/数列计算模块未能加载/);
  await saved.or(loadError).first().waitFor();
  assert(await saved.isVisible(),'a failed worker start must retry and save the original formula');
  await button('数列点 n=2，aₙ=4').waitFor();
  assert(attempts>=4,'both analysis and drawing workers retried');
  await saved.click();
  await button('求和函数').click();
  await button('部分和点 n=2，Sₙ(a)=5').waitFor();
  await page.close();

  const blockedPage=await browser.newPage({viewport:{width:390,height:844}});
  blockedPage.setDefaultTimeout(6000);
  let blocked=0;
  await blockedPage.route(url=>url.pathname==='/src/sequence.worker.ts'&&url.searchParams.has('worker_file'),route=>{
   return ++blocked<=2?route.abort():route.continue();
  });
  await blockedPage.goto('http://localhost:5173/?preview=1');
  await blockedPage.getByRole('button',{name:'数列与级数',exact:true}).click();
  await blockedPage.getByRole('button',{name:'添加数列',exact:true}).click();
  const draft=blockedPage.getByRole('textbox',{name:'通项 aₙ',exact:true});
  await draft.fill('n^2');
  const save=blockedPage.getByRole('button',{name:'完成添加',exact:true});
  await save.click();
  await blockedPage.getByText('数列计算模块未能加载，请重试。',{exact:true}).waitFor();
  assert.equal(blocked,2);
  assert.equal(await draft.inputValue(),'n^2');
  await save.click();
  await blockedPage.getByRole('button',{name:'数列点 n=2，aₙ=4',exact:true}).waitFor();
  console.log('PASS sequence save, scatter plot and partial sums after worker startup failures, with the draft retained after two failures');
 }finally{await browser.close();}
}

main().catch(error=>{console.error(error);process.exit(1);});
