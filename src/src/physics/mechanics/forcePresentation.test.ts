import {describe, expect, it} from 'vitest';
import {forceArm, presentForces} from './forcePresentation';
import {placeObject} from './scene';
import type {ForceReading} from './forceAnalysis';

const reading = (source: string, x: number): ForceReading => ({id: source, bodyId: 'b', source, kind: 'normal',
  point: {x, y: 0}, vector: {x: 0, y: 4.905}, impulse: {x: 0, y: 4.905 / 120}, interval: 1 / 120, time: 1, impact: false});
describe('force display adapter', () => {
  it('centres particle and box arrows and combines only points from the same contact', () => {
    const forces = [reading('contact-1:0', -.5), reading('contact-1:1', .5), reading('contact-2:0', 1)];
    const original = structuredClone(forces);
    for (const kind of ['point', 'particle', 'box'] as const) {
      const body = placeObject(kind, {x: 2, y: 3}, false, 'b');
      const shown = presentForces(body, forces);
      expect(shown).toHaveLength(2); expect(shown[0].point).toEqual({x: 2, y: 3});
      expect(shown[0].vector.y).toBe(9.81); expect(shown[1].vector.y).toBe(4.905);
    }
    expect(forces).toEqual(original);
  });
  it('keeps rigid ball application points and independent forces unchanged', () => {
    const forces = [reading('contact-1:0', -.5), reading('contact-1:1', .5)];
    expect(presentForces(placeObject('circle', {x: 0, y: 1}, false, 'b'), forces)).toBe(forces);
  });
  it('finds the perpendicular moment arm, without inventing one for radial forces', () => {
    expect(forceArm({x: 0, y: 1}, {x: 0, y: 0}, {x: 5, y: 0})).toEqual({x: 0, y: 0});
    expect(forceArm({x: 0, y: 1}, {x: .5, y: 0}, {x: 5, y: 0})).toEqual({x: 0, y: 0});
    expect(forceArm({x: 0, y: 1}, {x: 0, y: 0}, {x: 0, y: 5})).toBeNull();
    expect(forceArm({x: 0, y: 1}, {x: 0, y: 0}, {x: 0, y: 0})).toBeNull();
  });
});
