import {describe, expect, it} from 'vitest';
import {editObject, objectHandles} from './objectEditing';
import {localToWorld} from './shapeGeometry';
import {placeObject} from './scene';
import {createScene} from './scene';
import {createConnection} from './connections';
import {createSimulation, SIMULATION_STEP} from './simulation';

describe('direct geometry editing', () => {
  it.each([0, 37, 90])('keeps the opposite side fixed during a one-sided stretch at %s degrees', angle => {
    const object = {...placeObject('box', {x: 2, y: 3}, false, 'b'), angle};
    const handle = objectHandles(object, 54).find(h => h.id === 'e')!;
    const from = localToWorld(object, handle.point), to = localToWorld(object, {x: 1.25, y: 0});
    const resized = editObject(object, handle, from, to);
    expect(resized.width).toBeCloseTo(1.75);
    const before = localToWorld(object, {x: -.5, y: 0}), after = localToWorld(resized, {x: -resized.width / 2, y: 0});
    expect(after.x).toBeCloseTo(before.x); expect(after.y).toBeCloseTo(before.y);
    expect(resized.height).toBe(1); expect(resized.mass).toBe(1);
  });
  it('resizes a corner along two axes without flipping through the opposite corner', () => {
    const object = placeObject('box', {x: 0, y: 0}, false, 'b');
    const handle = objectHandles(object, 54).find(h => h.id === 'ne')!;
    const resized = editObject(object, handle, {x: .5, y: .5}, {x: 2, y: 1});
    expect(resized).toMatchObject({width: 2.5, height: 1.5, x: .75, y: .25});
    expect(editObject(object, handle, {x: .5, y: .5}, {x: -3, y: -3}).width).toBeGreaterThan(0);
  });
  it('uses geometry-specific radius, endpoint and rotation handles', () => {
    const ball = placeObject('particle', {x: 0, y: 3}, false, 'b');
    expect(objectHandles(ball, 54).some(h => h.kind === 'rotate')).toBe(false);
    const handle = objectHandles(ball, 54).find(h => h.id === 'e')!;
    expect(editObject(ball, handle, {x: .5, y: 3}, {x: .8, y: 3})).toMatchObject({radius: .8, x: 0, y: 3});
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    expect(objectHandles(arc, 54).map(h => h.id)).toEqual(['radius', 'arcEnd', 'arcStart', 'rotate']);
    expect(objectHandles(placeObject('ramp', {x: 0, y: 0}, false, 'r'), 54).map(h => h.id)).not.toContain('nw');
  });
  it('rotates continuously across zero degrees', () => {
    const object = {...placeObject('box', {x: 0, y: 0}, false, 'b'), angle: 179};
    const handle = objectHandles(object, 54).find(h => h.id === 'rotate')!;
    const rotated = editObject(object, handle, {x: -1, y: .01}, {x: -1, y: -.01});
    expect(rotated.angle).toBeGreaterThan(179); expect(rotated.angle).toBeLessThan(182);
  });
  it('rebuilds collision width, density and rotational inertia after a paused edit', () => {
    const b = placeObject('box', {x: 3, y: 3}, false, 'b');
    const spring = {...createConnection('spring', {bodyId: null, x: 0, y: 3.25}, {bodyId: 'b', x: 0, y: .25}, [b], 's')!, length: 2, damping: 0};
    const run = createSimulation({...createScene(), gravityEnabled: false, ground: false, objects: [b], connections: [spring]});
    const h = objectHandles(b, 54).find(h => h.id === 'e')!;
    const next = editObject(b, h, {x: 3.5, y: 3}, {x: 4.5, y: 3});
    // Centre is displaced by .5; keep the same spring extension for the inertia comparison.
    run.replaceObject({...next, x: 3});
    run.step();
    expect(next.mass).toBe(1);
    expect(run.read('b')!.angularVelocity * Math.PI / 180 / SIMULATION_STEP).toBeCloseTo(5 / (5 / 12), 1);
    const wall = {...placeObject('wall', {x: 2, y: 2}, false, 'wall'), width: .2};
    const body = placeObject('box', {x: 0, y: 2}, false, 'moving');
    const collision = createSimulation({...createScene(), gravityEnabled: false, ground: false, objects: [body, wall]});
    collision.replaceObject({...body, width: 3, vx: 4});
    for (let i = 0; i < 60; i++) collision.step();
    expect(collision.read('moving')!.x).toBeLessThan(.5);
  });
});
