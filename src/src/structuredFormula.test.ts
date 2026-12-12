import {describe,expect,it} from 'vitest';
import {flattenFormula} from './model';
import {structuredFormula} from './structuredFormula';

describe('reopening editable mathematical notation',()=>{
 it('retains registered variable names and equation punctuation',()=>{
  expect(flattenFormula(structuredFormula('speed_2^2+1=4',['speed_2']))).toBe('(speed_2)^(2)+1=4');
 });
 it('preserves derivative tokens while laying out powers',()=>{
  expect(flattenFormula(structuredFormula("y''+x^2y=0"))).toBe("y''+(x)^(2)*y=0");
 });
 it('reopens nested standard templates with the same expression grouping',()=>{
  expect(flattenFormula(structuredFormula('sqrt(x^2)+1/(2x)'))).toBe('sqrt((x)^(2))+(1)/(2*x)');
  expect(flattenFormula(structuredFormula('sum(1,n,1/n)'))).toBe('sum(1,n,(1)/(n))');
 });
 it('opens exponential calls as editable powers of e',()=>{
  expect(flattenFormula(structuredFormula('exp(-t)'))).toBe('(e)^(-t)');
  expect(flattenFormula(structuredFormula('2exp(-t)'))).toBe('2*(e)^(-t)');
  expect(flattenFormula(structuredFormula('sqrt(pi)*exp(-t^2/4)'))).toBe('sqrt(pi)*(e)^((-(t)^(2))/(4))');
 });
 it('preserves a transform signal call next to an editable template',()=>{
  const signalNames=['u','rect'];
  expect(flattenFormula(structuredFormula('u(t-2)*exp(-t)+rect(t)',[],signalNames))).toBe('u(t-2)*(e)^(-t)+rect(t)');
  expect(flattenFormula(structuredFormula('u^2',[],signalNames))).toBe('(u)^(2)');
 });
});
