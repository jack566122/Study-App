import {expect, it} from 'vitest';
import {createScene, placeObject, type Vector} from './scene';
import {createSimulation} from './simulation';
import {arcPlatformGeometry} from './arcPlatform';

it.each(['arc', 'arcPlatform'] as const)('keeps the ball centre on the analytic offset circle for %s', kind => {
  const arc = placeObject(kind, {x: 0, y: 0}, false, 'arc');
  const centre: Vector = kind === 'arc' ? {x: 0, y: arc.radius} : arcPlatformGeometry(arc).center;
  const angle = -10 * Math.PI / 180, radius = .2;
  const ball = {...placeObject('circle', {
    x: centre.x + (arc.radius - radius) * Math.cos(angle),
    y: centre.y + (arc.radius - radius) * Math.sin(angle),
  }, false, 'ball'), radius};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  let supportedSteps = 0, previousSupport = 0;
  for (let i = 0; i < 180; i++) {
    run.step();
    if (run.read('ball')!.x < centre.x + .05) break;
    const contact = run.forceSnapshot().forces.find(f => f.bodyId === 'ball' && f.kind === 'normal');
    expect(contact).toBeDefined();
    expect(contact!.impact).toBe(false);
    const position = run.read('ball')!;
    expect(Math.abs(Math.hypot(position.x - centre.x, position.y - centre.y) - (arc.radius - radius))).toBeLessThan(1e-11);
    const force = Math.hypot(contact!.vector.x, contact!.vector.y);
    const radial = {x: position.x - centre.x, y: position.y - centre.y};
    expect(Math.abs(radial.x * contact!.vector.y - radial.y * contact!.vector.x)).toBeLessThan(1e-9);
    if (i > 0) expect(Math.abs(force - previousSupport)).toBeLessThan(1);
    previousSupport = force;
    supportedSteps++;
  }
  expect(supportedSteps).toBeGreaterThan(30);
});

it('keeps an airborne ball striking the arc as a full impact', () => {
  const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
  const centre = arcPlatformGeometry(arc).center;
  const ball = {...placeObject('circle', {x: centre.x + .4, y: centre.y + 1}, false, 'ball'), radius: .2, vy: -5};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  for (let i = 0; i < 150; i++) {
    run.step();
    const frame = run.forceSnapshot();
    const hit = frame.forces.find(f => f.bodyId === 'ball' && f.kind === 'normal' && f.impact);
    if (!hit) continue;
    expect(hit.vector.y).toBeGreaterThan(100);
    return;
  }
  throw new Error('Expected a real impact on the arc');
});

it('leaves the arc tangentially through an open endpoint', () => {
  const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'arc'), friction: 0};
  const radius = .2, angle = -.5 * Math.PI / 180;
  const speed = 5;
  // Start on the inner surface moving toward the vertical end of the arc.
  const ball = {...placeObject('circle', {
    x: (arc.radius - radius) * Math.cos(angle),
    y: arc.radius + (arc.radius - radius) * Math.sin(angle),
  }, false, 'ball'), radius, vx: -speed * Math.sin(angle), vy: speed * Math.cos(angle)};
  const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [arc, ball]});
  for (let i = 0; i < 24; i++) run.step();
  expect(run.read('ball')!.y).toBeGreaterThan(arc.radius + .9);
  expect(run.forceSnapshot().forces.some(f => f.bodyId === 'ball' && f.kind === 'normal')).toBe(false);
});

it('does not pin a ball at the lower endpoint when gravity presses into the arc', () => {
  const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'arc'), friction: 0};
  const radius = .2;
  const ball = {...placeObject('circle', {x: 0, y: radius}, false, 'ball'), radius, vx: -3};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  for (let i = 0; i < 24; i++) run.step();
  expect(run.read('ball')!.x).toBeLessThan(-.5);
});

it('finds a fast crossing even when the ball would end the step beyond the arc', () => {
  const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'arc'), restitution: 1, friction: 0};
  const start = {...placeObject('circle', {x: .5, y: .5}, false, 'ball'), radius: .05, vy: -120, restitution: 1};
  const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [arc, start]});
  run.step();
  expect(run.read('ball')!.vy).toBeGreaterThan(90);
  expect(run.forceSnapshot().forces.some(f => f.bodyId === 'ball' && f.kind === 'normal' && f.impact)).toBe(true);
});

it('supports a ball at R+r against the exterior of a rotated arc', () => {
  const arc = {...placeObject('arc', {x: 4, y: 3}, false, 'arc'), angle: 180};
  const radius = .2;
  const centre = {x: 4, y: 3 - arc.radius};
  const ball = {...placeObject('circle', {x: centre.x, y: centre.y + arc.radius + radius}, false, 'ball'), radius};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  for (let i = 0; i < 180; i++) {
    run.step();
    const state = run.read('ball')!;
    expect(Math.hypot(state.x - centre.x, state.y - centre.y)).toBeCloseTo(arc.radius + radius, 11);
    const support = run.forceSnapshot().forces.find(f => f.bodyId === 'ball' && f.kind === 'normal');
    expect(support?.impact).toBe(false);
    expect(support?.vector.y).toBeCloseTo(9.81, 9);
  }
});

