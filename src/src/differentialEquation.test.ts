import {describe, expect, it} from 'vitest';
import {solveDifferential} from './differentialEquation';
import type {EquationRequest} from './equationSolveTypes';
import {compileExpression} from './math';

type Differential = NonNullable<EquationRequest['differential']>;

function solve(equation: string, settings: Partial<Differential> = {}, options: Partial<EquationRequest> = {}) {
  return solveDifferential({
    equations: [equation], variables: [], constants: {}, domain: 'real', representation: 'algebraic',
    differential: {independent: 'x', unknown: 'y(x)', method: '求通解', initial: '', boundary: '', start: '0', end: '1', step: '0.03', ...settings},
    ...options,
  });
}

function solutionValue(line: string, x: number, constants: number[] = []) {
  const source = line.split('=')[1].replace(/\bC(\d+)\b/g, (_, n) => `(${constants[Number(n) - 1]})`);
  return compileExpression(source, {})(x);
}

describe('analytical ODE solving', () => {
  it('returns the general solution of the default ODE', () => {
    const result = solve("y'+2y=0");
    expect(result.status).toBe('family');
    expect(solutionValue(result.solutions[0], 1, [3])).toBeCloseTo(0.4060058497, 9);
  });

  it('solves the reported damped oscillator with polynomial forcing', () => {
    const result=solve("y''+y'+2y-x=0");
    expect(result.status).toBe('family');
    for(const x of [-2,-.25,0,1,3]){
      const expected=Math.exp(-x/2)*(2*Math.cos(Math.sqrt(7)*x/2)-3*Math.sin(Math.sqrt(7)*x/2))+x/2-1/4;
      expect(solutionValue(result.solutions[0],x,[2,-3])).toBeCloseTo(expected,9);
    }
  });

  it('fits the forced solution to initial conditions, and returns a family when none are supplied', () => {
    const equation="y''+y'+2y-x=0",result=solve(equation,{method:'求特解',initial:"y(0)=0; y'(0)=0"});
    expect(result.status).toBe('solved');
    expect(solutionValue(result.solutions[0],0)).toBeCloseTo(0,10);
    expect((solutionValue(result.solutions[0],1e-5)-solutionValue(result.solutions[0],-1e-5))/2e-5).toBeCloseTo(0,8);
    expect(solve(equation,{method:'求特解'}).status).toBe('family');
  });

  it('handles polynomial forcing when zero is a repeated characteristic root',()=>{
    const result=solve("y''=x^2+1",{method:'求特解',initial:"y(0)=1; y'(0)=2"});
    expect(solutionValue(result.solutions[0],2)).toBeCloseTo(1+4+2+16/12,10);
  });

  it('solves a damped oscillator driven by a sine',()=>{
    const result=solve("y''+y'+2y=sin(x)");
    expect(solutionValue(result.solutions[0],.7,[0,0])).toBeCloseTo((Math.sin(.7)-Math.cos(.7))/2,9);
  });

  it('constructs a resonant sinusoidal particular solution',()=>{
    const result=solve("y''+y=cos(x)");
    expect(solutionValue(result.solutions[0],.7,[0,0])).toBeCloseTo(.7*Math.sin(.7)/2,9);
  });

  it('solves a variable-coefficient first order equation with its initial condition', () => {
    const result = solve('d/dx(y(x))+2xy=0', {method: '求特解', initial: 'y(0)=2'});
    expect(result.status).toBe('solved');
    expect(solutionValue(result.solutions[0], 1)).toBeCloseTo(0.7357588823, 9);
    expect(result.graph?.paths?.some(path => path.some(p => p.x === 0 && p.y === 2))).toBe(true);
  });

  it('returns an inhomogeneous second order solution with a repeated characteristic root', () => {
    const result = solve('d^2/dx^2(y)+2y′+y=1', {method: '求特解', initial: 'y(0)=1；y′(0)=2'});
    expect(result.status).toBe('solved');
    expect(solutionValue(result.solutions[0], 1)).toBeCloseTo(1.7357588823, 9);
  });

  it('uses conditions at different points to determine an oscillating solution', () => {
    const result = solve('y″+y=0', {method: '求特解', boundary: 'y(0)=0; y(pi/2)=1'});
    expect(result.status).toBe('solved');
    expect(solutionValue(result.solutions[0], Math.PI / 6)).toBeCloseTo(0.5, 9);
  });

  it('detects inconsistent conditions rather than choosing a subset', () => {
    const result = solve("y'+2y=0", {method: '求特解', initial: 'y(0)=1', boundary: 'y(0)=0'});
    expect(result.status).toBe('empty');
    expect(result.solutions).toEqual([]);
  });

  it('rejects conditions at a point excluded by the original equation', () => {
    expect(() => solve("y'+y=x/x", {method: '求特解', initial: 'y(0)=1'})).toThrow(/定义域/);
  });

  it('rejects complex initial values in real mode', () => {
    expect(() => solve("y'+2y=0", {method: '求特解', initial: 'y(0)=sqrt(-1)'})).toThrow(/实数/);
  });

  it('handles Leibniz notation with named functions and given coefficients', () => {
    const result = solve('dposition/dtime+k*position=0',
      {independent: 'time', unknown: 'position(time)', method: '求特解', initial: 'position(0)=2'},
      {constants: {k: 2}});
    expect(result.status).toBe('solved');
    const yAtOne = solutionValue(result.solutions[0].replace(/\btime\b/g, 'x'), 1);
    expect(yAtOne).toBeCloseTo(0.2706705665, 9);
  });

  it('solves a second order equation with resonant exponential forcing', () => {
    const result = solve("y''-y=exp(x)", {method: '求特解', initial: "y(0)=0; y'(0)=0"});
    expect(result.status).toBe('solved');
    expect(solutionValue(result.solutions[0], 1)).toBeCloseTo(0.7715403174, 9);
  });

  it('preserves the free constant when only one independent condition is given', () => {
    const result = solve('y″+y=0', {method: '求特解', initial: 'y(0)=2'});
    expect(result.status).toBe('family');
    expect(solutionValue(result.solutions[0], 0, [7, 7])).toBeCloseTo(2, 9);
  });

  it('shows the oscillating characteristic roots in complex exponential form when requested', () => {
    const result = solve('y″+y=0', {}, {domain: 'complex', representation: 'exponential'});
    expect(result.status).toBe('family');
    expect(result.solutions[0]).toMatch(/i/);
    expect(result.solutions[0]).toMatch(/e\^|exp/);
    expect(result.graph).toBeUndefined();
  });
});

