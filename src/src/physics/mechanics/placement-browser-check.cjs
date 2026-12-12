const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
const screenshots = process.env.MATHSPACE_MECHANICS_SCREENSHOTS;
async function worldPoint(canvas, x, y) {
  const rect = await canvas.boundingBox();
  const [cx, cy, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
  return {x: rect.x + rect.width / 2 + (x - cx) * scale, y: rect.y + rect.height / 2 - (y - cy) * scale};
}
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(to.x, to.y, {steps: 12}); await page.mouse.up();
}
async function field(view, name, value) {
  const input = view.getByRole('textbox', {name, exact: true});
  await input.fill(String(value)); await input.press('Enter');
}
(async () => {
  if (screenshots) fs.mkdirSync(screenshots, {recursive: true});
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height, theme] of [[844, 390, 'minimal'], [390, 844, 'minimal'], [844, 390, 'cyber'], [390, 844, 'jelly']]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true});
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(theme => localStorage.setItem('mathspace.display', JSON.stringify({theme})), theme);
      await page.goto(origin + '/?preview=1');
      const home = page.getByRole('main', {name: '慧学 首页'});
      await home.getByRole('button', {name: '物理', exact: true}).click();
      await home.getByRole('button', {name: '力学', exact: true}).click();
      const view = page.getByRole('main', {name: '二维力学实验'});
      const canvas = view.getByRole('group', {name: '二维力学画布'});
      const bar = view.getByRole('group', {name: '物品栏'});
      await canvas.waitFor();
      const close = async () => {
        const button = view.getByRole('button', {name: '关闭参数面板'});
        if (await button.isVisible()) { await button.click(); await view.getByRole('complementary').waitFor({state: 'hidden'}); }
      };
      // Place a ball without entering editing. Its first drag pans, not moves.
      await bar.getByRole('button', {name: '刚体小球', exact: true}).tap();
      await page.mouse.click(...Object.values(await worldPoint(canvas, 1, 2.3)));
      const ball = canvas.locator('[data-object-id][data-kind=circle]').first();
      await ball.waitFor();
      assert.equal(await view.getByRole('complementary').count(), 0);
      const original = await ball.getAttribute('data-position');
      let p = await worldPoint(canvas, 1, 2.3);
      await drag(page, p, {x: p.x + 22, y: p.y});
      assert.equal(await ball.getAttribute('data-position'), original, 'unselected objects cannot be manually moved');
      await view.getByRole('button', {name: '恢复视角'}).click();
      await ball.locator('.mechanics-object-shape').tap();
      await view.getByRole('complementary', {name: '物体参数'}).waitFor();
      await field(view, '水平位置 x', 2); await field(view, '竖直位置 y', 2.3);
      await close();
      if (height > width) await drag(page, {x: 20, y: 350}, {x: 20, y: 130});

      // Two world taps determine a hanging rope without requiring a second body.
      const hangingX = width > height ? 3 : 1;
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '轻绳', exact: true}).tap();
      p = await worldPoint(canvas, hangingX, 4);
      await page.mouse.click(p.x, p.y);
      assert.equal(await canvas.locator('[data-connection-id][data-kind=rope]').count(), 0);
      p = await worldPoint(canvas, hangingX, 3); await page.mouse.click(p.x, p.y);
      const rope = canvas.locator('[data-connection-id][data-kind=rope]');
      await rope.waitFor();
      assert.equal(await rope.getAttribute('data-free-end'), 'true');
      assert.equal(Number(await rope.getAttribute('data-length')), 1);
      assert.equal(await view.getByRole('complementary').count(), 0);
      const ends = (await rope.getAttribute('data-endpoints')).split(',').map(Number);
      assert.deepEqual(ends, [hangingX, 4, hangingX, 3]);
      p = await worldPoint(canvas, hangingX, 3.5);
      await page.mouse.click(p.x, p.y);
      await field(view, '绳长上限', 1.4);
      assert.equal(Number(await rope.getAttribute('data-length')), 1.4);
      // Pull the physical endpoint along the rope direction.
      let endpoint = await worldPoint(canvas, hangingX, 2.6);
      const scale = Number((await canvas.getAttribute('data-camera')).split(',')[2]);
      await drag(page, endpoint, {x: endpoint.x, y: endpoint.y + .3 * scale});
      assert(Math.abs(Number(await rope.getAttribute('data-length')) - 1.7) < .02);
      await field(view, '绳长上限', 1); await close();

      // Move a selected body to the endpoint; dismiss, then confirm explicitly.
      await ball.locator('.mechanics-object-shape').click();
      await field(view, '水平位置 x', hangingX); await field(view, '竖直位置 y', 1.7);
      p = await worldPoint(canvas, hangingX, 1.7);
      endpoint = await worldPoint(canvas, hangingX, 2.5);
      await drag(page, p, endpoint);
      const prompt = view.getByRole('group', {name: '连接物体'});
      await prompt.waitFor();
      await prompt.getByRole('button', {name: '取消', exact: true}).click();
      assert.equal(await rope.getAttribute('data-free-end'), 'true');
      p = await worldPoint(canvas, hangingX, 2.5);
      await drag(page, p, {x: p.x + 8, y: p.y});
      await prompt.waitFor();
      await prompt.getByRole('button', {name: '连接', exact: true}).click();
      assert.equal(await rope.getAttribute('data-free-end'), null);
      const attachedEnds = (await rope.getAttribute('data-endpoints')).split(',').map(Number);
      assert(Math.abs(attachedEnds[2] - hangingX) < 1e-8 && Math.abs(attachedEnds[3] - 3) < 1e-8,
        'attachment must align the body immediately, before the solver can correct it');
      await close();
      await view.getByRole('button', {name: '开始', exact: true}).click();
      await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s', '')) > .2);
      await view.getByRole('button', {name: '暂停', exact: true}).click();
      const connected = (await rope.getAttribute('data-endpoints')).split(',').map(Number);
      assert(Math.hypot(connected[2] - connected[0], connected[3] - connected[1]) < 1.03);
      const pausedTime = await view.getByLabel('仿真时间').textContent();
      const bodyBefore = (await ball.getAttribute('data-position')).split(',').map(Number);
      p = await worldPoint(canvas, hangingX, 3.6); await page.mouse.click(p.x, p.y);
      await field(view, '悬挂点 x', hangingX + .5);
      let movedBody = (await ball.getAttribute('data-position')).split(',').map(Number);
      assert(Math.abs(movedBody[0] - bodyBefore[0] - .5) < 1e-7);
      assert(Math.abs(movedBody[1] - bodyBefore[1]) < 1e-7);
      assert.equal(Number(await rope.getAttribute('data-length')), 1);
      await field(view, '旋转角度', 300); await field(view, '绳长上限', 1.2);
      const edited = (await rope.getAttribute('data-endpoints')).split(',').map(Number);
      assert(Math.abs(edited[2] - edited[0] - .6) < 1e-7);
      assert(Math.abs(edited[3] - edited[1] + 1.2 * Math.sqrt(3) / 2) < 1e-7);
      assert.equal(await view.getByLabel('仿真时间').textContent(), pausedTime);
      await close();
      await view.getByRole('button', {name: '重置实验'}).click();

      // A rod uses the same two-tap placement; saving retains free and attached items.
      await bar.getByRole('button', {name: '轻杆', exact: true}).tap();
      p = await worldPoint(canvas, -.5, 3.5); await page.mouse.click(p.x, p.y);
      p = await worldPoint(canvas, -.5, 2.5); await page.mouse.click(p.x, p.y);
      const rod = canvas.locator('[data-connection-id][data-kind=rod]');
      assert.equal(await rod.getAttribute('data-free-end'), 'true');
      // Placement wins over the generous endpoint touch target underneath it.
      await bar.getByRole('button', {name: '上一分类'}).tap();
      await bar.getByRole('button', {name: '刚体小球', exact: true}).tap();
      p = await worldPoint(canvas, -.5, 2.5); await page.mouse.click(p.x, p.y);
      const extraBall = canvas.locator('[data-object-id][data-kind=circle]').nth(1);
      await extraBall.waitFor();
      assert.equal(await view.getByRole('complementary').count(), 0);
      await prompt.getByRole('button', {name: '取消', exact: true}).click();
      assert.equal(await rod.getAttribute('data-free-end'), 'true');
      await extraBall.locator('.mechanics-object-shape').click();
      await view.getByRole('button', {name: '删除物体', exact: true}).click();
      await view.getByRole('button', {name: '实验文件', exact: true}).click();
      await view.getByRole('button', {name: '保存实验', exact: true}).click();
      await page.getByRole('dialog', {name: '保存实验'}).getByRole('textbox', {name: '实验名称'}).fill('悬挂搭建');
      await page.getByRole('dialog', {name: '保存实验'}).getByRole('button', {name: '保存', exact: true}).click();
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mathspace.physics.mechanics.v1'))[0].scene);
      assert(stored.connections.some(c => c.kind === 'rod' && c.freeEnd));
      assert(stored.connections.some(c => c.kind === 'rope' && c.b.bodyId));
      await page.reload();
      await home.getByRole('button', {name: '物理', exact: true}).click();
      await home.getByRole('button', {name: '力学', exact: true}).click();
      await view.getByRole('button', {name: '实验文件', exact: true}).click();
      await page.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: /悬挂搭建/}).click();
      assert.equal(await rod.getAttribute('data-free-end'), 'true');
      assert.equal(await rope.getAttribute('data-free-end'), null);
      if (height > width) await drag(page, {x: 20, y: 350}, {x: 20, y: 130});
      if (screenshots) await page.screenshot({path: path.join(screenshots, `placement-${theme}-${width}.png`)});

      // Placement and a subsequent edit drag both use actual ramp tangency.
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '斜面', exact: true}).tap();
      p = await worldPoint(canvas, 0, .4); await page.mouse.click(p.x, p.y);
      await canvas.locator('[data-object-id][data-kind=ramp]').waitFor();
      await bar.getByRole('button', {name: '上一分类'}).tap();
      await bar.getByRole('button', {name: '上一分类'}).tap();
      await bar.getByRole('button', {name: '刚体小球', exact: true}).tap();
      p = await worldPoint(canvas, 0, 1 + .5 * Math.sqrt(1.25) + .08); await page.mouse.click(p.x, p.y);
      const rampBall = canvas.locator('[data-object-id][data-kind=circle]').last();
      await canvas.locator('[data-object-id][data-kind=circle]').nth(1).waitFor();
      let pos = (await rampBall.getAttribute('data-position')).split(',').map(Number);
      assert(Math.abs((pos[1] - .5 * pos[0] - 1) / Math.sqrt(1.25) - .5) < 1e-8,
        JSON.stringify({pos, ramp: await canvas.locator('[data-object-id][data-kind=ramp]').getAttribute('data-position')}));
      await rampBall.locator('.mechanics-object-shape').click();
      p = await worldPoint(canvas, pos[0], pos[1]);
      await drag(page, p, {x: p.x, y: p.y - 27});
      pos = (await rampBall.getAttribute('data-position')).split(',').map(Number);
      p = await worldPoint(canvas, pos[0], pos[1]);
      endpoint = await worldPoint(canvas, 0, 1 + .5 * Math.sqrt(1.25) + .06);
      await drag(page, p, endpoint);
      pos = (await rampBall.getAttribute('data-position')).split(',').map(Number);
      assert(Math.abs((pos[1] - .5 * pos[0] - 1) / Math.sqrt(1.25) - .5) < 1e-8);
      await close();

      // Zoom far beyond old limits. New bodies follow the current 1/2/5 grid;
      // existing authored dimensions never change when the camera changes.
      await canvas.hover({position: {x: width / 2, y: height / 2}});
      await page.mouse.wheel(0, -Math.log(40) / .0015);
      await page.waitForFunction(() => Number(document.querySelector('.mechanics-canvas').dataset.camera.split(',')[2]) > 2000);
      assert.equal(Number(await canvas.getAttribute('data-grid-step')), .02);
      await bar.getByRole('button', {name: '刚体物块', exact: true}).tap();
      await canvas.tap({position: {x: width * .55, y: height * .55}});
      const box = canvas.locator('[data-object-id][data-kind=box]');
      assert.equal(Number(await box.locator('rect').getAttribute('width')), .02);
      assert.equal(Number(await ball.locator('.mechanics-object-shape').getAttribute('r')), .5);
      assert.equal(await view.getByRole('complementary').count(), 0);
      await canvas.hover({position: {x: width / 2, y: height / 2}});
      await page.mouse.wheel(0, Math.log(40000) / .0015);
      await page.waitForFunction(() => Number(document.querySelector('.mechanics-canvas').dataset.camera.split(',')[2]) < 1);
      assert(Number(await canvas.getAttribute('data-grid-step')) >= 500);
      assert.deepEqual(errors, []);
      console.log(`PASS placement, edit gating, hanging ends, attachment, simulation and decimal zoom at ${width}×${height}, ${theme}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
