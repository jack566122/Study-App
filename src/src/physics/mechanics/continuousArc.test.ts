import {expect, it} from 'vitest';
import {createScene, placeObject} from './scene';
import {createSimulation} from './simulation';
import {localToWorld, objectGeometry} from './shapeGeometry';
import {followArc, radialAt} from './arcMotion';

function experiment(split: boolean, radiusB = 2, restitutionB = 0) {
  const centre = {x: 0, y: 2.5};
  const arc = (id: string, angle: number, sweep: number, radius = 2) => {
    const shape = {...placeObject('arc', {x: 0, y: 0}, false, id), angle, arcAngle: sweep, friction: 0, radius};
    const transformed = localToWorld(shape, objectGeometry(shape).arc!.centre);
    const shift = id === 'c' ? {x: (2 - radius) * Math.SQRT1_2, y: -(2 - radius) * Math.SQRT1_2} : {x: 0, y: 0};
    return {...shape, x: centre.x + shift.x - transformed.x, y: centre.y + shift.y - transformed.y,
      restitution: id === 'c' ? restitutionB : 0};
  };
  const theta = -Math.PI / 3;
  const ball = {...placeObject('particle', {x: 1.8 * Math.cos(theta), y: 2.5 + 1.8 * Math.sin(theta)}, false, 'b'),
    radius: .2, vx: -4 * Math.sin(theta), vy: 4 * Math.cos(theta), friction: 0};
  return createSimulation({...createScene(), ground: false,
    objects: [...(split ? [arc('a', 0, 45), arc('c', 45, 45, radiusB)] : [arc('a', 0, 90)]), ball]});
}

it('treats consecutive portions of the same circle as one physical curve without internal tips', () => {
  const whole = experiment(false), split = experiment(true);
  for (let frame = 0; frame < 240; frame++) {
    whole.step(); split.step();
    const expected = whole.read('b')!, actual = split.read('b')!;
    expect(actual.x, `x at frame ${frame}`).toBeCloseTo(expected.x, 12);
    expect(actual.y, `y at frame ${frame}`).toBeCloseTo(expected.y, 12);
    expect(actual.vx, `vx at frame ${frame}`).toBeCloseTo(expected.vx, 12);
    expect(actual.vy, `vy at frame ${frame}`).toBeCloseTo(expected.vy, 12);
    const normal = (run: typeof whole) => run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    expect(normal(split).some(force => force.impact), `false impact at frame ${frame}`).toBe(false);
    expect(normal(split).reduce((sum, force) => sum + Math.hypot(force.vector.x, force.vector.y), 0))
      .toBeCloseTo(normal(whole).reduce((sum, force) => sum + Math.hypot(force.vector.x, force.vector.y), 0), 11);
  }
});

it.each([[2, .2], [1, 0]])('hands remaining time to a tangent neighbour with radius %s and material %s', (radius, restitution) => {
  const run = experiment(true, radius, restitution);
  const before = run.read('b')!, energy = (state: typeof before) => (state.vx ** 2 + state.vy ** 2) / 2 + 9.81 * state.y;
  const initial = energy(before);
  let seenSecond = false;
  for (let frame = 0; frame < 32; frame++) {
    run.step();
    const state = run.read('b')!;
    const normal = run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    seenSecond ||= normal.some(force => force.source === 'circular-surface:c');
    expect(normal.some(force => force.impact), `false impact at frame ${frame}`).toBe(false);
    expect(energy(state), `energy at frame ${frame}`).toBeCloseTo(initial, 10);
  }
  expect(seenSecond).toBe(true);
});

