import {describe, expect, it} from 'vitest';
import {compileField, createField, isFieldKind, validField} from './fields';

describe('independent field model', () => {
  it('creates finite, editable field defaults and validates imported data', () => {
    const field = createField('electricField', {x: 3, y: -2}, 'e1', .5);
    expect(validField(field)).toBe(true);
    expect(field).toMatchObject({width: 2, height: 1.5, x: 3, y: -2, fx: '1', fy: '0', bz: '1'});
    expect(validField({...field, width: -1})).toBe(false);
    expect(validField({...field, x: Infinity})).toBe(false);
    expect(validField({...field, conditions: [{id: 'x', expression: 'x<1', operation: 'xor'}]})).toBe(false);
    expect(validField({...field, points: [{x: 0, y: NaN}]})).toBe(false);
    expect(isFieldKind('electricField')).toBe(true);
    expect(isFieldKind('box')).toBe(false);
  });

  it('evaluates only the appropriate components inside an enabled region', () => {
    const electric = compileField({...createField('electricField', {x: 0, y: 0}, 'e1'), fx: '2x+t', fy: '3'});
    expect(electric.vector({x: 1, y: 0}, 2)).toEqual({x: 4, y: 3, z: 0});
    expect(electric.vector({x: 3, y: 0}, 2)).toEqual({x: 0, y: 0, z: 0});
    expect(electric.uniform).toBe(false);
    const magnetic = compileField(createField('magneticField', {x: 0, y: 0}, 'b1'));
    expect(magnetic.vector({x: 0, y: 0}, 0)).toEqual({x: 0, y: 0, z: 1});
    expect(magnetic.uniform).toBe(true);
    expect(compileField({...createField('forceField', {x: 0, y: 0}, 'f1'), enabled: false}).contains({x: 0, y: 0}, 0)).toBe(false);
  });

  it('disables malformed expressions and non-finite runtime values safely', () => {
    const broken = compileField({...createField('forceField', {x: 0, y: 0}, 'f1'), fx: 'alert(1)'});
    expect(broken.error).toBeTypeOf('string');
    expect(broken.vector({x: 0, y: 0}, 0)).toEqual({x: 0, y: 0, z: 0});
    const singular = compileField({...createField('forceField', {x: 0, y: 0}, 'f1'), fx: '1/x'});
    expect(singular.vector({x: 0, y: 0}, 0)).toEqual({x: 0, y: 0, z: 0});
    expect(() => singular.rawVector({x: 0, y: 0}, 0)).toThrow();
    expect(singular.rawVector({x: 10, y: 0}, 0)).toEqual({x: .1, y: 0, z: 0});
  });

  it('reuses compiled region predicates for spatial and temporal boundary sweeps', () => {
    const field = compileField({...createField('forceField', {x: 0, y: 0}, 'f1'), shape: 'mathematical', conditions: [
      {id: 'a', expression: 'x>=1 and x<=2 and t>=.25', operation: 'intersection'},
    ]});
    expect(field.boundaryFractions({x: 0, y: 0}, {x: 4, y: 0}, 0, 1)).toEqual([.25, .5]);
    const broken = compileField({...createField('forceField', {x: 0, y: 0}, 'f2'), fx: 'bad(x)'});
    expect(broken.boundaryFractions({x: -10, y: 0}, {x: 10, y: 0})).toEqual([]);
  });
});
