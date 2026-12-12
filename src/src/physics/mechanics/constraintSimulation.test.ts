import {describe, expect, it} from 'vitest';
import {createConnection, type ConnectionKind} from './connections';
import {createScene, placeObject} from './scene';
import {createSimulation} from './simulation';

function hanging(kind: ConnectionKind) {
  const body = placeObject('circle', {x: 0, y: 3}, false, 'b');
  const connection = createConnection(kind, {bodyId: null, x: 0, y: 5}, {bodyId: 'b', x: 0, y: 0}, [body], 'c')!;
  return {body, connection};
}

describe('mechanics constraint simulation', () => {
  it('locks a fixed rod direction while a live rod can swing, without freezing body rotation', () => {
    const body = {...placeObject('box', {x: 2, y: 5}, false, 'b'), angularVelocity: 90};
    const connection = createConnection('rod', {bodyId: null, x: 0, y: 5}, {bodyId: 'b', x: 0, y: 0}, [body], 'c')!;
    const scene = {...createScene(), ground: false, objects: [body], connections: [{...connection, fixed: true, angle: 0}]};
    const fixed = createSimulation(scene);
    const live = createSimulation({...scene, connections: [connection]});
    for (let i = 0; i < 120; i++) { fixed.step(); live.step(); }
    expect(fixed.read('b')!.x).toBeCloseTo(2, 5);
    expect(fixed.read('b')!.y).toBeCloseTo(5, 5);
    expect(fixed.read('b')!.angle).toBeGreaterThan(80);
    expect(live.read('b')!.y).toBeLessThan(4);
    const time = fixed.time;
    fixed.replaceConnection({...connection, fixed: false, angle: 0});
    for (let i = 0; i < 120; i++) fixed.step();
    expect(fixed.time).toBeGreaterThan(time);
    expect(fixed.read('b')!.y).toBeLessThan(4);
  });

  it('keeps a fixed rope on its ray, lets it slacken and prevents extension', () => {
    const {body, connection} = hanging('rope');
    const scene = {...createScene(), ground: false, objects: [{...body, vx: 2}], connections: [{...connection, length: 3, fixed: true, angle: 270}]};
    const taut = createSimulation(scene);
    for (let i = 0; i < 360; i++) taut.step();
    expect(taut.read('b')!.x).toBeCloseTo(0, 4);
    expect(taut.read('b')!.y).toBeCloseTo(2, 2);
    const slack = createSimulation({...scene, gravityAngle: 90});
    for (let i = 0; i < 36; i++) slack.step();
    expect(slack.read('b')!.x).toBeCloseTo(0, 4);
    expect(slack.read('b')!.y).toBeGreaterThan(3.3);
    expect(slack.read('b')!.vy).toBeCloseTo(2.943, 5);
    for (let i = 0; i < 240; i++) slack.step();
    expect(slack.read('b')!.y).toBeLessThanOrEqual(5.01);
    slack.removeConnection('c');
    slack.replaceObject({...body, ...slack.read('b'), vx: 2});
    for (let i = 0; i < 24; i++) slack.step();
    expect(slack.read('b')!.x).toBeGreaterThan(.3);
  });

  it('lets a slack rope fall freely before tension arrests its extension', () => {
    const {body, connection} = hanging('rope');
    const run = createSimulation({...createScene(), ground: false, objects: [body], connections: [{...connection, length: 3}]});
    for (let i = 0; i < 12; i++) run.step();
    expect(run.read('b')!.vy).toBeCloseTo(-0.981, 5);
    expect(run.read('b')!.y).toBeLessThan(3);
    for (let i = 0; i < 240; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(2, 2);
    expect(run.read('b')!.vy).toBeCloseTo(0, 4);
  });

  it('keeps a rod length while transmitting compression', () => {
    const {body, connection} = hanging('rod');
    const scene = {...createScene(), ground: false, gravityAngle: 90, objects: [body], connections: [connection]};
    const run = createSimulation(scene);
    for (let i = 0; i < 240; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(3, 5);
    expect(run.read('b')!.vy).toBeCloseTo(0, 5);
  });

  it('settles a spring at mg/k extension with mass in kilograms and stiffness in N/m', () => {
    const {body, connection} = hanging('spring');
    const run = createSimulation({...createScene(), ground: false, objects: [body], connections: [{...connection, stiffness: 20, damping: 8}]});
    for (let i = 0; i < 1200; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(3 - 9.81 / 20, 2);
    expect(run.read('b')!.vy).toBeCloseTo(0, 3);
  });

  it('oscillates around spring rest length with the expected mass-stiffness period', () => {
    const body = placeObject('circle', {x: 3, y: 3}, false, 'b');
    const connection = createConnection('spring', {bodyId: null, x: 0, y: 3}, {bodyId: 'b', x: 0, y: 0}, [body], 'c')!;
    const scene = {...createScene(), gravity: 0, ground: false, objects: [body], connections: [{...connection, length: 2, stiffness: 4, damping: 0}]};
    const run = createSimulation(scene);
    // omega=sqrt(k/m)=2 rad/s, so half a period is pi/2 seconds.
    for (let i = 0; i < 188; i++) run.step();
    expect(run.read('b')!.x).toBeCloseTo(1, 1);
    expect(createSimulation(scene).read('b')!.x).toBe(3);
    expect(scene.connections[0].length).toBe(2);
  });

  it('applies torque through an off-center body-local rod attachment', () => {
    const body = placeObject('box', {x: 0, y: 3}, false, 'b');
    const connection = createConnection('rod', {bodyId: null, x: 0, y: 5}, {bodyId: 'b', x: .5, y: 0}, [body], 'c')!;
    const run = createSimulation({...createScene(), ground: false, objects: [body], connections: [connection]});
    for (let i = 0; i < 120; i++) run.step();
    expect(Math.abs(run.read('b')!.angle)).toBeGreaterThan(5);
    const snapshot = run.snapshot()[0];
    const angle = snapshot.angle * Math.PI / 180;
    const anchor = {x: snapshot.x + .5 * Math.cos(angle), y: snapshot.y + .5 * Math.sin(angle)};
    expect(Math.hypot(anchor.x, anchor.y - 5)).toBeCloseTo(Math.sqrt(4.25), 3);
  });

  it('preserves body-local attachments when a paused object is replaced and removes dangling joints', () => {
    const {body, connection} = hanging('rod');
    const run = createSimulation({...createScene(), ground: false, objects: [body], connections: [connection]});
    run.step();
    run.replaceObject({...body, ...run.read('b'), mass: 2});
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(3, 5);
    expect(run.connectionSnapshot()).toEqual([connection]);
    run.removeObject('b');
    expect(run.connectionSnapshot()).toEqual([]);
  });

  it('updates one paused constraint without resetting the world clock', () => {
    const {body, connection} = hanging('rope');
    const run = createSimulation({...createScene(), ground: false, objects: [body], connections: [connection]});
    run.step();
    const time = run.time;
    run.replaceConnection({...connection, length: 3});
    expect(run.time).toBe(time);
    expect(run.connectionSnapshot()[0].length).toBe(3);
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(2, 2);
    run.removeConnection('c');
    run.step();
    expect(run.read('b')!.vy).toBeLessThan(0);
  });
});
