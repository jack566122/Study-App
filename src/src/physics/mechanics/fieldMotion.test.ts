import {describe, expect, it} from 'vitest';
import {createScene, placeObject} from './scene';
import {createSimulation, SIMULATION_STEP} from './simulation';
import {createConnection} from './connections';

// The expectations below come from Newton/Lorentz motion, independently of
// the field integrator. In particular they catch a force-only Euler kick,
// wrong charge sign, missed thin regions and overwritten contact loads.
const region = (kind: 'electricField' | 'magneticField' | 'forceField', overrides = {}) => ({
  id: kind, kind, shape: 'rectangle' as const, x: 0, y: 0, width: 1000, height: 1000,
  angle: 0, points: [], conditions: [], fx: '0', fy: '0', bz: '0',
  enabled: true, visible: true, markings: true, color: '#4C8BD9', opacity: .15, ...overrides,
});
const particle = (overrides = {}) => ({...placeObject('particle', {x: 0, y: 0}, false, 'p'), mass: 2, charge: 1, friction: 0, ...overrides});
const simulate = (fields: ReturnType<typeof region>[], body = particle(), gravity = 0) => createSimulation({
  ...createScene(), ground: false, gravity, objects: [body], fields,
});
const steps = (run: ReturnType<typeof createSimulation>, n: number) => {for (let i = 0; i < n; i++) run.step();};

