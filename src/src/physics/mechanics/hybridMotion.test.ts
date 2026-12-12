import {expect, it} from 'vitest';
import {createScene, placeObject} from './scene';
import {createSimulation} from './simulation';

it('evaluates constant velocity from the epoch over long elapsed time', () => {
  const body = {...placeObject('box', {x: .1, y: 2}, false, 'b'), vx: 4};
  const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [body]});
  for (let i = 0; i < 12000; i++) run.step();
  expect(run.read('b')).toMatchObject({x: 400.1, y: 2, vx: 4, vy: 0});
  expect(run.measurements()[0]).toMatchObject({ax: 0, ay: 0});
});

it('keeps genuine sub-sleep-threshold motion moving', () => {
  for (const speed of [.0001, .005]) {
    const body = {...placeObject('box', {x: 0, y: 2}, false, 'b'), vx: speed};
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [body]});
    for (let i = 0; i < 1200; i++) run.step();
    expect(run.read('b')).toMatchObject({x: speed * 10, vx: speed, vy: 0});
  }
});

it('uses the constant-acceleration equation for free fall and projectile motion', () => {
  const body = {...placeObject('circle', {x: .25, y: 20}, false, 'b'), vx: 4, vy: 3};
  const run = createSimulation({...createScene(), ground: false, objects: [body]});
  for (let i = 0; i < 240; i++) run.step();
  expect(run.read('b')).toMatchObject({x: 8.25, y: 6.38, vx: 4, vy: -16.62});
  expect(run.measurements()[0]).toMatchObject({ax: 0, ay: -9.81});
});

it('rebuilds an equation when gravity or a constant external load changes', () => {
  const body = {...placeObject('particle', {x: 0, y: 20}, false, 'b'), vx: 4};
  const scene = {...createScene(), ground: false, gravityEnabled: false, objects: [body]};
  const run = createSimulation(scene);
  for (let i = 0; i < 120; i++) run.step();
  run.setExternalForce('push', 'b', {x: 2, y: 0});
  for (let i = 0; i < 120; i++) run.step();
  expect(run.read('b')).toMatchObject({x: 9, vx: 6, vy: 0});
  run.setWorld({...scene, gravityEnabled: true});
  for (let i = 0; i < 120; i++) run.step();
  expect(run.read('b')).toMatchObject({x: 16, y: 15.095, vx: 8, vy: -9.81});
});

it('keeps a rational constant acceleration in its equation instead of a decimal approximation', () => {
  const body = {...placeObject('particle', {x: 0, y: 1}, false, 'b'), mass: 3};
  const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [body]});
  run.setExternalForce('push', 'b', {x: 1, y: 0});
  for (let step = 0; step < 120; step++) run.step();
  expect(run.motionEquation('b')?.x.acceleration).toBe('1/3');
  expect(run.read('b')).toMatchObject({x: 1 / 6, vx: 1 / 3});
});

it('restarts collision-free equations after an elastic collision and preserves momentum', () => {
  const first = {...placeObject('circle', {x: -2, y: 4}, false, 'a'), vx: 4, restitution: 1};
  const second = {...placeObject('circle', {x: 2, y: 4}, false, 'b'), vx: -4, restitution: 1};
  const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [first, second]});
  for (let step = 0; step < 1200; step++) run.step();
  expect(run.read('a')!.vx).toBe(-4); expect(run.read('b')!.vx).toBe(4);
  expect(run.read('a')!.x).toBe(-39); expect(run.read('b')!.x).toBe(39);
  expect(run.read('a')!.vx + run.read('b')!.vx).toBe(0);
  expect(run.motionEquation('a')).toBeDefined(); expect(run.motionEquation('b')).toBeDefined();
});

it('keeps a frictionless supported trajectory exact, including genuine low speeds', () => {
  for (const [speed, position] of [[4, 40.1], [.005, .15], [.0001, .101]]) {
    const body = {...placeObject('box', {x: .1, y: .5}, false, 'b'), vx: speed, friction: 0};
    const run = createSimulation({...createScene(), groundFriction: 0, objects: [body]});
    for (let step = 0; step < 1200; step++) run.step();
    expect(run.read('b')).toMatchObject({x: position, y: .5, vx: speed, vy: 0});
    expect(run.measurements()[0]).toMatchObject({ax: 0, ay: 0});
  }
});

it('keeps an initially balanced ten-block tower fixed at its geometric solution', () => {
  const bodies = Array.from({length: 10}, (_, index) => placeObject('box', {x: 0, y: index + .5}, false, `b${index}`));
  const run = createSimulation({...createScene(), objects: bodies});
  for (let step = 0; step < 1200; step++) run.step();
  for (const body of bodies) expect(run.read(body.id)).toMatchObject({x: body.x, y: body.y, vx: 0, vy: 0, angle: 0, angularVelocity: 0});
  run.setExternalForce('push', 'b9', {x: 100, y: 0});
  for (let step = 0; step < 24; step++) run.step();
  expect(run.read('b9')!.x).toBeGreaterThan(.1);
});

it.each([[.85, .0025], [.45, .0012]])('detects a thin obstacle inside an accelerated sweep at initial speed %s', (speed, height) => {
  const body = {...placeObject('circle', {x: 0, y: 0}, false, 'b'), radius: .0001, vy: speed};
  const obstacle = {...placeObject('platform', {x: 0, y: height}, false, 'p'), width: 1, height: .001};
  const run = createSimulation({...createScene(), gravity: 100, ground: false, objects: [body, obstacle]});
  run.step();
  expect(run.read('b')!.y + body.radius).toBeLessThan(height - .0005 + 1e-7);
  expect(run.forceSnapshot().forces.some(f => f.bodyId === 'b' && f.kind === 'normal')).toBe(true);
});

it('starts the upward free-flight equation immediately when the load opens a contact', () => {
  const body = placeObject('circle', {x: 0, y: .5}, false, 'b');
  const scene = createScene();
  const run = createSimulation({...scene, objects: [body]});
  for (let i = 0; i < 120; i++) run.step();
  run.setWorld({...scene, gravityAngle: 90});
  run.step();
  expect(run.read('b')!.y).toBe(.5 + 9.81 / (2 * 120 ** 2));
  expect(run.motionEquation('b')).toBeDefined();
});

it('keeps touching free-falling bodies on their common trajectory without internal support forces', () => {
  const bodies = [2, 3].map((y, index) => ({...placeObject('circle', {x: 0, y}, false, `b${index}`), vy: -4, friction: 0}));
  const run = createSimulation({...createScene(), ground: false, objects: bodies});
  for (let step = 1; step <= 120; step++) {
    run.step();
    const first = run.read('b0')!, second = run.read('b1')!;
    expect(first.vy).toBe(second.vy);
    expect(first.vy).toBe(-(48000 + 981 * step) / 12000);
    expect(second.y - first.y).toBeCloseTo(1, 14);
    expect(run.forceSnapshot().forces.filter(f => f.kind === 'normal')).toEqual([]);
  }
});
