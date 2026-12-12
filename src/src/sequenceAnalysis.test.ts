import { describe, expect, it } from 'vitest';
import { analyzeSequence } from './sequenceAnalysis';
import type { PreparedSequence } from './sequenceTypes';

const formula = (general?: string): PreparedSequence => ({
  at: () => { throw Error('Infinite analysis must not infer properties from samples'); },
  general,
  candidates: [],
});

describe('sequence and series analysis', () => {
  it('reports only finite properties for a list, including repeated values', () => {
    const values = [1, 1, 4, 9];
    expect(analyzeSequence({ at: i => values[i], finiteLength: values.length, candidates: [] }))
      .toMatchObject({ monotonicity: '单调不减', supremum: '9', infimum: '1', series: '有限和', limit: '有限数列不适用' });
  });

  it('proves convergence for the zero sequence and divergence for other constants', () => {
    expect(analyzeSequence(formula('0'))).toMatchObject({ limit: '0', series: '收敛', infiniteSum: '0', absolute: '是' });
    expect(analyzeSequence(formula('2'))).toMatchObject({ limit: '2', series: '发散', infiniteSum: '+∞', convergence: '收敛' });
  });

  it('proves an arithmetic sequence and gives its partial-sum formula', () => {
    const result = analyzeSequence(formula('2(3-n)'));
    expect(result).toMatchObject({ limit: '−∞', monotonicity: '严格递减', supremum: '6', infimum: '−∞', series: '发散' });
    expect(result.sumFormula).toContain('n');
  });

  it('finds the integer minimum of a quadratic', () => {
    const result = analyzeSequence(formula('(n-2.6)^2+1'));
    expect(result).toMatchObject({ limit: '+∞', monotonicity: '非单调', infimum: '1.16', supremum: '+∞' });
    expect(result.sumFormula).toContain('n');
  });

  it('finds the limit and range of a shifted geometric progression', () => {
    expect(analyzeSequence(formula('2+3(1/2)^n')))
      .toMatchObject({ limit: '2', monotonicity: '严格递减', infimum: '2', supremum: '5', series: '发散' });
  });

  it('sums convergent signed geometric progressions and classifies zero ratio', () => {
    expect(analyzeSequence(formula('3*(-0.5)^n')))
      .toMatchObject({ limit: '0', monotonicity: '非单调', supremum: '3', infimum: '-1.5', infiniteSum: '2', absolute: '是' });
    expect(analyzeSequence(formula('2*0^n')))
      .toMatchObject({ limit: '0', monotonicity: '单调不增', infiniteSum: '2' });
    expect(analyzeSequence(formula('0.99999999999999^n')).sumFormula).toContain('(0.99999999999999)');
    expect(analyzeSequence(formula('exp(-n)')).infiniteSumValue).toBeCloseTo(1 / (1 - Math.exp(-1)));
  });

  it('distinguishes harmonic, p-series and alternating p-series', () => {
    expect(analyzeSequence(formula('1/(n+1)'))).toMatchObject({ limit: '0', series: '发散', criterion: 'p 级数判别法' });
    expect(analyzeSequence(formula('1/(n+1)^2'))).toMatchObject({ series: '收敛', infiniteSum: 'π²/6', infiniteSumValue: Math.PI ** 2 / 6, absolute: '是' });
    expect(analyzeSequence(formula('(-1)^n/(n+1)'))).toMatchObject({ series: '收敛', infiniteSum: 'ln(2)', infiniteSumValue: Math.LN2, absolute: '否', conditional: '是' });
    expect(analyzeSequence(formula('n/(n+1)'))).toMatchObject({ limit: '1', monotonicity: '严格递增', infimum: '0', supremum: '1', series: '发散' });
    expect(analyzeSequence(formula('1/(-n-1)'))).toMatchObject({ limit: '0', monotonicity: '严格递增', series: '发散', infiniteSum: '−∞' });
    expect(analyzeSequence(formula('2*(-1)^n*(n+1)'))).toMatchObject({ convergence: '发散', series: '发散', monotonicity: '非单调', supremum: '+∞', infimum: '−∞' });
  });

  it('proves the sum of a recognized telescoping series', () => {
    expect(analyzeSequence(formula('3/((n+2)*(n+3))')))
      .toMatchObject({ series: '收敛', infiniteSum: '1.5', absolute: '是', criterion: '裂项相消' });
    expect(analyzeSequence(formula('1/(n+1)-1/(n+2)'))).toMatchObject({ infiniteSum: '1', criterion: '裂项相消' });
  });

  it('leaves unsupported asymptotics and holes in the domain undecided', () => {
    for (const general of ['sin(n^2)', 'n/n', '1/n', '0*(1/n)', 'a?', '1/(n+1e-300)^2', undefined]) {
      expect(analyzeSequence(formula(general))).toMatchObject({ limit: '暂无法证明', series: '暂无法证明' });
    }
  });

  it('proves the distribution and convergence of affine trigonometric sequences', () => {
    expect(analyzeSequence(formula('9sin(n)')))
      .toMatchObject({limit:'不存在（振荡）',convergence:'发散',monotonicity:'非单调',boundedness:'有界',supremum:'9',infimum:'-9'});
    expect(analyzeSequence(formula('2-3*cos(2*n+1)')))
      .toMatchObject({limit:'不存在（振荡）',boundedness:'有界',supremum:'5',infimum:'-1'});
    expect(analyzeSequence(formula('sin(n+1)/(n+1)')))
      .toMatchObject({limit:'0',convergence:'收敛',boundedness:'有界',monotonicity:'非单调',asymptote:'0'});
    expect(analyzeSequence(formula('0*sin(n)'))).toMatchObject({limit:'0',monotonicity:'常数数列'});
    expect(analyzeSequence(formula('sin(pi*n)')).convergence).toBe('暂无法证明');
  });
});
