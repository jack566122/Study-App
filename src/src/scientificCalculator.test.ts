import {describe,expect,it} from 'vitest';
import {calculateScientific,formatScientific} from './scientificCalculator';

describe('scientific calculator',()=>{
 it.each([
  ['2+3*4',14],['(2+3)*4',20],['2^3^2',512],['3!',6],
  ['50%*80',40],['1/4',.25],['root(32,5)',2],['sqrt(81)',9],
  ['ln(e)',1],['log(100)',2],['log(81,3)',4],['exp(2)',Math.exp(2)],
  ['sinh(2)',Math.sinh(2)],['cosh(2)',Math.cosh(2)],['tanh(2)',Math.tanh(2)],
  ['arcsinh(-2)',Math.asinh(-2)],['arccosh(3)',Math.acosh(3)],['arctanh(.25)',Math.atanh(.25)],
  ['conj(2+3i)*conj(2-3i)',13],['re(2+3i)',2],['im(2+3i)',3],['abs(3-4i)',5],
  ['1e3+2.5e-3',1000.0025],['nCr(10,3)',120],['nPr(10,3)',720],
 ])('evaluates %s', (source,expected)=>{
  const {value}=calculateScientific(source as string);
  expect(value.re).toBeCloseTo(expected as number,10);
  expect(value.im).toBe(0);
 });
 it.each(['2+3i','-2-3i','1+0.5i'])('verifies complex inverse round trips at %s',source=>{
  const expected=calculateScientific(source).value;
  for(const expression of [`sin(arcsin(${source}))`,`cos(arccos(${source}))`,`tan(arctan(${source}))`,`sinh(arcsinh(${source}))`,`cosh(arccosh(${source}))`,`tanh(arctanh(${source}))`]){
   const {value}=calculateScientific(expression);
   expect(value.re).toBeCloseTo(expected.re,10);
   expect(value.im).toBeCloseTo(expected.im,10);
  }
 });
 it('honors precedence, factorial, postfix percentages and combinations',()=>{
  expect(calculateScientific('-2^2+3!+2(4+1)+50%').exact).toBe('25/2');
  expect(calculateScientific('nPr(5,2)+nCr(5,2)').exact).toBe('30');
  expect(calculateScientific('1.25e-3+1/8').exact).toBe('101/800');
  expect(calculateScientific('abs(-3)+1/((2+1)^2)').exact).toBe('28/9');
 });
 it('calculates complex expressions and preserves exact results when available',()=>{
  expect(calculateScientific('sqrt(3-4i)').exact).toBe('2-i');
  expect(calculateScientific('e^(iπ)+1').exact).toBe('0');
  expect(calculateScientific('(2+3i)^5/(1-i)').exact).toBe('719/2-475/2*i');
  expect(calculateScientific('sin(2+3i)').value.im).toBeCloseTo(Math.cos(2)*Math.sinh(3),12);
  expect(calculateScientific('ln(-1)').value.im).toBeCloseTo(Math.PI,12);
  expect(calculateScientific('conj(1+2i)+abs(3+4i)').exact).toBe('6-2*i');
  expect(calculateScientific('sqrt(2)/2').exact).toContain('sqrt(2)');
 });
 it('handles degrees, radian inverses, logarithm bases and retained Ans precision',()=>{
  expect(calculateScientific('sin(30)','DEG').exact).toBe('1/2');
  expect(calculateScientific('arcsin(1/2)','DEG').value.re).toBeCloseTo(30,12);
  expect(calculateScientific('acos(0)','DEG').value.re).toBeCloseTo(90,12);
  expect(calculateScientific('arccsc(2)','DEG').value.re).toBeCloseTo(30,12);
  expect(calculateScientific('arctanh(1/2)').value.re).toBeCloseTo(Math.atanh(.5),12);
  expect(calculateScientific('log(81,3)+root(32,5)').value.re).toBeCloseTo(6,12);
  const ans=calculateScientific('1/3');
  expect(calculateScientific('3Ans','RAD',ans).exact).toBe('1');
  expect(calculateScientific('Ans(2+1)','RAD',ans).exact).toBe('1');
  expect(calculateScientific('Ansπ','RAD',ans).value.re).toBeCloseTo(Math.PI/3,12);
  expect(formatScientific({re:.003,im:0},6,true)).toBe('3e-3');
 });
 it('rejects undefined operations and overflow without changing their meaning',()=>{
  expect(()=>calculateScientific('1/(0.1+0.2-0.3)')).toThrow(/零/);
  expect(()=>calculateScientific('tan(90)','DEG')).toThrow(/定义/);
  expect(()=>calculateScientific('csc(pi)')).toThrow(/零/);
  expect(calculateScientific('cot(pi/2)').value.re).toBe(0);
  expect(()=>calculateScientific('(-2)!')).toThrow(/非负整数/);
  expect(()=>calculateScientific('nCr(4,5)')).toThrow(/组合/);
  expect(()=>calculateScientific('exp(1000)')).toThrow(/范围/);
  expect(()=>calculateScientific('Ans+1')).toThrow(/Ans/);
 });
});