describe('field motion and actual force impulses', () => {
  it('follows the electric-field parabola with gravity and reports qE separately', () => {
    const run = simulate([region('electricField', {fx: '4', fy: '2'})], particle({vx: 3}), 3);
    steps(run, 120);
    expect(run.read('p')).toMatchObject({vx: expect.closeTo(5, 9), vy: expect.closeTo(-2, 9), x: expect.closeTo(4, 9), y: expect.closeTo(-1, 9)});
    expect(run.forceSnapshot().forces.find(f => f.kind === 'electric')?.vector).toEqual({x: 4, y: 2});
  });

  it.each([1, -1])('preserves speed and the signed cyclotron orbit for charge %s', charge => {
    const run = simulate([region('magneticField', {bz: '2'})], particle({charge, vx: 3}));
    steps(run, 120);
    const state = run.read('p')!;
    expect(state.x).toBeCloseTo(3 * Math.sin(1), 9);
    expect(state.y).toBeCloseTo(charge * 3 * (Math.cos(1) - 1), 9);
    expect(Math.hypot(state.vx, state.vy)).toBeCloseTo(3, 10);
    expect(Math.hypot(state.x, state.y + charge * 3)).toBeCloseTo(3, 9);
    const magnetic = run.forceSnapshot().forces.find(f => f.kind === 'magnetic')!;
    expect(magnetic.impulse.x).toBeCloseTo(2 * (state.vx - 3 * Math.cos(1 - SIMULATION_STEP)), 10);
  });

  it('superposes independent sources and leaves neutral bodies unaffected by E and B', () => {
    const fields = [region('electricField', {fx: '8'}), region('magneticField', {bz: '20'}), region('forceField', {fy: '6'})];
    const run = simulate(fields, particle({charge: 0, vx: 2}));
    steps(run, 120);
    expect(run.read('p')).toMatchObject({x: expect.closeTo(2, 10), y: expect.closeTo(1.5, 9), vx: 2, vy: expect.closeTo(3, 10)});
    expect(run.forceSnapshot().forces.filter(f => ['electric', 'magnetic', 'field'].includes(f.kind)).map(f => f.kind)).toEqual(['field']);
  });

  it('integrates a narrow region crossed completely between fixed-step samples', () => {
    // x(t) = -1 + 240t; the force acts for .002 / 240 s, giving Δvy=.002.
    const run = simulate([region('forceField', {x: 0, width: .002, fy: '480'})], particle({x: -1, vx: 240}));
    run.step();
    expect(run.read('p')!.vy).toBeCloseTo(.002, 8);
    expect(run.read('p')!.x).toBeCloseTo(1, 10);
    // Repeat starting outside both ends of the same tick.
    const crossing = simulate([region('forceField', {width: .002, fy: '480'})], particle({x: -1, vx: 240}));
    crossing.step();
    expect(crossing.read('p')!.vy).toBeCloseTo(.002, 8);
    expect(crossing.read('p')!.y).toBeCloseTo(.002 * (SIMULATION_STEP - 1 / 240), 8);
    expect(crossing.forceSnapshot().forces.find(f => f.kind === 'field')!.impulse.y).toBeCloseTo(.004, 9);
  });

  it('keeps hidden fields physical and applies edited fields on the next step', () => {
    const field = region('forceField', {fx: '4', visible: false, markings: false});
    const run = simulate([field]);
    steps(run, 60);
    run.setWorld({...createScene(), ground: false, gravity: 0, fields: [{...field, fx: '-4'}]});
    steps(run, 60);
    expect(run.read('p')!.vx).toBeCloseTo(0, 10);
    expect(run.read('p')!.x).toBeCloseTo(.5, 9);
    expect(simulate([field]).read('p')).toMatchObject({x: 0, y: 0, vx: 0, vy: 0});
  });

  it('uses time and space expressions with a controlled numerical trajectory', () => {
    const run = simulate([region('forceField', {fx: '2*x', fy: '4*t'})], particle({x: 1}));
    steps(run, 120);
    expect(run.read('p')!.x).toBeCloseTo(Math.cosh(1), 7);
    expect(run.read('p')!.vx).toBeCloseTo(Math.sinh(1), 7);
    expect(run.read('p')!.y).toBeCloseTo(1 / 3, 7);
    expect(run.read('p')!.vy).toBeCloseTo(1, 7);
  });

  it('balances downward field loads on a supported body without erasing the field force', () => {
    const body = particle({y: .5, radius: .5});
    const run = createSimulation({...createScene(), gravity: 0, objects: [body], fields: [region('forceField', {fy: '-6'})]});
    steps(run, 120);
    expect(run.read('p')!.y).toBeCloseTo(.5, 6);
    const readings = run.forceSnapshot().forces;
    expect(readings.find(f => f.kind === 'field')!.vector.y).toBeCloseTo(-6, 9);
    expect(readings.filter(f => f.kind === 'normal').reduce((n, f) => n + f.vector.y, 0)).toBeCloseTo(6, 6);
  });

  it('combines electric acceleration with magnetic rotation analytically', () => {
    const run = simulate([region('electricField', {fx: '4'}), region('magneticField', {bz: '2'})]);
    steps(run, 120);
    const state = run.read('p')!;
    expect(state.x).toBeCloseTo(2 * (1 - Math.cos(1)), 9);
    expect(state.y).toBeCloseTo(-2 * (1 - Math.sin(1)), 9);
    expect(state.vx).toBeCloseTo(2 * Math.sin(1), 9);
    expect(state.vy).toBeCloseTo(-2 * (1 - Math.cos(1)), 9);
    expect(run.forceSnapshot().forces.filter(f => ['electric', 'magnetic'].includes(f.kind)).map(f => f.kind).sort()).toEqual(['electric', 'magnetic']);
  });

  it('controls speed error in a spatially varying magnetic field over many turns', () => {
    const run = simulate([region('magneticField', {bz: '20+x'})], particle({vx: 3}));
    steps(run, 1200);
    const state = run.read('p')!;
    expect(Math.hypot(state.vx, state.vy)).toBeCloseTo(3, 7);
  });

  it('does not miss an obstacle behind the tangent during a whole cyclotron turn', () => {
    const body = particle({radius: .0001, vx: 240 * Math.PI});
    const wall = {...placeObject('wall', {x: -1, y: -1}, false, 'wall'), width: .0002, height: .02};
    const run = createSimulation({...createScene(), gravity: 0, ground: false, objects: [body, wall],
      fields: [region('magneticField', {bz: String(480 * Math.PI)})]});
    run.step();
    expect(run.forceSnapshot().forces.some(f => f.bodyId === 'p' && f.kind === 'normal')).toBe(true);
  });

  it('keeps a stationary supported charge at rest without inventing a magnetic force', () => {
    const run = createSimulation({...createScene(), objects: [particle({y: .5, radius: .5})],
      fields: [region('magneticField', {bz: '20'})]});
    steps(run, 120);
    expect(run.read('p')!.x).toBeCloseTo(0, 10);
    expect(run.read('p')!.vx).toBeCloseTo(0, 10);
    expect(run.forceSnapshot().forces.filter(f => f.kind === 'magnetic')).toHaveLength(0);
  });

  it('uses the actual supported velocity in Lorentz and normal force readings', () => {
    const run = createSimulation({...createScene(), groundFriction: 0, objects: [particle({y: .5, radius: .5, vx: 3})],
      fields: [region('magneticField', {bz: '2'})]});
    steps(run, 120);
    const readings = run.forceSnapshot().forces;
    expect(run.read('p')!.vx).toBeCloseTo(3, 6);
    expect(readings.filter(f => f.kind === 'magnetic').reduce((n, f) => n + f.vector.y, 0)).toBeCloseTo(-6, 6);
    expect(readings.filter(f => f.kind === 'normal').reduce((n, f) => n + f.vector.y, 0)).toBeCloseTo(25.62, 5);
  });

  it('reports a singular field and never records a non-finite or fabricated applied force', () => {
    const run = simulate([region('forceField', {fx: '1/x'})]);
    run.step();
    expect(run.fieldErrors()).toHaveLength(1);
    expect(run.read('p')).toMatchObject({x: 0, y: 0, vx: 0, vy: 0});
    expect(run.forceSnapshot().forces.filter(f => f.kind === 'field')).toHaveLength(0);
  });

  it('preserves independent force sources when several electric regions overlap', () => {
    const run = simulate([region('electricField', {id: 'left', fx: '4'}), region('electricField', {id: 'right', fx: '6'})]);
    steps(run, 120);
    expect(run.read('p')!.x).toBeCloseTo(2.5, 9);
    expect(run.read('p')!.vx).toBeCloseTo(5, 9);
    expect(run.forceSnapshot().forces.filter(f => f.kind === 'electric').map(f => [f.source, f.vector.x]).sort()).toEqual([['left', 4], ['right', 6]]);
  });

  it('locates finite magnetic entry and exit on the curved trajectory', () => {
    const run = simulate([region('magneticField', {x: 1, width: 2, bz: '2'})], particle({x: -1, vx: 3}));
    steps(run, 240);
    const exitAngle = Math.asin(2 / 3), driftTime = 2 - 1 / 3 - exitAngle;
    expect(run.read('p')!.x).toBeCloseTo(2 + Math.sqrt(5) * driftTime, 7);
    expect(run.read('p')!.y).toBeCloseTo(Math.sqrt(5) - 3 - 2 * driftTime, 7);
    expect(run.read('p')!.vx).toBeCloseTo(Math.sqrt(5), 7);
    expect(run.read('p')!.vy).toBeCloseTo(-2, 7);
    expect(run.forceSnapshot().forces.filter(f => f.kind === 'magnetic')).toHaveLength(0);
  });

  it('captures a narrow time-only region pulse while both endpoints are outside', () => {
    const run = simulate([region('forceField', {shape: 'mathematical', fx: '2000000', conditions: [
      {id: 'pulse', expression: 't >= .001234567 and t <= .001235567', operation: 'intersection'},
    ]})]);
    run.step();
    expect(run.read('p')!.vx).toBeCloseTo(1, 7);
    expect(run.read('p')!.x).toBeCloseTo(SIMULATION_STEP - .001235067, 8);
    expect(run.forceSnapshot().forces.find(f => f.kind === 'field')!.impulse.x).toBeCloseTo(2, 7);
  });

  it('restarts expression time when the simulation clock is reset', () => {
    const run = simulate([region('forceField', {fx: '4*t'})]);
    steps(run, 120);
    expect(run.read('p')!.vx).toBeCloseTo(1, 9);
    run.resetTime(); run.step();
    expect(run.time).toBe(SIMULATION_STEP);
    expect(run.read('p')!.vx).toBeCloseTo(1 + SIMULATION_STEP ** 2, 9);
  });

  it('recovers from a time-dependent field singularity after resetting the clock', () => {
    const run = simulate([region('forceField', {fx: '1/(t-0.1)'})]);
    steps(run, 24);
    expect(run.time).toBeGreaterThan(0);
    expect(run.fieldErrors().length).toBeGreaterThan(0);
    const beforeReset = run.read('p');
    run.resetTime();
    expect(run.time).toBe(0);
    expect(run.read('p')).toEqual(beforeReset);
    expect(run.fieldErrors()).toHaveLength(0);
    run.step();
    expect(run.time).toBe(SIMULATION_STEP);
    expect(run.fieldErrors()).toHaveLength(0);
    expect(Object.values(run.read('p')!).every(Number.isFinite)).toBe(true);
  });

  it('diagnoses charge-times-field overflow before it reaches the engine', () => {
    const run = simulate([region('electricField', {fx: '1e308'})], particle({charge: 4}));
    run.step();
    expect(run.fieldErrors().length).toBeGreaterThan(0);
    expect(run.time).toBe(0);
    expect(run.read('p')).toMatchObject({x: 0, y: 0, vx: 0, vy: 0});
    expect(run.forceSnapshot().forces.filter(f => f.kind === 'electric')).toHaveLength(0);
    run.replaceObject({...run.snapshot()[0], charge: 0});
    run.step();
    expect(run.fieldErrors()).toHaveLength(0);
    expect(run.time).toBe(SIMULATION_STEP);
  });

  it('keeps an immobile charge finite in an extreme uniform magnetic field', () => {
    const run = simulate([region('magneticField', {bz: '1e160'})]);
    run.step();
    expect(run.read('p')).toMatchObject({x: 0, y: 0, vx: 0, vy: 0});
    expect(run.fieldErrors()).toHaveLength(0);
  });

  it('retains the last valid state on a field substep budget failure and recovers after editing', () => {
    const field = region('forceField');
    const run = simulate([field], particle({vx: 2}));
    run.step();
    const last = run.read('p'), time = run.time;
    run.setWorld({...createScene(), ground: false, gravity: 0, fields: [{...field, fx: '1e14'}]});
    run.step();
    expect(run.time).toBe(time);
    expect(run.read('p')).toEqual(last);
    expect(run.fieldErrors().length).toBeGreaterThan(0);
    expect(run.forceSnapshot().ready).toBe(false);
    run.setWorld({...createScene(), ground: false, gravity: 0, fields: [field]});
    run.step();
    expect(run.time).toBe(2 * SIMULATION_STEP);
    expect(run.read('p')!.x).toBeCloseTo(4 * SIMULATION_STEP, 10);
    expect(run.fieldErrors()).toHaveLength(0);
  });

  it('preserves a spring equilibrium loaded by a field and reports both actual forces', () => {
    const body = particle({y: 3});
    const spring = {...createConnection('spring', {bodyId: null, x: 0, y: 5}, {bodyId: 'p', x: 0, y: 0}, [body], 's')!,
      length: 1.5, stiffness: 12, damping: 0};
    const run = createSimulation({...createScene(), gravity: 0, ground: false, objects: [body], connections: [spring],
      fields: [region('forceField', {fy: '-6'})]});
    steps(run, 240);
    expect(run.read('p')!.y).toBeCloseTo(3, 9);
    expect(run.read('p')!.vy).toBeCloseTo(0, 9);
    const forces = run.forceSnapshot().forces;
    expect(forces.find(f => f.kind === 'field')!.vector.y).toBeCloseTo(-6, 9);
    expect(forces.filter(f => f.kind === 'spring').reduce((n, f) => n + f.vector.y, 0)).toBeCloseTo(6, 9);
  });
});
