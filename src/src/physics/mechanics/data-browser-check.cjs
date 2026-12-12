const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
const screenshots = process.env.MATHSPACE_MECHANICS_SCREENSHOTS;
async function enter(page) {
  const home = page.getByRole('main', {name: '慧学 首页'});
  await home.getByRole('button', {name: '物理', exact: true}).tap();
  await home.getByRole('button', {name: '力学', exact: true}).tap();
  return page.getByRole('main', {name: '二维力学实验'});
}
async function field(view, name, value) {
  const input = view.getByRole('textbox', {name, exact: true});
  await input.fill(String(value)); await input.press('Enter');
}
async function tapWorld(page, canvas, x, y) {
  const rect = await canvas.boundingBox();
  const [cx, cy, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
  await page.touchscreen.tap(rect.x + rect.width / 2 + (x - cx) * scale, rect.y + rect.height / 2 - (y - cy) * scale);
}
(async () => {
  if (screenshots) fs.mkdirSync(screenshots, {recursive: true});
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height, theme] of [[844,390,'minimal'], [390,844,'minimal'], [844,390,'cyber'], [390,844,'jelly']]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true, isMobile: true});
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(theme => localStorage.setItem('mathspace.display', JSON.stringify({theme})), theme);
      await page.goto(origin + '/?preview=1');
      let view = await enter(page);
      const playback = view.getByRole('group', {name: '模拟控制'});
      const playBox = await playback.getByRole('button', {name: '开始', exact: true}).boundingBox();
      const clockBox = await view.getByLabel('仿真时间').boundingBox();
      const fileBox = await view.getByRole('button', {name: '实验文件', exact: true}).boundingBox();
      const playbackBox = await playback.boundingBox();
      assert(Math.abs((playBox.y + playBox.height / 2) - (clockBox.y + clockBox.height / 2)) < 3);
      assert(clockBox.x >= playBox.x + playBox.width && clockBox.y < 62);
      assert(playbackBox.x + playbackBox.width <= fileBox.x, 'top controls do not overlap');
      assert.equal(await view.getByRole('button', {name: '平移视角', exact: true}).count(), 0);
      const canvas = view.getByRole('group', {name: '二维力学画布'});
      const bar = view.getByRole('group', {name: '物品栏'});
      // Create a numbered particle, edit initial conditions through normal controls.
      await bar.getByRole('button', {name: '质点小球', exact: true}).tap();
      await tapWorld(page, canvas, 1, 3);
      const particle = canvas.locator('[data-object-id][data-kind=particle]');
      assert.equal(await particle.getAttribute('data-number'), '1');
      await particle.locator('.mechanics-object-shape').tap();
      await field(view, '水平位置 x', 1.25); await field(view, '竖直位置 y', 12);
      await field(view, '水平速度 vx', 3); await field(view, '竖直速度 vy', 4);
      await view.getByRole('button', {name: '关闭参数面板'}).tap();
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '轻杆', exact: true}).tap();
      await tapWorld(page, canvas, 2, 3); await tapWorld(page, canvas, 3, 3);
      assert.equal(await canvas.locator('[data-connection-id]').getAttribute('data-number'), '2');
      await view.getByRole('button', {name: '场景物品', exact: true}).tap();
      let list = view.getByRole('region', {name: '场景物品列表'});
      await list.getByRole('button', {name: '#1 质点小球', exact: true}).waitFor();
      await list.getByRole('button', {name: '#2 轻杆', exact: true}).waitFor();
      await list.getByRole('button', {name: '关闭物品列表'}).tap();
      await view.getByRole('button', {name: '信息显示', exact: true}).tap();
      let panel = view.getByRole('region', {name: '信息显示栏'});
      assert((await panel.boundingBox()).y < 80, 'information panel starts immediately below the top row');
      const editor = view.getByRole('dialog', {name: '添加信息', exact: true});
      async function add(expression) {
        await panel.getByRole('button', {name: '添加信息', exact: true}).tap();
        await editor.getByRole('textbox', {name: '信息公式'}).fill(expression);
        await editor.getByRole('button', {name: '确认添加', exact: true}).tap();
        await editor.waitFor({state: 'hidden'});
      }
      // Use the actual on-screen function, digit, arithmetic and parenthesis keys.
      await panel.getByRole('button', {name: '添加信息', exact: true}).tap();
      for (const key of ['v()', '1', ')', '+', 'v()', '1']) await editor.getByRole('button', {name: key, exact: true}).tap();
      assert.equal(await editor.getByRole('textbox', {name: '信息公式'}).inputValue(), 'v(1)+v(1)');
      if (screenshots) await page.screenshot({path: path.join(screenshots, `data-keyboard-${theme}-${width}.png`)});
      await editor.getByRole('button', {name: '确认添加', exact: true}).tap();
      await add('a(1)'); await add('x(1)'); await add('y(1)');
      const read = expression => panel.getByLabel(expression, {exact: true});
      assert.equal(await read('v(1)+v(1)').getAttribute('data-value'), '10');
      assert.equal(await read('x(1)').getAttribute('data-value'), '1.25');
      assert.equal(await read('a(1)').getAttribute('data-value'), null);
      await view.getByRole('button', {name: '单步推进', exact: true}).tap();
      await page.waitForFunction(() => document.querySelector('[data-expression="a(1)"] output')?.getAttribute('data-value') === '9.81');
      let time = Number((await view.getByLabel('仿真时间').textContent()).replace(' s', ''));
      assert(Math.abs(Number(await read('x(1)').getAttribute('data-value')) - 1.275) < 1e-6);
      // Free motion follows y=y0+v0*t+g*t²/2, rather than a full gravity kick
      // before the position drift. Check the actual readout against that law.
      assert(Math.abs(Number(await read('y(1)').getAttribute('data-value')) - (12 + 4 / 120 - 9.81 / (2 * 120 ** 2))) < 1e-5);
      await view.getByRole('button', {name: '继续', exact: true}).tap();
      await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s','')) > .25);
      await view.getByRole('button', {name: '暂停', exact: true}).tap();
      time = Number((await view.getByLabel('仿真时间').textContent()).replace(' s', ''));
      const values = await panel.locator('output').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-value')));
      // Read values again after a renderer frame, while the solver is paused.
      await panel.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.deepEqual(await panel.locator('output').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-value'))), values);
      assert(Math.abs(Number(await read('x(1)').getAttribute('data-value')) - (1.25 + 3 * time)) < .003);
      await view.getByRole('button', {name: '重置时间', exact: true}).tap();
      assert.deepEqual(await panel.locator('output').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-value'))), values);
      await view.getByRole('button', {name: '重置实验', exact: true}).tap();
      assert.equal(await read('x(1)').getAttribute('data-value'), '1.25');
      assert.equal(await read('a(1)').getAttribute('data-value'), null);
      if (screenshots) await page.screenshot({path: path.join(screenshots, `data-panel-${theme}-${width}.png`)});
      // Deleting a body clears references visibly and never reassigns its number.
      await view.getByRole('button', {name: '场景物品', exact: true}).tap();
      await list.getByRole('button', {name: '删除 #1', exact: true}).tap();
      assert.equal(await particle.count(), 0);
      assert.equal(await read('x(1)').getAttribute('data-value'), null);
      await panel.getByText('物体 #1 不存在或为连接件', {exact: true}).first().waitFor();
      await list.getByRole('button', {name: '关闭物品列表'}).tap();
      await bar.getByRole('button', {name: '上一分类'}).tap();
      await bar.getByRole('button', {name: '刚体物块', exact: true}).tap();
      await tapWorld(page, canvas, 1, 3);
      assert.equal(await canvas.locator('[data-object-id][data-kind=box]').getAttribute('data-number'), '3');
      await view.getByRole('button', {name: '实验文件', exact: true}).tap();
      await view.getByRole('button', {name: '保存实验', exact: true}).tap();
      const save = view.getByRole('dialog', {name: '保存实验'});
      await save.getByRole('textbox', {name: '实验名称'}).fill('实时信息');
      await save.getByRole('button', {name: '保存', exact: true}).tap();
      await page.reload(); view = await enter(page);
      await view.getByRole('button', {name: '实验文件', exact: true}).tap();
      await view.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: /实时信息/}).tap();
      assert.equal(await canvas.locator('[data-object-id][data-kind=box]').getAttribute('data-number'), '3');
      await view.getByRole('button', {name: '信息显示', exact: true}).tap();
      assert.equal(await panel.locator('[data-expression]').count(), 4);
      await bar.getByRole('button', {name: '刚体物块', exact: true}).tap();
      await tapWorld(page, canvas, 2, 4);
      assert.equal(await canvas.locator('[data-object-id][data-kind=box]').last().getAttribute('data-number'), '4');
      assert.deepEqual(errors, []);
      console.log(`PASS numbers, keyboard, live physical readouts, pause/reset, deletion and save/reopen at ${width}×${height}, ${theme}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
