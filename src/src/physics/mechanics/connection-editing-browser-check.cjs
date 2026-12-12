const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
const screenshots = process.env.MATHSPACE_MECHANICS_SCREENSHOTS;
const near = (actual, expected, tolerance = .015) => assert(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);
async function world(canvas, x, y) {
  const rect = await canvas.boundingBox();
  const [cx, cy, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
  return {x: rect.x + rect.width / 2 + (x - cx) * scale, y: rect.y + rect.height / 2 - (y - cy) * scale};
}
async function touchDrag(cdp, from, to, cancel = false, onSegment) {
  const points = Array.isArray(to) ? to : [to];
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{id: 1, ...from}]});
  for (const [index, point] of points.entries()) {
    for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{id: 1,
      x: from.x + (point.x - from.x) * i / 12, y: from.y + (point.y - from.y) * i / 12}]});
    from = point;
    await onSegment?.(index);
  }
  await cdp.send('Input.dispatchTouchEvent', {type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: []});
}
async function field(view, name, value) {
  const input = view.getByRole('textbox', {name, exact: true});
  await input.fill(String(value)); await input.press('Enter');
}
async function close(view) {
  await view.getByRole('button', {name: '关闭参数面板'}).click();
  await view.getByRole('complementary').waitFor({state: 'hidden'});
}
async function ends(link) { return (await link.getAttribute('data-endpoints')).split(',').map(Number); }

