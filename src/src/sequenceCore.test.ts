import { describe, expect, it } from 'vitest';
import { maxSequenceIndex, prepareSequence, sequenceParameterNames } from './sequenceCore';
import type { SequenceSource } from './sequenceTypes';

function recurrence(formula: string, initial: string, parameters = {}): SequenceSource {
  return { kind: 'recurrence', formula, initial, parameters };
}

describe('sequence evaluation', () => {
  it('evaluates a formula at world indices with the supplied parameters', () => {
    const source: SequenceSource = { kind: 'formula', formula: 'aₙ＝bn+x+√(n)', parameters: { b: 2, x: 3 } };
    const sequence = prepareSequence(source);
    expect(sequenceParameterNames(source)).toEqual(['b', 'x']);
    expect(sequence.at(9)).toBe(24);
    expect(sequence.at(1_000_000)).toBe(2_001_003);
    expect(() => sequence.at(-1)).toThrow('非负整数');
  });

  it('keeps coordinate-letter parameters and their displayed formula consistent', () => {
    const formula = 'x+y+z+n';
    const sequence = prepareSequence({ kind: 'formula', formula, parameters: { y: 3 } });
    expect(sequence.at(2)).toBe(7);
    expect(prepareSequence({ kind: 'formula', formula: sequence.general!, parameters: {} }).at(2)).toBe(7);
    expect(prepareSequence(recurrence('a(n+1)=a(n)+z', 'y')).at(2)).toBe(3);
  });

  it('supports named sequences without treating the name as a parameter', () => {
    const formula: SequenceSource = { kind: 'formula', formula: 'bₙ=kn+1', parameters: { k: 3 } };
    expect(sequenceParameterNames(formula)).toEqual(['k']);
    expect(prepareSequence(formula).at(3)).toBe(10);
    const rule = recurrence('cₙ₊₁=r*c(n)+c', 'c₀=2', { r: 3, c: 1 });
    expect(sequenceParameterNames(rule)).toEqual(['c', 'r']);
    expect(prepareSequence(rule).at(2)).toBe(22);
    expect(prepareSequence(recurrence('n(n+1)=n(n)+ln(n+1)', 'n(0)=0')).at(2)).toBeCloseTo(Math.LN2);
    expect(() => prepareSequence(recurrence('c(n+1)=c(n)+1', 'b(0)=1'))).toThrow('初始项');
  });

  it('evaluates a bounded sum from the keyboard and keeps its index local', () => {
    const source: SequenceSource = { kind: 'formula', formula: 'b(n)=n+sum(0,n,k*n)', parameters: { k: 2 } };
    expect(sequenceParameterNames(source)).toEqual(['k']);
    const sequence = prepareSequence(source);
    expect(sequence.at(4)).toBe(24);
    expect(sequence.at(1)).toBe(3);
    expect(prepareSequence(recurrence('b(n+1)=b(n)+sum(0,n,n)', 'b(0)=0')).at(3)).toBe(4);
    expect(prepareSequence({ kind: 'finite', terms: ['sum(1,2,sum(1,n,n))'], parameters: {} }).at(0)).toBe(4);
    expect(() => sequence.at(100_000)).toThrow('求和');
    expect(() => prepareSequence(recurrence('b(n+1)=sum(0,n,b(n))', 'b(0)=1'))).toThrow('引用递推数列项');
  });

  it('evaluates and caches higher-order recurrences with explicit initial conditions', () => {
    const sequence = prepareSequence(recurrence('aₙ₊₂=a(n+1)+a_{n}', 'a(1)=max(0,1)；a(0)=0'));
    expect(sequence.at(10)).toBe(55);
    expect(sequence.at(4)).toBe(3);
    expect(sequence.at(11)).toBe(89);
    expect(sequence.general).toBeUndefined();
    expect(() => sequence.at(maxSequenceIndex + 1)).toThrow('递推');
  });

  it('handles backward indices and recognizes a first-order affine recurrence', () => {
    const source = recurrence('a(n)=r*a(n-1)+b', 'c', { r: 2, b: 1, c: 3 });
    const sequence = prepareSequence(source);
    expect(sequenceParameterNames(source)).toEqual(['b', 'c', 'r']);
    expect(sequence.at(5)).toBe(127);
    expect(sequence.general).toBeTruthy();
    const closedForm = prepareSequence({ kind: 'formula', formula: sequence.general!, parameters: {} });
    expect(closedForm.at(5)).toBe(127);
  });

  it('rejects noncausal recurrences and missing or inconsistent initial values', () => {
    expect(() => prepareSequence(recurrence('a(n+1)=a(n+1)+1', '1'))).toThrow('较早');
    expect(() => prepareSequence(recurrence('a(n+2)=a(n+1)+a(n)', '1'))).toThrow('初始');
    expect(() => prepareSequence(recurrence('a(n+1)=a(n)+1', '1, 4'))).toThrow('不一致');
    expect(() => prepareSequence(recurrence('a(n+1)=a(n)+1', 'a(0)=1;a(2)=2'))).toThrow('连续');
  });

  it('evaluates finite inputs mathematically and verifies an explicit continuation at every item', () => {
    const source: SequenceSource = { kind: 'finite', terms: ['1/2', 'sqrt(1)', '2^1', '4'], parameters: {} };
    const finite = prepareSequence(source);
    expect(finite.finiteLength).toBe(4);
    expect(finite.at(0)).toBe(0.5);
    expect(finite.candidates.map(candidate => candidate.label)).toEqual(['等比候选']);
    expect(() => finite.at(4)).toThrow('未输入');
    expect(() => prepareSequence({ ...source, continuation: 'n/2+1/2' })).toThrow('a(2)');
    const continued = prepareSequence({ ...source, continuation: '(1/2)*2^n' });
    expect(continued.finiteLength).toBeUndefined();
    expect(continued.at(4)).toBe(8);
    expect(() => prepareSequence({ ...source, terms: ['1', '', '3'] })).toThrow('a(1)');
  });

  it('does not infer a pattern from two terms or from a mismatched tail', () => {
    const finite = (terms: string[]) => prepareSequence({ kind: 'finite', terms, parameters: {} });
    expect(finite(['1', '2']).candidates).toEqual([]);
    expect(finite(['1e-80', '2e-80', '4e-80', '9e-80']).candidates).toEqual([]);
  });

  it('uses a single formula after confirmation, even when values differ by roundoff', () => {
    const sequence = prepareSequence({ kind: 'finite', terms: ['0.3', '0.1+0.2', '0.3'], continuation: '0.3', parameters: {} });
    expect(sequence.at(1)).toBe(sequence.at(3));
  });
});
