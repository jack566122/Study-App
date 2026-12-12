const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');

const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';

async function enter(page) {
  const home = page.getByRole('main', {name: '慧学 首页'});
  await home.getByRole('button', {name: '物理', exact: true}).click({timeout: 10000});
  await home.getByRole('button', {name: '力学', exact: true}).click({timeout: 5000});
  const workbench = page.getByRole('main', {name: '二维力学实验'});
  await workbench.waitFor({timeout: 8000});
  return workbench;
}

async function equip(view, label) {
  const bar = view.getByRole('group', {name: '物品栏'});
  return bar.getByRole('button', {name: label, exact: true});
}

const position = async locator => (await locator.getAttribute('data-position')).split(',').map(Number);
const time = async workbench => Number((await workbench.getByLabel('仿真时间').textContent()).replace(' s', ''));

async function numberField(workbench, label, value) {
  const field = workbench.getByRole('textbox', {name: label, exact: true});
  await field.fill(String(value));
  await field.press('Enter');
}

async function touchGesture(cdp, start, end) {
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: start});
  for (let step = 1; step <= 10; step++) {
    const t = step / 10;
    const touchPoints = start.map((point, index) => ({
      id: point.id, x: point.x + t * (end[index].x - point.x), y: point.y + t * (end[index].y - point.y),
    }));
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints});
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}

