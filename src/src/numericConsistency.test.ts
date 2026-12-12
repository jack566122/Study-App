import {describe,expect,it} from 'vitest';
import {calculateScientific,formatScientific} from './scientificCalculator';
import {algebraicText,decimalText} from './complexExpression';
import {solveOrdinary} from './ordinaryEquation';
import {calculateSequence} from './sequence';

describe('numeric result consistency across calculation tools',()=>{
 it('prefers exact elementary arithmetic and algebraic identities',()=>{
  for(const source of ['0.1+0.2-0.3','(sqrt(2))^2-2','1/3+1/3+1/3-1']){
   expect(calculateScientific(source)).toEqual({value:{re:0,im:0},exact:'0'});
  }
  expect(calculateScientific('1/7').exact).toBe('1/7');
  expect(solveOrdinary({equations:['x^2-2=0'],variables:['x'],constants:{},domain:'real',representation:'algebraic'}).solutions)
   .toEqual(['x = -sqrt(2)','x = sqrt(2)']);
 });
 it.each([['sin(pi)','0'],['cos(pi/2)','0'],['0.1+0.2','3/10'],['1/3+1/6','1/2'],['sqrt(2)*sqrt(2)','2'],['exp(i*pi)+1','0']] as const)('returns the exact result of %s',(source,exact)=>{
  expect(calculateScientific(source).exact).toBe(exact);
 });

 it.each(['1e-12','0.000000000001','1e-18','0.000000000000000001'])('keeps the nonzero argument in sin(%s)',literal=>{
  const result=calculateScientific(`sin(${literal})`);
  expect(result.value.re).toBe(Math.sin(Number(literal)));
  expect(result.value.re).not.toBe(0);
  expect(result.exact).not.toBe('0');
 });
 it.each(['sqrt(2e-40)','(2e-40)^(1/2)'])('does not accept a false CAS zero from %s',source=>{
  const result=calculateScientific(source);
  expect(result.value.re).toBeGreaterThan(1e-20);expect(result.exact).not.toBe('0');
 });
 it('keeps a tiny numerical fractional power when its exact form exceeds the CAS budget',()=>{
  const result=calculateScientific('(2e-60)^(1/3)');
  expect(result.value.re).toBeGreaterThan(1e-20);expect(result.exact).not.toBe('0');
 });

 it('retains tiny real and imaginary components in shared display paths',()=>{
  expect(formatScientific({re:1e-12,im:0},10)).toBe('1e-12');
  expect(formatScientific({re:0,im:-1e-18},10)).toBe('-1e-18*i');
  expect(decimalText(1e-18)).toBe('1e-18');
  expect(algebraicText({re:1,im:1e-12})).toBe('1+1e-12*i');
  expect(algebraicText({re:-0,im:-0})).toBe('0');
 });
 it('retains small equation roots instead of displaying them as zero',()=>{
  const solve=(equations:string[])=>solveOrdinary({equations,variables:['x'],constants:{},domain:'real',representation:'algebraic'});
  expect(solve(['x^2-4=0']).solutions).toEqual(['x = -2','x = 2']);
  const tiny=solve(['x^2-1e-24=0']);
  expect(tiny.solutions).toHaveLength(2);
  expect(tiny.graph?.points).toEqual([{x:-1e-12,y:0},{x:1e-12,y:0}]);
  const numeric=solve(['sin(x)=1e-12']);
  expect(numeric.graph?.points?.some(p=>p.x!==0&&Math.abs(p.x/1e-12-1)<1e-3)).toBe(true);
 });

 it('preserves compensated finite sums and tiny sequence bounds',()=>{
  const sum=(terms:string[])=>calculateSequence({action:'value',source:{kind:'finite',terms,parameters:{}},lower:'0',upper:String(terms.length-1)}).sum;
  expect(sum(['1e16','1','-1e16'])).toBe(1);
  expect(sum(['1','1e-12','-1'])).toBe(1e-12);
  const result=calculateSequence({action:'inspect',source:{kind:'formula',formula:'1e-12',parameters:{}}});
  expect(result.properties).toMatchObject({limit:'1e-12',infimum:'1e-12',supremum:'1e-12',series:'发散'});
 });
});
