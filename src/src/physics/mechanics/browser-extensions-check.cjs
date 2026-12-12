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

async function field(view, label, value) {
  const input = view.getByRole('textbox', {name: label, exact: true});
  await input.fill(String(value));
  await input.press('Enter');
}

async function worldClick(canvas, x, y) {
  const rect = await canvas.boundingBox();
  const [cx, cy, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
  await canvas.click({position: {x: rect.width / 2 + (x - cx) * scale, y: rect.height / 2 - (y - cy) * scale}});
}

async function closePanel(view) {
  const close = view.getByRole('button', {name: '关闭参数面板'});
  if (await close.isVisible()) await close.click();
}

(async () => {
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    const page = await browser.newPage({viewport: {width: 1280, height: 900}, hasTouch: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/?preview=1');
    let view = await enter(page);
    const canvas = view.getByRole('group', {name: '二维力学画布'});
    const palette = view.getByRole('group', {name: '物品栏'});
    async function choose(label) {
      const button = palette.getByRole('button', {name: label, exact: true});
      for (let i = 0; i < 3 && !await button.count(); i++) {
        await palette.getByRole('button', {name: '下一分类'}).click();
      }
      await button.click();
    }
    async function place(label, x, y) {
      await choose(label);
      await worldClick(canvas, x, y);
      assert.equal(await view.getByRole('complementary').count(), 0, 'placing leaves the editor closed');
      const item = canvas.locator('[data-object-id]').last();
      if (label === '圆弧面') {
        const [px, py] = (await item.getAttribute('data-position')).split(',').map(Number);
        await worldClick(canvas, px + Math.SQRT2, py + 2 - Math.SQRT2);
      } else await item.locator('.mechanics-object-shape').click();
    }
    await place('刚体物块', -3.46, 3.46);
    const boxes = canvas.locator('[data-object-id][data-kind=box]');
    assert.deepEqual((await boxes.getAttribute('data-position')).split(',').map(Number), [-3.5, 3.5]);
    await field(view, '水平位置 x', -3);
    await field(view, '竖直位置 y', 3);
    await closePanel(view);
    await place('刚体物块', .19, 3.22);
    const far = (await boxes.last().getAttribute('data-position')).split(',').map(Number);
    assert(Math.abs(far[0] - .19) < 1e-6 && Math.abs(far[1] - 3.22) < 1e-6, 'placement far from cell edges stays precise');
    await field(view, '水平位置 x', 0);
    await field(view, '竖直位置 y', 3);
    await closePanel(view);
    await place('刚体物块', 3, 3);
    await closePanel(view);

    await place('斜面', 3, 0);
    const ramp = canvas.locator('[data-object-id][data-kind=ramp]');
    assert.equal(await ramp.locator('polygon').count(), 1);
    assert.equal(await ramp.locator('polygon').getAttribute('points'), '-2,-1 2,-1 2,1');
    assert.deepEqual((await ramp.getAttribute('data-position')).split(',').map(Number), [3, 1]);
    await field(view, '高度', 1.5);
    await field(view, '竖直位置 y', .75);
    await closePanel(view);
    await place('圆弧面', -6, .04);
    const arc = canvas.locator('[data-object-id][data-kind=arc]');
    assert.equal((await arc.getAttribute('data-position')).split(',').map(Number)[1], 0);
    assert.equal(await view.getByRole('textbox', {name: '圆心角', exact: true}).inputValue(), '90');
    await field(view, '圆弧半径', 3);
    await field(view, '圆心角', 60);
    const arcPath = await arc.locator('.mechanics-object-shape').getAttribute('d');
    assert(arcPath.startsWith('M0 0'));
    const arcEnd = arcPath.slice(arcPath.lastIndexOf('L') + 1).split(' ').map(Number);
    assert(Math.abs(arcEnd[0] - 3 * Math.sqrt(3) / 2) < 1e-9 && Math.abs(arcEnd[1] - 1.5) < 1e-9);
    await field(view, '圆心角', 90);
    await closePanel(view);

    const kinds = [['弹簧', 'spring', -3, '弹簧原长'], ['轻绳', 'rope', 0, '绳长上限'], ['轻杆', 'rod', 3, '杆长']];
    for (const [label, kind, x, lengthLabel] of kinds) {
      await choose(label);
      await worldClick(canvas, x, 6);
      if (kind !== 'spring') await worldClick(canvas, x, 5);
      const connection = canvas.locator(`[data-connection-id][data-kind=${kind}]`);
      await connection.waitFor();
      await worldClick(canvas, kind === 'spring' ? x + .5 : x, kind === 'spring' ? 6 : 5.5);
      await view.getByRole('complementary', {name: '连接参数'}).waitFor();
      if (kind === 'spring') await field(view, '旋转角度', 270);
      await field(view, lengthLabel, 3);
      if (kind === 'spring') await field(view, '弹簧实际长度', 3);
      if (kind === 'spring') {
        await field(view, '弹簧刚度', 30);
        await field(view, '阻尼系数', 2);
        await field(view, '悬挂点 x', x + .15);
        const ends = (await connection.getAttribute('data-endpoints')).split(',').map(Number);
        assert(Math.abs(ends[0] + 2.85) < 1e-6, 'off-center body attachment updates the connection endpoint');
      }
      await closePanel(view);
      {
        const target = boxes.nth(kind === 'spring' ? 0 : kind === 'rope' ? 1 : 2);
        const targetShape = target.locator('.mechanics-object-shape');
        const size = await targetShape.boundingBox();
        // The first box's center coincides with the round track's endpoint.
        await targetShape.click({position: {x: size.width * .2, y: size.height * .7}});
        // Drag just far enough to trigger the explicit endpoint attachment offer.
        const rect = await target.locator('.mechanics-object-shape').boundingBox();
        await page.mouse.move(rect.x + rect.width * .2, rect.y + rect.height * .7);
        await page.mouse.down(); await page.mouse.move(rect.x + rect.width * .2 + 7, rect.y + rect.height * .7, {steps: 4}); await page.mouse.up();
        await view.getByRole('group', {name: '连接物体'}).getByRole('button', {name: '连接', exact: true}).click();
        await closePanel(view);
      }
    }
    assert.equal(await canvas.locator('[data-connection-id]').count(), 3);
    const authoredBoxes = await boxes.evaluateAll(elements => elements.map(element => element.getAttribute('data-position').split(',').map(Number)));
    if (process.env.MATHSPACE_MECHANICS_SCREENSHOTS) {
      await page.screenshot({path: path.join(process.env.MATHSPACE_MECHANICS_SCREENSHOTS, 'mechanics-connections-desktop.png')});
    }
    await view.getByRole('button', {name: '开始', exact: true}).click();
    await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s', '')) > .3);
    await view.getByRole('button', {name: '暂停', exact: true}).click();
    for (const element of await boxes.all()) {
      assert((await element.getAttribute('data-position')).split(',').map(Number).every(Number.isFinite));
    }
    const firstMoved = (await boxes.first().getAttribute('data-position')).split(',').map(Number);
    assert(Math.hypot(firstMoved[0] - authoredBoxes[0][0], firstMoved[1] - authoredBoxes[0][1]) > .02, 'spring responds to its extension during simulation');
    const ropeEnds = (await canvas.locator('[data-connection-id][data-kind=rope]').getAttribute('data-endpoints')).split(',').map(Number);
    assert(Math.hypot(ropeEnds[2] - ropeEnds[0], ropeEnds[3] - ropeEnds[1]) < 3.03, 'rope length is physically constrained');
    const rodEnds = (await canvas.locator('[data-connection-id][data-kind=rod]').getAttribute('data-endpoints')).split(',').map(Number);
    assert(Math.abs(Math.hypot(rodEnds[2] - rodEnds[0], rodEnds[3] - rodEnds[1]) - 3) < .03, 'rod holds its endpoint distance');
    await view.getByRole('button', {name: '重置实验'}).click();
    assert.deepEqual((await boxes.first().getAttribute('data-position')).split(',').map(Number), authoredBoxes[0]);
    assert.equal(await canvas.locator('[data-connection-id]').count(), 3);

    await view.getByRole('button', {name: '实验文件', exact: true}).click();
    await view.getByRole('button', {name: '保存实验', exact: true}).click();
    let dialog = page.getByRole('dialog', {name: '保存实验'});
    await dialog.getByRole('textbox', {name: '实验名称'}).fill('连接与曲面回归');
    await dialog.getByRole('button', {name: '保存', exact: true}).click();
    await page.reload();
    view = await enter(page);
    await view.getByRole('button', {name: '实验文件', exact: true}).click();
    dialog = page.getByRole('dialog', {name: '打开实验'});
    await dialog.getByRole('button', {name: /连接与曲面回归/}).click();
    assert.equal(await canvas.locator('[data-connection-id]').count(), 3);
    assert.equal(await arc.count(), 1);
    await worldClick(canvas, -3.3, 2.8);
    await view.getByRole('button', {name: '删除物体', exact: true}).click();
    assert.equal(await canvas.locator('[data-connection-id][data-kind=spring]').count(), 0, 'deleting a body removes its attached spring');
    assert.equal(await canvas.locator('[data-connection-id]').count(), 2);
    for (const viewport of [{width: 390, height: 844}, {width: 844, height: 390}]) {
      await page.setViewportSize(viewport);
      await choose('轻杆');
      await choose('轻杆');
      assert.equal(await view.getByRole('group', {name: '物品栏'}).isVisible(), true);
      const dock = await view.getByRole('group', {name: '物品栏'}).boundingBox();
      assert(dock.x >= 0 && dock.y + dock.height <= viewport.height);
    }
    if (process.env.MATHSPACE_MECHANICS_SCREENSHOTS) {
      await page.screenshot({path: path.join(process.env.MATHSPACE_MECHANICS_SCREENSHOTS, 'mechanics-connections.png')});
    }
    assert.deepEqual(errors, []);
    console.log('PASS: magnetic edge placement, free placement, triangular ramp, editable quarter arc, true spring/rope/rod, local anchors, reset, persistence and cascade deletion.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