(async () => {
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/?preview=1');
    let workbench = await enter(page);
    const canvas = workbench.getByRole('group', {name: '二维力学画布'});
    const palette = workbench.getByRole('group', {name: '物品栏'});
    const block = canvas.locator('[data-object-id][data-kind=box]');
    const ball = canvas.locator('[data-object-id][data-kind=circle]');
    await palette.getByRole('button', {name: '刚体物块', exact: true}).tap();
    const rect = await canvas.boundingBox();
    const [cameraX, cameraY, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
    await canvas.tap({position: {x: rect.width / 2 + (.46 - cameraX) * scale, y: rect.height / 2 - (4.46 - cameraY) * scale}});
    await block.waitFor();
    assert.equal(await workbench.getByRole('complementary').count(), 0);
    await block.locator('.mechanics-object-shape').tap();
    assert.deepEqual(await position(block), [.5, 4.5]);

    const inspector = workbench.getByRole('complementary', {name: '物体参数'});
    await inspector.waitFor();
    await numberField(workbench, '水平位置 x', 2.35);
    await numberField(workbench, '竖直位置 y', 1.2);
    await numberField(workbench, '宽度', 1.5);
    await numberField(workbench, '摩擦系数', .2);
    await numberField(workbench, '弹性系数', .8);
    const rotate = inspector.getByRole('slider', {name: '旋转'});
    await rotate.press('End');
    assert.equal(await rotate.inputValue(), '180');
    await numberField(workbench, '旋转角度', 12);
    assert.deepEqual(await position(block), [2.35, 1.2]);
    assert.equal(await block.locator('rect').getAttribute('width'), '1.5');
    assert.match(await block.getAttribute('transform'), /rotate\(12\)/);
    await inspector.getByRole('button', {name: '复制物体'}).tap();
    assert.equal(await block.count(), 2);
    await inspector.getByRole('button', {name: '删除物体'}).tap();
    assert.equal(await block.count(), 1);
    await workbench.getByRole('button', {name: '力学设置'}).tap();
    const settings = workbench.getByRole('complementary', {name: '力学设置'});
    await settings.getByRole('checkbox', {name: '靠近时吸附边缘'}).uncheck();
    assert.equal(await settings.getByRole('checkbox', {name: '靠近时吸附边缘'}).isChecked(), false);
    const speed = workbench.getByRole('combobox', {name: '模拟速度'});
    await speed.tap();
    await speed.press('ArrowDown');
    await speed.press('Enter');
    assert.match(await speed.textContent(), /2×/);
    assert.equal(await workbench.locator('.mechanics-header').getByRole('combobox', {name: '模拟速度'}).count(), 0);
    await settings.getByRole('button', {name: '关闭参数面板'}).tap();
    await workbench.getByRole('button', {name: '开始', exact: true}).tap();
    await workbench.getByRole('button', {name: '力学设置'}).tap();
    assert.equal(await settings.getByRole('checkbox', {name: '靠近时吸附边缘'}).isDisabled(), true);
    assert.equal(await settings.getByRole('checkbox', {name: '显示坐标网格'}).isEnabled(), true);
    await settings.getByRole('checkbox', {name: '显示坐标网格'}).uncheck();
    assert.equal(await canvas.locator('.mechanics-axis').count(), 0);
    await settings.getByRole('checkbox', {name: '显示坐标网格'}).check();
    await settings.getByRole('button', {name: '关闭参数面板'}).tap();
    await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s', '')) >= .25);
    assert.equal(await palette.getByRole('button', {name: '刚体物块', exact: true}).isDisabled(), true);
    await workbench.getByRole('button', {name: '重置时间', exact: true}).tap();
    assert.equal(await time(workbench), 0);
    await workbench.getByRole('button', {name: '继续', exact: true}).waitFor();
    const frozenAtZero = await position(block);
    assert.notDeepEqual(frozenAtZero, [2.35, 1.2], 'clock reset does not restore authored positions');
    await page.waitForTimeout(150);
    assert.equal(await time(workbench), 0);
    assert.deepEqual(await position(block), frozenAtZero);
    await workbench.getByRole('button', {name: '继续', exact: true}).tap();
    await page.waitForFunction(() => Number(document.querySelector('.mechanics-time').textContent.replace(' s', '')) >= .1);
    await workbench.getByRole('button', {name: '暂停', exact: true}).tap();
    const paused = await time(workbench);
    const pausedPosition = await position(block);
    await page.waitForTimeout(120);
    assert.equal(await time(workbench), paused);
    assert.deepEqual(await position(block), pausedPosition);
    await block.locator('rect').tap();
    await numberField(workbench, '竖直位置 y', 3);
    assert.equal((await position(block))[1], 3);
    await workbench.getByRole('button', {name: '单步推进'}).tap();
    assert((await time(workbench)) > paused);
    await workbench.getByRole('button', {name: '继续', exact: true}).tap();
    await page.waitForFunction(last => Number(document.querySelector('.mechanics-time').textContent.replace(' s', '')) > last + .08, paused);
    await workbench.getByRole('button', {name: '重置实验'}).tap();
    assert.deepEqual(await position(block), [2.35, 1.2]);
    assert.equal(await time(workbench), 0);
    if (await inspector.isVisible()) await inspector.getByRole('button', {name: '关闭参数面板'}).tap();

    await workbench.getByRole('button', {name: '实验文件', exact: true}).tap();
    await workbench.getByRole('button', {name: '保存实验', exact: true}).tap();
    let dialog = page.getByRole('dialog', {name: '保存实验'});
    await dialog.getByRole('textbox', {name: '实验名称'}).fill('位移测试');
    await dialog.getByRole('button', {name: '保存', exact: true}).tap();
    await dialog.waitFor({state: 'hidden'});
    await page.reload();
    workbench = await enter(page);
    await workbench.getByRole('button', {name: '实验文件', exact: true}).tap();
    dialog = page.getByRole('dialog', {name: '打开实验'});
    await dialog.getByRole('button', {name: /位移测试/}).tap();
    assert.deepEqual(await position(block), [2.35, 1.2]);
    await workbench.getByRole('button', {name: '力学设置'}).tap();
    assert.equal(await settings.getByRole('textbox', {name: '地面摩擦系数', exact: true}).inputValue(), '0.55');
    assert.equal(await settings.getByRole('textbox', {name: '地面弹性系数', exact: true}).inputValue(), '1');
    assert.equal(await settings.getByRole('checkbox', {name: '靠近时吸附边缘'}).isChecked(), false);
    await settings.getByRole('button', {name: '关闭参数面板'}).tap();

    const cdp = await page.context().newCDPSession(page);
    const particleButton = await equip(workbench, '质点小球');
    await particleButton.scrollIntoViewIfNeeded();
    const p = await particleButton.boundingBox();
    const s = await canvas.boundingBox();
    await touchGesture(cdp, [{id: 1, x: p.x + p.width / 2, y: p.y + p.height / 2}], [{x: s.x + 160, y: s.y + 160}]);
    const particle = canvas.locator('[data-object-id][data-kind=particle]');
    await particle.waitFor({timeout: 4000});
    await particle.click();

    const panel = await inspector.boundingBox();
    await particleButton.scrollIntoViewIfNeeded();
    const itemOverPanel = await particleButton.boundingBox();
    await touchGesture(cdp, [{id: 1, x: itemOverPanel.x + itemOverPanel.width / 2, y: itemOverPanel.y + itemOverPanel.height / 2}],
      [{x: panel.x + panel.width * .5, y: panel.y + panel.height * .5}]);
    assert.equal(await particle.count(), 1, 'dropping on the panel does not place an object behind it');
    // Use a mouse click after raw CDP gestures, whose compatibility-click state differs from native taps.
    await inspector.getByRole('button', {name: '关闭参数面板'}).click();
    await inspector.waitFor({state: 'hidden'});
    const particleStart = await position(particle);
    await particle.click();
    const particleShape = await particle.locator('.mechanics-object-shape').boundingBox();
    const touchX = particleShape.x + particleShape.width / 2;
    const touchY = particleShape.y + particleShape.height / 2;
    await touchGesture(cdp, [{id: 1, x: touchX, y: touchY}], [{x: touchX + 54, y: touchY}]);
    const draggedParticle = await position(particle);
    assert(Math.abs(draggedParticle[0] - particleStart[0] - 1) < .03,
      `object drags by one meter: ${particleStart} → ${draggedParticle}, pointer ${touchX},${touchY}`);
    await inspector.getByRole('button', {name: '关闭参数面板'}).click();
    await inspector.waitFor({state: 'hidden'});
    const oldScale = Number((await canvas.getAttribute('data-camera')).split(',')[2]);
    const pinchY = s.y + 150;
    await touchGesture(cdp, [{id: 1, x: s.x + 130, y: pinchY}, {id: 2, x: s.x + 230, y: pinchY}],
      [{x: s.x + 90, y: pinchY}, {x: s.x + 270, y: pinchY}]);
    await page.waitForFunction(scale => Number(document.querySelector('.mechanics-canvas').dataset.camera.split(',')[2]) > scale * 1.4, oldScale);
    await workbench.getByRole('button', {name: '恢复视角'}).tap();

    await page.setViewportSize({width: 844, height: 390});
    const paletteBall = await equip(workbench, '刚体小球');
    await paletteBall.scrollIntoViewIfNeeded();
    await palette.evaluate(element => new Promise(resolve => {
      let previous = element.scrollLeft, stableFrames = 0;
      function settle() {
        stableFrames = element.scrollLeft === previous ? stableFrames + 1 : 0;
        previous = element.scrollLeft;
        if (stableFrames >= 6) resolve();
        else requestAnimationFrame(settle);
      }
      requestAnimationFrame(settle);
    }));
    await paletteBall.hover();
    const item = await paletteBall.boundingBox();
    const stage = await canvas.boundingBox();
    await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * .35, stage.y + stage.height * .30, {steps: 8});
    await page.mouse.up();
    await ball.waitFor();
    assert.equal(await inspector.count(), 0);
    const beforePan = await canvas.getAttribute('data-camera');
    assert.equal(await workbench.getByRole('button', {name: '平移视角', exact: true}).count(), 0);
    const view = await canvas.boundingBox();
    await page.mouse.move(view.x + 25, view.y + 90);
    await page.mouse.down();
    await page.mouse.move(view.x + 100, view.y + 105, {steps: 5});
    await page.mouse.up();
    await page.waitForFunction(old => document.querySelector('.mechanics-canvas').dataset.camera !== old, beforePan);
    const beforeZoom = await canvas.getAttribute('data-camera');
    await page.mouse.wheel(0, -400);
    await page.waitForFunction(old => document.querySelector('.mechanics-canvas').dataset.camera !== old, beforeZoom);
    assert.deepEqual(await position(block), [2.35, 1.2]);

    await workbench.getByRole('button', {name: '返回首页'}).click();
    const home = page.getByRole('main', {name: '慧学 首页'});
    await home.getByRole('button', {name: '力学', exact: true}).waitFor();
    await page.goForward();
    await workbench.waitFor();
    assert.equal(await ball.count(), 1);
    await page.goBack();
    for (const subject of ['英语', 'AI']) {
      await home.getByRole('button', {name: subject, exact: true}).click();
      await home.getByRole('region', {name: subject + '预留页面'}).waitFor();
    }
    await home.getByRole('button', {name: '数学', exact: true}).click();
    assert.equal(await home.getByRole('navigation', {name: '数学模块'}).getByRole('button').count(), 9);
    await home.getByRole('button', {name: '函数与方程', exact: true}).click();
    await page.getByRole('button', {name: '返回首页'}).click();
    await home.getByRole('navigation', {name: '数学模块'}).waitFor();
    assert.deepEqual(errors, []);
    const layouts = [
      {theme: 'minimal', width: 320, height: 684}, {theme: 'jelly', width: 390, height: 844},
      {theme: 'cyber', width: 844, height: 390}, {theme: 'minimal', width: 1280, height: 900},
    ];
    for (const {theme, width, height} of layouts) {
      const client = await browser.newPage({viewport: {width, height}, hasTouch: width < 1000, isMobile: width < 1000});
      try {
        await client.addInitScript(theme => localStorage.setItem('mathspace.display', JSON.stringify({theme})), theme);
        await client.goto(origin + '/?preview=1');
        const view = await enter(client);
        assert.equal(await client.locator('.themed-workspace').getAttribute('data-theme'), theme);
        assert.equal(await view.locator('.mechanics-header h1').count(), 0);
        assert.equal(await view.getByText('未命名实验', {exact: true}).count(), 0);
        assert.equal(await view.getByRole('button', {name: '主题设置'}).count(), 0);
        assert.equal(await view.getByRole('button', {name: '世界设置'}).count(), 0);
        const localSettings = view.getByRole('button', {name: '力学设置'});
        assert.equal(await localSettings.count(), 1);
        assert.equal(await view.locator('.mechanics-header').getByRole('button', {name: '力学设置'}).count(), 1);
        const tools = view.getByRole('group', {name: '画布工具'});
        assert.equal(await tools.getByRole('button').count(), 2);
        await localSettings.click();
        const world = view.getByRole('complementary', {name: '力学设置'});
        assert.equal(await localSettings.getAttribute('aria-expanded'), 'true');
        assert.equal(await world.getByRole('combobox', {name: '模拟速度'}).count(), 1);
        assert.equal(await view.locator('.mechanics-header').getByRole('combobox').count(), 0);
        const gravityToggle = world.getByRole('switch', {name: '启用重力'});
        await numberField(view, '重力加速度', 7.5);
        await gravityToggle.click();
        assert.equal(await gravityToggle.getAttribute('aria-checked'), 'false');
        assert.equal(await gravityToggle.textContent(), '关');
        assert.equal(await world.getByRole('textbox', {name: '重力加速度', exact: true}).count(), 0);
        assert.equal(await world.getByRole('textbox', {name: '重力方向', exact: true}).count(), 0);
        assert.equal(await world.getByText('0° 向右，逆时针为正').count(), 0);
        await gravityToggle.press('Space');
        assert.equal(await gravityToggle.getAttribute('aria-checked'), 'true');
        assert.equal(await gravityToggle.textContent(), '开');
        assert.equal(await world.getByRole('textbox', {name: '重力加速度', exact: true}).inputValue(), '7.5');
        await numberField(view, '重力加速度', 9.81);
        await numberField(view, '地面摩擦系数', .25);
        await numberField(view, '地面弹性系数', .6);
        assert.equal(await world.getByRole('textbox', {name: '地面摩擦系数', exact: true}).inputValue(), '0.25');
        assert.equal(await world.getByRole('textbox', {name: '地面弹性系数', exact: true}).inputValue(), '0.6');
        await world.getByRole('checkbox', {name: '显示坐标网格'}).uncheck();
        assert.equal(await view.locator('.mechanics-axis').count(), 0);
        await world.getByRole('checkbox', {name: '显示坐标网格'}).check();
        for (const region of [view.getByRole('region', {name: '实验场景'}), world, view.getByRole('group', {name: '画布工具'}), view.getByRole('group', {name: '物品栏'})]) {
          const box = await region.boundingBox();
          assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1,
            `${theme}: clipped controls at ${width}×${height}`);
        }
        {
          const canvas = view.getByRole('group', {name: '二维力学画布'});
          const bounds = await canvas.boundingBox();
          assert(Math.abs(bounds.x) < 1 && Math.abs(bounds.y) < 1 && Math.abs(bounds.width - width) < 1,
            'canvas reaches both sides and the top in both orientations');
          assert.equal(await view.getByRole('button', {name: '实验文件', exact: true}).count(), 1);
          const layout = await canvas.evaluate(element => ({
            border: getComputedStyle(element.parentElement).borderWidth,
            radius: getComputedStyle(element.parentElement).borderRadius,
          }));
          assert.equal(layout.border, '0px');
          assert.equal(layout.radius, '0px');
        }
        if (height > width && width <= 680) {
          const panel = await world.boundingBox();
          const canvas = await view.getByRole('group', {name: '二维力学画布'}).boundingBox();
          assert(panel.width > width - 20 && panel.y > canvas.height * .3,
            'portrait editor spans the bottom of the canvas');
          const hotbar = await view.getByRole('group', {name: '物品栏'}).boundingBox();
          assert(panel.y + panel.height < hotbar.y, 'portrait editor clears the floating hotbar');
          await numberField(view, '重力加速度', 8);
          assert.equal(await world.getByRole('textbox', {name: '重力加速度'}).inputValue(), '8');
          await numberField(view, '重力加速度', 9.81);
        }
        if (width > height) {
          const panel = await world.boundingBox();
          const canvas = await view.getByRole('group', {name: '二维力学画布'}).boundingBox();
          assert(panel.x <= 10 && panel.y <= 12 && panel.height > canvas.height * .65,
            'landscape editor uses the left edge and full available height');
        }
        const clock = await view.getByLabel('仿真状态').boundingBox();
        const toolbar = await view.getByRole('group', {name: '画布工具'}).boundingBox();
        assert(clock.x + clock.width <= toolbar.x, `${theme}: toolbar overlaps the clock at ${width}×${height}`);
        assert.equal(await world.getByRole('textbox', {name: '重力加速度'}).inputValue(), '9.81');
        if (process.env.MATHSPACE_MECHANICS_SCREENSHOTS) {
          await client.screenshot({path: path.join(process.env.MATHSPACE_MECHANICS_SCREENSHOTS, `mechanics-${theme}-${width}.png`)});
        }
        const closeEditor = world.getByRole('button', {name: '关闭参数面板'});
        if (width < 1000) await closeEditor.tap();
        else await closeEditor.click();
        await world.waitFor({state: 'hidden'});
      } finally {
        await client.close();
      }
    }
    console.log('PASS: navigation, scene editing, playback, persistence, touch placement/drag/pinch, mouse pan/zoom, three themes and four layouts.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
