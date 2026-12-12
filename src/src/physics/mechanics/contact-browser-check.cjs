const assert = require('node:assert/strict');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';
async function input(view, label, value) {
  const field = view.getByRole('textbox', {name: label, exact: true});
  await field.fill(String(value)); await field.press('Enter');
}
(async () => {
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height] of [[844, 390], [390, 844]]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true});
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(origin + '/?preview=1');
      const home = page.getByRole('main', {name: '慧学 首页'});
      await home.getByRole('button', {name: '物理', exact: true}).click();
      await home.getByRole('button', {name: '力学', exact: true}).click();
      const view = page.getByRole('main', {name: '二维力学实验'});
      const canvas = view.getByRole('group', {name: '二维力学画布'});
      await canvas.waitFor();
      await view.getByRole('group', {name: '物品栏'}).getByRole('button', {name: '刚体小球', exact: true}).click();
      const [cx, cy, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
      await canvas.click({position: {x: width / 2 + (2 - cx) * scale, y: height / 2 - (4 - cy) * scale}});
      const ball = canvas.locator('[data-object-id][data-kind=circle]');
      await ball.locator('.mechanics-object-shape').click();
      await input(view, '弹性系数', 1);
      await view.getByRole('button', {name: '关闭参数面板'}).click();
      await view.getByRole('button', {name: '力学设置'}).click();
      await input(view, '地面弹性系数', 0);
      const speed = view.getByRole('combobox', {name: '模拟速度'});
      await speed.click(); await speed.press('End'); await speed.press('Enter');
      await view.getByRole('button', {name: '关闭参数面板'}).click();
      await view.getByRole('button', {name: '开始', exact: true}).click();
      await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s', '')) > 4, {timeout: 10000});
      const heights = await page.evaluate(() => new Promise(resolve => {
        const values = []; let count = 0;
        function sample() {
          values.push(Number(document.querySelector('[data-object-id][data-kind=circle]').dataset.position.split(',')[1]));
          if (++count >= 60) resolve(values); else requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      }));
      await view.getByRole('button', {name: '暂停', exact: true}).click();
      assert(Math.max(...heights) < .53 && Math.min(...heights) > .48, `repeated rebound detected: ${Math.min(...heights)}..${Math.max(...heights)}`);
      assert.deepEqual(errors, []);
      console.log(`PASS zero-elasticity ground + fully elastic ball settles at ${width}×${height}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
