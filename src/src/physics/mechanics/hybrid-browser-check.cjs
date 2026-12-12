const assert = require('node:assert/strict');
const {chromium} = require(process.env.MATHSPACE_PLAYWRIGHT_MODULE || 'playwright');
const origin = process.env.MATHSPACE_MECHANICS_ORIGIN || 'http://127.0.0.1:5173';

(async () => {
  const browser = await chromium.launch({headless: true, channel: 'msedge'});
  try {
    for (const [width, height] of [[844, 390], [390, 844]]) {
      const page = await browser.newPage({viewport: {width, height}, hasTouch: true, isMobile: true});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + '/?preview=1');
      await page.evaluate(async () => {
        const {createScene, placeObject} = await import('/src/physics/mechanics/scene.ts');
        const {saveExperiment} = await import('/src/physics/mechanics/experimentFiles.ts');
        for (const [id, name, speed] of [['uniform', '精确匀速', 4], ['slow', '低速运动', .005]]) {
          saveExperiment(localStorage, {id, name, scene: {...createScene(), ground: false, gravityEnabled: false,
            objects: [{...placeObject('box', {x: .1, y: 2}, false, id), vx: speed}]}});
        }
        saveExperiment(localStorage, {id: 'tower', name: '静力堆叠', scene: {...createScene(),
          objects: Array.from({length: 10}, (_, i) => placeObject('box', {x: 0, y: i + .5}, false, `b${i}`))}});
        for (const kind of ['platform', 'box']) saveExperiment(localStorage, {id: `seams-${kind}`, name: `连续接缝-${kind}`, scene: {...createScene(),
          forceAnalysis: {seam: {enabled: true, resultant: false}}, objects: [
            ...Array.from({length: 10}, (_, i) => ({...placeObject(kind, {x: i, y: .5}, false, `tile-${i}`), width: 1, height: 1, friction: 0})),
            {...placeObject('circle', {x: -.4, y: 1.2}, false, 'seam'), radius: .2, vx: 2.37, friction: 0}]}});
        const angle = -80 * Math.PI / 180;
        saveExperiment(localStorage, {id: 'arc-block', name: '圆弧到独立物块', scene: {...createScene(),
          forceAnalysis: {rider: {enabled: true, resultant: false}}, objects: [
            {...placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc'), friction: 0},
            {...placeObject('box', {x: -2.25, y: .25}, false, 'base'), width: 2, height: .5, friction: 0},
            {...placeObject('particle', {x: -1.25 + 1.8 * Math.cos(angle), y: 2.5 + 1.8 * Math.sin(angle)}, false, 'rider'),
              radius: .2, friction: 0, vx: 2 * Math.sin(angle), vy: -2 * Math.cos(angle)}]}});
      });
      const home = page.getByRole('main', {name: '慧学 首页'});
      await home.getByRole('button', {name: '物理', exact: true}).tap();
      await home.getByRole('button', {name: '力学', exact: true}).tap();
      const workbench = page.getByRole('main', {name: '二维力学实验'});
      const canvas = workbench.getByRole('group', {name: '二维力学画布'});
      const open = async name => {
        await workbench.getByRole('button', {name: '实验文件', exact: true}).tap();
        await workbench.getByRole('dialog', {name: '打开实验'}).getByRole('button', {name: new RegExp(name)}).tap();
      };
      const stepSecond = () => workbench.getByRole('button', {name: '单步推进', exact: true}).evaluate(async button => {
        for (let i = 0; i < 120; i++) {
          button.click();
          await new Promise(requestAnimationFrame);
        }
      });
      const position = async id => (await canvas.locator(`[data-object-id=${id}]`).getAttribute('data-position')).split(',').map(Number);
      for (const [id, name, x, speed] of [['uniform', '精确匀速', 4.1, 4], ['slow', '低速运动', .105, .005]]) {
        await open(name);
        await stepSecond();
        assert.deepEqual(await position(id), [x, 2]);
        await workbench.getByRole('button', {name: '场景物品', exact: true}).tap();
        await workbench.getByRole('region', {name: '场景物品列表'}).getByRole('button', {name: /^#1 /}).tap();
        assert.equal(Number(await workbench.getByRole('textbox', {name: '水平速度 vx', exact: true}).inputValue()), speed);
        await workbench.getByRole('button', {name: '关闭参数面板'}).tap();
      }
      await open('静力堆叠');
      const initial = await canvas.locator('[data-object-id]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-position')));
      await stepSecond();
      const final = await canvas.locator('[data-object-id]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-position')));
      assert.deepEqual(final, initial);
      for (const kind of ['platform', 'box']) {
        await open(`连续接缝-${kind}`);
        await workbench.getByRole('button', {name: '单步推进', exact: true}).evaluate(async button => {
          for (let i = 0; i < 120; i++) {
            button.click(); await new Promise(requestAnimationFrame);
            const position = document.querySelector('[data-object-id=seam]').getAttribute('data-position').split(',').map(Number);
            const normals = [...document.querySelectorAll('[data-force-body=seam][data-force-kind=normal]')];
            const n = normals.reduce((sum, node) => sum + Number(node.getAttribute('data-force-vector').split(',')[1]), 0);
            if (position[1] !== 1.2 || Math.abs(n - 9.81) > 1e-11 || normals.some(node => node.hasAttribute('data-force-impact'))) {
              throw new Error(`raw seam data step ${i}: position=${position}, N=${n}`);
            }
          }
        });
        assert.deepEqual(await position('seam'), [1.97, 1.2]);
      }
      await open('圆弧到独立物块');
      await workbench.getByRole('button', {name: '单步推进', exact: true}).evaluate(async button => {
        for (let i = 0; i < 40; i++) {
          button.click(); await new Promise(requestAnimationFrame);
          const normals = [...document.querySelectorAll('[data-force-body=rider][data-force-kind=normal]')];
          const n = normals.reduce((sum, node) => sum + Math.hypot(...node.getAttribute('data-force-vector').split(',').map(Number)), 0);
          if (n > 13 || normals.some(node => node.hasAttribute('data-force-impact'))) throw new Error(`arc-block force spike at ${i}: ${n}`);
        }
      });
      assert.equal((await position('rider'))[1], .7);
      assert.deepEqual(errors, []);
      console.log(`PASS exact time equations, slow motion, tower equilibrium and inspector values ${width}×${height}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
