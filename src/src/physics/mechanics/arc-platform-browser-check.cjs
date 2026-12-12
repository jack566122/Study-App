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
}

async function tapWorld(page, canvas, x, y) {
  const rect = await canvas.boundingBox();
  const [cx, cy, scale] = (await canvas.getAttribute('data-camera')).split(',').map(Number);
  await page.touchscreen.tap(rect.x + rect.width / 2 + (x - cx) * scale, rect.y + rect.height / 2 - (y - cy) * scale);
}

async function outline(shape, angle, requireFlatBase = false) {
  const geometry = await shape.getAttribute('d');
  assert(geometry.endsWith('Z'), 'round platform has a closed, filled contour');
  // M/L carry one pair, A ends with its endpoint after the radii and flags.
  const points = [...geometry.matchAll(/[MLA]([^MLAZ]+)/g)].map(([, args]) =>
    args.trim().split(/\s+/).slice(-2).map(Number));
  const model = shape.locator('xpath=ancestor::*[@data-object-id]');
  const [, y] = (await model.getAttribute('data-position')).split(',').map(Number);
  const radians = angle * Math.PI / 180;
  const heights = points.map(([x, localY]) => y + x * Math.sin(radians) + localY * Math.cos(radians));
  assert(Math.abs(Math.min(...heights)) < 1e-9, 'the actual rotated contour lies on y=0');
  if (requireFlatBase) assert(heights.some((height, i) => Math.abs(height) < 1e-9 && Math.abs(heights[(i + 1) % heights.length]) < 1e-9), 'one entire contour edge lies on the floor');
  return geometry;
}

(async () => {
  if (screenshots) fs.mkdirSync(screenshots, {recursive: true});
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height] of [[844, 390], [390, 844]]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true, isMobile: true});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + '/?preview=1');
      await enter(page);
      const view = page.getByRole('main', {name: '二维力学实验'});
      const canvas = view.getByRole('group', {name: '二维力学画布'});
      const bar = view.getByRole('group', {name: '物品栏'});
      await bar.getByRole('button', {name: '下一分类'}).tap();
      await bar.getByRole('button', {name: '下一分类'}).tap();
      assert(await bar.getByRole('button', {name: '圆弧面', exact: true}).isVisible());
      await bar.getByRole('button', {name: '圆弧台', exact: true}).tap();
      const x = width > height ? 4.5 : 0;
      await tapWorld(page, canvas, x, .06);
      const model = canvas.locator('[data-object-id][data-kind=arcPlatform]');
      const shape = model.locator('.mechanics-object-shape');
      await shape.waitFor();
      assert.equal(await view.getByRole('complementary').count(), 0);
      const defaultOutline = await outline(shape, 0, true);
      // Join a half-grid-high rectangle to the lower horizontal landing.
      await bar.getByRole('button', {name: '上一分类'}).tap();
      await bar.getByRole('button', {name: '上一分类'}).tap();
      await bar.getByRole('button', {name: '刚体物块', exact: true}).tap();
      await tapWorld(page, canvas, x - 1.75, .25);
      await tapWorld(page, canvas, x - 1.75, .5);
      const rectangleEditor = view.getByRole('complementary', {name: '物体参数'});
      const editRectangle = async (name, value) => {
        const field = rectangleEditor.getByRole('textbox', {name, exact: true});
        await field.fill(String(value)); await field.press('Enter');
      };
      await editRectangle('高度', .5);
      await editRectangle('水平位置 x', x - 1.75);
      await editRectangle('竖直位置 y', .25);
      await rectangleEditor.getByRole('button', {name: '关闭参数面板'}).tap();
      const rectangle = canvas.locator('[data-object-id][data-kind=box]');
      const rectPosition = (await rectangle.getAttribute('data-position')).split(',').map(Number);
      assert.equal(rectPosition[1] + .25, .5, 'rectangle top matches the half-grid landing height');
      assert.equal(rectPosition[0] + .5, x - 1.25, 'rectangle edge matches the outer landing edge');
      if (screenshots) await page.screenshot({path: path.join(screenshots, `arc-platform-${width}.png`)});
      // Tap inside the fill, away from the arc and the straight borders.
      await tapWorld(page, canvas, x + .67, .47);
      const inspector = view.getByRole('complementary', {name: '物体参数'});
      const input = label => inspector.getByRole('textbox', {name: label, exact: true});
      const set = async (label, value) => { await input(label).fill(String(value)); await input(label).press('Enter'); };
      assert.equal(await input('圆弧起始角').inputValue(), '270');
      assert.equal(await input('圆弧结束角').inputValue(), '360');
      const rotate = inspector.getByRole('button', {name: '顺时针旋转 90°', exact: true});
      for (const angle of [-90, -180, 90, 0]) {
        await rotate.tap();
        await model.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(Number(await input('旋转角度').inputValue()), angle);
        await outline(shape, angle, angle === -90 || angle === 0);
      }
      await set('圆弧起始角', 285);
      await set('圆弧结束角', 345);
      assert.notEqual(await outline(shape, 0, true), defaultOutline);
      await set('圆弧起始角', 180);
      await set('圆弧结束角', 360);
      await outline(shape, 0, true);
      await inspector.getByRole('button', {name: '关闭参数面板'}).tap();
      if (screenshots) await page.screenshot({path: path.join(screenshots, `semicircle-platform-${width}.png`)});
      await tapWorld(page, canvas, x, .25);
      await set('圆弧起始角', 220);
      await set('圆弧结束角', 35);
      const wider = await outline(shape, 0, true);
      await set('圆弧结束角', 220);
      await inspector.getByRole('alert').waitFor();
      assert.equal(await shape.getAttribute('d'), wider, 'invalid zero sweep leaves the collider intact');
      await set('圆弧结束角', 35);
      await outline(shape, 0, true);
      await inspector.getByRole('button', {name: '关闭参数面板'}).tap();
      await view.getByRole('button', {name: '实验文件', exact: true}).tap();
      await view.getByRole('button', {name: '保存实验', exact: true}).tap();
      const save = view.getByRole('dialog', {name: '保存实验'});
      await save.getByRole('textbox', {name: '实验名称'}).fill('自定义圆弧台');
      await save.getByRole('button', {name: '保存', exact: true}).tap();
      await page.reload();
      await enter(page);
      await view.getByRole('button', {name: '实验文件', exact: true}).tap();
      await view.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: /自定义圆弧台/}).tap();
      assert.equal(await outline(shape, 0, true), wider, 'saving and reopening preserves the custom shape');
      assert.deepEqual(errors, []);
      console.log(`PASS circular platform placement, ground contact, angle edits, 90° rotations and save/reopen at ${width}×${height}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
