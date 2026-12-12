import {expect, it} from 'vitest';
import {createScene, placeObject} from './scene';
import {createSimulation} from './simulation';

it.each(['particle', 'circle'] as const)('keeps every raw state and reaction exact across ten fixed tiles: %s', kind => {
  const tiles = Array.from({length: 10}, (_, i) => ({...placeObject('platform', {x: i * .5, y: .5}, false, `p${i}`), width: .5, height: 1, friction: 0}));
  const ball = {...placeObject(kind, {x: -.1, y: 1.1}, false, 'b'), radius: .1, vx: 2.37, mass: .7, friction: 0};
  const run = createSimulation({...createScene(), ground: false, objects: [...tiles, ball]});
  for (let step = 1; step <= 220; step++) {
    run.step(); const state = run.read('b')!;
    const normals = run.forceSnapshot().forces.filter(f => f.bodyId === 'b' && f.kind === 'normal');
    const force = normals.reduce((s, f) => ({x: s.x + f.vector.x, y: s.y + f.vector.y}), {x: 0, y: 0});
    expect(force.x, `step ${step}`).toBeCloseTo(0, 10);
    expect(force.y, `step ${step}, N=${force.y}`).toBeCloseTo(.7 * 9.81, 10);
    expect(normals.some(f => f.impact), `step ${step}`).toBe(false);
    expect(state.y, `step ${step}, x=${state.x}`).toBe(1.1);
    expect(state.x).toBe((237 * step - 1200) / 12000);
    expect(state.vx, `step ${step}`).toBe(2.37); expect(state.vy).toBe(0);
  }
});
it.each([[1, .2, 2], [100, .05, 10]])('certifies moving loads across independent resting blocks, m=%s r=%s v=%s', (mass, radius, speed) => {
  const bases = Array.from({length: 10}, (_, i) => ({...placeObject('box', {x: i * 2, y: .5}, false, `p${i}`), width: 2}));
  const ball = {...placeObject('circle', {x: -.8, y: 1 + radius}, false, 'b'), radius, vx: speed, mass, friction: 0};
  const run = createSimulation({...createScene(), objects: [...bases, ball]});
  const steps = Math.floor((18.5 - ball.x) / speed * 120);
  for (let step = 0; step < steps; step++) {
    run.step(); const state = run.read('b')!;
    const normals = run.forceSnapshot().forces.filter(f => f.bodyId === 'b' && f.kind === 'normal');
    expect(state.y, `step ${step}`).toBe(1 + radius);
    expect(state.x).toBe((speed * (step + 1) - 96) / 120);
    expect(state.vx).toBe(speed); expect(state.vy).toBe(0); expect(state.angularVelocity).toBe(0);
    expect(normals.reduce((total, f) => total + f.vector.y, 0)).toBeCloseTo(mass * 9.81, 9);
    expect(normals.some(f => f.impact)).toBe(false);
    expect(normals[0].point.x).toBeCloseTo(state.x, 12);
    expect(normals[0].point.y).toBeCloseTo(1, 12);
    const totalY = run.forceSnapshot().forces.reduce((total, force) => total + force.vector.y, 0);
    expect(totalY).toBeCloseTo(0, 9);
    for (const base of bases) expect(run.read(base.id)).toMatchObject({x: base.x, y: base.y, angle: 0, vx: 0, vy: 0, angularVelocity: 0});
  }
});
it('releases a certified support when a real horizontal load exceeds its friction cone', () => {
  const base = {...placeObject('box', {x: 0, y: .5}, false, 'base'), width: 4};
  const ball = {...placeObject('particle', {x: -1, y: 1.2}, false, 'b'), radius: .2, vx: 1, friction: 0};
  const run = createSimulation({...createScene(), objects: [base, ball]});
  for (let i = 0; i < 10; i++) run.step();
  expect(run.read('base')!.vx).toBe(0);
  run.setExternalForce('push', 'base', {x: 100, y: 0});
  run.step(); expect(run.read('base')!.vx).toBeGreaterThan(.1);
});
it('does not mistake a time-averaged balanced load for stability during the entire step', () => {
  const support = {...placeObject('platform', {x: 0, y: .5}, false, 's'), width: .2, height: 1};
  const base = {...placeObject('box', {x: 0, y: 1.1}, false, 'base'), width: 4, height: .2};
  const run = createSimulation({...createScene(), ground: false, objects: [support, base]});
  for (let i = 0; i < 120; i++) run.step();
  const ball = {...placeObject('particle', {x: -.4, y: 1.25}, false, 'b'), radius: .05, vx: 100, mass: 100, friction: 0};
  run.replaceObject(ball); run.step();
  const state = run.read('base')!;
  expect(Math.abs(state.angularVelocity) + Math.abs(state.vx) + Math.abs(state.vy)).toBeGreaterThan(.0001);
});
