const assert=require('node:assert/strict');
const {chromium}=require(process.env.MATHSPACE_PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.MATHSPACE_ORIGIN||'http://127.0.0.1:5173';

async function exercise(browser,width,height,theme) {
  const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
  await page.addInitScript(t=>localStorage.setItem('mathspace.display',JSON.stringify({theme:t})),theme);
  await page.goto(origin+'/?preview=1');
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('物理').tap();await button('电学').tap();
  const lab=page.getByRole('main',{name:'二维电路实验室'});
  const drawing=lab.locator('[data-circuit-canvas]');
  await drawing.waitFor();
  const tapPart=async id=>{
    const r=await drawing.locator('[data-part-id="'+id+'"] .ec-body-hit').boundingBox();
    await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);
  };
  const count=()=>drawing.locator('.ec-wire').count();
  const read=async()=>JSON.parse(await page.evaluate(()=>localStorage.getItem('mathspace.physics.electricity.v1')));
  const touch=await page.context().newCDPSession(page);
  const center=async item=>{const r=await item.boundingBox();return {x:r.x+r.width/2,y:r.y+r.height/2};};
  const drag=async(a,b)=>{
    const from=await center(a),to=b.boundingBox?await center(b):b;
    await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]});
    await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  try {
    await tapPart('R2');await button('测量').tap();await button('直流工作点').tap();
    const dc=await page.locator('.ei-ac-readings').innerText();
    assert.match(dc,/4 V/);assert.match(dc,/2 mA/);
    await button('关闭测量与分析').tap();await button('关闭元件面板').tap();
    await drag(drawing.locator('[data-pin="R1:0"]'),drawing.locator('[data-pin="R1:1"]'));
    assert.equal(await count(),5);assert.equal((await read()).wires.length,5);
    await button('撤销').tap();assert.equal(await count(),4);
    await button('重做').tap();assert.equal(await count(),5);await button('撤销').tap();
    const divider=await read();
    await button('开始').tap();
    await page.waitForFunction(()=>parseFloat(document.querySelector('[aria-label="仿真时间"]').textContent)>0);
    await tapPart('V1');
    const voltage=page.getByRole('textbox',{name:'设定值'});
    if (width === 844 && theme === 'minimal') {
      const time = parseFloat(await lab.locator('output').innerText());
      for (const [w,h] of [[390,844],[844,390]]) {
        await page.setViewportSize({width:w,height:h});
        await page.waitForFunction(w => document.querySelector('[data-circuit-canvas]').clientWidth === w, w);
        const panel = await lab.locator('.el-inspector').boundingBox();
        if (h > w) assert(panel.width > w - 20 && panel.y > h * .3);
        else assert(panel.x < 20 && panel.width < w / 2);
        assert.equal(await voltage.inputValue(),'6');
        assert.equal(await count(),4);
      }
      await page.waitForFunction(t => parseFloat(document.querySelector('[aria-label="仿真时间"]').textContent) > t, time);
    }
    assert.equal(await lab.getByRole('button',{name:/数学键盘/}).count(),0);
    assert.equal(await voltage.getAttribute('inputmode'),'none');
    await voltage.tap();
    const keyboard=page.getByRole('dialog',{name:'设定值数学键盘'});
    const key=name=>keyboard.getByRole('button',{name,exact:true});
    await key('清空').tap();await key('a').tap();await key('数的平方').tap();
    const apply=keyboard.locator('.reference-keys').getByRole('button',{name:'应用参数',exact:true});
    await apply.tap();
    await keyboard.getByRole('alert').filter({hasText:'请先填写参数 a'}).waitFor();
    await keyboard.getByText('字母参数 a、b、c',{exact:true}).tap();
    await keyboard.getByRole('textbox',{name:'字母参数 a',exact:true}).tap();
    const letter=page.getByRole('dialog',{name:'字母参数 a数学键盘'});
    await letter.getByRole('button',{name:'3',exact:true}).tap();
    await letter.locator('.reference-keys').getByRole('button',{name:'应用参数',exact:true}).tap();
    await apply.tap();
    await keyboard.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('.el-reading')?.textContent.includes('9 V'));
    await button('暂停').tap();
    const frozen=await lab.locator('output').innerText();
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.equal(await lab.locator('output').innerText(),frozen);
    await button('重置实验').tap();assert.equal(await voltage.inputValue(),'6');assert.equal(await lab.locator('output').innerText(),'0 s');
    await button('关闭元件面板').tap();
    const bar=lab.getByRole('group',{name:'电学快捷栏'});
    const bounds=await bar.boundingBox();
    assert(bounds.x>=0 && bounds.x+bounds.width<=width);
    const seen=new Set();
    for (const name of ['电源','无源元件','半导体','测量仪器','开关与连接']) {
      assert.equal(await bar.locator('.physics-category-name').innerText(),name);
      for (const item of await bar.locator('[data-catalog-item]').all()) seen.add(await item.getAttribute('data-catalog-item'));
      assert.deepEqual(await bar.boundingBox(),bounds);
      await button('下一分类').tap();
    }
    assert.equal(seen.size,24);
    await button('上一分类').tap();
    assert.equal(await bar.locator('.physics-category-name').innerText(),'开关与连接');
    await button('下一分类').tap();
    await button('下一分类').tap();
    await bar.locator('[data-catalog-item="pot"]').tap();
    const rect=await drawing.boundingBox();
    await page.touchscreen.tap(rect.x+rect.width*.60,rect.y+rect.height*.53);
    assert.equal((await read()).parts.filter(p=>p.kind==='pot').length,1);
    await button('撤销').tap();
    await button('实验文件').tap();await button('RC 低通滤波').tap();await tapPart('C1');await button('测量').tap();
    await button('交流分析').tap();
    await page.getByText(/61 个频点/).waitFor();
    assert((await lab.locator('.ei-plot path[d]').count())>=2);
    await page.getByLabel('分析频率 (Hz)',{exact:true}).tap();
    const frequencyKeyboard=page.getByRole('dialog',{name:'分析频率数学键盘'});
    await frequencyKeyboard.getByRole('button',{name:'清空',exact:true}).tap();
    for(const digit of ['1','0','0']) await frequencyKeyboard.getByRole('button',{name:digit,exact:true}).tap();
    await frequencyKeyboard.locator('.reference-keys').getByRole('button',{name:'应用参数',exact:true}).tap();
    assert.equal(await page.getByLabel('分析频率 (Hz)',{exact:true}).inputValue(),'100');
    await button('关闭测量与分析').tap();
    const filter=await read();
    filter.parts.push({id:'OSC1',kind:'scope',x:208,y:0,rotation:0,p:{}});
    for(const [i,pin] of ['V1:0','C1:0','GND1:0'].entries())
      filter.wires.push({id:'probe'+i,a:'OSC1:'+i,b:pin,bends:[]});
    await lab.locator('input[type=file]').setInputFiles({name:'scope.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(filter))});
    await drawing.locator('[data-part-id="OSC1"]').waitFor();
    await button('开始').tap();await button('测量与分析').tap();await button('示波器').tap();
    await page.getByLabel('触发边沿').selectOption('rising');
    await page.getByText(/采集 · 已触发/).waitFor();
    await button('冻结波形').tap();
    const scope=lab.getByRole('img',{name:'双通道示波器波形'});
    const traces=await scope.locator('path').evaluateAll(ps=>ps.map(p=>p.getAttribute('d')));
    assert.equal(traces.length,2);
    assert(traces.every(d=>d.includes('L'))&&traces[0]!==traces[1]);
    await page.waitForFunction(t=>parseFloat(document.querySelector('[aria-label="仿真时间"]').textContent)>t+.02,
      parseFloat(await lab.locator('output').innerText()));
    assert.deepEqual(await scope.locator('path').evaluateAll(ps=>ps.map(p=>p.getAttribute('d'))),traces);
    await button('关闭测量与分析').tap();await button('重置实验').tap();
    const floating={
      parts:[{...divider.parts.find(p=>p.id==='R1'),id:'R4'},...divider.parts.filter(p=>p.id!=='R1')],
      wires:[...divider.wires.filter(w=>!w.a.startsWith('GND')&&!w.b.startsWith('GND'))
        .map(w=>({...w,a:w.a.replace('R1:','R4:'),b:w.b.replace('R1:','R4:')})),
        {id:'returnWire',a:'R2:1',b:'V1:1',bends:[{x:112,y:64},{x:-112,y:64}]}],
    };
    await lab.locator('input[type=file]').setInputFiles({name:'floating.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(floating))});
    const resistor=drawing.locator('[data-part-id="R4"] .ec-body-hit');
    await resistor.waitFor();
    for(const action of ['开始','单步推进']) {
      await button(action).tap();
      await lab.getByRole('alert').filter({hasText:'R4:0 所在节点浮空'}).waitFor();
      assert.equal(await lab.getAttribute('data-mode'),'edit','failed initialization must unlock the circuit');
      assert.equal(await lab.locator('output').innerText(),'0 s');
      assert(await button('下一分类').isEnabled());
    }
    const start=await center(resistor);
    await drag(resistor,{x:start.x+22,y:start.y+18});
    assert.notEqual((await read()).parts.find(p=>p.id==='R4').x,floating.parts[0].x);
    const resistance=lab.getByRole('textbox',{name:'电阻',exact:true});
    await resistance.fill('2000');await resistance.press('Enter');
    assert.equal((await read()).parts.find(p=>p.id==='R4').p.value,2000);
    await button('关闭元件面板').tap();
    await drag(drawing.locator('[data-pin="GND1:0"]'),drawing.locator('[data-pin="V1:1"]'));
    assert.equal(await count(),4);
    await button('开始').tap();
    await page.waitForFunction(()=>parseFloat(document.querySelector('[aria-label="仿真时间"]').textContent)>0);
    await tapPart('R2');
    assert.match(await lab.locator('.el-reading').innerText(),/1\.5 mA/);
    await button('关闭元件面板').tap();
    await tapPart('V1');
    await voltage.fill('1e200');await voltage.press('Enter');
    await lab.getByRole('alert').filter({hasText:'功率或储能超出有效数值范围'}).waitFor();
    assert.equal(await lab.getAttribute('data-mode'),'paused','a failed live adjustment must preserve the last valid state');
    assert(parseFloat(await lab.locator('output').innerText())>0);
    await button('重置并编辑').tap();
    assert.equal(await lab.getAttribute('data-mode'),'edit');
    assert.equal(await voltage.inputValue(),'6');
    await button('返回首页').tap();await button('力学').tap();
    await page.getByRole('main',{name:'二维力学实验'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS '+width+'×'+height+' '+theme+' parameter and frequency keyboards, wiring, live simulation, scope and floating-node recovery');
  } catch(e) {console.error((await lab.innerText()).slice(-1400),errors);throw e;}
  finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,channel:'msedge'});
  try {for(const [width,height,theme] of [[844,390,'minimal'],[390,844,'jelly'],[844,390,'cyber'],[320,684,'minimal']]) await exercise(browser,width,height,theme);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
