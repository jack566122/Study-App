import {describe,it,expect} from 'vitest';
import {calculateTransform} from './transformEngine';
import type {TransformRequest} from './transformModel';
import {evaluator} from './transformExpression';
const run=(source:string,patch:Partial<TransformRequest>={})=>calculateTransform({kind:'fourier',source,variable:'t',target:'w',inverse:false,graph:true,...patch});
const at=(expression:string,x=0)=>evaluator(expression.replace(/\bw\b/g,'x'))(x);
describe('transform-local continuous distributions',()=>{
 it.each([['δ(t)','1'],['δ(t-2)','exp(-2*i*w)'],['δ(2t)','1/2'],['δ(2t-4)','exp(-2*i*w)/2'],["δ'(t)",'i*w'],["δ''(t)",'-w^2'],["δ'(-2t)",'-i*w/4'],['t*δ(t-2)','2*exp(-2*i*w)'],["t*δ'(t)",'-1'],["t^2*δ'(2t-4)",'(i*w-1)*exp(-2*i*w)'],["exp(-t)*δ''(t-2)",'exp(-2)*(1+2*i*w-w^2)*exp(-2*i*w)']])('screens and scales %s', (input,expected)=>{
  const result=run(input);expect(result.meaning).toBe('generalized');
  for(const x of [-1,.3,2]){const a=at(result.expression!,x),b=at(expected,x);expect(a.re).toBeCloseTo(b.re,10);expect(a.im).toBeCloseTo(b.im,10);}
 });
 it.each([['1',0,2*Math.PI],['e^(it)',1,2*Math.PI],['exp(-3*i*t)',-3,2*Math.PI]])('returns an atomic Fourier spectrum for %s',(input,position,weight)=>{
  const result=run(input),impulses=result.distribution!.impulses;
  expect(impulses).toHaveLength(1);expect(impulses[0].position).toBe(position);expect(impulses[0].re).toBeCloseTo(weight,10);
  expect(result.value).toBeUndefined();
 });
 it('returns signed complex weights for trigonometric spectra',()=>{
  const cosine=run('cos(2t)').distribution!.impulses;
  expect(cosine.map(p=>p.position).sort()).toEqual([-2,2]);cosine.forEach(p=>expect(p.re).toBeCloseTo(Math.PI));
  const sine=run('sin(3t)').distribution!.impulses;
  expect(sine.find(p=>p.position===3)?.im).toBeCloseTo(-Math.PI);expect(sine.find(p=>p.position===-3)?.im).toBeCloseTo(Math.PI);
 });
 it('preserves principal values, shift phases and reflection signs for steps',()=>{
  const step=run('u(t)');expect(step.meaning).toBe('principal-value');expect(step.distribution!.impulses[0].re).toBeCloseTo(Math.PI);
  expect(at(step.distribution!.principalValues[0].expression,2).im).toBeCloseTo(-.5);
  const reflected=run('u(-2t+4)');expect(at(reflected.distribution!.principalValues[0].expression,1).re).toBeCloseTo(Math.sin(2));
  const shifted=run('e^(3it)*u(t-2)');expect(shifted.distribution!.impulses[0].position).toBe(3);
 });
 it('adds ordinary and distribution spectra without sampling delta as a function',()=>{
  const result=run('exp(-t^2)+cos(2t)+δ(t)');
  expect(result.distribution!.impulses).toHaveLength(2);expect(result.samples?.length).toBeGreaterThan(10);
  expect(result.samples?.find(p=>p.x===0)?.re).toBeCloseTo(Math.sqrt(Math.PI)+1,9);
 });
 it.each(['e^(it)','cos(2t)','sin(3t)','1','u(t)','δ(t-2)',"δ'(t)"])('agrees with inverse Fourier reconstruction of %s',source=>{
  const forward=run(source),back=run(forward.expression!,{variable:'w',target:'t',inverse:true});
  if(source.includes('δ'))expect(back.distribution!.impulses.length).toBeGreaterThan(0);
  else if(source==='u(t)')for(const t of [-1,1])expect(evaluator(back.distribution!.regularExpression)(t).re).toBeCloseTo(t>0?1:0,9);
  else for(const t of [-.7,.3]){
   const expected=evaluator(source.replace(/t/g,'x'))(t),actual=evaluator(back.distribution!.regularExpression)(t);
   expect(actual.re).toBeCloseTo(expected.re,9);expect(actual.im).toBeCloseTo(expected.im,9);
  }
 });
 it('uses bilateral and 0-minus unilateral Laplace support correctly',()=>{
  const p={kind:'laplace' as const,target:'s'};
  expect(at(run('δ(t)',p).expression!.replace(/\bs\b/g,'w')).re).toBe(1);
  expect(run('δ(t+2)',p).expression).toBe('0');
  const result=run('δ(t+2)',{...p,sidedness:'two-sided'});expect(at(result.expression!.replace(/\bs\b/g,'w'),1).re).toBeCloseTo(Math.exp(2));
  expect(run('s^2*exp(-2s)',{...p,inverse:true,variable:'s',target:'t'}).distribution!.impulses[0]).toMatchObject({position:2,order:2});
 });
 it('keeps ordinary decaying signals ordinary and rejects unsupported growth/products',()=>{
  expect(run('exp(-t)*u(t)').meaning).not.toBe('principal-value');
  expect(()=>run('exp(t)')).toThrow(/不收敛|不支持|可靠/);
  expect(()=>run('δ(t)*δ(t)')).toThrow(/乘积|不支持/);
 });
 it('keeps discrete scaling distinct from Dirac scaling',()=>{
  const z=run('δ[2n]',{kind:'z',variable:'n',target:'z'});expect(z.expression).toBe('1');
  expect(run('u[n]',{kind:'z',variable:'n',target:'z'}).condition).toContain('> 1');
  expect(run('δ[0]',{kind:'z',variable:'n',target:'z'}).condition).toContain('> 1');
  expect(()=>run('δ(0)')).toThrow(/不能定义/);
 });
 it('preserves the ROC when a Laplace impulse is added to an ordinary causal signal',()=>{
  const result=run('δ(t)+exp(-t)*u(t)',{kind:'laplace',target:'s',output:{lower:'-3',upper:'3',real:'-2'}});
  expect(result.condition).toContain('> -1');expect(result.samples).toBeUndefined();expect(result.note).toContain('不在收敛域');
 });
 it('inverts a modulated translated step and preserves signs in linear combinations',()=>{
  const forward=run('exp(3it)*u(t-2)'),back=run(forward.expression!,{variable:'w',target:'t',inverse:true});
  for(const t of [1,3]){const value=evaluator(back.distribution!.regularExpression)(t);expect(value.re).toBeCloseTo(t>2?Math.cos(3*t):0,8);expect(value.im).toBeCloseTo(t>2?Math.sin(3*t):0,8);}
  const reflected=run('-2*δ(t-2)+3*δ(t+2)');
  for(const x of [-1,.3]){const z=at(reflected.expression!,x);expect(z.re).toBeCloseTo(Math.cos(2*x),9);expect(z.im).toBeCloseTo(5*Math.sin(2*x),9);}
 });
 it('does not apply forward Laplace impulse rules to distributions in the s plane',()=>{
  expect(()=>run('δ(s-2)',{kind:'laplace',inverse:true,variable:'s',target:'t'})).toThrow(/变换域|不支持/);
 });
 it('uses support restrictions for finite Fourier windows and refuses ambiguous endpoints',()=>{
  expect(run('δ(t-2)',{interval:{lower:'-1',upper:'1'}}).expression).toBe('0');
  expect(run('δ(t-2)',{interval:{lower:'1',upper:'3'}}).expression).toBeDefined();
  expect(()=>run('δ(t-2)',{interval:{lower:'1',upper:'2'}})).toThrow(/端点约定/);
 });
});
