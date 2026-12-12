import {Box, Circle, Settings, World, type Body, type EdgeShape, type Fixture} from 'planck';
import {expect, it} from 'vitest';
import {placeObject, type ExperimentObject} from './scene';
import {rebuildStaticBoundary} from './boundaryFixtures';

function fixtureEntries() {
  const world = new World({gravity: {x: 0, y: 0}});
  const entries = [-1, 1].map((x, index) => {
    const definition = {...placeObject('platform', {x, y: -.5}, false, String(index)), width: 2, height: 1,
      friction: index ? .8 : .2, restitution: index ? .6 : .1};
    const body = world.createBody({position: {x, y: -.5}});
    body.createFixture(new Box(1, .5), {friction: definition.friction, restitution: definition.restitution});
    return {body, definition};
  });
  return {world, entries};
}
function fixtures(body: Body) {const result: Fixture[] = []; for (let fixture = body.getFixtureList(); fixture; fixture = fixture.getNext()) result.push(fixture); return result;}
function ends(fixture: Fixture) {const edge = fixture.getShape() as EdgeShape; return [fixture.getBody().getWorldPoint(edge.m_vertex1), fixture.getBody().getWorldPoint(edge.m_vertex2)];}

it('replaces static solids by their true external fixtures without an internal wall', () => {
  const {entries} = fixtureEntries();
  const old = entries.map(entry => entry.body.getFixtureList());
  const rebuilt = rebuildStaticBoundary(entries, {roundCategory: 2, contactTolerance: 1e-8});
  expect(rebuilt.boundary.runs).toHaveLength(4);
  for (const [index, entry] of entries.entries()) {
    expect(fixtures(entry.body).includes(old[index]!)).toBe(false);
    expect(fixtures(entry.body)).toHaveLength(3);
    expect(fixtures(entry.body).every(fixture => fixture.getType() === 'edge')).toBe(true);
    expect(fixtures(entry.body).every(fixture => fixture.getFriction() === entry.definition.friction && fixture.getRestitution() === entry.definition.restitution)).toBe(true);
    expect(fixtures(entry.body).every(fixture => !ends(fixture).every(point => point.x === 0))).toBe(true);
  }
});

it('gives coplanar owner fragments real ghost vertices across the body boundary', () => {
  const {entries} = fixtureEntries();
  rebuildStaticBoundary(entries, {roundCategory: 2, contactTolerance: 1e-8});
  const tops = entries.map(entry => fixtures(entry.body).find(fixture => ends(fixture).every(point => point.y === 0))!);
  const left = tops[0].getShape() as EdgeShape, right = tops[1].getShape() as EdgeShape;
  expect(left.m_hasVertex0).toBe(true); expect(right.m_hasVertex3).toBe(true);
  expect(entries[0].body.getWorldPoint(left.getPrevVertex())).toEqual({x: 2, y: 0});
  expect(entries[1].body.getWorldPoint(right.getNextVertex())).toEqual({x: -2, y: 0});
});

it('leaves dynamic fixtures intact and uses separate arc and backing collision filters', () => {
  const world = new World();
  const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
  const arcBody = world.createBody(); arcBody.createFixture(new Box(2, 2));
  const moving = placeObject('box', {x: -3, y: 1}, false, 'moving');
  const movingBody = world.createDynamicBody({position: moving});
  const original = movingBody.createFixture(new Circle(.5), {density: 1});
  const registered: Fixture[] = [];
  const entries = [{body: arcBody, definition: arc}, {body: movingBody, definition: moving}];
  rebuildStaticBoundary(entries, {roundCategory: 2, contactTolerance: 1e-8, onArcBacking: fixture => {registered.push(fixture);}});
  expect(movingBody.getFixtureList()).toBe(original);
  const chain = fixtures(arcBody).find(fixture => fixture.getType() === 'chain')!;
  expect(chain.getFilterMaskBits() & 2).toBe(0);
  expect(registered.length).toBeGreaterThan(0);
  expect(registered.every(fixture => fixture.getType() === 'edge' && fixture.getFilterMaskBits() === 0xffff && fixture.getShape().getRadius() === 0)).toBe(true);
});

it('extends a platform ghost along the precise adjoining arc tangent', () => {
  const world = new World();
  const definitions: ExperimentObject[] = [placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc'),
    {...placeObject('platform', {x: -1.75, y: .25}, false, 'landing'), width: 1, height: .5}];
  const entries = definitions.map(definition => {const body = world.createBody({position: definition}); body.createFixture(new Box(.5, .5)); return {body, definition};});
  rebuildStaticBoundary(entries, {roundCategory: 2, contactTolerance: 1e-8});
  const top = fixtures(entries[1].body).find(fixture => ends(fixture).every(point => point.y === .5))!;
  const edge = top.getShape() as EdgeShape;
  const ghost = entries[1].body.getWorldPoint(edge.getPrevVertex());
  expect(edge.m_hasVertex0).toBe(true); expect(ghost.y).toBe(.5); expect(ghost.x).toBeGreaterThan(-1.25);
});

it('keeps the external arc backing solid to non-round moving bodies', () => {
  const world = new World({gravity: {x: 0, y: 0}});
  const definition = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
  const body = world.createBody(); body.createFixture(new Box(2, 2));
  rebuildStaticBoundary([{body, definition}], {roundCategory: 2, contactTolerance: 1e-8});
  const moving = world.createDynamicBody({position: {x: 2, y: 1}, linearVelocity: {x: -4, y: 0}, fixedRotation: true, bullet: true});
  const box = new Box(.1, .1); box.m_radius = 2e-8;
  moving.createFixture(box, {density: 1});
  const previous = Settings.linearSlop;
  Settings.linearSlop = 1e-8;
  try {for (let step = 0; step < 120; step++) world.step(1 / 120);} finally {Settings.linearSlop = previous;}
  expect(moving.getPosition().x).toBeGreaterThanOrEqual(1.35 - 1e-7);
  expect(moving.getLinearVelocity().x).toBeCloseTo(0, 12);
});
