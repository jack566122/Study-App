import {describe,it,expect} from 'vitest';
import {canonicalExpression,freeVariables} from './expression';
import {compileExpression} from './math';
import {parameterNames} from './model';
import {formatExpressionDisplay} from './expressionDisplay';
import {symbolicTransform} from './plotAnalysis';
import {symbolicOperation} from './calculus';

describe('parameters written next to function names',()=>{
 it.each(['a','b','c','θ'])('%s sin is multiplication, including Chinese parentheses',name=>{
  const source=`${name}sin（x）`;
  expect(canonicalExpression(source)).toBe(`${name}*sin(x)`);
  expect(compileExpression(source,{[name]:3})(Math.PI/2)).toBeCloseTo(3);
  expect(parameterNames(source,'2d')).toEqual([name]);
  expect(formatExpressionDisplay(source)).toBe(`${name}·sin(x)`);
 });
 it('handles other functions, nested calls, multiple parameters and dimensions',()=>{
  expect(canonicalExpression('abcos(x)+bln(x)+clog2(x)')).toBe('a*b*cos(x)+b*ln(x)+c*log2(x)');
  expect(compileExpression('acos(bsin(x))',{a:2,b:3})(0)).toBe(2);
  expect(compileExpression('asin(x)+bcos(y)',{a:2,b:3})(Math.PI/2,0)).toBeCloseTo(5);
  expect(freeVariables('asinh(x)+atan(x)+asec(x)')).toEqual(['a']);
 });
 it('keeps pi constants intact in function prefixes',()=>{
  for(const source of ['πsin(x)','pisin(x)']){
   expect(canonicalExpression(source)).toBe('pi*sin(x)');
   expect(freeVariables(source)).toEqual([]);
   expect(compileExpression(source)(Math.PI/2)).toBeCloseTo(Math.PI);
  }
  expect(canonicalExpression('aπsin(x)')).toBe('a*pi*sin(x)');
  expect(freeVariables('aπsin(x)')).toEqual(['a']);
 });
 it.each([
  ['arcsin(x)',.5,Math.asin(.5)],['arccos(x)',.5,Math.acos(.5)],['arctan(x)',2,Math.atan(2)],
  ['arcsec(x)',2,Math.acos(.5)],['arccsc(x)',2,Math.asin(.5)],['arccot(x)',2,Math.atan2(1,2)],
  ['arcsinh(x)',2,Math.asinh(2)],['arccosh(x)',2,Math.acosh(2)],['arctanh(x)',.2,Math.atanh(.2)],
 ])('keeps %s explicitly available without inventing parameters',(source,x,value)=>{
  expect(compileExpression(source)(x)).toBeCloseTo(value,10);
  expect(freeVariables(source)).toEqual([]);
 });
 it('retains parameter values through derivatives and primitives',()=>{
  const d=symbolicTransform('asin(x)+bsin(x)','derivative');
  expect(compileExpression(d,{a:2,b:3})(0)).toBeCloseTo(5);
  const primitive=symbolicTransform('bsin(x)','antiderivative');
  expect(freeVariables(primitive)).toEqual(['b']);
  const f=compileExpression(primitive,{b:3}),h=1e-5;
  expect((f(1+h)-f(1-h))/(2*h)).toBeCloseTo(3*Math.sin(1),6);
 });
 it('round trips CAS inverse functions without turning them into parameters',()=>{
  for(const transform of [symbolicTransform,symbolicOperation]){
   const primitive=transform('1/(1+x^2)','antiderivative');
   expect(primitive).toContain('arctan(');
   expect(freeVariables(primitive)).toEqual([]);
   expect(compileExpression(primitive)(1)-compileExpression(primitive)(0)).toBeCloseTo(Math.PI/4);
   expect(compileExpression(transform('arcsin(x)','derivative'))(.3)).toBeCloseTo(1/Math.sqrt(.91));
  }
 });
 it('continues rejecting unknown calls and missing function parentheses',()=>{
  for(const source of ['foo(x)','sinn(x)','alert(1)','sinx','sincos(x)'])expect(()=>compileExpression(source)).toThrow();
 });
});
