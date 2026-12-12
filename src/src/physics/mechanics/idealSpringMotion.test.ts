import {Circle, World} from 'planck';
import {expect, it} from 'vitest';
import {Rational} from './exactMotion';
import {createIdealSpringMotion} from './idealSpringMotion';
import type {Spring} from './springDynamics';

function pair() {
  const world = new World();
  const bodyA = world.createDynamicBody({position: {x: 0, y: 4}, linearVelocity: {x: 3, y: 0}});
  const bodyB = world.createDynamicBody({position: {x: 3, y: 4}, linearVelocity: {x: 3, y: 0}});
  bodyA.createFixture(new Circle(.01), {density: 1}); bodyA.setMassData({mass: 2, center: {x: 0, y: 0}, I: 1});
  bodyB.createFixture(new Circle(.01), {density: 1}); bodyB.setMassData({mass: 1, center: {x: 0, y: 0}, I: 1});
  const spring: Spring = {bodyA, bodyB, direction: {x: 1, y: 0}, definition: {
    id: 's', kind: 'spring', a: {bodyId: 'a', x: 0, y: 0}, b: {bodyId: 'b', x: 0, y: 0}, length: 2, stiffness: 4, damping: 0,
  }};
  return {world, spring, bodyA, bodyB};
}
const zero = {x: 0, y: 0};

it('evaluates the real two-body oscillator and centre-of-mass orbit without step accumulation', () => {
  const {spring} = pair();
  const motion = createIdealSpringMotion(spring, {x: 0, y: -9.81}, {x: 0, y: -9.81}, new Rational(0n))!;
  for (const time of [.001, 2, 100]) {
    const state = motion.at(Rational.from(time));
    expect(state.b.position.x - state.a.position.x).toBeCloseTo(2 + Math.cos(Math.sqrt(6) * time), 11);
    expect((2 * state.a.position.x + state.b.position.x) / 3).toBeCloseTo(1 + 3 * time, 11);
    expect(2 * state.a.velocity.x + state.b.velocity.x).toBeCloseTo(9, 12);
    const exactTime = Rational.from(time);
    const expectedY = new Rational(4n).subtract(new Rational(981n, 200n).multiply(exactTime).multiply(exactTime));
    expect(state.a.position.y).toBe(expectedY.toNumber());
    const internal = (state.a.velocity.x - 3) ** 2 + (state.b.velocity.x - 3) ** 2 / 2
      + 2 * (state.b.position.x - state.a.position.x - 2) ** 2;
    expect(internal).toBeCloseTo(2, 11);
  }
});

it('records the exact integrated spring impulse independently from applied uniform acceleration', () => {
  const {spring} = pair();
  const motion = createIdealSpringMotion(spring, {x: 0, y: -9.81}, {x: 0, y: -9.81}, new Rational(0n))!;
  const start = Rational.from(.3), end = Rational.from(.31);
  const impulse = motion.impulse(start, end), before = motion.at(start), after = motion.at(end);
  expect(impulse.x).toBeCloseTo(after.b.velocity.x - before.b.velocity.x, 13);
  expect(impulse.y).toBe(0);
});

it('rejects damping, eccentric loading, transverse motion and zero-length crossings', () => {
  const {spring, bodyB} = pair();
  spring.definition.damping = .1;
  expect(createIdealSpringMotion(spring, zero, zero, new Rational(0n))).toBeNull();
  spring.definition.damping = 0; spring.definition.b.y = .1;
  expect(createIdealSpringMotion(spring, zero, zero, new Rational(0n))).toBeNull();
  spring.definition.b.y = 0; bodyB.setLinearVelocity({x: 3, y: .00000001});
  expect(createIdealSpringMotion(spring, zero, zero, new Rational(0n))).toBeNull();
  bodyB.setLinearVelocity({x: 3, y: 0}); spring.definition.length = 1;
  expect(createIdealSpringMotion(spring, zero, zero, new Rational(0n))).toBeNull();
});

it('includes gravity in the equilibrium extension of a fixed-end vertical oscillator', () => {
  const {world, spring, bodyB} = pair();
  spring.bodyA = world.createBody({position: {x: 0, y: 5}});
  bodyB.setPosition({x: 0, y: 3}); bodyB.setLinearVelocity(zero);
  spring.definition.length = 1; spring.definition.stiffness = 20;
  const motion = createIdealSpringMotion(spring, zero, {x: 0, y: -9.81}, new Rational(0n))!;
  expect(motion.equilibriumLength).toBe(1 + 9.81 / 20);
  const t = .7, state = motion.at(Rational.from(t));
  expect(state.b.position.y).toBeCloseTo(5 - (1.4905 + .5095 * Math.cos(Math.sqrt(20) * t)), 13);
  expect(state.b.acceleration.y).toBeCloseTo(-9.81 + 20 * (5 - state.b.position.y - 1), 12);
});

it('bounds the entire oscillator and accelerated centre-of-mass sweep, including mid-step extrema', () => {
  const {spring} = pair();
  const motion = createIdealSpringMotion(spring, {x: 0, y: -9.81}, {x: 0, y: -9.81}, new Rational(0n))!;
  const from = Rational.from(.1), to = Rational.from(3), bounds = motion.bounds(from, to);
  for (let i = 0; i <= 100; i++) {
    const state = motion.at(Rational.from(.1 + 2.9 * i / 100));
    for (const [index, point] of [state.a.position, state.b.position].entries()) {
      expect(point.x).toBeGreaterThanOrEqual(bounds[index].minX);
      expect(point.x).toBeLessThanOrEqual(bounds[index].maxX);
      expect(point.y).toBeGreaterThanOrEqual(bounds[index].minY);
      expect(point.y).toBeLessThanOrEqual(bounds[index].maxY);
    }
  }
});