(async () => {
  if (screenshots) fs.mkdirSync(screenshots, {recursive: true});
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height, theme] of [[844, 390, 'minimal'], [390, 844, 'minimal'], [844, 390, 'cyber'], [390, 844, 'jelly']]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true, isMobile: true});
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(theme => localStorage.setItem('mathspace.display', JSON.stringify({theme})), theme);
      const cdp = await page.context().newCDPSession(page);
      await page.goto(origin + '/?preview=1');
      const home = page.getByRole('main', {name: '慧学 首页'});
      await home.getByRole('button', {name: '物理', exact: true}).tap();
      await home.getByRole('button', {name: '力学', exact: true}).tap();
      const view = page.getByRole('main', {name: '二维力学实验'});
      const canvas = view.getByRole('group', {name: '二维力学画布'});
      const bar = view.getByRole('group', {name: '物品栏'});
      const x = width > height ? 2 : -1, y = width > height ? 3 : 7;
      const tap = async (x, y) => { const p = await world(canvas, x, y); await page.touchscreen.tap(p.x, p.y); };
      await bar.getByRole('button', {name: '质点小球', exact: true}).tap();
      await tap(0, 1);
      const particle = canvas.locator('[data-object-id][data-kind=particle]');
      assert.equal(Number(await particle.locator('.mechanics-object-shape').getAttribute('r')), .5);
      await particle.locator('.mechanics-object-shape').tap();
      assert.equal(await view.getByRole('textbox', {name: '旋转角度', exact: true}).count(), 0);
      assert.equal(await view.getByRole('textbox', {name: '角速度', exact: true}).count(), 0);
      await close(view);
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '轻杆', exact: true}).tap();
      await tap(x + .06, y + .04);
      assert.equal(await canvas.locator('[data-connection-id]').count(), 0, 'first tap only sets the suspension');
      await tap(x + .06, y + .04);
      assert.equal(await canvas.locator('[data-connection-id]').count(), 0, 'coincident second tap does not create a zero-length rod');
      await tap(x + 2.04, y + .06);
      const rod = canvas.locator('[data-connection-id][data-kind=rod]');
      await rod.waitFor(); assert.deepEqual(await ends(rod), [x, y, x + 2, y]);
      assert.equal(await view.getByRole('complementary').count(), 0, 'placing keeps the inspector hidden');
      await tap(x + 1, y);
      await view.getByRole('complementary', {name: '连接参数'}).waitFor();
      assert.equal(await canvas.locator('[data-connection-handle=endpoint]').count(), 1, 'the terminal is the single length and rotation target');
      assert.equal(await canvas.locator('[data-connection-handle=angle], [data-connection-handle=length]').count(), 0);
      assert.equal(await view.locator('.mechanics-inspector .mechanics-field-note').count(), 0, 'connection editor has no hint text');
      near(Number(await view.getByRole('textbox', {name: '旋转角度', exact: true}).inputValue()), 0);
      const camera = await canvas.getAttribute('data-camera');
      const scale = Number(camera.split(',')[2]);
      let p = await world(canvas, x + 2, y);
      const radius = 2.25, rad = Math.PI / 6;
      const axisEnd = await world(canvas, x + radius, y);
      const arcEnd = await world(canvas, x + radius * Math.cos(rad), y + radius * Math.sin(rad));
      const extended = await world(canvas, x + 2.5 * Math.cos(rad), y + 2.5 * Math.sin(rad));
      await touchDrag(cdp, p, [axisEnd, arcEnd, extended], false, async index => {
        // Wait for Chromium's frame-aligned pointermove and React's SVG update.
        await rod.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const [ax, ay, bx, by] = await ends(rod);
        near(Number(await rod.getAttribute('data-length')), index < 2 ? radius : 2.5);
        near(Math.atan2(by - ay, bx - ax) * 180 / Math.PI, index === 0 ? 0 : 30, .35);
      });
      assert.equal(await canvas.getAttribute('data-camera'), camera, 'endpoint dragging must not pan the camera');
      near(Number(await rod.getAttribute('data-length')), 2.5);
      near(Number(await view.getByRole('textbox', {name: '旋转角度', exact: true}).inputValue()), 30, .35);
      assert.equal(await canvas.getByRole('button', {name: '移动悬挂点', exact: true}).count(), 0);
      p = await world(canvas, x, y);
      await touchDrag(cdp, p, {x: p.x, y: p.y + .5 * scale});
      let [ax, ay, bx, by] = await ends(rod);
      near(ax, x); near(ay, y - .5);
      p = await world(canvas, (ax + bx) / 2, (ay + by) / 2);
      await touchDrag(cdp, p, {x: p.x + .5 * scale, y: p.y});
      const values = await ends(rod);
      near(values[0], x + .5); near(values[1], y - .5);
      near(Number(await rod.getAttribute('data-length')), 2.5);
      near(Number(await view.getByRole('textbox', {name: '旋转角度', exact: true}).inputValue()), 30, .35);
      assert.equal(await canvas.getAttribute('data-camera'), camera, 'dragging the shaft moves the anchor instead of panning');
      p = await world(canvas, values[2], values[3]);
      await touchDrag(cdp, p, {x: p.x + scale, y: p.y}, true);
      near(Number(await rod.getAttribute('data-length')), 2.5, .02);
      // Adding a second finger abandons the tentative handle edit and starts camera zoom.
      p = await world(canvas, values[2], values[3]);
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{id: 1, ...p}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{id: 1, x: p.x + 12, y: p.y}]});
      // Keep the second finger on the canvas, clear of the right-side tools.
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{id: 1, x: p.x + 12, y: p.y}, {id: 2, x: p.x - 62, y: p.y}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{id: 1, x: p.x + 22, y: p.y}, {id: 2, x: p.x - 72, y: p.y}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      near(Number(await rod.getAttribute('data-length')), 2.5, .02);
      await view.getByRole('button', {name: '恢复视角'}).tap();
      assert.deepEqual(await ends(rod), values, 'pinch cancels the entire endpoint edit');
      const fixed = view.getByRole('switch', {name: '固定杆', exact: true});
      await fixed.tap(); assert.equal(await fixed.getAttribute('aria-checked'), 'true');
      assert.equal((await fixed.textContent()).trim(), '开');
      await fixed.evaluate(button => Promise.allSettled(button.getAnimations({subtree: true}).map(animation => animation.finished)));
      if (screenshots) await page.screenshot({path: path.join(screenshots, `connection-edit-${theme}-${width}.png`)});
      await close(view);
      // Rope uses the same two-tap workflow and exact angle convention.
      await bar.getByRole('button', {name: '轻绳', exact: true}).tap();
      await tap(x + .06, y + .04);
      const rope = canvas.locator('[data-connection-id][data-kind=rope]');
      assert.equal(await rope.count(), 0);
      await tap(x + .04, y - 1.94);
      await rope.waitFor();
      assert.deepEqual(await ends(rope), [x, y, x, y - 2]);
      await tap(x, y - .5);
      p = await world(canvas, x, y - 2);
      await touchDrag(cdp, p, {x: p.x, y: p.y - .5 * scale});
      near(Number(await rope.getAttribute('data-length')), 1.5);
      near(Number(await view.getByRole('textbox', {name: '旋转角度', exact: true}).inputValue()), 270);
      await field(view, '旋转角度', 450);
      await page.waitForFunction(() => Array.from(document.querySelectorAll('.mechanics-number-field')).some(field => field.querySelector('label')?.textContent === '旋转角度' && Number(field.querySelector('input').value) === 90));
      near(Number(await view.getByRole('textbox', {name: '旋转角度', exact: true}).inputValue()), 90);
      near(Number(await rope.getAttribute('data-length')), 1.5);
      await view.getByRole('switch', {name: '固定绳', exact: true}).tap();
      await close(view);
      await view.getByRole('button', {name: '实验文件', exact: true}).tap();
      await view.getByRole('button', {name: '保存实验', exact: true}).tap();
      const save = page.getByRole('dialog', {name: '保存实验'});
      await save.getByRole('textbox', {name: '实验名称'}).fill('绳杆角度');
      await save.getByRole('button', {name: '保存', exact: true}).tap();
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mathspace.physics.mechanics.v1'))[0].scene);
      assert(stored.connections.every(link => link.fixed));
      assert.equal(stored.connections.find(link => link.kind === 'rope').angle, 90);
      await page.reload();
      await home.getByRole('button', {name: '物理', exact: true}).tap(); await home.getByRole('button', {name: '力学', exact: true}).tap();
      await view.getByRole('button', {name: '实验文件', exact: true}).tap();
      await page.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: /绳杆角度/}).tap();
      near(Number(await rod.getAttribute('data-length')), 2.5);
      near(Number(await rope.getAttribute('data-length')), 1.5);
      await view.getByRole('button', {name: '开始', exact: true}).tap();
      assert.equal(await canvas.locator('[data-connection-handle]').count(), 0, 'running never exposes edit handles');
      await view.getByRole('button', {name: '暂停', exact: true}).tap();
      // A spring is placed with one tap, horizontally at the current grid size.
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '弹簧', exact: true}).tap();
      await tap(x - .5, y - .5);

      const spring = canvas.locator('[data-kind=spring][data-connection-id]');
      assert.equal(await spring.getAttribute('data-free-end'), 'true');
      assert.deepEqual(await ends(spring), [x - .5, y - .5, x + .5, y - .5]);
      assert.equal(await view.getByRole('complementary').count(), 0);
      await tap(x, y - .5);
      await view.getByRole('textbox', {name: '弹簧刚度', exact: true}).waitFor();
      p = await world(canvas, x + .5, y - .5);
      await touchDrag(cdp, p, {x: p.x + .25 * scale, y: p.y});
      near(Number(await spring.getAttribute('data-length')), 1);
      near(Number(await view.getByRole('textbox', {name: '弹簧实际长度', exact: true}).inputValue()), 1.25);
      await field(view, '旋转角度', 0);
      await field(view, '悬挂点 x', x - 1);
      await field(view, '弹簧刚度', 35);
      await field(view, '阻尼系数', 3);
      const springEnds = await ends(spring);
      near(springEnds[2] - springEnds[0], 1.25);
      near(springEnds[3] - springEnds[1], 0);
      await close(view);
      // Ground fills every visible pixel below y=0 after panning.
      await touchDrag(cdp, {x: 30, y: 180}, {x: 30, y: 80});
      const grass = canvas.locator('[data-ground-layer=grass]');
      const soil = canvas.locator('[data-ground-layer=soil]');
      assert.equal(Number(await grass.getAttribute('y')) + Number(await grass.getAttribute('height')), 0);
      const soilBox = await soil.boundingBox(), canvasBox = await canvas.boundingBox();
      assert(soilBox.x <= canvasBox.x + .1 && soilBox.x + soilBox.width >= canvasBox.x + canvasBox.width - .1);
      assert(soilBox.y + soilBox.height >= canvasBox.y + canvasBox.height);
      if (screenshots) await page.screenshot({path: path.join(screenshots, `ground-spring-${theme}-${width}.png`)});
      assert.deepEqual(errors, []);
      console.log(`PASS continuous connector editing, hanging spring, grass/soil ground, cancel and save/reopen at ${width}×${height}, ${theme}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
