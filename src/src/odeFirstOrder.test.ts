import {describe, expect, it} from 'vitest';
import {compileExpression} from './math';
import {solveDifferential} from './differentialEquation';
import {solveFirstOrder, type FirstOrderBranch} from './odeFirstOrder';

const x = 'msodeX', y = 'msodeY0', dy = 'msodeY1';
const evaluate = (expression: string, at: number, value = 0, c = 0) => compileExpression(expression
  .replaceAll(x, 'x').replaceAll(y, 'y').replaceAll('msodeC1', `(${c})`)
  .replace(/\blog\(/g, 'ln(').replace(/\batan\(/g, 'arctan('))(at, value);
const explicit = (branch: FirstOrderBranch | undefined) => branch?.expression ?? '';

describe('first-order symbolic ODE extensions', () => {
  it('solves a Bernoulli equation with a logarithmic coefficient and preserves its zero solution', () => {
    const result = solveFirstOrder(`${x}^2*${dy}+${x}*${y}-${y}^2*log(${x})`);
    expect(result?.type).toBe('伯努利方程');
    expect(result?.requiresPositiveX).toBe(true);
    expect(result?.branches.some(branch => branch.expression === '0' && branch.constants === 0)).toBe(true);
    const family = result?.branches.find(branch => branch.constants === 1);
    for (const at of [.5, 1, 2]) for (const c of [0, 1]) {
      expect(evaluate(explicit(family), at, 0, c)).toBeCloseTo(4 * at / (4 * c * at * at + 2 * Math.log(at) + 1), 10);
    }
  });

  it('chooses the Bernoulli branch from a supplied initial value without a solve-mode flag', () => {
    const solve = (condition:string,start='.75') => solveDifferential({equations:["x^2y'+xy=y^2ln(x)"], variables:[], constants:{},
      domain:'real', representation:'algebraic', differential:{independent:'x',unknown:'y(x)',conditions:[condition],start,end:'2'}});
    const nonzero = solve('y(1)=2');
    expect(nonzero.status).toBe('solved');
    const expression = nonzero.solutions[0].split('=')[1];
    expect(evaluate(expression, 1)).toBeCloseTo(2, 10);
    expect(evaluate(expression, 2)).toBeCloseTo(8 / (5 + 2 * Math.log(2)), 10);
    expect(nonzero.generalSolutions).toHaveLength(2);
    expect(nonzero.numericalSolutions).toHaveLength(1);
    const acrossPole = solve('y(1)=2','.5');
    expect(acrossPole.status).toBe('solved');
    expect(acrossPole.numericalSolutions).toBeUndefined();
    expect(acrossPole.numericalNote).toBeTruthy();
    const zero = solve('y(1)=0');
    expect(zero.status).toBe('solved');
    expect(zero.solutions).toEqual(['y(x) = 0']);
  });

  it('separates variable products and verifies a local implicit invariant', () => {
    const result = solveFirstOrder(`${dy}-${x}*(1+${y}^2)`);
    expect(result?.type).toBe('可分离变量方程');
    const potential = result?.branches.find(branch => branch.constants === 1)?.potential;
    const preserved = (at: number) => evaluate(potential!, at, Math.tan(at ** 2 / 2 + .3));
    expect(preserved(.5)).toBeCloseTo(preserved(1), 10);
  });

  it('recognizes homogeneous first-order equations by the ratio y/x', () => {
    const result = solveFirstOrder(`(${x}-${y})*${dy}-(${x}+${y})`);
    expect(result?.type).toBe('一阶齐次方程');
    expect(result?.branches.some(branch => branch.potential)).toBe(true);
    const potential = result?.branches[0].potential;
    expect(evaluate(potential!, -1, .25)).toBeCloseTo(evaluate(potential!, 1, -.25), 10);
  });

  it('keeps the branches lost by separation and accounts for a non-Lipschitz zero solution', () => {
    const quadratic = solveFirstOrder(`${dy}-(1-${y}^2)`);
    expect(quadratic?.branches.some(branch => branch.expression === '1')).toBe(true);
    expect(quadratic?.branches.some(branch => branch.expression === '-1')).toBe(true);
    const root = solveFirstOrder(`${dy}-sqrt(${y})`);
    expect(root?.branches.some(branch => branch.expression === '0')).toBe(true);
    expect(root?.note).toMatch(/不一定唯一/);
    const family = root?.branches[0];
    const domain = family?.restrictions?.filter(item => item.kind === 'positive');
    expect(domain?.length).toBeGreaterThan(0);
  });

  it('integrates exact differential forms and forms with a single-variable integrating factor', () => {
    const exact = solveFirstOrder(`(2*${x}+${y}^2)+2*${x}*${y}*${dy}`);
    expect(exact?.branches[0].potential).toBeTruthy();
    expect(exact?.type).toBe('恰当微分方程');
    const weighted = solveFirstOrder(`(3*${x}*${y}^2+1)+2*${x}^2*${y}*${dy}`);
    expect(weighted?.type).toBe('积分因子法');
    expect(weighted?.branches[0].potential).toBeTruthy();
  });
});
