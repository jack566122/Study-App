import {expect, it} from 'vitest';
import {createScene, placeObject} from './scene';
import {createSimulation} from './simulation';

function incline(friction = 0, speed = 2) {
  const theta = Math.PI / 6, tangent = {x: Math.cos(theta), y: Math.sin(theta)}, normal = {x: -tangent.y, y: tangent.x};
  const plane = {...placeObject('platform', {x: 0, y: 0}, false, 'p'), width: 1000, height: 1, angle: 30, friction};
  const block = {...placeObject('box', normal, false, 'b'), angle: 30, friction, vx: tangent.x * speed, vy: tangent.y * speed};
  return {theta, tangent, normal, block, run: createSimulation({...createScene(), ground: false, objects: [plane, block]})};
}

it('uses the fixed-plane equation for an aligned frictionless inclined block', () => {
  const {run, block, tangent, normal} = incline();
  for (let i = 0; i < 240; i++) run.step();
  const state = run.read('b')!, t = 2, acceleration = -9.81 / 2, distance = 2 * t + acceleration * t * t / 2;
  expect(state.x).toBeCloseTo(block.x + tangent.x * distance, 11);
  expect(state.y).toBeCloseTo(block.y + tangent.y * distance, 11);
  expect(state.vx).toBeCloseTo(tangent.x * (2 + acceleration * t), 11);
  expect(state.vy).toBeCloseTo(tangent.y * (2 + acceleration * t), 11);
  expect(state.x * normal.x + state.y * normal.y).toBeCloseTo(1, 12);
  expect(run.motionEquation('b')).toBeDefined();
  const initialEnergy = 2 + 9.81 * block.y;
  expect((state.vx ** 2 + state.vy ** 2) / 2 + 9.81 * state.y).toBeCloseTo(initialEnergy, 10);
});

it('starts kinetic inclined sliding from zero when static friction is insufficient', () => {
  const {run, block, tangent} = incline(.1, 0);
  for (let i = 0; i < 120; i++) run.step();
  const state = run.read('b')!, acceleration = -9.81 * (.5 - .1 * Math.sqrt(3) / 2);
  expect(state.x).toBeCloseTo(block.x + tangent.x * acceleration / 2, 10);
  expect(state.y).toBeCloseTo(block.y + tangent.y * acceleration / 2, 10);
  expect(state.vx).toBeCloseTo(tangent.x * acceleration, 10);
  expect(state.vy).toBeCloseTo(tangent.y * acceleration, 10);
  const measured = run.measurements().find(value => value.id === 'b')!;
  const forces = run.forceSnapshot().forces.filter(value => value.bodyId === 'b').reduce((sum, force) =>
    ({x: sum.x + force.vector.x, y: sum.y + force.vector.y}), {x: 0, y: 0});
  expect(forces.x).toBeCloseTo(measured.ax!, 10);
  expect(forces.y).toBeCloseTo(measured.ay!, 10);
});

it('locates the zero-speed event before reversing an inclined sliding trajectory', () => {
  const {run, block, tangent} = incline(.1, 2);
  for (let i = 0; i < 120; i++) run.step();
  const upAcceleration = -9.81 * (.5 + .1 * Math.sqrt(3) / 2), stop = -2 / upAcceleration;
  const downAcceleration = -9.81 * (.5 - .1 * Math.sqrt(3) / 2);
  const distance = 2 * stop + upAcceleration * stop ** 2 / 2 + downAcceleration * (1 - stop) ** 2 / 2;
  expect(run.read('b')!.x).toBeCloseTo(block.x + tangent.x * distance, 10);
  expect(run.read('b')!.y).toBeCloseTo(block.y + tangent.y * distance, 10);
});

it('uses the same measurement window for acceleration and force across the zero-speed event', () => {
  const {run} = incline(.1, 2);
  const stop = 2 / (9.81 * (.5 + .1 * Math.sqrt(3) / 2));
  const eventTick = Math.floor(stop * 120) + 1;
  for (let step = 1; step < eventTick; step++) run.step();
  const before = run.read('b')!;
  run.step();
  const after = run.read('b')!, measured = run.measurements().find(value => value.id === 'b')!;
  const force = run.forceSnapshot().forces.filter(value => value.bodyId === 'b').reduce((sum, reading) =>
    ({x: sum.x + reading.vector.x, y: sum.y + reading.vector.y}), {x: 0, y: 0});
  expect(measured.ax).toBeCloseTo((after.vx - before.vx) * 120, 11);
  expect(measured.ay).toBeCloseTo((after.vy - before.vy) * 120, 11);
  expect(force.x).toBeCloseTo(measured.ax!, 10);
  expect(force.y).toBeCloseTo(measured.ay!, 10);
});

it('does not turn a rotating frictional sphere into a sliding point model', () => {
  const {theta, normal} = incline();
  const plane = {...placeObject('platform', {x: 0, y: 0}, false, 'p'), width: 100, height: 1, angle: theta * 180 / Math.PI, friction: .4};
  const ball = {...placeObject('circle', normal, false, 'b'), friction: .4};
  const run = createSimulation({...createScene(), ground: false, objects: [plane, ball]});
  run.step();
  expect(run.motionEquation('b')).toBeUndefined();
  expect(run.read('b')!.angularVelocity).not.toBe(0);
});

it('keeps genuine slow frictionless translation on an inclined plane', () => {
  const {normal, tangent} = incline();
  const plane = {...placeObject('platform', {x: 0, y: 0}, false, 'p'), width: 100, height: 1, angle: 30, friction: 0};
  const ball = {...placeObject('particle', normal, false, 'b'), friction: 0, vx: tangent.x * .0001, vy: tangent.y * .0001};
  const run = createSimulation({...createScene(), ground: false, gravityAngle: -60, objects: [plane, ball]});
  for (let step = 0; step < 1200; step++) run.step();
  expect(run.read('b')!.x).toBeCloseTo(ball.x + .001 * tangent.x, 12);
  expect(run.read('b')!.y).toBeCloseTo(ball.y + .001 * tangent.y, 12);
  expect(Math.hypot(run.read('b')!.vx, run.read('b')!.vy)).toBeCloseTo(.0001, 13);
});
