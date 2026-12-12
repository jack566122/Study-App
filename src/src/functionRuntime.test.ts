import { describe,it,expect } from 'vitest';
import { evaluate,compileExpression } from './math';
import { canonicalExpression,freeVariables } from './expression';

describe('real expression coverage',()=>{
 it.each([
  ['sinh(x)',1,Math.sinh(1)],['cosh(x)',1,Math.cosh(1)],['tanh(x)',1,Math.tanh(1)],
  ['arcsinh(x)',2,Math.asinh(2)],['arccosh(x)',2,Math.acosh(2)],['arctanh(x)',.2,Math.atanh(.2)],
  ['cbrt(x)',-8,-2],['root(x,3)',-8,-2],['log(x,2)',8,3],['log2(x)',8,3],['log10(x)',100,2],
  ['floor(x)+ceil(x)',1.2,3],['min(x,2)+max(x,3)',1,4],['atan2(x,1)',1,Math.PI/4],
  ['5!+x',2,122],['|-x|',-3,3],['arcsin(x)',.5,Math.asin(.5)],['2^3^2',0,512],['-2^2',0,-4],
  ['(-8)^(1/3)',0,-2],['(-8)^(2/3)',0,4],['1e-3x',2,.002],['2sin(x)+3cos(x)',0,3],
 ])('%s evaluates correctly',(s,x,result)=>expect(evaluate(s,x)).toBeCloseTo(result,10));
 it('has real domains, z coordinates, multiargument syntax and no scripting',()=>{
  expect(Number.isNaN(evaluate('sqrt(x)',-1))).toBe(true);
  expect(Number.isNaN(evaluate('ln(x)',-1))).toBe(true);
  expect(Number.isNaN(evaluate('(-2)^.5',0))).toBe(true);
  expect(compileExpression('x+y+z') (1,2,3)).toBe(6);
  expect(freeVariables('a*sinh(x)+log(y,2)', ['x','y'])).toEqual(['a']);
  expect(canonicalExpression('2sin(x)+log(x,2)')).toBe('2*sin(x)+log(x,2)');
  for(const s of ['sin()','min(1)','foo(x)','x;alert(1)','x+','2..3','sin(x,2)'])expect(()=>compileExpression(s)).toThrow();
 });
});
