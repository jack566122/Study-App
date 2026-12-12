import {describe, expect, it} from 'vitest';
import {compileCondition, compileExpression, validateExpression} from './fieldExpressions';

describe('safe field expressions', () => {
  it('evaluates powers, implicit products and named functions without JavaScript', () => {
    const expression = compileExpression('-2x^2 + 3(x+y) + sin(pi/2) + sqrt(4) + min(2,3) + max(1,4) + exp(0)');
    expect(expression.evaluate({x: 2, y: 1}, 0)).toBe(11);
    expect(expression.uniform).toBe(false);
    expect(compileExpression('2π + e^0').evaluate({x: 0, y: 0}, 0)).toBeCloseTo(2 * Math.PI + 1);
    expect(compileExpression('t+x/y').evaluate({x: 4, y: 2}, 3)).toBe(5);
    expect(compileExpression('2^3^2').evaluate({x: 0, y: 0}, 0)).toBe(512);
  });

  it('combines comparisons and boolean parentheses with arithmetic parentheses', () => {
    const condition = compileCondition('(x+1)^2 <= 4 and (y >= 0 or t = 2)');
    expect(condition.evaluate({x: 0, y: -1}, 2)).toBe(true);
    expect(condition.evaluate({x: 0, y: -1}, 0)).toBe(false);
    expect(condition.evaluate({x: 2, y: 1}, 2)).toBe(false);
    expect(compileCondition('x ≤ 1 ∧ y ≥ -1').evaluate({x: 1, y: -1}, 0)).toBe(true);
  });

  it('rejects executable text, unknown names and type errors', () => {
    for (const source of ['globalThis.alert(1)', 'constructor(1)', 'x;alert(1)', 'Math.sin(x)', 'x[0]', '(() => 1)()', 'foo(x)', 'sin()', '1/']) {
      expect(validateExpression(source)).toBeTypeOf('string');
    }
    expect(validateExpression('x < 1')).toBeTypeOf('string');
    expect(validateExpression('x+1', true)).toBeTypeOf('string');
    expect(validateExpression('sqrt(x^2+y^2)')).toBeUndefined();
    expect(validateExpression('(x<1 or y>2) and t>=0', true)).toBeUndefined();
  });

  it('finds analytic roots of narrow linear and quadratic predicates', () => {
    const line = compileCondition('x >= 0 and x <= 0.00000001');
    const roots = line.boundaryFractions({x: -100, y: 0}, {x: 100, y: 0}, 0);
    expect(roots).toHaveLength(2);
    expect(roots[0]).toBeCloseTo(.5, 14);
    expect(roots[1]).toBeCloseTo(.50000000005, 14);
    expect(compileCondition('x^2+y^2 <= 1').boundaryFractions({x: -2, y: 0}, {x: 2, y: 0}, 0)).toEqual([.25, .75]);
    const quadratic = compileCondition('x^2 <= 1e-16').boundaryFractions({x: -100, y: 0}, {x: 100, y: 0}, 0);
    expect(quadratic).toHaveLength(2);
    expect(quadratic[1] - quadratic[0]).toBeCloseTo(1e-10, 14);
  });

  it('validates polar component expressions and finds continuous transcendental boundaries', () => {
    expect(compileExpression('atan2(y,x)').evaluate({x: 0, y: 1}, 0)).toBeCloseTo(Math.PI / 2);
    const roots = compileCondition('sin(x) >= 0').boundaryFractions({x: -.5, y: 0}, {x: .5, y: 0}, 0);
    expect(roots).toEqual([.5]);
    expect(compileCondition('sqrt(x) >= 0').evaluate({x: -1, y: 0}, 0)).toBe(false);
    expect(validateExpression('sin(' + '('.repeat(100) + '1' + ')'.repeat(100) + ')')).toBeTypeOf('string');
  });
});
