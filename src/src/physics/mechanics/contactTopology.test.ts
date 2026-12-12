import {Box, Circle, World} from 'planck';
import {expect, it} from 'vitest';
import {placeObject} from './scene';
import {createStaticTopology} from './contactTopology';

function surfaces(gap = 0, dynamic = false) {
  const world = new World({gravity: {x: 0, y: 0}});
  const entries = [-1, 1 + gap].map((x, i) => {
    const definition = {...placeObject('platform', {x, y: -.5}, false, String(i)), width: 2, height: 1};
    const body = world.createBody({type: dynamic && i === 1 ? 'dynamic' : 'static', position: {x, y: -.5}});
    body.createFixture(new Box(1, .5), {density: 1});
    return {body, definition};
  });
  return {world, entries};
}

it('identifies only shared internal static face intervals', () => {
  const {entries} = surfaces();
  const topology = createStaticTopology(entries);
  expect(topology.segments.get(entries[0].body)).toHaveLength(1);
  expect(topology.segments.get(entries[1].body)).toHaveLength(1);
  const first = topology.segments.get(entries[0].body)![0];
  expect(first.a).toEqual({x: 0, y: -1}); expect(first.b).toEqual({x: 0, y: 0});
  expect(createStaticTopology(surfaces(.000001).entries).segments.size).toBe(0);
  expect(createStaticTopology(surfaces(0, true).entries).segments.size).toBe(0);
});

it('suppresses internal wall impulses but keeps the top exterior support', () => {
  for (const y of [-.5, .1]) {
    const {world, entries} = surfaces();
    const topology = createStaticTopology(entries);
    const ball = world.createDynamicBody({position: {x: -.05, y}, bullet: true});
    ball.createFixture(new Circle(.1), {density: 1});
    let suppressed = 0, exterior = 0;
    world.on('pre-solve', contact => {
      if (topology.hiddenContact(contact)) {suppressed++; contact.setEnabled(false);}
      else exterior++;
    });
    world.step(1 / 120);
    if (y < 0) expect(suppressed).toBeGreaterThan(0);
    else {expect(suppressed).toBe(0); expect(exterior).toBeGreaterThan(0);}
  }
});
