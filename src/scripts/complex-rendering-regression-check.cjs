const { chromium } = require("playwright");
const assert = require("node:assert/strict"), fs = require("node:fs");
const { chooseModule } = require("./module-navigation.cjs");
(async () => {
  const b = await chromium.launch({ headless: true, channel: "msedge" });
  try {
    const desktop = process.argv.includes("--desktop");
    const p = await b.newPage({ viewport: desktop ? { width: 1100, height: 800 } : { width: 390, height: 844 }, isMobile: !desktop, hasTouch: !desktop });
    const throttle = process.argv.includes("--slow");
    if (throttle) {
      const session = await p.context().newCDPSession(p);
      await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const errors = [], workers = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("worker", worker => workers.push(worker.url()));
    await p.goto((process.env.MATHSPACE_TEST_URL || "http://localhost:5173") + "/?preview=1");
    await chooseModule(p, "复平面");
    await p.getByRole("combobox", { name: "复平面模式", exact: true }).click();
    await p.getByRole("option", { name: "函数映射", exact: true }).click();
    const root = p.getByRole("region", { name: "复平面工作区", exact: true }), svg = root.locator('svg[aria-label="映射图画布"]'), f = root.getByRole("textbox", { name: "映射函数 w = f(z)", exact: true }), z = root.getByRole("textbox", { name: "原像 z", exact: true });
    const ready = root.locator('svg[aria-label="映射图画布"][data-complex-ready="true"]');
    await p.evaluate(() => {
      window.__long = [];
      new PerformanceObserver((list) => window.__long.push(...list.getEntries().map((e) => e.duration))).observe({ entryTypes: ["longtask"] });
    });
    const reports = [];
    async function scale(s) {
      await svg.evaluate((node, { s: s2 }) => {
        const [cx, cy, old] = node.dataset.complexCamera.split(",").map(Number), box = node.getBoundingClientRect();
        node.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: Math.log(old / s2) / 2e-3, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }));
      }, { s });
      await p.waitForFunction((s2) => Math.abs(Number(document.querySelector('svg[aria-label="映射图画布"]').dataset.complexCamera.split(",")[2]) / s2 - 1) < 1e-5, s);
      await ready.waitFor({ state: "visible" });
    }
    async function sample(test) {
      return root.locator('[data-complex-area="image"]').evaluate((path, kind) => {
        const svg2 = path.ownerSVGElement, [x, y, s] = svg2.dataset.complexCamera.split(",").map(Number), box = svg2.getBoundingClientRect();
        const local = path.getScreenCTM().inverse().multiply(svg2.getScreenCTM());
        return Array.from({ length: 24 }, (_, i) => {
          const a = (i + 0.31) * Math.PI / 12, px = box.width / 2 + 70 * Math.cos(a), py = box.height / 2 - 70 * Math.sin(a), wx = x + (px - box.width / 2) / s, wy = y - (py - box.height / 2) / s;
          let expected;
          if (kind === "reciprocal") expected = Math.hypot(wx - 3 / 7, wy) > 4 / 7;
          else expected = Math.hypot(Math.log(Math.hypot(wx, wy)), Math.atan2(wy, wx)) < Number(kind);
          return path.isPointInFill(new DOMPoint(px, py).matrixTransform(local)) === expected;
        }).every(Boolean);
      }, test);
    }
    for (const [formula, region, test] of [["1/(z-3)", "|z|<4", "reciprocal"], ["e^z", "|z|<20", "20"], ["e^z", "|z|<2000", "2000"]]) {
      await f.fill(formula);
      await z.fill(region);
      for (const s of [85, 1, 1e-3, 1e-6, 1e-7]) {
        await scale(s);
        assert(await sample(test), formula + " " + region + " scale" + s);
        reports.push({ formula, region, s, paths: await root.locator('[data-complex-layer="image"] [data-complex-path]').count(), areaLength: await root.locator('[data-complex-area="image"]').getAttribute("d").then((x) => x.length) });
      }
      await p.screenshot({ path: "artifacts/complex-render-" + test + ".png" });
    }
    await root.getByRole("button", { name: "映射图 重置视图", exact: true }).click();
    await f.fill("1/z");
    await z.fill("|z|=1");
    await p.screenshot({ path: "artifacts/complex-render-circle.png" });
    await scale(85);
    const bounds = await svg.boundingBox();
    await p.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await p.mouse.down();
    await p.mouse.move(bounds.x + bounds.width / 2 - 85, bounds.y + bounds.height / 2, { steps: 8 });
    await p.mouse.up();
    await p.waitForTimeout(50);
    for (const target of [1e3, 1e5, 1e7]) {
      await scale(target);
      assert(await root.locator('[data-complex-layer="image"]').evaluate((group) => {
        const svg2 = group.ownerSVGElement, [x, y, s] = svg2.dataset.complexCamera.split(",").map(Number), b2 = svg2.getBoundingClientRect();
        return [-150 / s, 150 / s].every((im) => {
          const re = Math.sqrt(1 - im * im), point = new DOMPoint(b2.width / 2 + (re - x) * s, b2.height / 2 - (im - y) * s);
          return [...group.querySelectorAll("[data-complex-path]")].some((path) =>
            path.isPointInStroke(point.matrixTransform(path.getScreenCTM().inverse().multiply(svg2.getScreenCTM()))));
        });
      }), "both reciprocal circle arcs remain visible at " + target);
    }
    await p.screenshot({ path: "artifacts/complex-render-high-zoom-boundary.png" });
    await root.getByRole("button", { name: "映射图 重置视图", exact: true }).click();
    await z.fill("|z|<2000");
    await f.fill("e^z");
    await ready.waitFor({ state: "visible" });
    await svg.evaluate(node => {
      window.__long = [];
      const motion = window.__motion = { active: true, gaps: [], uncovered: 0 };
      let previous;
      function paint(time) {
        if (!motion.active) return;
        if (previous !== undefined) motion.gaps.push(time - previous);
        previous = time;
        const area = node.querySelector('[data-complex-area="image"]');
        const center = new DOMPoint(node.clientWidth * 0.7, node.clientHeight * 0.7);
        if (!area || !area.isPointInFill(center.matrixTransform(area.getScreenCTM().inverse().multiply(node.getScreenCTM())))) motion.uncovered++;
        requestAnimationFrame(paint);
      }
      requestAnimationFrame(paint);
    });
    const r = await svg.boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    for (let i = 0; i < 25; i++) {
      await p.mouse.wheel(0, 110);
      await p.waitForTimeout(16);
    }
    await ready.waitFor({ state: "visible" });
    const motion = await p.evaluate(() => {
      const { gaps, uncovered } = window.__motion;
      window.__motion.active = false;
      gaps.sort((a, b) => a - b);
      return { frames: gaps.length, p95FrameMs: gaps[Math.floor(gaps.length * 0.95)], uncovered, longTasksMs: window.__long };
    });
    reports.push(motion);
    assert(workers.some(url => url.includes("complexRender.worker")), "complex rendering actually uses a Worker");
    assert.equal(motion.uncovered, 0, "a covered point stays filled while the next view renders");
    assert.deepEqual(errors, []);
    fs.writeFileSync(`artifacts/complex-render-browser${desktop ? "-desktop" : ""}${throttle ? "-slow" : ""}-report.json`, JSON.stringify(reports, null, 2));
    console.log("PASS 15 region/scale cases, reciprocal boundary zoom to 1e7, pan/reset and continuous wheel:", JSON.stringify(motion));
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
