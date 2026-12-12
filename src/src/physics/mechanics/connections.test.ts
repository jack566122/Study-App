import {describe, expect, it} from 'vitest';
import {attachHangingConnection, createHangingConnection, resizeHangingConnection, withConnectionLength, findHangingAttachment, createConnection, connectionWorldPoint, isValidConnections} from './connections';
import {createScene, isExperimentScene, placeObject} from './scene';
import {createSimulation} from './simulation';

describe('mechanics connections', () => {
  it.each(['spring', 'rope', 'rod'] as const)('connects both ends of a %s without retaining a world suspension', kind => {
    const link = createHangingConnection(kind, {x: 0, y: 4}, 2, 'link', 0);
    const first = placeObject('particle', {x: -.5, y: 4}, false, 'first');
    const candidate = findHangingAttachment(first, [link], 54);
    expect(candidate).toMatchObject({endpoint: 'a'});
    const one = attachHangingConnection(link, first, 'a', [first]);
    expect(one.connection.a.bodyId).toBe(first.id);
    expect(one.connection.freeEnd).toBe(true);
    expect(isValidConnections([one.connection], [one.body])).toBe(true);
    const other = placeObject('particle', {x: 2.5, y: 4}, false, 'second');
    expect(findHangingAttachment(other, [one.connection], 54, [one.body, other])).toMatchObject({endpoint: 'b'});
    const two = attachHangingConnection(one.connection, other, 'b', [one.body, other]);
    expect(two.connection).toMatchObject({a: {bodyId: 'first'}, b: {bodyId: 'second'}, freeEnd: false});
    const run = createSimulation({...createScene(), ground: false, objects: [one.body, two.body], connections: [two.connection]});
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('first')!.y).toBeLessThan(1);
    expect(run.read('second')!.y).toBeLessThan(1);
    expect(Math.abs(run.read('first')!.y - run.read('second')!.y)).toBeLessThan(.001);
  });
  it('persists a free hanging spring and creates a working elastic joint after attachment', () => {
    const free = createHangingConnection('spring', {x: 0, y: 4}, 2, 's');
    const empty = {...createScene(), ground: false, connections: [free]};
    expect(isExperimentScene(JSON.parse(JSON.stringify(empty)))).toBe(true);
    expect(createSimulation(empty).connectionSnapshot()).toEqual([free]);
    const body = placeObject('particle', {x: 0, y: 1.5}, false, 'b');
    const attached = attachHangingConnection(free, body);
    const run = createSimulation({...empty, objects: [attached.body], connections: [{...attached.connection, damping: 8}]});
    for (let i = 0; i < 1200; i++) run.step();
    const end = connectionWorldPoint(attached.connection.b, run.snapshot())!;
    expect(end.y).toBeCloseTo(2 - 9.81 / 20, 2);
    expect(run.read('b')!.angle).toBe(0);
    expect(run.read('b')!.angularVelocity).toBe(0);
  });
  it('follows a rotating first body while the other tip is free, and persists that state', () => {
    const first = placeObject('box', {x: 0, y: 4}, false, 'first');
    const link = createHangingConnection('spring', {x: 0, y: 4}, 2, 's', 0);
    const attached = attachHangingConnection(link, first, 'a', [first]);
    const rotated = {...attached.body, x: 3, angle: 90};
    const tip = connectionWorldPoint(attached.connection.b, [rotated])!;
    expect(tip.x).toBeCloseTo(3);
    expect(tip.y).toBeCloseTo(6);
    const scene = {...createScene(), objects: [rotated], connections: [attached.connection]};
    expect(isExperimentScene(JSON.parse(JSON.stringify(scene)))).toBe(true);
    expect(isValidConnections([withConnectionLength(attached.connection, 3)], [rotated])).toBe(true);
    const run = createSimulation(scene);
    run.step();
    expect(run.read('first')!.vy).toBeLessThan(0);
    expect(findHangingAttachment(rotated, [attached.connection], 54, [rotated])).toBeNull();
  });
  it('also attaches the world origin after the tip has already been connected', () => {
    const first = placeObject('particle', {x: 2.5, y: 4}, false, 'first');
    const second = placeObject('particle', {x: -.5, y: 4}, false, 'second');
    const link = createHangingConnection('rope', {x: 0, y: 4}, 2, 's', 0);
    const end = attachHangingConnection(link, first);
    expect(findHangingAttachment(second, [end.connection], 54, [end.body, second])).toMatchObject({endpoint: 'a'});
    const both = attachHangingConnection(end.connection, second, 'a', [end.body, second]);
    expect(isValidConnections([both.connection], [end.body, both.body])).toBe(true);
    expect(both.connection.a.bodyId).toBe('second');
    expect(both.connection.b.bodyId).toBe('first');
  });
  it('persists an unconnected hanging item without manufacturing a fixed-to-fixed joint', () => {
    const link = createHangingConnection('rope', {x: 2, y: 4}, .02, 'r');
    const scene = {...createScene(), objects: [], connections: [link]};
    expect(isExperimentScene(JSON.parse(JSON.stringify(scene)))).toBe(true);
    const run = createSimulation(scene);
    run.step();
    expect(run.connectionSnapshot()).toEqual([link]);
    const resized = withConnectionLength(link, .1);
    expect(resized.b.y).toBeCloseTo(3.9);
    const dragged = resizeHangingConnection(resized, {x: 2.3, y: 3.6});
    expect(dragged.length).toBeCloseTo(.5);
  });
  it('offers nearby attachment, aligns the body and creates a real rod constraint after confirmation', () => {
    const link = createHangingConnection('rod', {x: 0, y: 4}, 1, 'r');
    const body = placeObject('circle', {x: .03, y: 2.5}, false, 'b');
    expect(findHangingAttachment(body, [link], 54)?.connectionId).toBe('r');
    expect(findHangingAttachment({...body, y: 1}, [link], 54)).toBeNull();
    const attached = attachHangingConnection(link, body);
    expect(isValidConnections([attached.connection], [attached.body])).toBe(true);
    const anchor = connectionWorldPoint(attached.connection.b, [attached.body])!;
    expect(anchor.x).toBeCloseTo(link.b.x);
    expect(anchor.y).toBeCloseTo(link.b.y);
    const run = createSimulation({...createScene(), objects: [attached.body], connections: [attached.connection]});
    for (let i = 0; i < 360; i++) run.step();
    const end = connectionWorldPoint(attached.connection.b, run.snapshot())!;
    expect(Math.hypot(end.x - link.a.x, end.y - link.a.y)).toBeCloseTo(1, 2);
  });
  it('keeps body anchors local while resolving their world positions', () => {
    const body = {...placeObject('box', {x: 2, y: 3}, false, 'b'), angle: 90};
    const anchor = {bodyId: 'b', x: 1, y: 0};
    expect(connectionWorldPoint(anchor, [body])!.x).toBeCloseTo(2);
    expect(connectionWorldPoint(anchor, [body])!.y).toBeCloseTo(4);
    const link = createConnection('rod', {bodyId: null, x: 2, y: 6}, anchor, [body], 'r');
    expect(link).toMatchObject({length: 2, a: {bodyId: null}, b: anchor});
  });

  it('rejects dangling references, duplicate identifiers and fixed-to-fixed links', () => {
    const body = placeObject('box', {x: 0, y: 2}, false, 'b');
    const fixed = {bodyId: null, x: 0, y: 4};
    const link = createConnection('rope', fixed, {bodyId: 'b', x: 0, y: 0}, [body], 'r')!;
    expect(isValidConnections([link], [body])).toBe(true);
    expect(isValidConnections([link], [])).toBe(false);
    expect(isValidConnections([link, link], [body])).toBe(false);
    expect(isValidConnections([{...link, b: fixed}], [body])).toBe(false);
    expect(isValidConnections([{...link, length: 0}], [body])).toBe(false);
    expect(isValidConnections([{...link, a: link.b}], [body])).toBe(false);
  });
});
