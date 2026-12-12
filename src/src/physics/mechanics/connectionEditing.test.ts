import {describe, expect, it} from 'vitest';
import {attachHangingConnection, createHangingConnection, connectionWorldPoint, isValidConnections} from './connections';
import {connectionAngle, createHangingFromPoints, dragHangingConnection, editHangingConnection, snapConnectionPoint} from './connectionEditing';
import {createScene, isExperimentScene, placeObject} from './scene';
import {createSimulation} from './simulation';

describe('suspension, length and angle editing', () => {
  it('stretches and rotates a spring without changing its authored rest length', () => {
    const spring = createHangingConnection('spring', {x: 0, y: 4}, 1, 's', 0);
    const stretched = dragHangingConnection(spring, [], 'length', {x: 1, y: 4}, {x: 2, y: 4}).connection;
    expect(stretched.length).toBe(1);
    expect(stretched.b).toMatchObject({x: 2, y: 4});
    expect(isValidConnections([stretched], [])).toBe(true);
    const turned = editHangingConnection(stretched, [], {angle: 90}).connection;
    expect(turned.length).toBe(1);
    expect(turned.b.x).toBeCloseTo(0);
    expect(turned.b.y).toBeCloseTo(6);
    const authored = editHangingConnection(turned, [], {length: .5}).connection;
    expect(authored.length).toBe(.5);
    expect(authored.b).toEqual(turned.b);
    expect(isExperimentScene({...createScene(), connections: [authored]})).toBe(true);
  });

  it('retains the spring rest length when stretching a tip attached to a body or an attached origin', () => {
    const spring = createHangingConnection('spring', {x: 0, y: 4}, 1, 's', 0);
    const body = placeObject('particle', {x: 1.5, y: 4}, false, 'b');
    const attached = attachHangingConnection(spring, body);
    const stretched = dragHangingConnection(attached.connection, [attached.body], 'length', {x: 1, y: 4}, {x: 2, y: 4});
    expect(stretched.connection.length).toBe(1);
    expect(connectionWorldPoint(stretched.connection.b, [stretched.object!])).toEqual({x: 2, y: 4});
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false,
      objects: [stretched.object!], connections: [stretched.connection]});
    run.step();
    expect(run.read('b')!.vx).toBeLessThan(-.16);
    const first = placeObject('particle', {x: 0, y: 4}, false, 'a');
    const start = attachHangingConnection(spring, first, 'a', [first]);
    const tip = dragHangingConnection(start.connection, [start.body], 'length', {x: 1, y: 4}, {x: 3, y: 4});
    expect(tip.connection.length).toBe(1);
    expect(connectionWorldPoint(tip.connection.b, [start.body])).toEqual({x: 3, y: 4});
    expect(isValidConnections([tip.connection], [start.body])).toBe(true);
  });
  it('creates a hanging item from two distinct grid-snapped world points', () => {
    const a = snapConnectionPoint({x: 2.07, y: 4.09}, true, 54);
    const b = snapConnectionPoint({x: 4.05, y: 4.02}, true, 54);
    const link = createHangingFromPoints('rod', a, b, 'r')!;
    expect(link).toMatchObject({a: {bodyId: null, x: 2, y: 4}, b: {bodyId: null, x: 4, y: 4}, length: 2, angle: 0, fixed: false, freeEnd: true});
    expect(createHangingFromPoints('rope', a, a, 'empty')).toBeNull();
    expect(connectionAngle(createHangingFromPoints('rope', a, {x: 2, y: 7}, 'up')!, [])).toBe(90);
    expect(snapConnectionPoint({x: .102, y: .199}, true, 2000)).toEqual({x: .1, y: .2});
    expect(snapConnectionPoint({x: .108, y: .19}, true, 2000)).toEqual({x: .108, y: .19});
    expect(snapConnectionPoint({x: 2.07, y: 4.09}, false, 54)).toEqual({x: 2.07, y: 4.09});
  });

  it('separates radial length, tangential angle and suspension translation gestures', () => {
    const link = createHangingFromPoints('rod', {x: 1, y: 4}, {x: 3, y: 4}, 'r')!;
    const resized = dragHangingConnection(link, [], 'length', {x: 2, y: 4.5}, {x: 3, y: 5.5}).connection;
    expect(resized.length).toBeCloseTo(3);
    expect(connectionAngle(resized, [])).toBe(0);
    const rotated = dragHangingConnection(link, [], 'angle', {x: 3, y: 4}, {x: 1, y: 6}).connection;
    expect(rotated.length).toBe(2);
    expect(connectionAngle(rotated, [])).toBe(90);
    const moved = dragHangingConnection(rotated, [], 'anchor', {x: 1, y: 4}, {x: 2.35, y: 5.2}).connection;
    expect(moved.a.x).toBeCloseTo(2.35); expect(moved.a.y).toBeCloseTo(5.2);
    expect(moved.length).toBe(2);
    expect(connectionAngle(moved, [])).toBe(90);
    expect(moved.b.x).toBeCloseTo(2.35);
    expect(moved.b.y).toBeCloseTo(7.2);
    const crossing = dragHangingConnection(link, [], 'angle', {x: 3, y: 3.99}, {x: 3, y: 4.01}).connection;
    expect(connectionAngle(crossing, [])).toBeLessThan(1);
  });

  it('edits a connected item by moving its body without losing its local attachment', () => {
    const free = createHangingConnection('rope', {x: 0, y: 4}, 2, 'r');
    const body = {...placeObject('box', {x: 0, y: 1.5}, false, 'b'), angle: 30};
    const attached = attachHangingConnection(free, body);
    const edit = editHangingConnection(attached.connection, [attached.body], {length: 3, angle: 0});
    expect(edit.object!.angle).toBe(30);
    expect(edit.connection.b).toEqual(attached.connection.b);
    const end = connectionWorldPoint(edit.connection.b, [edit.object!])!;
    expect(end.x).toBeCloseTo(3); expect(end.y).toBeCloseTo(4);
    expect(isValidConnections([edit.connection], [edit.object!])).toBe(true);
    const shift = editHangingConnection(edit.connection, [edit.object!], {origin: {x: 2, y: 5}, fixed: true});
    expect(connectionWorldPoint(shift.connection.b, [shift.object!])).toEqual({x: 5, y: 5});
    expect(shift.connection).toMatchObject({length: 3, angle: 0, fixed: true});
    const scene = {...createScene(), objects: [shift.object!], connections: [shift.connection]};
    expect(isExperimentScene(JSON.parse(JSON.stringify(scene)))).toBe(true);
    expect(isValidConnections([{...shift.connection, fixed: 'yes'}], scene.objects)).toBe(false);
  });

  it('moves a slack legacy rope suspension without changing its span, angle or maximum length', () => {
    const body = placeObject('point', {x: 0, y: 3}, false, 'b');
    const legacy = {id: 'old', kind: 'rope' as const, a: {bodyId: null, x: 0, y: 5},
      b: {bodyId: 'b', x: 0, y: 0}, length: 3, stiffness: 20, damping: 1};
    expect(isExperimentScene({...createScene(), objects: [body], connections: [legacy]})).toBe(true);
    const edit = editHangingConnection(legacy, [body], {origin: {x: 1.25, y: 6.5}});
    expect(edit.object).toMatchObject({x: 1.25, y: 4.5});
    expect(edit.connection).toMatchObject({length: 3, angle: 270, fixed: false});
    expect(connectionAngle(edit.connection, [edit.object!])).toBe(270);
    const rotated = dragHangingConnection(legacy, [body], 'angle', {x: 0, y: 3}, {x: 2, y: 5});
    expect(rotated.connection.length).toBe(3);
    expect(connectionAngle(rotated.connection, [rotated.object!])).toBe(0);
    expect(rotated.object).toMatchObject({x: 2, y: 5});
    expect(isValidConnections([{...edit.connection, angle: NaN}], [edit.object!])).toBe(false);
  });
});