it('preserves mechanical energy during repeated frictionless oscillation', () => {
  const arc = {...placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc'), arcStart: 210, arcEnd: 330, friction: 0};
  const centre = arcPlatformGeometry(arc).center;
  const track = 1.8, angle = -Math.PI / 3;
  const ball = {...placeObject('circle', {x: centre.x + track * Math.cos(angle), y: centre.y + track * Math.sin(angle)}, false, 'ball'), radius: .2};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  const energy = ({vx, vy, y}: {vx: number; vy: number; y: number}) => .5 * (vx * vx + vy * vy) + 9.81 * y;
  const initial = energy(ball);
  let maximumError = 0;
  for (let i = 0; i < 2400; i++) {
    run.step();
    maximumError = Math.max(maximumError, Math.abs(energy(run.read('ball')!) - initial));
  }
  expect(maximumError).toBeLessThan(1e-7);
});

it('keeps a non-rotating ball held by static friction in exact rest', () => {
  const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'arc'), friction: 1};
  const angle = -Math.PI / 3;
  const ball = {...placeObject('particle', {x: 1.8 * Math.cos(angle), y: 2 + 1.8 * Math.sin(angle)}, false, 'ball'), radius: .2, friction: 1};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  for (let i = 0; i < 1200; i++) run.step();
  const result = run.read('ball')!;
  expect(Math.hypot(result.x - ball.x, result.y - ball.y)).toBeLessThan(1e-10);
  expect(Math.hypot(result.vx, result.vy)).toBeLessThan(1e-10);
  const acceleration = run.measurements().find(item => item.id === 'ball')!;
  expect(Math.hypot(acceleration.ax!, acceleration.ay!)).toBeLessThan(1e-10);
});

it('keeps a rigid sphere at the bottom motionless with steady support', () => {
  const arc = {...placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc'), arcStart: 220, arcEnd: 320, friction: 0};
  const centre = arcPlatformGeometry(arc).center;
  const ball = {...placeObject('circle', {x: centre.x, y: centre.y - 1.8}, false, 'ball'), radius: .2};
  // Below Planck's sleep speed even after one full step of gravity.
  const run = createSimulation({...createScene(), ground: false, gravity: .8, objects: [arc, ball]});
  for (let step = 0; step < 1200; step++) {
    run.step();
    const state = run.read('ball')!;
    const acceleration = run.measurements().find(item => item.id === 'ball')!;
    const support = run.forceSnapshot().forces.find(f => f.bodyId === 'ball' && f.kind === 'normal')!;
    expect(state).toMatchObject({x: ball.x, y: ball.y, vx: 0, vy: 0});
    expect(acceleration).toMatchObject({ax: 0, ay: 0});
    expect(support.vector.y).toBeCloseTo(.8, 10);
    expect(support.impact).toBe(false);
  }
});

it.each(['arc', 'arcPlatform'] as const)('exits %s vertically and returns to the same arc', kind => {
  const arc = {...placeObject(kind, {x: 0, y: 0}, false, 'arc'), friction: 0};
  const centre = kind === 'arc' ? {x: 0, y: 2} : arcPlatformGeometry(arc).center;
  const track = 1.8, angle = -Math.PI / 3;
  const ball = {...placeObject('circle', {x: centre.x + track * Math.cos(angle), y: centre.y + track * Math.sin(angle)}, false, 'ball'),
    radius: .2, vx: -8 * Math.sin(angle), vy: 8 * Math.cos(angle)};
  const run = createSimulation({...createScene(), ground: false, objects: [arc, ball]});
  let airborne = false, returned = false, horizontalSpeed = 0, horizontalDrift = 0;
  const energy = ({vx, vy, y}: {vx: number; vy: number; y: number}) => .5 * (vx * vx + vy * vy) + 9.81 * y;
  const initial = energy(ball);
  for (let i = 0; i < 300; i++) {
    run.step();
    const state = run.read('ball')!;
    expect(Math.abs(energy(state) - initial)).toBeLessThan(1e-7);
    if (state.y > centre.y + .001) {
      airborne = true;
      horizontalSpeed = Math.max(horizontalSpeed, Math.abs(state.vx));
      horizontalDrift = Math.max(horizontalDrift, Math.abs(state.x - (centre.x + track)));
    }
    if (airborne && state.y < centre.y - .01 && run.forceSnapshot().forces.some(f => f.bodyId === 'ball' && f.kind === 'normal')) {
      returned = true;
      break;
    }
  }
  expect(airborne).toBe(true);
  expect(horizontalSpeed).toBeLessThan(1e-9);
  expect(horizontalDrift).toBeLessThan(1e-9);
  expect(returned).toBe(true);
});
