import {expect, it} from 'vitest';
import {createConnection} from './connections';
import {createScene, placeObject} from './scene';
import {createSimulation} from './simulation';

function oscillator() {
  const objects = [
    {...placeObject('particle', {x: 0, y: 4}, false, 'a'), radius: .01, mass: 2, vx: 3},
    {...placeObject('particle', {x: 3, y: 4}, false, 'b'), radius: .01, mass: 1, vx: 3},
  ];
  const spring = {...createConnection('spring', {bodyId: 'a', x: 0, y: 0}, {bodyId: 'b', x: 0, y: 0}, objects, 's')!, length: 2, stiffness: 4, damping: 0};
  return {...createScene(), ground: false, gravityEnabled: false, objects, connections: [spring]};
}

it('uses an actual analytic spring state, with force and acceleration on the same measurement window', () => {
  const run = createSimulation(oscillator());
  let maximumEnergyError = 0;
  for (let tick = 1; tick <= 12000; tick++) {
    const before = run.read('b')!;
    run.step();
    const a = run.read('a')!, b = run.read('b')!, relative = b.x - a.x;
    const energy = (a.vx - 3) ** 2 + .5 * (b.vx - 3) ** 2 + 2 * (relative - 2) ** 2;
    maximumEnergyError = Math.max(maximumEnergyError, Math.abs(energy - 2));
    if (tick === 1 || tick === 12000) {
      expect(run.oscillationEquation('b')).toBeDefined();
      const phase = Math.sqrt(6) * tick / 120;
      expect(relative).toBeCloseTo(2 + Math.cos(phase), 11);
      expect((2 * a.x + b.x) / 3).toBeCloseTo(1 + 3 * tick / 120, 11);
      expect(2 * a.vx + b.vx).toBeCloseTo(9, 12);
      const force = run.forceSnapshot().forces.filter(f => f.bodyId === 'b' && f.kind === 'spring').reduce((sum, f) => sum + f.vector.x, 0);
      expect(force / 120).toBeCloseTo(b.vx - before.vx, 10);
      expect(run.measurements().find(m => m.id === 'b')!.ax).toBeCloseTo(force, 10);
    }
  }
  expect(maximumEnergyError).toBeLessThan(1e-10);
  run.setExternalForce('push', 'b', {x: 1, y: 0});
  expect(run.oscillationEquation('b')).toBeUndefined();
  run.step(); expect(run.oscillationEquation('b')).toBeDefined();
});

it('refuses an ideal oscillator when an obstacle is inside its full oscillation envelope', () => {
  const scene = oscillator();
  scene.objects.push({...placeObject('wall', {x: .4, y: 4}, false, 'wall'), width: .1, height: 4, vx: 0, mass: 1, radius: .01});
  const run = createSimulation(scene);
  run.step(); expect(run.oscillationEquation('a')).toBeUndefined();
});
it('includes a static spring support in the collision envelope when its anchor is offset', () => {
  const a = {...placeObject('wall', {x: 0, y: 4}, false, 'a'), width: 1, height: 1};
  const b = {...placeObject('particle', {x: -1.5, y: 4}, false, 'b'), radius: .1};
  const spring = {...createConnection('spring', {bodyId: 'a', x: .5, y: 0}, {bodyId: 'b', x: 0, y: 0}, [a, b], 's')!, length: 1.5, stiffness: 4, damping: 0};
  const run = createSimulation({...createScene(), ground: false, gravityEnabled: false, objects: [a, b], connections: [spring]});
  run.step(); expect(run.oscillationEquation('b')).toBeUndefined();
});

it('crosses a coplanar static seam using actual positions and velocities', () => {
  const surfaces = [-1, 1].map((x, i) => ({...placeObject('platform', {x, y: -.5}, false, `s${i}`), width: 2, height: 1, friction: 0}));
  const ball = {...placeObject('particle', {x: -.8, y: .2}, false, 'b'), radius: .2, vx: 2, friction: 0};
  const run = createSimulation({...createScene(), ground: false, objects: [...surfaces, ball]});
  for (let step = 1; step <= 96; step++) {
    run.step(); const state = run.read('b')!;
    expect(state.y).toBe(.2); expect(state.vx).toBe(2); expect(state.vy).toBe(0);
  }
});
