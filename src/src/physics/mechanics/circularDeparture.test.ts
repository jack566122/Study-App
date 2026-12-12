import {Box, Circle, World} from 'planck';
import {expect, it} from 'vitest';
import {circularDeparture} from './circularDeparture';
import {circularSurface} from './circularContact';
import {buildContinuousBoundary} from './continuousBoundary';
import {motionSegment, Rational} from './exactMotion';
import {placeObject} from './scene';

function fixture(width = 2, friction = 0, radialSpeed = 0, degrees = -89.9, speed = 2) {
  const world = new World();
  const arc = {...placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc'), friction};
  const platform = {...placeObject('box', {x: -1.25 - width / 2, y: .25}, false, 'base'), width, height: .5, friction};
  const angle = degrees * Math.PI / 180, radial = {x: Math.cos(angle), y: Math.sin(angle)};
  const ball = {...placeObject('particle', {x: -1.25 + radial.x * 1.8, y: 2.5 + radial.y * 1.8}, false, 'b'), radius: .2, friction,
    vx: speed * radial.y + radialSpeed * radial.x, vy: -speed * radial.x + radialSpeed * radial.y};
  const arcBody = world.createBody({position: arc});
  const baseBody = world.createDynamicBody({position: platform}); baseBody.createFixture(new Box(width / 2, .25), {density: 1});
  const body = world.createDynamicBody({position: ball, fixedRotation: true}); body.createFixture(new Circle(.2), {density: 1});
  body.setMassData({mass: 1, center: {x: 0, y: 0}, I: 1}); body.setLinearVelocity({x: ball.vx, y: ball.vy});
  const acceleration = {x: 0, y: -9.81};
  const start = new Rational(0n), end = new Rational(1n, 120n);
  const equation = motionSegment(start, ball, {x: ball.vx, y: ball.vy}, acceleration, 0, 0);
  const boundary = buildContinuousBoundary([{definition: arc, fixed: true}, {definition: platform, fixed: true}]);
  const bodies = new Map([['arc', arcBody], ['base', baseBody], ['b', body]]);
  const predict = () => circularDeparture(body, ball, equation, start, end, [circularSurface(arcBody, arc)], acceleration, boundary.runs, bodies);
  return {body, baseBody, predict, dt: end.toNumber()};
}

it('predicts a partial-step arc departure and its real load on a dynamic support without mutation', () => {
  const {body, baseBody, predict, dt} = fixture();
  const initial = [{...body.getPosition()}, {...body.getLinearVelocity()}, {...baseBody.getPosition()}, {...baseBody.getLinearVelocity()}];
  const result = predict()!;
  expect(result).not.toBeNull();
  expect(result.delay).toBeGreaterThan(0);
  expect(result.duration).toBeGreaterThan(0);
  expect(result.delay + result.duration).toBeCloseTo(dt, 15);
  expect(result.proposal.state.position.y).toBe(.7);
  expect(result.proposal.state.velocity.y).toBe(0);
  expect(result.proposal.owners.has(baseBody)).toBe(true);
  expect(result.proposal.reactions.find(reaction => reaction.body === baseBody)!.vector.y).toBe(-9.81);
  expect(result.proposal.loadsAt(result.duration / 2, 1)[0].body).toBe(baseBody);
  expect([{...body.getPosition()}, {...body.getLinearVelocity()}, {...baseBody.getPosition()}, {...baseBody.getLinearVelocity()}]).toEqual(initial);
});

it('rejects a short landing, nonzero friction and incompatible normal motion', () => {
  expect(fixture(.001).predict()).toBeNull();
  expect(fixture(2, .2).predict()).toBeNull();
  expect(fixture(2, 0, 1e-6).predict()).toBeNull();
});

it('certifies zero neighbouring load while slow approach remains strictly on the concave arc', () => {
  const {body, baseBody, predict, dt} = fixture(2, 0, 0, -80, .00001);
  const before = {...body.getPosition()};
  const result = predict()!;
  expect(result).not.toBeNull();
  expect(result.duration).toBe(0);
  expect(result.delay).toBe(dt);
  expect(result.proposal.reactions).toEqual([]);
  expect(result.proposal.events).toEqual([0]);
  expect(result.proposal.loadsAt(0, 1)).toEqual([]);
  expect(result.proposal.owners.has(baseBody)).toBe(true);
  expect(result.proposal.state.position.y).toBeGreaterThan(.7);
  expect(result.proposal.state.position.x).toBeLessThan(before.x);
  expect(body.getPosition()).toEqual(before);
});

it('does not suppress a receiver whose actual polygon protrudes above the tangent half-space', () => {
  const {baseBody, predict} = fixture(2, 0, 0, -80, .00001);
  baseBody.createFixture(new Box(.1, .1, {x: 0, y: 1}), {density: 1});
  expect(predict()).toBeNull();
});