it('keeps a closed circle assembled from several intervals periodic without a terminal impact', () => {
  const shapes = [0, 120, 240].map((angle, index) => {
    const shape = {...placeObject('arc', {x: 0, y: 0}, false, `a${index}`), angle, arcAngle: 120, friction: 0};
    const centre = localToWorld(shape, objectGeometry(shape).arc!.centre);
    return {...shape, x: -centre.x, y: 2.5 - centre.y};
  });
  const theta = -Math.PI / 3;
  const ball = {...placeObject('particle', {x: 1.8 * Math.cos(theta), y: 2.5 + 1.8 * Math.sin(theta)}, false, 'b'),
    radius: .2, vx: -4 * Math.sin(theta), vy: 4 * Math.cos(theta), friction: 0};
  const run = createSimulation({...createScene(), gravityEnabled: false, ground: false, objects: [...shapes, ball]});
  for (let step = 1; step <= 480; step++) {
    run.step();
    const state = run.read('b')!, angle = theta + step / 120 * 4 / 1.8;
    expect(state.x, `periodic x at ${step}`).toBeCloseTo(1.8 * Math.cos(angle), 10);
    expect(state.y, `periodic y at ${step}`).toBeCloseTo(2.5 + 1.8 * Math.sin(angle), 10);
    expect(Math.hypot(state.vx, state.vy)).toBeCloseTo(4, 12);
    expect(run.forceSnapshot().forces.some(force => force.bodyId === 'b' && force.impact)).toBe(false);
  }
});

function lineArcScene(reverse = false) {
  const arc = {...placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc'), friction: 0};
  const line = {...placeObject('platform', {x: -2.25, y: .25}, false, 'line'), width: 2, height: .5, friction: 0};
  const angle = -80 * Math.PI / 180;
  const ball = {...placeObject('particle', reverse ? {x: -1.25 + 1.8 * Math.cos(angle), y: 2.5 + 1.8 * Math.sin(angle)} : {x: -1.9, y: .7}, false, 'b'),
    radius: .2, friction: 0, vx: reverse ? 2 * Math.sin(angle) : 2, vy: reverse ? -2 * Math.cos(angle) : 0};
  return {arc, line, ball};
}

it('carries the actual applied acceleration across a plane-to-arc seam without losing gravity', () => {
  const {arc, line, ball} = lineArcScene();
  const run = createSimulation({...createScene(), ground: false, objects: [arc, line, ball]});
  const reference = createSimulation({...createScene(), ground: false, objects: [arc, {...ball, x: -1.25}]});
  for (let step = 0; step < 39; step++) run.step();
  for (let step = 0; step < 20; step++) {
    run.step(); reference.step();
    const state = run.read('b')!, expected = reference.read('b')!;
    expect(state.x).toBeCloseTo(expected.x, 11);
    expect(state.y).toBeCloseTo(expected.y, 11);
    expect(state.vx).toBeCloseTo(expected.vx, 11);
    expect(state.vy).toBeCloseTo(expected.vy, 11);
    const support = run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    const original = reference.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    expect(support.reduce((sum, force) => sum + Math.hypot(force.vector.x, force.vector.y), 0))
      .toBeCloseTo(original.reduce((sum, force) => sum + Math.hypot(force.vector.x, force.vector.y), 0), 10);
    expect(support.some(force => force.impact)).toBe(false);
  }
});

it('hands an arc departure to its tangent plane with the correct energy and zero normal speed', () => {
  const {arc, line, ball} = lineArcScene(true);
  const run = createSimulation({...createScene(), ground: false, objects: [arc, line, ball]});
  const speed = Math.sqrt(4 + 2 * 9.81 * (ball.y - .7));
  for (let step = 0; step < 40; step++) {
    run.step();
    const current = run.read('b')!;
    const support = run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    expect(support.some(force => force.impact), `false exit impact at ${step}`).toBe(false);
    expect(support.reduce((sum, force) => sum + Math.hypot(force.vector.x, force.vector.y), 0)).toBeLessThan(13);
    expect((current.vx ** 2 + current.vy ** 2) / 2 + 9.81 * current.y).toBeCloseTo(2 + 9.81 * ball.y, 10);
  }
  const state = run.read('b')!;
  expect(state.x).toBeLessThan(-1.3);
  expect(state.y).toBe(.7);
  expect(state.vx).toBeCloseTo(-speed, 10);
  expect(state.vy).toBe(0);
  const normal = run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
  expect(normal.reduce((sum, force) => sum + force.vector.y, 0)).toBeCloseTo(9.81, 11);
  expect(normal.some(force => force.impact)).toBe(false);
});
it.each([
  ['particle', 1], ['circle', 1], ['particle', 100], ['circle', 100],
] as const)('hands a %s of mass %s from the arc to a certified independently moving block', (kind, mass) => {
  const {arc, line, ball: original} = lineArcScene(true);
  const ball = {...original, kind, mass};
  const block = {...line, kind: 'box' as const};
  const run = createSimulation({...createScene(), objects: [arc, block]});
  const reference = createSimulation({...createScene(), objects: [arc, line, ball]});
  for (let i = 0; i < 120; i++) run.step();
  run.replaceObject(ball);
  for (let step = 0; step < 40; step++) {
    run.step();
    reference.step();
    const state = run.read('b')!, expected = reference.read('b')!;
    expect(state.x).toBeCloseTo(expected.x, 11); expect(state.y).toBeCloseTo(expected.y, 11);
    expect(state.vx).toBeCloseTo(expected.vx, 11); expect(state.vy).toBeCloseTo(expected.vy, 11);
    expect(run.read(block.id)).toMatchObject({x: block.x, y: block.y, angle: 0, vx: 0, vy: 0, angularVelocity: 0});
    const normals = run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    expect(normals.some(force => force.impact), `false impact at ${step}: ${normals.map(f => f.vector.y)}`).toBe(false);
    expect(normals.reduce((sum, force) => sum + Math.hypot(force.vector.x, force.vector.y), 0), `step ${step}`).toBeLessThan(13 * mass);
    const expectedNormals = reference.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
    for (const axis of ['x', 'y'] as const) expect(normals.reduce((sum, f) => sum + f.vector[axis], 0))
      .toBeCloseTo(expectedNormals.reduce((sum, f) => sum + f.vector[axis], 0), 10);
    const baseForces = run.forceSnapshot().forces.filter(force => force.bodyId === block.id);
    expect(baseForces.reduce((sum, force) => sum + force.vector.y, 0)).toBeCloseTo(0, 10);
    expect(baseForces.reduce((sum, force) => sum + (force.point.x - block.x) * force.vector.y
      - (force.point.y - block.y) * force.vector.x, 0), `base moment at ${step}`).toBeCloseTo(0, 10);
  }
  expect(run.read('b')!.y).toBe(.7);
  expect(run.read('b')!.vy).toBe(0);
});

it('does not turn an unsupported tangent receiver into a fixed platform', () => {
  const {arc, line, ball} = lineArcScene(true);
  const block = {...line, kind: 'box' as const};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, block, ball]});
  run.step();
  expect(run.read(block.id)!.vy).toBe(-9.81 / 120);
  for (let i = 0; i < 39; i++) run.step();
  expect(run.read(block.id)!.y).toBeLessThan(block.y - .5);
  expect(run.read(block.id)!.vy).toBeLessThan(-3);
});

