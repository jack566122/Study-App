const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';

async function enter(page) {
  const home = page.getByRole('main', {name: '慧学 首页'});
  await home.getByRole('button', {name: '物理', exact: true}).click();
  await home.getByRole('button', {name: '力学', exact: true}).click();
  const view = page.getByRole('main', {name: '二维力学实验'});
  await view.waitFor();
  return view;
}
async function drag(page, from, to) {
  const a = await from.boundingBox(), b = await to.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {steps: 12});
  await page.mouse.up();
}
async function touchDrag(cdp, from, to) {
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{id: 1, ...from}]});
  for (let i = 1; i <= 12; i++) {
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [
      {id: 1, x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12},
    ]});
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}
async function capture(page, label) {
  if (process.env.MATHSPACE_MECHANICS_SCREENSHOTS) await page.screenshot({
    path: path.join(process.env.MATHSPACE_MECHANICS_SCREENSHOTS, label + '.png'),
  });
}
(async () => {
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const {width, height, theme} of [
      {width: 320, height: 684, theme: 'minimal'}, {width: 390, height: 844, theme: 'jelly'},
      {width: 844, height: 390, theme: 'cyber'}, {width: 1280, height: 900, theme: 'minimal'},
    ]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true, isMobile: width < 1000});
      try {
        const errors = []; page.on('pageerror', e => errors.push(e.message));
        await page.addInitScript(theme => localStorage.setItem('mathspace.display', JSON.stringify({theme})), theme);
        await page.goto(origin + '/?preview=1');
        let view = await enter(page);
        const canvas = view.getByRole('group', {name: '二维力学画布'});
        const bar = view.getByRole('group', {name: '物品栏'});
        const slots = bar.locator('[data-slot-index]');
        const backpack = view.getByRole('dialog', {name: '物品背包'});
        const next = bar.getByRole('button', {name: '下一分类'});
        const previous = bar.getByRole('button', {name: '上一分类'});
        const kinds = () => slots.evaluateAll(elements => elements.map(e => e.dataset.kind));
        assert.equal(await slots.count(), 3);
        assert.equal(await backpack.count(), 0);
        assert.equal(await view.getByRole('complementary').count(), 0);
        assert.deepEqual(await kinds(), ['particle','box','circle']);
        const bounds = await canvas.boundingBox();
        assert(Math.abs(bounds.x) < 1 && Math.abs(bounds.y) < 1 && Math.abs(bounds.width - width) < 1 && Math.abs(bounds.height - height) < 1, `world covers the entire viewport: ${JSON.stringify(bounds)}`);
        const barBox = await bar.boundingBox();
        assert(barBox.x >= 0 && barBox.x + barBox.width <= width);
        assert(barBox.y + barBox.height <= height && barBox.y > height - 90, 'inventory sits at the bottom');
        for (const slot of await slots.all()) {
          const rect = await slot.boundingBox();
          assert(Math.abs(rect.width - rect.height) < 1, 'every quick slot is square');
        }
        const playback = await view.getByRole('group', {name: '模拟控制'}).boundingBox();
        assert(playback.y < 50 && playback.x >= 0 && playback.x + playback.width <= width, 'playback floats at the top');
        const file = await view.getByRole('button', {name:'实验文件', exact:true}).boundingBox();
        assert(playback.x + playback.width <= file.x, 'playback clears file controls');
        await capture(page, `inventory-world-${theme}-${width}`);

        // A native touch selects a slot and the following scene tap places a real body.
        await slots.nth(1).tap();
        assert.equal(await slots.nth(1).getAttribute('aria-pressed'), 'true');
        await canvas.tap({position: {x: width * .5, y: height * .48}});
        const box = canvas.locator('[data-object-id][data-kind=box]');
        await box.waitFor();
        assert.equal(await box.count(), 1);
        const inspector = view.getByRole('complementary', {name:'物体参数'});
        assert.equal(await inspector.count(), 0);
        if (width === 844) {
          await box.locator('.mechanics-object-shape').tap();
          const position = await box.getAttribute('data-position');
          for (const [w,h] of [[390,844],[720,960],[844,390]]) {
            await page.setViewportSize({width:w, height:h});
            await page.waitForFunction(w => document.querySelector('.mechanics-canvas').clientWidth === w, w);
            const panel = await inspector.boundingBox();
            if (h > w) assert(panel.width > w - 20 && panel.y > h * .3);
            else assert(panel.x < 20 && panel.width < w / 2);
            assert.equal(await box.getAttribute('data-position'), position);
            assert(panel.y + panel.height < (await bar.boundingBox()).y);
          }
          await inspector.getByRole('button', {name:'关闭参数面板'}).tap();
        }

        const fixedBar = await bar.boundingBox();
        await canvas.hover({position: {x: width * .6, y: height * .5}});
        await page.mouse.wheel(0, -200);
        await page.waitForFunction(() => Number(document.querySelector('.mechanics-canvas').dataset.camera.split(',')[2]) > 54);
        assert.deepEqual(await bar.boundingBox(), fixedBar, 'zoom does not move inventory');

        await slots.first().tap();
        for (const [name, members] of [
          ['连接件', ['rope','rod','spring']],
          ['环境', ['ramp','wall','platform','arc','arcPlatform']],
          ['场', ['electricField','magneticField','forceField']],
          ['物体', ['particle','box','circle']],
        ]) {
          await next.tap();
          assert.equal(await bar.locator('.physics-category-name').innerText(), name);
          assert.deepEqual(await kinds(), members);
          assert.equal(await bar.locator('[aria-pressed=true]').count(), 0);
          assert.deepEqual(await bar.boundingBox(), fixedBar);
        }
        await previous.tap();
        assert.deepEqual(await kinds(), ['electricField','magneticField','forceField']);
        await next.tap();
        await next.tap();
        // Connector drag starts at an actual point in the world.
        const cdp = await page.context().newCDPSession(page);
        const rodSlot = await slots.nth(1).boundingBox();
        const boxRect = await box.locator('rect').boundingBox();
        await touchDrag(cdp, {x: rodSlot.x + rodSlot.width/2, y: rodSlot.y + rodSlot.height/2},
          {x: boxRect.x + boxRect.width/2, y: boxRect.y + boxRect.height/2});
        assert.equal(await canvas.locator('[data-connection-id][data-kind=rod]').count(), 0);
        await canvas.tap({position: {x: boxRect.x + boxRect.width/2, y: boxRect.y + boxRect.height/2 - 54}});
        await canvas.locator('[data-connection-id][data-kind=rod]').waitFor();
        assert.equal(await canvas.locator('[data-connection-id][data-kind=rod]').getAttribute('data-free-end'), 'true');
        assert.equal(await view.getByRole('complementary').count(), 0);

        await previous.tap();
        await drag(page, slots.nth(2), canvas);
        await canvas.locator('[data-object-id][data-kind=circle]').waitFor();
        assert.equal(await view.getByRole('complementary').count(), 0);

        await view.getByRole('button', {name:'开始',exact:true}).click();
        await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s','')) > .05);
        await view.getByRole('button', {name:'暂停',exact:true}).click();
        assert.equal(await box.count(), 1);
        assert.equal((await kinds())[2], 'circle', 'using an item never consumes its slot');
        await page.reload(); view = await enter(page);
        assert.deepEqual(await kinds(), ['particle','box','circle']);
        assert.equal(await view.getByRole('complementary').count(), 0);
        assert.equal(await backpack.count(), 0);
        assert.deepEqual(errors, []);
        console.log(`PASS inventory at ${width}×${height}, ${theme}`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