describe('numerical ODE solving', () => {
  it('integrates a nonlinear initial-value problem through the requested endpoint', () => {
    const result = solve("y'=y^2", {method: '数值求解', initial: 'y(0)=1', end: '0.5'});
    const path = result.graph?.paths?.[0];
    expect(result.status).toBe('approximate');
    expect(path?.[0]).toEqual({x: 0, y: 1});
    expect(path?.at(-1)?.x).toBe(0.5);
    expect(path?.at(-1)?.y).toBeCloseTo(2, 4);
  });

  it('keeps all derivative state values in a third order initial-value problem', () => {
    const result = solve('u^(3)=0', {independent: 't', unknown: 'u(t)', method: '数值求解', initial: "u(0)=1; u'(0)=2; u''(0)=6"});
    expect(result.graph?.paths?.[0].at(-1)?.y).toBeCloseTo(6, 9);
    expect(result.graph?.xLabel).toBe('t');
  });

  it('rejects a singular derivative encountered at the initial point', () => {
    expect(() => solve("y'=1/x", {method: '数值求解', initial: 'y(0)=0'})).toThrow(/定义域|非有限/);
  });

  it('does not guess missing initial derivative values', () => {
    expect(() => solve('y″+y=0', {method: '数值求解', initial: 'y(0)=1'})).toThrow(/初值/);
  });
});

describe('unsupported differential equations', () => {
  it('reports an unsupported analytic method as an error instead of no solution',()=>{
    expect(()=>solve("y''+cos(x)*y=0")).toThrow(/常系数/);
  });
  it('rejects partial differential equations explicitly', () => {
    expect(() => solve('∂u/∂t=∂²u/∂x²', {independent: 'x,t', unknown: 'u(x,t)'})).toThrow(/偏微分/);
  });

  it('rejects an implicit nonlinear highest derivative', () => {
    expect(() => solve("(y')^2=y", {method: '数值求解', initial: 'y(0)=1'})).toThrow(/最高阶导数/);
  });

  it('rejects undeclared coefficients', () => {
    expect(() => solve("y'+ay=0")).toThrow(/参数|符号/);
  });
});

