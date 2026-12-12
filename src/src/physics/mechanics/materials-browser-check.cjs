const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
const shots = process.env.MATHSPACE_MECHANICS_SCREENSHOTS;

async function enter(page) {
  const home = page.getByRole('main', {name: '慧学 首页'});
  await home.getByRole('button', {name: '物理', exact: true}).click();
  await home.getByRole('button', {name: '力学', exact: true}).click();
  const view = page.getByRole('main', {name: '二维力学实验'});
  await view.waitFor();
  return view;
}
async function loadFixture(page, view, dense = false) {
  // Isolated browser context, using the real scene validator and file interface.
  await page.evaluate(async dense => {
    const {createScene, placeObject} = await import('/src/physics/mechanics/scene.ts');
    const {createConnection} = await import('/src/physics/mechanics/connections.ts');
    const {saveExperiment} = await import('/src/physics/mechanics/experimentFiles.ts');
    const scene = createScene();
    const body = (kind, id, x, y, patch = {}) => ({...placeObject(kind, {x, y}, false, id), ...patch});
    scene.objects = dense ? Array.from({length: 120}, (_, i) => body(i % 3 ? 'box' : 'circle', `dense-${i}`,
      (i % 12 - 5.5) * .55, .25 + Math.floor(i / 12) * .43, {width: .45, height: .3, radius: .16})) : [
      body('box', 'wood', -1.3, 2.7, {width: 1.5}),
      body('box', 'turned', .8, 3.8, {width: 1.1, height: .7, angle: -22}),
      body('circle', 'metal', .6, 2.5, {radius: .48}),
      body('particle', 'amber', -2.7, 3.9, {radius: .22}),
      body('point', 'point', -.6, 4.2),
      body('platform', 'concrete', -2, .2, {width: 2, height: .4}),
      body('wall', 'wall', 3.2, 1.6, {height: 3.2}),
      body('ramp', 'ramp', .05, .6, {width: 1.9, height: 1.2}),
      body('arcPlatform', 'arcPlatform', 1.9, 0, {radius: 1}),
      body('arc', 'arc', -3.1, .4, {radius: 1.2}),
    ];
    scene.connections = dense ? [] : [
      createConnection('rope', {bodyId: 'wood', x: 0, y: .5}, {bodyId: null, x: -1.8, y: 4.7}, scene.objects, 'rope'),
      createConnection('spring', {bodyId: 'metal', x: 0, y: 0}, {bodyId: null, x: .6, y: 5}, scene.objects, 'spring'),
      createConnection('rod', {bodyId: 'turned', x: .4, y: 0}, {bodyId: null, x: 2.4, y: 4.6}, scene.objects, 'rod'),
    ];
    saveExperiment(localStorage, {id: 'materials', name: '材质渲染检查', scene});
  }, dense);
  if (dense) page.once('dialog', dialog => dialog.accept());
  await view.getByRole('button', {name: '实验文件', exact: true}).click();
  await page.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: /材质渲染检查/}).click();
}
async function capture(page, name) {
  if (shots) await page.screenshot({path: path.join(shots, name + '.png')});
}
async function setColor(panel, channels) {
  const summary=panel.locator('.mechanics-model-colors summary');
  if (await summary.evaluate(node=>!node.parentElement.open)) await summary.tap();
  for (const [i,name] of ['红色','绿色','蓝色'].entries())
    await panel.getByRole('slider',{name:'物体颜色'+name+'分量'}).fill(String(channels[i]));
}

