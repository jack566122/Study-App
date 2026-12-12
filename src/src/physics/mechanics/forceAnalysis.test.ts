import {describe, expect, it} from 'vitest';
import {Box, World} from 'planck';
import {createScene, placeObject} from './scene';
import {createSimulation, SIMULATION_STEP} from './simulation';
import {connectionWorldPoint, createConnection} from './connections';
import {createForceRecorder, type ForceKind} from './forceAnalysis';

function sum(run: ReturnType<typeof createSimulation>, bodyId: string, kinds?: ForceKind[]) {
  return run.forceSnapshot().forces.filter(f => f.bodyId === bodyId && (!kinds || kinds.includes(f.kind)))
    .reduce((v, f) => ({x: v.x + f.vector.x, y: v.y + f.vector.y}), {x: 0, y: 0});
}
const steps = (run: ReturnType<typeof createSimulation>, n: number) => {for (let i = 0; i < n; i++) run.step();};
describe('force readings from the actual solver', () => {
  it('preserves the force and moment of an analytic support load across intermediate predicted poses', () => {
    const world = new World(), body = world.createDynamicBody({position: {x: 2, y: 3}});
    body.createFixture(new Box(1, .25), {density: 1});
    const recorder = createForceRecorder(world, new Map([[body, 'base']]), .1);
    recorder.beginTick(.1); recorder.beginSubstep(.05);
    body.setTransform({x: 2.00001, y: 2.99999}, .00001);
    recorder.recordWorld(body, 'normal', 'rider', {x: 1.5, y: 3.25}, {x: 0, y: -.2});
    recorder.beginSubstep(.05);
    body.setTransform({x: 2.00002, y: 2.99998}, -.00002);
    recorder.recordWorld(body, 'normal', 'rider', {x: 2.5, y: 3.25}, {x: 0, y: -.3});
    body.setTransform({x: 2, y: 3}, 0);
    recorder.endTick();
    const load = recorder.snapshot(.1).forces.find(force => force.source === 'rider')!;
    expect(load.vector).toEqual({x: 0, y: -5});
    expect(load.point.y).toBe(3.25);
    expect((load.point.x - 2) * load.vector.y).toBeCloseTo(-.5, 13);
  });
  it('never fabricates a contact before solving, and retains solved support after sleep', () => {
    const body = placeObject('box', {x: 0, y: .515}, false, 'b');
    const run = createSimulation({...createScene(), objects: [body]});
    expect(run.forceSnapshot().ready).toBe(false);
    expect(sum(run, 'b', ['normal']).y).toBe(0);
    expect(sum(run, 'b', ['gravity']).y).toBeCloseTo(-9.81);
    steps(run, 480);
    expect(sum(run, 'b', ['normal']).y).toBeCloseTo(9.81, 3);
    expect(sum(run, 'b').y).toBeCloseTo(0, 3);
    const support = run.forceSnapshot().forces.filter(f => f.bodyId === 'b' && f.kind === 'normal');
    expect(support.length).toBeGreaterThan(0);
    expect(support.every(f => Math.abs(f.point.y) < 1e-10)).toBe(true);
  });
  it('resolves true static friction and the inclined-plane normal, including their signs', () => {
    const ramp = {...placeObject('ramp', {x: 0, y: 1}, false, 'r'), friction: 1};
    const normal = {x: -1 / Math.sqrt(5), y: 2 / Math.sqrt(5)};
    const body = {...placeObject('particle', {x: normal.x * .21, y: 1 + normal.y * .21}, false, 'b'), radius: .2, friction: 1, mass: 2};
    const run = createSimulation({...createScene(), ground: false, objects: [ramp, body]});
    steps(run, 480);
    const n = sum(run, 'b', ['normal']), f = sum(run, 'b', ['staticFriction']);
    expect(Math.hypot(n.x, n.y)).toBeCloseTo(19.62 * normal.y, 2);
    expect(Math.hypot(f.x, f.y)).toBeCloseTo(19.62 / Math.sqrt(5), 2);
    expect(n.x).toBeLessThan(0); expect(f.x).toBeGreaterThan(0);
    expect(sum(run, 'b').x).toBeCloseTo(0, 2); expect(sum(run, 'b').y).toBeCloseTo(0, 2);
  });
  it('reports sliding friction from tangential impulses, not a preset mu*mg arrow', () => {
    const body = {...placeObject('box', {x: 0, y: .515}, false, 'b'), vx: 3, friction: .2};
    const run = createSimulation({...createScene(), groundFriction: .2, objects: [body]});
    steps(run, 12);
    expect(sum(run, 'b', ['kineticFriction']).x).toBeCloseTo(-.2 * 9.81, 2);
    expect(sum(run, 'b', ['staticFriction']).x).toBe(0);
  });
  it('records several contact faces and the actually applied external force', () => {
    const body = {...placeObject('box', {x: 0, y: .515}, false, 'b'), friction: 0};
    const wall = {...placeObject('wall', {x: .61, y: 1}, false, 'w'), width: .2, friction: 0};
    const run = createSimulation({...createScene(), groundFriction: 0, objects: [body, wall]});
    expect(run.setExternalForce('push', 'b', {x: 5, y: 0})).toBe(true);
    steps(run, 240);
    expect(sum(run, 'b', ['normal']).x).toBeCloseTo(-5, 2);
    expect(sum(run, 'b', ['normal']).y).toBeCloseTo(9.81, 2);
    expect(sum(run, 'b', ['external']).x).toBe(5);
    expect(sum(run, 'b').x).toBeCloseTo(0, 2);
  });
  it('follows a curved contact normal instead of using an upward bounding-box normal', () => {
    const arc = {...placeObject('arcPlatform', {x: 0, y: 0}, false, 'a'), friction: 0};
    const normal = {x: -Math.SQRT1_2, y: Math.SQRT1_2};
    const point = {x: -1.25 + 2 * Math.SQRT1_2, y: 2.5 - 2 * Math.SQRT1_2};
    const b = {...placeObject('particle', {x: point.x + normal.x * .11, y: point.y + normal.y * .11}, false, 'b'),
      radius: .1, vx: -normal.x * .2, vy: -normal.y * .2, friction: 0};
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [arc, b]});
    let found = false;
    for (let i = 0; i < 12; i++) {
      run.step(); const n = sum(run, 'b', ['normal']), length = Math.hypot(n.x, n.y);
      if (length > .01) {found = true; expect((n.x * normal.x + n.y * normal.y) / length).toBeGreaterThan(.995);}
    }
    expect(found).toBe(true);
  });
  it('uses a rope constraint reaction at its actual local attachment', () => {
    const b = placeObject('particle', {x: -.2, y: 3}, false, 'b');
    const c = createConnection('rope', {bodyId: null, x: 0, y: 5}, {bodyId: 'b', x: .2, y: 0}, [b], 'rope')!;
    const run = createSimulation({...createScene(), ground: false, objects: [b], connections: [c]});
    steps(run, 1200);
    expect(sum(run, 'b', ['tension']).y).toBeCloseTo(9.81, 1);
    const t = run.forceSnapshot().forces.find(f => f.bodyId === 'b' && f.kind === 'tension')!;
    const p = connectionWorldPoint(c.b, run.snapshot())!;
    expect(t.point.x).toBeCloseTo(p.x); expect(t.point.y).toBeCloseTo(p.y);
  });
  it('records the exact integrated spring impulses and keeps damping separate', () => {
    const b = {...placeObject('particle', {x: 2, y: 4}, false, 'b'), vx: 1};
    const c = {...createConnection('spring', {bodyId: null, x: 0, y: 4}, {bodyId: 'b', x: 0, y: 0}, [b], 's')!, length: 1.5, damping: 2};
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [b], connections: [c]});
    run.step();
    expect(sum(run, 'b', ['spring']).x).toBeLessThan(-9.9);
    expect(sum(run, 'b', ['damping']).x).toBeLessThan(-1.5);
    expect(sum(run, 'b').x).toBeCloseTo((run.read('b')!.vx - 1) / SIMULATION_STEP, 8);
  });
  it('reports equal and opposite rod reactions under tension and compression', () => {
    for (const push of [-3, 3]) {
      const a = placeObject('particle', {x: -1, y: 3}, false, 'a');
      const b = placeObject('particle', {x: 1, y: 3}, false, 'b');
      const rod = createConnection('rod', {bodyId: 'a', x: 0, y: 0}, {bodyId: 'b', x: 0, y: 0}, [a, b], 'r')!;
      const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [a, b], connections: [rod]});
      run.setExternalForce('push', 'a', {x: push, y: 0}); run.step();
      expect(sum(run, 'a', ['rod']).x).toBeCloseTo(-push / 2, 8);
      expect(sum(run, 'b', ['rod']).x).toBeCloseTo(push / 2, 8);
      expect(sum(run, 'a').x + sum(run, 'b').x).toBeCloseTo(push, 8);
    }
  });
  it('uses an off-centre external application point and its actual torque', () => {
    const b = placeObject('box', {x: 0, y: 3}, false, 'b');
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [b]});
    run.setExternalForce('push', 'b', {x: 4, y: 0}, {x: 0, y: .25}); run.step();
    const force = run.forceSnapshot().forces.find(f => f.kind === 'external')!;
    expect(force.vector).toEqual({x: 4, y: 0});
    expect(force.point.y - run.read('b')!.y).toBeCloseTo(.25, 5);
    // I=m(w²+h²)/12=1/6; torque=-1 N·m gives alpha=-6 rad/s².
    expect(run.read('b')!.angularVelocity * Math.PI / 180 / SIMULATION_STEP).toBeCloseTo(-6, 8);
    expect(sum(run, 'b').x).toBeCloseTo(run.read('b')!.vx / SIMULATION_STEP, 8);
    run.removeExternalForce('push'); run.step(); expect(sum(run, 'b', ['external']).x).toBe(0);
  });
  it('marks collision impulses as short-interval average forces and retains their event time', () => {
    const b = {...placeObject('circle', {x: 0, y: 2}, false, 'b'), radius: .2, vy: -5, restitution: .8};
    const run = createSimulation({...createScene(), objects: [b], groundRestitution: .8});
    let impact = null;
    for (let i = 0; i < 80; i++) {run.step(); impact = run.forceSnapshot().impacts.find(f => f.bodyId === 'b'); if (impact) break;}
    expect(impact).toBeTruthy();
    expect(impact!.vector.y).toBeGreaterThan(100);
    expect(impact!.vector.y * impact!.interval).toBeCloseTo(impact!.impulse.y, 8);
    steps(run, 2);
    expect(run.forceSnapshot().impacts.length).toBeGreaterThan(0);
    expect(sum(run, 'b', ['normal']).y).toBe(0);
  });
  it('force queries are read-only and edits invalidate stale contact readings', () => {
    const scene = {...createScene(), objects: [placeObject('box', {x: 0, y: 3}, false, 'b')]};
    const a = createSimulation({...scene, forceAnalysis: {b: {enabled: true, resultant: true}}}), b = createSimulation(scene);
    for (let i = 0; i < 180; i++) {a.step(); b.step(); a.forceSnapshot(); a.forceSnapshot();}
    expect(a.snapshot()).toEqual(b.snapshot());
    const time = a.time;
    a.replaceObject({...a.snapshot()[0], y: 4});
    expect(a.time).toBe(time); expect(a.forceSnapshot().ready).toBe(false);
    expect(sum(a, 'b', ['normal']).y).toBe(0);
  });
});
