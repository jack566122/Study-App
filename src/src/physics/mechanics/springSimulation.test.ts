import {describe, expect, it} from 'vitest';
import {createConnection, createHangingConnection} from './connections';
import {createScene, placeObject} from './scene';
import {createSimulation, SIMULATION_STEP} from './simulation';

function pair(k = 20, mass = 1, length = 2, rest = 1, damping = 0) {
  const a = {...placeObject('particle', {x: 0, y: 4}, false, 'a'), radius: .01, mass};
  const b = {...a, id: 'b', x: length};
  const connection = {...createConnection('spring', {bodyId: 'a', x: 0, y: 0}, {bodyId: 'b', x: 0, y: 0}, [a, b], 's')!, length: rest, stiffness: k, damping};
  const scene = {...createScene(), ground: false, gravityEnabled: false, objects: [a, b], connections: [connection]};
  return {scene, run: createSimulation(scene)};
}

describe('Hooke spring dynamics', () => {
  it('creates ideal springs with zero default damping', () => {
    expect(createHangingConnection('spring', {x: 0, y: 0}, 1, 's').damping).toBe(0);
    expect(pair().scene.connections[0].damping).toBe(0);
  });
  it('retains the energy and period of a stiff two-body spring rather than damping it into uniform motion', () => {
    const {run} = pair(10000, .1, 2, 1.9);
    const initial = .5 * 10000 * .1 ** 2;
    let maxError = 0;
    for (let i = 0; i < 240; i++) {
      run.step();
      const a = run.read('a')!, b = run.read('b')!;
      const energy = .5 * .1 * (a.vx ** 2 + b.vx ** 2) + .5 * 10000 * (b.x - a.x - 1.9) ** 2;
      maxError = Math.max(maxError, Math.abs(energy / initial - 1));
      expect(a.vx + b.vx).toBeCloseTo(0, 8);
      expect(a.y).toBe(4); expect(b.y).toBe(4);
    }
    expect(maxError).toBeLessThan(.01);
  });

  it('uses Hooke compression force even when the two anchors are less than Planck linear slop apart', () => {
    const {scene} = pair(20, 1, .002, 1);
    scene.objects.forEach(body => body.radius = .0001);
    const run = createSimulation(scene);
    run.step();
    expect(run.read('a')!.vx).toBeLessThan(-.15);
    expect(run.read('b')!.vx).toBeGreaterThan(.15);
  });

  it('matches the analytical relative oscillator for unequal masses and preserves centre-of-mass motion', () => {
    const {scene} = pair(4, 1, 3, 2);
    scene.objects[0].mass = 2;
    scene.objects.forEach(body => body.vx = 3);
    const run = createSimulation(scene);
    for (let i = 0; i < 240; i++) run.step();
    const a = run.read('a')!, b = run.read('b')!, t = 240 * SIMULATION_STEP;
    expect(b.x - a.x).toBeCloseTo(2 + Math.cos(Math.sqrt(6) * t), 2);
    expect((2 * a.x + b.x) / 3).toBeCloseTo(1 + 3 * t, 6);
    expect(2 * a.vx + b.vx).toBeCloseTo(9, 6);
  });

  it('preserves uniform motion with zero extension and equal initial velocities', () => {
    const {scene} = pair(20, 1, 2, 2);
    scene.objects.forEach(body => body.vx = 10);
    const run = createSimulation(scene);
    for (let i = 0; i < 120; i++) run.step();
    expect(run.read('a')!.x).toBeCloseTo(10, 7);
    expect(run.read('b')!.x).toBeCloseTo(12, 7);
    expect(run.read('a')!.vx).toBeCloseTo(10, 7);
  });

  it('does not create vertical motion or energy at high horizontal speed', () => {
    const {scene} = pair(10000, .1, 2, 1.9);
    scene.objects.forEach(body => body.vx = 100);
    const run = createSimulation(scene);
    const internal = .5 * 10000 * .1 ** 2;
    for (let i = 0; i < 120; i++) {
      run.step();
      const a = run.read('a')!, b = run.read('b')!;
      const energy = .05 * ((a.vx - 100) ** 2 + (b.vx - 100) ** 2) + 5000 * (b.x - a.x - 1.9) ** 2;
      expect(energy).toBeLessThanOrEqual(internal * 1.01);
      expect(a.y).toBe(4); expect(b.y).toBe(4);
      expect(a.vy).toBe(0); expect(b.vy).toBe(0);
      expect((a.vx + b.vx) / 2).toBeCloseTo(100, 6);
    }
  });

  it('keeps a horizontal pair on the ground at high speed without launching it', () => {
    const {scene} = pair(1000, 1, 3, 2.5);
    scene.ground = true; scene.gravityEnabled = true;
    scene.groundFriction = 0; scene.groundRestitution = 0;
    scene.objects = scene.objects.map(body => ({...body, kind: 'box' as const, width: .5, height: .5,
      y: .265, vx: 80, friction: 0, restitution: 0}));
    const run = createSimulation(scene);
    for (let i = 0; i < 240; i++) {
      run.step();
      for (const id of ['a', 'b']) {
        expect(run.read(id)!.y).toBeGreaterThan(.24);
        expect(run.read(id)!.y).toBeLessThan(.28);
        expect(Math.abs(run.read(id)!.angle)).toBeLessThan(.1);
      }
    }
  });

  it('dissipates rather than injects energy with a very large explicit damper', () => {
    const {run} = pair(10000, .001, 2, 1.9, 1000);
    let last = 50;
    for (let i = 0; i < 36; i++) {
      run.step();
      const a = run.read('a')!, b = run.read('b')!;
      const energy = .0005 * (a.vx ** 2 + b.vx ** 2) + 5000 * (b.x - a.x - 1.9) ** 2;
      expect(Number.isFinite(energy)).toBe(true);
      expect(energy).toBeLessThanOrEqual(last * 1.001);
      expect(a.vx + b.vx).toBeCloseTo(0, 7);
      last = energy;
    }
    expect(last).toBeLessThan(49);
  });

  it('applies the correct off-centre Hooke force and torque', () => {
    const {scene} = pair(20, 1, 3, 2);
    scene.objects = scene.objects.map(body => ({...body, kind: 'box' as const, width: 1, height: 1}));
    scene.connections[0].a.y = .25;
    scene.connections[0].b.y = .25;
    const run = createSimulation(scene);
    run.step();
    // F=20 N, torque=+/-5 N*m, I=m*(w²+h²)/12=1/6.
    expect(run.read('a')!.vx / SIMULATION_STEP).toBeCloseTo(20, 1);
    expect(run.read('b')!.vx / SIMULATION_STEP).toBeCloseTo(-20, 1);
    expect(run.read('a')!.angularVelocity * Math.PI / 180 / SIMULATION_STEP).toBeCloseTo(-30, 1);
    expect(run.read('b')!.angularVelocity * Math.PI / 180 / SIMULATION_STEP).toBeCloseTo(30, 1);
  });

  it('stays stable when several springs share a lightweight body', () => {
    const {scene} = pair(10000, .01, 2, 1.9);
    scene.connections = Array.from({length: 8}, (_, i) => ({...scene.connections[0], id: `s${i}`}));
    const run = createSimulation(scene);
    for (let i = 0; i < 120; i++) run.step();
    const a = run.read('a')!, b = run.read('b')!;
    const energy = .005 * (a.vx ** 2 + b.vx ** 2) + 8 * 5000 * (b.x - a.x - 1.9) ** 2;
    expect(energy).toBeGreaterThan(396);
    expect(energy).toBeLessThan(404);
    expect(a.vx + b.vx).toBeCloseTo(0, 6);
  });
});