describe('automatic ODE solving',()=>{
  const automatic={method:undefined,independent:'',unknown:'',start:undefined,end:undefined,step:undefined};
  it('infers names, fits boundary data, and preserves the general solution',()=>{
    const result=solve("u''(t)+u(t)=0",{...automatic,conditions:['u(0)=0','u(pi/2)=1']});
    expect(result.status).toBe('solved');
    expect(result.solutions[0]).toMatch(/^u\(t\)/);
    expect(result.generalSolutions?.[0]).toMatch(/C1/);
    expect(result.numericalSolutions).toBeUndefined();
  });

  it('provides symbolic and numerical results together for an initial value problem',()=>{
    const result=solve("y'=y",{...automatic,conditions:['y(2)=1'],start:'1',end:'3'});
    expect(result.status).toBe('solved');
    expect(result.numericalSolutions?.[0]).toMatch(/≈/);
    expect(result.graph?.paths?.[0].at(-1)?.y).toBeCloseTo(Math.E,7);
    expect(result.graph?.paths?.[0][0]?.y).toBeCloseTo(1/Math.E,7);
  });

  it('distinguishes conflicting values from insufficient numerical initial data',()=>{
    expect(solve("y'=cos(x*y)",{...automatic,conditions:['y(1)=0','y(1)=1']}).status).toBe('conflict');
    expect(solve("y''+cos(x*y)=0",{...automatic,conditions:['y(1)=0']}).status).toBe('insufficient');
    expect(solve("(y')^2=y",{...automatic,conditions:['y(0)=1']}).status).toBe('unsupported');
    expect(()=>solve("y'+ky=0",automatic)).toThrow(/参数/);
  });

  it('keeps distinct branches when a derivative condition allows multiple solutions',()=>{
    const result=solve("y'=y^2",{...automatic,conditions:["y'(0)=1"]});
    expect(result.status,result.note).toBe('solved');
    expect(result.solutions.map(line=>solutionValue(line,0)).sort()).toEqual([-1,1]);
  });

  it('integrates an explicit system from independently entered initial conditions',()=>{
    const result=solve('',{...automatic,conditions:['u(0)=0','v(0)=1'],end:'1'},{equations:["u'=v","v'=-u"]});
    expect(result.status).toBe('approximate');
    expect(result.graph?.paths?.[0].at(-1)?.y).toBeCloseTo(Math.sin(1),7);
    expect(result.graph?.paths?.[1].at(-1)?.y).toBeCloseTo(Math.cos(1),7);
  });

  it('checks additional boundaries against a complete numerical initial state',()=>{
    const equation="y'=sin(x*y)";
    const matching=solve(equation,{...automatic,conditions:['y(0)=0','y(2)=0'],end:'1'});
    expect(matching.status,matching.note).toBe('approximate');
    expect(matching.graph?.paths?.[0].at(-1)).toEqual({x:1,y:0});
    const mismatched=solve(equation,{...automatic,conditions:['y(0)=0','y(2)=1']});
    expect(mismatched.status).toBe('numerical-failure');
    expect(mismatched.note).toContain('边界条件');
  });

  it('keeps both Bernoulli branches and selects the one verified against the conditions',()=>{
    const equation="x²y' + xy = y²ln(x)";
    const family=solve(equation,automatic);
    expect(family.status).toBe('family');
    expect(family.note).toContain('x>0');
    expect(family.solutions).toContain('y(x) = 0');
    const nonzero=family.solutions.find(solution=>solution.includes('C1'))!;
    expect(solutionValue(nonzero,2,[2])).toBeCloseTo(8/(32+2*Math.log(2)+1),10);
    const conditioned=solve(equation,{...automatic,conditions:['y(1)=1'],end:'2'});
    expect(conditioned.status,conditioned.note).toBe('solved');
    expect(conditioned.solutions).toHaveLength(1);
    expect(conditioned.conditionSteps).toEqual(['C1 = 3/4']);
    expect(conditioned.graph?.paths?.[0].at(-1)?.y).toBeCloseTo(8/(13+2*Math.log(2)),7);
    expect(solve(equation,{...automatic,conditions:['y(1)=0']}).solutions).toEqual(['y(x) = 0']);
    expect(solve(equation,{...automatic,conditions:['y(-1)=1']}).solutions).toEqual([]);
  });

  it('solves higher-order constant-coefficient and Euler equations through the app entry point',()=>{
    const higher=solve("y'''-y'=0",{...automatic,conditions:["y(0)=0","y'(0)=1","y''(0)=0"]});
    expect(higher.status,higher.note).toBe('solved');
    expect(solutionValue(higher.solutions[0],1)).toBeCloseTo(Math.sinh(1),10);
    expect(solve("y'''-2y=0",automatic).status).toBe('family');
    const euler=solve("x²y''+xy'-y=0",{...automatic,conditions:["y(-1)=-1","y'(-1)=1"],end:'-.5'});
    expect(euler.status,euler.note).toBe('solved');
    expect(solutionValue(euler.solutions[0].split(',')[0],-2)).toBeCloseTo(-2,10);
    expect(solve("x²y''+xy'-y=0",automatic).solutions).toHaveLength(2);
  });

  it('accepts complex data for a verified linear solution and distinguishes a numerical singularity',()=>{
    const exact=solve("y'=y",{...automatic,conditions:['y(0)=1+i']},{domain:'complex'});
    expect(exact.status,exact.note).toBe('solved');
    expect(exact.solutions[0]).toContain('i');
    expect(exact.numericalSolutions).toBeUndefined();
    const singular=solve("(x-1/3)^2*y' = cos(x*y)",{...automatic,conditions:['y(0)=0'],end:'1'});
    expect(singular.status,singular.note).toBe('numerical-failure');
    expect(singular.note).toMatch(/定义域/);
  });
});
