import {describe, expect, it} from 'vitest';
import {parameterValue} from './parameterValue';

describe('physics parameter expressions', () => {
  it('evaluates radicals, powers and named values', () => {
    expect(parameterValue('sqrt(a² + b^2) + c', {a:'3', b:'4', c:'-2'})).toBe(3);
    expect(parameterValue('1e-12')).toBe(1e-12);
    expect(parameterValue('π/2')).toBe(Math.PI/2);
  });
  it('rejects implicit defaults, nonfinite values and time or position variables', () => {
    expect(() => parameterValue('a+2')).toThrow('请先填写参数 a');
    expect(() => parameterValue('sqrt(b)', {b:'-1'})).toThrow('有限数值');
    expect(() => parameterValue('t+1')).toThrow('不支持变量 t');
    expect(() => parameterValue('x+1')).toThrow('不支持变量 x');
    expect(() => parameterValue('1/0')).toThrow('有限数值');
  });
});