it.each([0, 1e-12])('allocates a crossing tick between the plane and the arc without double-counting normal load (Fx=%s)', force => {
  const {arc, line, ball} = lineArcScene();
  const run = createSimulation({...createScene(), ground: false, objects: [arc, line, {...ball, x: -1.91}]});
  if (force) run.setExternalForce('tiny-push', 'b', {x: force, y: 0});
  for (let step = 0; step < 40; step++) run.step();
  const dt = 1 / 120, planeTime = .005, arcTime = dt - planeTime;
  const expected = followArc({start: -Math.PI / 2, sweep: Math.PI / 2, radius: 1.8, side: -1,
    acceleration: {x: 0, y: -9.81}, friction: 0, inverseInertia: 0, mass: 1, lever: .2},
  {offset: 0, speed: 2, spin: 0}, arcTime);
  const radial = radialAt(-Math.PI / 2 + expected.offset), state = run.read('b')!;
  expect(state.x).toBeCloseTo(-1.25 + 1.8 * radial.x, 12);
  expect(state.y).toBeCloseTo(2.5 + 1.8 * radial.y, 12);
  const normal = run.forceSnapshot().forces.filter(force => force.bodyId === 'b' && force.kind === 'normal');
  const sum = normal.reduce((value, force) => ({x: value.x + force.vector.x, y: value.y + force.vector.y}), {x: 0, y: 0});
  expect(sum.x).toBeCloseTo(-radial.x * expected.normalImpulse / dt, 10);
  expect(sum.y).toBeCloseTo(9.81 * planeTime / dt - radial.y * expected.normalImpulse / dt, 10);
  expect(normal.some(force => force.impact)).toBe(false);
});
