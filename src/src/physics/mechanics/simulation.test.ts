import {describe, expect, it} from 'vitest';
import {createScene, placeObject, type ExperimentObject} from './scene';
import {createSimulation, SIMULATION_STEP, updateSimulationImplementation} from './simulation';

const box = (id: string, x: number, y: number): ExperimentObject => placeObject('box', {x, y}, false, id);
const ball = (id: string, x: number, y: number): ExperimentObject => placeObject('circle', {x, y}, false, id);

describe('mechanics simulation', () => {
  it('supports the terrain surface beyond the former two-kilometre ground strip', () => {
    const run = createSimulation({...createScene(), objects: [ball('b', 2500, 2)]});
    for (let i = 0; i < 360; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(.5, 1);
    expect(run.read('b')!.vy).toBeCloseTo(0);
  });
  it('collides with both the curved face and straight wall of a grounded circular platform', () => {
    const platform = {...placeObject('arcPlatform', {x: 0, y: 0}, true, 'p', true), friction: 0};
    const impact = (object: ExperimentObject) => createSimulation({
      ...createScene(), gravityEnabled: false, objects: [platform, object],
    });
    const side = impact({...ball('b', 2.5, .8), radius: .2, vx: -4});
    for (let i = 0; i < 60; i++) side.step();
    expect(side.read('b')!.x).toBeCloseTo(1.45, 1);
    expect(side.read('b')!.vx).toBeCloseTo(0);

    const curve = impact({...ball('b', .5, 2), radius: .2, vy: -4, friction: 0});
    for (let i = 0; i < 47; i++) curve.step();
    expect(curve.read('b')!.y).toBeGreaterThan(.55);
    expect(curve.read('b')!.vx).toBeLessThan(-1);
  });

  it('lets a small ball cross a half-grid rectangle seam into the padded circular platform', () => {
    const platform = {...placeObject('arcPlatform', {x: 0, y: 0}, true, 'p', true), friction: 0};
    const landing = {...placeObject('platform', {x: -1.75, y: .25}, false, 'landing'), width: 1, height: .5, friction: 0};
    const moving = {...ball('b', -1.9, .705), radius: .2, vx: 2, friction: 0};
    const run = createSimulation({...createScene(), objects: [platform, landing, moving]});
    for (let i = 0; i < 36; i++) run.step();
    expect(run.read('b')!.x).toBeGreaterThan(-1.5);
    expect(run.read('b')!.vx).toBeGreaterThan(1.8);
    expect(run.read('b')!.y).toBeCloseTo(.7, 10);
    for (let i = 0; i < 36; i++) run.step();
    expect(run.read('b')!.y).toBeGreaterThan(.71);
  });

  it('resets only the clock and fractional time accumulator while preserving live state', () => {
    const scene = {...createScene(), ground: false, objects: [{...ball('b', 0, 5), vx: 2}]};
    const run = createSimulation(scene);
    run.advance(8.75 * SIMULATION_STEP, 1);
    const bodies = run.snapshot(), connections = run.connectionSnapshot();
    expect(run.time).toBe(8 * SIMULATION_STEP);
    run.resetTime();
    expect(run.time).toBe(0);
    expect(run.snapshot()).toEqual(bodies);
    expect(run.connectionSnapshot()).toEqual(connections);
    expect(run.advance(.25 * SIMULATION_STEP, 1)).toBe(false);
    run.step();
    expect(run.time).toBe(SIMULATION_STEP);
    expect(run.read('b')!.x).toBeCloseTo(bodies[0].x + bodies[0].vx * SIMULATION_STEP);
  });
  it('migrates an older live solver without losing bodies, connections, velocities or clock', () => {
    const scene = {...createScene(), objects: [{...ball('b', 0, 5), restitution: 1}]};
    const old = createSimulation(scene);
    for (let i = 0; i < 120; i++) old.step();
    expect(updateSimulationImplementation(old, scene)).toBe(old);
    const settings = {...scene, groundRestitution: 0, gravityEnabled: false};
    const current = updateSimulationImplementation({...old, implementation: {}}, settings);
    expect(current.snapshot()).toEqual(old.snapshot());
    expect(current.connectionSnapshot()).toEqual(old.connectionSnapshot());
    expect(current.time).toBe(old.time);
    const velocity = current.read('b')!.vy;
    current.step();
    expect(current.read('b')!.vy).toBeCloseTo(velocity);
  });
  it('settles a fully elastic ball on zero-elasticity ground under gravity without repeated rebounds', () => {
    const scene = {...createScene(), groundRestitution: 0, objects: [{...ball('b', 0, 5), restitution: 1}]};
    const run = createSimulation(scene);
    let upward = 0;
    for (let i = 0; i < 1200; i++) { run.step(); upward = Math.max(upward, run.read('b')!.vy); }
    expect(upward).toBeLessThan(.02);
    expect(run.read('b')!.y).toBeCloseTo(.5, 1);
    expect(run.read('b')!.vy).toBeCloseTo(0, 5);
  });
  it('stops rebounding after a paused change of ground elasticity to zero', () => {
    const scene = {...createScene(), groundRestitution: 1, objects: [{...ball('b', 0, 5), restitution: 1}]};
    const run = createSimulation(scene);
    for (let i = 0; i < 135; i++) run.step();
    expect(run.read('b')!.vy).toBeGreaterThan(0);
    run.setWorld({...scene, groundRestitution: 0});
    for (let i = 0; i < 1200; i++) run.step();
    expect(run.read('b')!.vy).toBeCloseTo(0, 5);
    expect(run.read('b')!.y).toBeCloseTo(.5, 1);
  });
  it('disables acceleration without erasing velocity, then restores configured gravity', () => {
    const scene = {...createScene(), ground: false, gravityEnabled: false, gravity: 6,
      objects: [{...ball('b', 0, 5), vx: 2, vy: 1}]};
    const run = createSimulation(scene);
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('b')).toMatchObject({vx: 2, vy: 1});
    expect(run.read('b')!.y).toBeCloseTo(6);
    run.setWorld({...scene, gravityEnabled: true});
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('b')!.vy).toBeCloseTo(-5);
  });
  it('applies the geometric mean to configurable default ground', () => {
    for (const groundRestitution of [0, .5, 1]) {
      const run = createSimulation({...createScene(), gravity: 0, groundRestitution,
        objects: [{...ball('b', 0, 1.5), vy: -4, restitution: .6}]});
      for (let i = 0; i < 60; i++) run.step();
      expect(run.read('b')!.vy).toBeCloseTo(4 * Math.sqrt(.6 * groundRestitution), 4);
    }
  });
  it('updates default ground friction when settings are changed while paused', () => {
    const particle = {...placeObject('particle', {x: 0, y: .5}, false, 'b'), radius: .5, vx: 8, friction: .2};
    const scene = {...createScene(), groundFriction: .1, objects: [particle]};
    const run = createSimulation(scene);
    for (let i = 0; i < 20; i++) run.step();
    run.setWorld({...scene, groundFriction: .4});
    for (let i = 0; i < 20; i++) run.step();
    expect(run.read('b')!.vx).toBeCloseTo(8 - (Math.sqrt(.2 * .1) + Math.sqrt(.2 * .4)) * 9.81 / 6, 2);
  });
  it('uses geometric mean elasticity for head-on impacts, including zero and equal materials', () => {
    for (const [a, b] of [[.5, .8], [.36, .36], [0, 1], [1, 1]]) {
      const run = createSimulation({...createScene(), gravity: 0, ground: false, objects: [
        {...ball('a', -2, 0), vx: 3, restitution: a}, {...ball('b', 2, 0), vx: -3, restitution: b},
      ]});
      for (let i = 0; i < 120; i++) run.step();
      expect(run.read('a')!.vx).toBeCloseTo(-3 * Math.sqrt(a * b), 4);
      expect(run.read('b')!.vx).toBeCloseTo(3 * Math.sqrt(a * b), 4);
    }
  });
  it('uses geometric mean friction, including zero and equal materials', () => {
    for (const [a, b] of [[.2, .3], [.4, .4], [0, .3]]) {
      const platform = {...placeObject('platform', {x: 0, y: -.5}, false, 'p'), width: 100, height: 1, friction: b};
      const particle = {...placeObject('particle', {x: 0, y: .5}, false, 'b'), radius: .5, vx: 8, friction: a};
      const run = createSimulation({...createScene(), ground: false, objects: [platform, particle]});
      for (let i = 0; i < 120; i++) run.step();
      expect(run.read('b')!.vx).toBeCloseTo(8 - Math.sqrt(a * b) * 9.81, 2);
    }
  });
  it('makes normal speed loss linear in effective elasticity for resolved impacts', () => {
    for (const e of [0, .25, .5, .75, 1]) {
      const run = createSimulation({...createScene(), gravity: 0, groundRestitution: e,
        objects: [{...ball('b', 0, 1.5), vy: -4, restitution: e}]});
      for (let i = 0; i < 60; i++) run.step();
      expect(run.read('b')!.vy).toBeCloseTo(4 * e, 5);
      expect(4 - run.read('b')!.vy).toBeCloseTo(4 * (1 - e), 5);
    }
  });
  it('matches free fall and resets to the authored initial state', () => {
    const scene = {...createScene(), objects: [{...box('b', 0, 10), vx: 2}]};
    const run = createSimulation(scene);
    for (let i = 0; i < 120; i++) run.step();
    expect(run.time).toBe(1);
    expect(run.read('b')!.vx).toBeCloseTo(2, 6);
    expect(run.read('b')!.vy).toBeCloseTo(-9.81, 6);
    expect(run.read('b')!.x).toBeCloseTo(2, 6);
    expect(run.read('b')!.y).toBeCloseTo(5.095, 1);
    expect(createSimulation(scene).read('b')).toMatchObject({x: 0, y: 10, vx: 2, vy: 0});
  });

  it('settles a block on the ground without drifting or bouncing at rest', () => {
    const run = createSimulation({...createScene(), objects: [box('b', 0, 5)]});
    for (let i = 0; i < 600; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(0.5, 1);
    expect(run.read('b')!.x).toBeCloseTo(0, 2);
    expect(run.read('b')!.vy).toBeCloseTo(0, 5);
  });

  it('places a block with its lower face on the floor near ground level', () => {
    const snapped = placeObject('box', {x: 0, y: 0.2}, true, 'b', true);
    const exact = placeObject('box', {x: 2.35, y: 0.2}, false, 'u', true);
    expect(snapped.y).toBe(0.5);
    expect(exact).toMatchObject({x: 2.35, y: 0.5});
    const run = createSimulation({...createScene(), objects: [snapped, exact]});
    for (let i = 0; i < 240; i++) run.step();
    expect(run.read('b')!.y).toBeCloseTo(0.5, 1);
    expect(run.read('u')!.y).toBeCloseTo(0.5, 1);
  });

  it('keeps exact floor, stack and side contacts in place with gravity off', () => {
    const bodies = [box('base', 0, .5), box('stack', 0, 1.5), box('side', 1, .5), ball('ball', 2, .5)];
    const run = createSimulation({...createScene(), gravityEnabled: false, objects: bodies});
    for (let step = 0; step < 180; step++) {
      run.step();
      for (const body of bodies) {
        const state = run.read(body.id)!;
        expect(Math.hypot(state.x - body.x, state.y - body.y)).toBeLessThan(1e-6);
        expect(Math.hypot(state.vx, state.vy)).toBeLessThan(1e-9);
      }
    }
  });

  it('keeps a flush stack supported without a visible gap when gravity is on', () => {
    const run = createSimulation({...createScene(), objects: [box('base', 0, .5), box('top', 0, 1.5)]});
    for (let step = 0; step < 600; step++) {
      run.step();
      const base = run.read('base')!, top = run.read('top')!;
      expect(Math.abs(base.y - .5)).toBeLessThan(1e-5);
      expect(Math.abs(top.y - base.y - 1)).toBeLessThan(1e-5);
    }
    expect(run.read('top')!.vy).toBeCloseTo(0, 7);
  });

  it('does not enlarge a real gap between nearby stationary shapes', () => {
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [box('a', 0, 2), box('b', 1.002, 2)]});
    for (let step = 0; step < 120; step++) run.step();
    expect(run.read('a')!.x).toBe(0);
    expect(run.read('b')!.x).toBe(1.002);
  });

  it('separates real overlap with the tighter contact tolerance', () => {
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [box('a', 0, 2), box('b', .9, 2)]});
    for (let step = 0; step < 120; step++) run.step();
    expect(run.read('b')!.x - run.read('a')!.x).toBeCloseTo(1, 5);
    expect(run.read('a')!.vx).toBe(0);
    expect(run.read('b')!.vx).toBe(0);
  });

  it('stops a fast block crossing the whole width of a thin wall in one step', () => {
    const wall = {...placeObject('wall', {x: 0, y: 2}, false, 'wall'), width: .02};
    const moving = {...box('b', -.4, 2), width: .2, height: .2, vx: 100};
    const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [wall, moving]});
    for (let step = 0; step < 6; step++) run.step();
    expect(run.read('b')!.x).toBeCloseTo(-.11, 5);
    expect(run.read('b')!.vx).toBeCloseTo(0, 8);
  });

  it('advances the same simulation for different render frame rates', () => {
    const scene = {...createScene(), objects: [box('b', 0, 10)]};
    const slow = createSimulation(scene);
    const fast = createSimulation(scene);
    for (let i = 0; i < 30; i++) slow.advance(1 / 30, 1);
    for (let i = 0; i < 120; i++) fast.advance(1 / 120, 1);
    expect(slow.time).toBe(1);
    expect(fast.time).toBe(1);
    expect(slow.read('b')).toEqual(fast.read('b'));
  });

  it('exchanges velocities for an elastic head-on collision of equal balls', () => {
    const scene = {...createScene(), gravity: 0, ground: false, objects: [
      {...ball('a', -2, 0), vx: 3, restitution: 1},
      {...ball('b', 2, 0), vx: -3, restitution: 1},
    ]};
    const run = createSimulation(scene);
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('a')!.vx).toBeCloseTo(-3, 5);
    expect(run.read('b')!.vx).toBeCloseTo(3, 5);
  });

  it('updates only a modified paused body and then advances the same clock', () => {
    const scene = {...createScene(), objects: [box('a', 0, 8), box('b', 3, 8)]};
    const run = createSimulation(scene);
    run.step();
    const other = run.read('b');
    run.replaceObject({...scene.objects[0], ...run.read('a'), vx: 4});
    expect(run.read('b')).toEqual(other);
    const position = run.read('a')!.x;
    run.step();
    expect(run.time).toBe(2 * SIMULATION_STEP);
    expect(run.read('a')!.x).toBeCloseTo(position + 4 * SIMULATION_STEP);
    expect(scene.objects[0].vx).toBe(0);
  });

  it('slides down a smooth inclined surface under gravity', () => {
    const ramp = {...placeObject('ramp', {x: 0, y: 2}, false, 'r'), width: 8, height: 4, angle: 0, friction: 0};
    const scene = {...createScene(), ground: false, objects: [ramp, {...ball('b', 0, 2.7), friction: 0}]};
    const run = createSimulation(scene);
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('b')!.x).toBeLessThan(-1);
    expect(run.read('b')!.y).toBeGreaterThan(-2);
  });

  it('uses a collidable arc surface that joins the ground at its bottom tangent', () => {
    const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'a'), radius: 2, arcAngle: 90, friction: 0};
    const scene = {...createScene(), objects: [arc, {...ball('b', 1, 1.2), friction: 0}]};
    const run = createSimulation(scene);
    for (let i = 0; i < 240; i++) run.step();
    expect(run.read('b')!.x).toBeLessThan(0);
    expect(run.read('b')!.y).toBeGreaterThan(0.49);
  });

  it('constructs a minimum-radius shallow arc without invalid short collision edges', () => {
    const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'a'), radius: 0.05, arcAngle: 10};
    const run = createSimulation({...createScene(), objects: [arc]});
    expect(() => run.step()).not.toThrow();
  });
});