(async () => {
  if (shots) fs.mkdirSync(shots, {recursive: true});
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height, theme] of [[844, 390, 'minimal'], [390, 844, 'minimal'], [844, 390, 'cyber'], [390, 844, 'jelly'], [1280, 900, 'minimal']]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true, deviceScaleFactor: 2});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(theme => localStorage.setItem('mathspace.display', JSON.stringify({theme})), theme);
      await page.goto(origin + '/?preview=1');
      const view = await enter(page);
      await loadFixture(page, view);
      const canvas = view.getByRole('group', {name: '二维力学画布'});
      const wood = canvas.locator('[data-object-id=wood]');
      await wood.waitFor();
      assert.equal(await view.locator('svg image').count(), 0, 'no photographic textures in models, ground or icons');
      assert.equal(await canvas.locator('[data-material-tile]').count(), 0);
      assert.equal(await canvas.locator('[data-material=soft]').count(), 13);
      assert.equal(await canvas.locator('[data-object-id]').count(), 10);
      assert.equal(await canvas.locator('[data-connection-id]').count(), 3);
      const shape = wood.locator('.mechanics-object-shape');
      assert.equal(await shape.getAttribute('width'), '1.5');
      assert.equal(await canvas.locator('[data-object-id=ramp] .mechanics-object-shape').getAttribute('points'), '-0.95,-0.6 0.95,-0.6 0.95,0.6');
      assert.equal(await canvas.locator('[data-object-id=point] .mechanics-object-shape').getAttribute('r'), '0.05');
      assert.equal(await canvas.locator('filter').count(), 0, 'no per-object SVG filters');
      await capture(page, `materials-${theme}-${width}`);

      // Decorative layers must not intercept editing, or expand the collider.
      await shape.click();
      const editor = view.getByRole('complementary', {name: '物体参数'});
      const input = editor.getByRole('textbox', {name: '宽度', exact: true});
      assert.equal(await editor.getByRole('button',{name:/数学键盘/}).count(),0);
      assert.equal(await input.getAttribute('inputmode'),'none');
      await input.tap();
      const keyboard=page.getByRole('dialog',{name:'宽度数学键盘'});
      await keyboard.getByRole('button',{name:'清空',exact:true}).tap();
      await keyboard.getByRole('button',{name:'8',exact:true}).tap();
      await keyboard.getByRole('button',{name:'关闭公式编辑器',exact:true}).tap();
      await keyboard.waitFor({state:'hidden'});
      assert.equal(await input.inputValue(),'1.5');
      await input.tap();
      await capture(page, `physics-keyboard-${theme}-${width}`);
      await keyboard.getByRole('button',{name:'清空',exact:true}).tap();
      await keyboard.getByRole('button',{name:'平方根',exact:true}).tap();
      await keyboard.getByRole('button',{name:'9',exact:true}).tap();
      await keyboard.locator('.reference-keys').getByRole('button',{name:'应用参数',exact:true}).tap();
      assert.equal(await shape.getAttribute('width'), '3');
      await input.fill('2.35'); await input.press('Enter');
      assert.equal(await shape.getAttribute('width'), '2.35');
      await editor.getByRole('button',{name:'极坐标式',exact:true}).tap();
      const angle=editor.getByRole('textbox',{name:'速度方向角',exact:true});
      await angle.fill('90');await angle.press('Enter');
      const speed=editor.getByRole('textbox',{name:'速度模长',exact:true});
      await speed.fill('sqrt(9)');await speed.press('Enter');
      await editor.getByRole('button',{name:'坐标式',exact:true}).tap();
      assert.equal(await editor.getByRole('textbox',{name:'水平速度 vx',exact:true}).inputValue(),'0');
      const vertical=editor.getByRole('textbox',{name:'竖直速度 vy',exact:true});
      assert.equal(await vertical.inputValue(),'3');
      await vertical.fill('0');await vertical.press('Enter');
      const positionBefore = await wood.getAttribute('data-position');
      await editor.locator('.mechanics-model-colors summary').tap();
      const red=editor.getByRole('slider',{name:'物体颜色红色分量'});
      const track=await red.boundingBox();
      await red.tap({position:{x:track.width*.72,y:track.height/2}});
      assert.notEqual(await red.inputValue(),'125','touching the color track changes the red channel');
      await setColor(editor,[55,185,207]);
      assert.equal(await canvas.locator('[data-object-id=metal] [data-material=soft]').getAttribute('data-color'), '#7DBCF0', 'colors are per object');
      assert.equal(await wood.locator('[data-material=soft]').getAttribute('data-color'), '#37B9CF');
      assert.equal(await wood.getAttribute('data-position'), positionBefore, 'a color change does not move the body');
      await capture(page, `colors-editor-${theme}-${width}`);
      const outline = await wood.locator('clipPath path').getAttribute('d');
      assert(outline.includes('1.175'), 'clip follows the exact half width');
      assert.equal(await wood.getAttribute('data-position'), '-1.3,2.7');
      await editor.getByRole('button', {name: '关闭参数面板'}).click();
      await editor.waitFor({state: 'hidden'});

      // Selected connector width is a few pixels, never a world-sized slab.
      await canvas.locator('[data-connection-id=rod] .mechanics-connection-hit').click({position: {x: 20, y: 8}, force: true});
      const rod = canvas.locator('[data-connection-id=rod]');
      if (await rod.getAttribute('data-selected') !== 'true') {
        await canvas.locator('[data-connection-id=rod] .mechanics-connection-hit').click({force: true});
      }
      const selection = rod.locator('.mechanics-model-selection');
      await selection.waitFor();
      const strokePixels = await selection.evaluate(p => Number.parseFloat(getComputedStyle(p).strokeWidth) * Math.hypot(p.getScreenCTM().a, p.getScreenCTM().b));
      assert(strokePixels <= 8.1, `connector highlight must remain narrow: ${strokePixels}`);
      await setColor(view.getByRole('complementary',{name:'连接参数'}),[239,164,172]);
      assert.equal(await rod.locator('[data-material=soft]').getAttribute('data-color'), '#EFA4AC');
      await view.getByRole('button', {name: '关闭参数面板'}).click();
      await capture(page, `materials-selection-${theme}-${width}`);
      await view.getByRole('button',{name:'力学设置',exact:true}).tap();
      const settings=view.getByRole('complementary',{name:'力学设置'});
      const gravity=settings.getByRole('switch',{name:'启用重力'});
      const trackHeight=await gravity.evaluate(button=>{
        const style=getComputedStyle(button,'::before');
        return button.clientHeight-parseFloat(style.top)-parseFloat(style.bottom);
      });
      assert(trackHeight<=22);
      await gravity.tap();assert.equal(await gravity.getAttribute('aria-checked'),'false');
      await gravity.tap();assert.equal(await gravity.getAttribute('aria-checked'),'true');
      await settings.getByRole('button',{name:'关闭参数面板'}).tap();

      const bar = view.getByRole('group', {name: '物品栏'});
      let total = 0;
      for (let i = 0; i < 4; i++) {
        total += await bar.locator('.inventory-model').count();
        await bar.getByRole('button', {name: '下一分类'}).click();
      }
      assert.equal(total, 14);
      const validIds = await page.evaluate(() => {
        const ids = [...document.querySelectorAll('.mechanics-workbench svg [id]')].map(e => e.id);
        return new Set(ids).size === ids.length;
      });
      assert(validIds, 'scene and hotbar resources have distinct IDs');
      await capture(page, `materials-hotbar-${theme}-${width}`);
      // Save/reopen retains custom body and connector colors and exact geometry.
      await view.getByRole('button', {name: '实验文件', exact: true}).click();
      await page.getByRole('dialog').getByRole('button', {name: '保存实验', exact: true}).click();
      await page.getByRole('dialog').getByRole('button', {name: '保存', exact: true}).click();
      await page.reload(); await enter(page);
      await view.getByRole('button', {name: '实验文件', exact: true}).click();
      await page.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: /材质渲染检查/}).click();
      assert.equal(await wood.locator('[data-material=soft]').getAttribute('data-color'), '#37B9CF');
      assert.equal(await canvas.locator('[data-connection-id=rod] [data-material=soft]').getAttribute('data-color'), '#EFA4AC');
      assert.equal(await shape.getAttribute('width'), '2.35');
      // Paused appearance edits overlay the solver without resetting time or state.
      await view.getByRole('button', {name: '单步推进', exact: true}).click();
      const timeBefore = await view.locator('.mechanics-time').textContent();
      const motionBefore = await canvas.locator('[data-object-id]').evaluateAll(items => items.map(item => item.getAttribute('data-position')));
      await view.getByRole('button', {name: '场景物品', exact: true}).click();
      await view.getByRole('region', {name: '场景物品列表'}).getByRole('button', {name: /#1 刚体物块/}).click();
      await setColor(editor,[242,209,125]);
      assert.equal(await view.locator('.mechanics-time').textContent(), timeBefore);
      assert.deepEqual(await canvas.locator('[data-object-id]').evaluateAll(items => items.map(item => item.getAttribute('data-position'))), motionBefore);
      await editor.getByRole('button', {name: '关闭参数面板'}).click();
      assert.deepEqual(errors, []);

      if (width === 1280) {
        await loadFixture(page, view, true);
        await canvas.locator('[data-object-id=dense-119]').waitFor();
        assert.equal(await canvas.locator('[data-object-id]').count(), 120);
        await view.getByRole('button', {name: '开始', exact: true}).click();
        const intervals = await page.evaluate(() => new Promise(resolve => {
          const times = []; let previous = performance.now();
          const frame = now => { times.push(now - previous); previous = now;
            if (times.length === 90) resolve(times.slice(10).sort((a, b) => a - b)); else requestAnimationFrame(frame); };
          requestAnimationFrame(frame);
        }));
        await view.getByRole('button', {name: '暂停', exact: true}).click();
        assert(intervals.every(Number.isFinite));
        console.log(`120 bodies, desktop browser RAF: median ${intervals[40].toFixed(1)} ms, p95 ${intervals[76].toFixed(1)} ms (not an Android measurement)`);
        await capture(page, 'materials-120-bodies');
      }
      await page.close();
    }
    console.log('PASS: physics keyboard, polar velocity, compact gravity switch, RGB touch sliders, appearance persistence and exact silhouettes across three themes and both phone orientations.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
