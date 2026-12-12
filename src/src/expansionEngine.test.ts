import {describe,expect,it} from 'vitest';
import {calculateExpansion} from './expansionEngine';
import {expansionPartial,type ExpansionRequest} from './expansionModel';

const run=(patch:Partial<ExpansionRequest>)=>calculateExpansion({
 kind:'taylor',source:'sin(x)',variable:'x',center:'0',lower:'-pi',upper:'pi',inner:'0',outer:'1',form:'三角形式',parameters:{},...patch,
});
const factorial=(n:number)=>Array.from({length:n},(_,i)=>i+1).reduce((a,b)=>a*b,1);
describe('function expansion',()=>{
 it.each([
  ['e^x',0,[1,1,1/2,1/6],'entire'],
  ['x·e^x',0,[0,1,1,1/2],'entire'],
  ['x²·e^x',0,[0,0,1,1],'entire'],
  ['sin(x)',0,[0,1,0,-1/6],'entire'],
  ['sin(2x)',0,[0,2,0,-8/6],'entire'],
  ['e^(x²)',0,[1,0,1,0,1/2],'entire'],
  ['e^(sin(x))',0,[1,1,1/2,0,-1/8],'entire'],
  ['e^(x³+x⁵)',0,[1,0,0,1,0,1,1/2],'entire'],
  ['ln(1+x)',0,[0,1,-1/2,1/3],'radius'],
  ['1/(1-x)',0,[1,1,1,1],'radius'],
  ['1/(1+x²)',0,[1,0,-1,0,1],'radius'],
  ['x·sin(x)',0,[0,0,1,0,-1/6],'entire'],
  ['x*e^x',1,[Math.E,2*Math.E,1.5*Math.E,2*Math.E/3],'entire'],
  ['2*e^x+sin(x)-3*cos(x)',0,[-1,3,2.5,1/6],'entire'],
  ['e^x*sin(x)',0,[0,1,1,1/3],'entire'],
  ['ln(1+sin(x))/(1-x)',0,[0,1,1/2,2/3],'local'],
  ['e^(1000000*x)',0,[1,1000000,5e11],'entire'],
 ] as const)('derives a direct formula and verifies the first coefficients for %s at %s',(source,center,expected,scope)=>{
  const result=run({source,center:String(center)});
  expect(result.taylorProof?.scope.kind).toBe(scope);
  for(const [i,value] of expected.entries())expect(result.terms[i].re).toBeCloseTo(value,12);
 });
 it('evaluates a specified order past the plotted coefficients',async()=>{
  const {taylorCoefficient}=await import('./taylorSeries');
  const result=run({source:'e^(x^3+x^5)'});
  expect(taylorCoefficient(result.taylorProof!.polynomial,20)).toBe('1/20');
  expect(taylorCoefficient(run({source:'x^2*e^x'}).taylorProof!.polynomial,20)).toBe(`1/${factorial(18)}`);
  expect(taylorCoefficient(run({source:'e^(sin(x))'}).taylorProof!.polynomial,8)).toBe('31/5760');
 });
 it('calculates exact Taylor coefficients, including a nonzero center',()=>{
  const sin=run({});
  expect(sin.terms.filter(t=>t.re!==0).slice(0,4).map(t=>[t.order,t.exact])).toEqual([[1,'1'],[3,'-1/6'],[5,'1/120'],[7,'-1/5040']]);
  expect(expansionPartial(sin,2).coefficients).toEqual([0,1,0,-1/6]);
  const polynomial=run({source:'t^2',variable:'t',center:'2'});
  expect(polynomial.terms.map(t=>t.re)).toEqual([4,4,1]);
  expect(polynomial.finite).toBe(true);
  expect(expansionPartial(polynomial,3).coefficients).toEqual([4,4,1]);
 });
 it('rejects a nonanalytic real cusp at the expansion center',()=>{
  expect(()=>run({source:'abs(x)'})).toThrow();
  expect(()=>run({source:'sqrt(x^2)'})).toThrow();
 });
 it('supports shifted powers and parameter values without changing the chosen variable',()=>{
  const result=run({source:'sqrt(a+x)',parameters:{a:4}});
  expect(result.terms.slice(0,3).map(t=>t.re)).toEqual([2,1/4,-1/64]);
  expect(run({source:'θ^2',variable:'θ',center:'pi'}).terms.map(t=>t.re)).toEqual([Math.PI**2,2*Math.PI,1]);
 });
 it('derives a rational coefficient recurrence that agrees with independently calculated Taylor coefficients',()=>{
  const result=run({source:'(3+x)/(2-x+x^2)'});
  expect(result.exactTaylorSum?.recurrence).toEqual({numerator:['3/2','1/2'],denominator:['1/2','-1/2']});
  const previous:number[]=[];
  for(const {re,order} of result.terms){
   const current=([1.5,.5][order]??0)+.5*(previous[order-1]??0)-.5*(previous[order-2]??0);
   expect(re).toBeCloseTo(current,12);
   previous.push(current);
  }
 });
 it('calculates Fourier harmonics on a supplied interval and half-range coefficients',()=>{
  const full=run({kind:'fourier',source:'cos(2*x)+3*sin(x)',lower:'0',upper:'2*pi'});
  expect(full.terms[1].im).toBeCloseTo(3,8);
  expect(full.terms[2].re).toBeCloseTo(1,8);
  const half=run({kind:'fourier',source:'1',lower:'0',upper:'pi',form:'正弦级数'});
  expect(half.terms[1].im).toBeCloseTo(4/Math.PI,5);
  const square=run({kind:'fourier',source:'sign(sin(x))'});
  expect(square.terms[1].im).toBeCloseTo(4/Math.PI,4);
  expect(run({kind:'fourier',source:'1e-15*sin(x)'}).terms[1].im).toBeCloseTo(1e-15,22);
 });
 it('preserves a true tiny harmonic superimposed on a unit DC signal',()=>{
  const result=run({kind:'fourier',source:'1+1e-13*sin(x)'});
  expect(result.terms[1].im).toBeGreaterThan(9.9e-14);
  expect(result.terms[1].im).toBeLessThan(1.01e-13);
 });
 it('handles repeated poles, removable poles, and complex centers',()=>{
  const repeated=run({kind:'laurent',source:'1/(z-1)^2',variable:'z',center:'1'});
  expect(repeated.poles).toHaveLength(1);
  expect(repeated.terms.find(t=>t.order===-2)?.re).toBeCloseTo(1,8);
  const reduced=run({kind:'laurent',source:'(z^2-1)/(z-1)',variable:'z',outer:'2'});
  expect(reduced.finite).toBe(true);
  expect(reduced.poles).toHaveLength(0);
  const complex=run({kind:'laurent',source:'1/(z-i)',variable:'z',center:'i'});
  expect(complex.center).toEqual({re:0,im:1});
  expect(complex.terms.find(t=>t.order===-1)?.re).toBeCloseTo(1,8);
 });
 it('distinguishes Laurent coefficients on either side of a pole',()=>{
  const input={kind:'laurent',source:'1/(z*(z-1))',variable:'z'} as const;
  const inside=run(input),outside=run({...input,inner:'1',outer:'3'});
  expect(inside.terms.find(t=>t.order===-1)?.re).toBeCloseTo(-1,6);
  expect(inside.terms.find(t=>t.order===0)?.re).toBeCloseTo(-1,6);
  expect(outside.terms.find(t=>t.order===-2)?.re).toBeCloseTo(1,6);
  expect(()=>run({...input,outer:'2'})).toThrow(/极点/);
 });
});
