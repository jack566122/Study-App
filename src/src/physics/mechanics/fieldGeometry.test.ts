import {describe, expect, it} from 'vitest';
import {createField, type ExperimentField, type FieldShape} from './fields';
import {fieldBoundaryFractions, fieldContains, fieldPath} from './fieldGeometry';

function region(shape: FieldShape, patch: Partial<ExperimentField> = {}): ExperimentField {
  return {...createField('electricField', {x: 0, y: 0}, 'e'), width: 4, height: 2, shape, ...patch};
}

describe('field region geometry', () => {
  it('uses actual round, square, rectangle and triangle outlines', () => {
    expect(fieldContains(region('rectangle'), {x: 1.9, y: .9})).toBe(true);
    expect(fieldContains(region('rectangle'), {x: 2.1, y: 0})).toBe(false);
    expect(fieldContains(region('ellipse'), {x: 1.9, y: .9})).toBe(false);
    expect(fieldContains(region('ellipse'), {x: 0, y: 1})).toBe(true);
    expect(fieldContains(region('circle'), {x: 1.5, y: 0})).toBe(true);
    expect(fieldContains(region('circle'), {x: 0, y: 2.01})).toBe(false);
    expect(fieldContains(region('square'), {x: 0, y: 1.9})).toBe(true);
    expect(fieldContains(region('triangle'), {x: 1.8, y: .8})).toBe(false);
    expect(fieldContains(region('triangle'), {x: 0, y: .8})).toBe(true);
    expect(fieldContains(region('equilateral'), {x: 0, y: 1.7})).toBe(true);
    expect(fieldContains(region('equilateral'), {x: 1.8, y: 0})).toBe(false);
  });

  it('applies translation and exact cardinal rotation to every geometry', () => {
    const field = region('rectangle', {x: 3, y: 5, angle: 90});
    expect(fieldContains(field, {x: 3.9, y: 6.9})).toBe(true);
    expect(fieldContains(field, {x: 4.1, y: 5})).toBe(false);
    expect(fieldBoundaryFractions(field, {x: 0, y: 5}, {x: 6, y: 5})).toEqual([1/3, 2/3]);
  });

  it('uses concave polygon geometry, including closed freehand paths', () => {
    const points = [{x: -2, y: -2}, {x: 2, y: -2}, {x: 2, y: -1}, {x: -1, y: -1}, {x: -1, y: 2}, {x: -2, y: 2}];
    for (const shape of ['polygon', 'freehand'] as const) {
      const field = region(shape, {points});
      expect(fieldContains(field, {x: -1.5, y: 1})).toBe(true);
      expect(fieldContains(field, {x: 0, y: 0})).toBe(false);
      expect(fieldBoundaryFractions(field, {x: -3, y: 0}, {x: 3, y: 0})).toEqual([1/6, 1/3]);
      expect(fieldPath(field)).toMatch(/Z$/);
    }
  });

  it('composes sequential set operations without a phantom mathematical box', () => {
    const field = region('mathematical', {conditions: [
      {id: 'a', expression: 'x >= 10 and x <= 12', operation: 'intersection'},
      {id: 'b', expression: 'x >= -12 and x <= -10', operation: 'union'},
      {id: 'c', expression: 'y < 0', operation: 'difference'},
    ]});
    expect(fieldContains(field, {x: 11, y: 10})).toBe(true);
    expect(fieldContains(field, {x: -11, y: 10})).toBe(true);
    expect(fieldContains(field, {x: -11, y: -1})).toBe(false);
    expect(fieldContains(field, {x: 0, y: 0})).toBe(false);
    expect(fieldBoundaryFractions(field, {x: 0, y: 1}, {x: 20, y: 1})).toEqual([.5, .6]);
  });

  it('finds both edges of arbitrarily narrow presets and analytic mathematical bands', () => {
    for (const shape of ['rectangle', 'ellipse', 'circle', 'square'] as const) {
      const hits = fieldBoundaryFractions(region(shape, {width: 1e-8, height: 1e-8}), {x: -100, y: 0}, {x: 100, y: 0});
      expect(hits).toHaveLength(2);
      expect(hits[1] - hits[0]).toBeCloseTo(5e-11, 14);
    }
    const field = region('mathematical', {conditions: [{id: 'a', expression: 'x >= 0 and x <= 1e-8', operation: 'intersection'}]});
    expect(fieldBoundaryFractions(field, {x: -100, y: 0}, {x: 100, y: 0})).toHaveLength(2);
  });

  it('moves and rotates local mathematical predicates without clipping to the editing box', () => {
    const field = region('mathematical', {x: 10, y: 10, angle: 90, conditions: [
      {id: 'a', expression: 'x >= 10 and x <= 12 and abs(y)<=1', operation: 'intersection'},
    ]});
    expect(fieldContains(field, {x: 10, y: 21})).toBe(true);
    expect(fieldContains(field, {x: 21, y: 10})).toBe(false);
    expect(fieldBoundaryFractions(field, {x: 10, y: 10}, {x: 10, y: 30})).toEqual([.5, .6]);
  });

  it('discards inactive boolean boundaries and preserves tangency/collinear endpoints', () => {
    const field = region('rectangle', {conditions: [
      {id: 'a', expression: 'x>=-10 and x<=10', operation: 'intersection'},
    ]});
    expect(fieldBoundaryFractions(field, {x: -20, y: 0}, {x: 20, y: 0})).toEqual([.45, .55]);
    expect(fieldBoundaryFractions(region('ellipse'), {x: -4, y: 1}, {x: 4, y: 1})).toEqual([.5]);
    expect(fieldBoundaryFractions(region('rectangle'), {x: -4, y: 1}, {x: 4, y: 1})).toEqual([.25, .75]);
    expect(fieldBoundaryFractions(region('rectangle', {enabled: false}), {x: -4, y: 0}, {x: 4, y: 0})).toEqual([]);
    expect(fieldBoundaryFractions(region('rectangle'), {x: 0, y: 0}, {x: 0, y: 0})).toEqual([]);
  });

  it('retains an equality-defined boundary even when a quadratic root rounds inexactly', () => {
    const field = region('mathematical', {conditions: [{id: 'a', expression: 'x^2+y^2=1', operation: 'intersection'}]});
    const fractions = fieldBoundaryFractions(field, {x: -.4, y: .3}, {x: 2, y: .3});
    expect(fractions).toHaveLength(1);
    expect(fractions[0]).toBeCloseTo(.5641413339237275, 14);
  });

  it('uses three supplied triangle vertices for arbitrary triangles', () => {
    const field = region('triangle', {points: [{x: 0, y: 0}, {x: 3, y: 0}, {x: 0, y: 1}]});
    expect(fieldContains(field, {x: 2, y: .1})).toBe(true);
    expect(fieldContains(field, {x: -1, y: 0})).toBe(false);
    expect(fieldBoundaryFractions(field, {x: -1, y: .5}, {x: 3, y: .5})).toEqual([.25, .625]);
  });

  it('finds narrow time pulses while the object is stationary', () => {
    const field = region('mathematical', {conditions: [{id: 'a', expression: 't>=0.001234567 and t<=0.001234568', operation: 'intersection'}]});
    const fractions = fieldBoundaryFractions(field, {x: 10, y: 10}, {x: 10, y: 10}, 0, .01);
    expect(fractions).toHaveLength(2);
    expect(fractions[0]).toBeCloseTo(.1234567, 14);
    expect(fractions[1]).toBeCloseTo(.1234568, 14);
    expect(fieldContains(field, {x: 10, y: 10}, .0012345675)).toBe(true);
  });
});
