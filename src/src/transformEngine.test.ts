import {describe, expect, it} from 'vitest';
import {calculateTransform} from './transformEngine';
import type {TransformRequest} from './transformModel';
import {compileExpression} from './math';

function run(kind: TransformRequest['kind'], source: string, patch: Partial<TransformRequest> = {}) {
 return calculateTransform({kind, source, variable: 'x', target: 'y', inverse: false, ...patch});
}

describe('mathematical transforms', () => {
 it('returns exact interval transforms of Gaussian and exponential envelopes', () => {
  const interval={lower:'0',upper:'2',point:'0'};
  const gaussian=run('fourier','e^(-x^2)',{interval,graph:false});
  expect(gaussian.method).toBe('exact');
  expect(gaussian.expression).toContain('erf(');
  expect(gaussian.value?.re).toBeCloseTo(.8820813907624,9);
  const exponential=run('fourier','exp(-x)',{interval:{...interval,upper:'T'},parameters:{T:'2'},graph:false});
  expect(exponential.method).toBe('exact');
  expect(exponential.expression).toContain('y');
  expect(exponential.value?.re).toBeCloseTo(1-Math.exp(-2),9);
 });

 it('produces numerical spectrum data for an unsupported integrable envelope', () => {
  const result=run('fourier','1/(1+x^4)',{interval:{lower:'-2',upper:'2'},output:{lower:'-4',upper:'4'},graph:false});
  expect(result.method).toBe('numeric');
  expect(result.outputRange).toEqual([-4,4]);
  expect(result.samples?.at(0)?.x).toBe(-4);
  expect(result.samples?.at(-1)?.x).toBe(4);
  expect(result.samples?.length).toBeGreaterThan(20);
  expect(result.samples?.find(p=>p.x===0)?.re).toBeCloseTo(2.1402553783,8);
  expect(result.value).toBeUndefined();
  const invalidPoint=run('fourier','1/(1+x^4)',{interval:{lower:'-2',upper:'2',point:'bad'},graph:false});
  expect(invalidPoint.samples?.length).toBeGreaterThan(20);
  expect(invalidPoint.note).toMatch(/指定点无效/);
 });

 it('distinguishes a growing Fourier tail from a gated decaying exponential', () => {
  expect(()=>run('fourier','exp(-x)',{graph:false})).toThrow(/不收敛/);
  const gated=run('fourier','exp(-x)*u(x)');
  expect(gated.method).toBe('exact');
  expect(gated.samples?.find(p=>p.x===1)?.re).toBeCloseTo(.5,9);
  expect(gated.samples?.find(p=>p.x===1)?.im).toBeCloseTo(-.5,9);
 });
 it('transforms shifted steps and ramps with the unilateral Laplace convention', () => {
  const step=run('laplace','u(x-2)').expression!;
  const samples=run('laplace',step,{variable:'y',target:'x',inverse:true}).samples!;
  expect(samples.find(p=>p.x>0&&p.x<2)?.re).toBe(0);
  expect(samples.find(p=>p.x>2)?.re).toBeCloseTo(1,9);
  expect(samples.filter(p=>p.breakBefore)).toHaveLength(1);
  expect(run('laplace','ramp(x)').expression).toBe('y^(-2)');
 });

 it('transforms a narrow shifted rectangular pulse, including its removable DC limit', () => {
  const pulse='rect(1000*(x-0.12345))';
  const exact=run('fourier',pulse);
  expect(exact.samples?.find(p=>p.x===0)?.re).toBeCloseTo(.001,10);
  expect(exact.samples?.find(p=>p.x===0)?.im).toBeCloseTo(0,10);
  expect(exact.inputSamples?.filter(p=>p.breakBefore)).toHaveLength(2);
  const numeric=run('fourier',pulse,{interval:{lower:'-3',upper:'3',point:'0'}});
  expect(numeric.value?.re).toBeCloseTo(.001,10);
  expect(run('fourier','u(x)').meaning).toBe('principal-value');
  const reconstructed=run('fourier',run('fourier','rect(x)').expression!,{variable:'y',target:'x',inverse:true});
  expect(reconstructed.samples?.find(p=>Math.abs(p.x)<.4)?.re).toBeCloseTo(1,10);
  const edge=run('fourier','sinc(x)',{output:{lower:'-2',upper:'2',point:'1'}});
  expect(edge.expression).toContain('rect(');
  expect(edge.note).toMatch(/主值/);
  expect(edge.value).toBeUndefined();
 });

 it('counts the initial sample of a shifted unit step in the Z transform', () => {
  const result=run('z','u(x-2)');
  expect(result.condition).toBe('|y| > 1');
  const Z=compileExpression(result.expression!,{y:2});
  expect(Z(0)).toBeCloseTo(.5,12);
 });
 it('computes a two-sided Fourier pair with angular-frequency normalization', () => {
  const forward = run('fourier', 'exp(-x^2)');
  expect(forward.samples?.find(point => point.x === 0)?.re).toBeCloseTo(Math.sqrt(Math.PI), 9);
  const inverse = run('fourier', forward.expression!, {variable: 'y', target: 't', inverse: true});
  expect(inverse.samples?.find(point => point.x === 0)?.re).toBeCloseTo(1, 9);
  expect(run('fourier', 'exp(-2abs(x))').samples?.find(point => point.x === 0)?.re).toBeCloseTo(1, 9);
 });

 it('uses differentiation for a Gaussian multiplied by time', () => {
  const result = run('fourier', 'x*exp(-x^2)');
  const atOne = result.samples?.find(point => point.x === 1);
  expect(atOne?.re).toBeCloseTo(0, 9);
  expect(atOne?.im).toBeCloseTo(-Math.sqrt(Math.PI)*Math.exp(-1/4)/2, 9);
  expect(run('fourier', 'exp(-2abs(x)+x)').samples?.find(p=>p.x===0)?.re).toBeCloseTo(4/3,8);
  const modulated=run('fourier','exp(-(x-2)^2)*exp(3*i*x)');
  expect(modulated.samples?.find(p=>p.x===3)?.re).toBeCloseTo(Math.sqrt(Math.PI),9);
  expect(modulated.samples?.find(p=>p.x===3)?.im).toBeCloseTo(0,9);
  const rational=run('fourier','1/(1+(x-2)^2)');
  expect(rational.samples?.find(p=>p.x===1)?.im).toBeCloseTo(-Math.PI*Math.exp(-1)*Math.sin(2),9);
 });

 it('uses the correct complex Fourier sign and retains the finite integration interval', () => {
  const forward = run('fourier', 'x', {interval: {lower: '-1', upper: '1', point: 'pi'}});
  expect(forward.method).toBe('exact');
  expect(forward.value?.re).toBeCloseTo(0, 8);
  expect(forward.value?.im).toBeCloseTo(-2 / Math.PI, 8);
  const inverse = run('fourier', 'i*x', {inverse: true, interval: {lower: '-1', upper: '1', point: 'pi'}});
  expect(inverse.value?.re).toBeCloseTo(-1 / Math.PI ** 2, 8);
  expect(run('fourier', 'sin(x)').distribution?.impulses).toHaveLength(2);
 });

 it('selects exact or numerical integration from the same interval input', () => {
  const full = {lower:'−∞',upper:'+∞',point:'0'};
  expect(run('fourier','exp(-x^2)',{interval:full,graph:false}).method).toBe('exact');
  const dampedCosine=run('fourier','exp(-abs(x))*cos(x)',{interval:full,graph:false});
  expect(dampedCosine.value?.re,dampedCosine.expression).toBeCloseTo(1,8);
  expect(run('fourier','1',{interval:full,graph:false}).meaning).toBe('generalized');
  expect(run('fourier','u(x)',{interval:full,graph:false}).meaning).toBe('principal-value');
  expect(() => run('fourier','exp(-x^2)',{interval:{...full,lower:'∞'}})).toThrow(/上限/);
 });

 it('integrates one-sided infinite intervals and samples the finite graph preview', () => {
  const right = run('fourier','exp(-x)',{interval:{lower:'0',upper:'∞',point:'1'},graph:true});
  expect(right.interval).toEqual([0,Infinity]);
  expect(right.value?.re).toBeCloseTo(.5,8);
  expect(right.value?.im).toBeCloseTo(-.5,8);
  expect(right.inputSamples?.at(0)?.x).toBe(0);
  expect(right.inputSamples?.every(p=>Number.isFinite(p.x))).toBe(true);
  const left = run('convolution','exp(x)',{second:'1',interval:{lower:'-infinity',upper:'0',point:'0'},graph:false});
  expect(left.interval).toEqual([-Infinity,0]);
  expect(left.value?.re).toBeCloseTo(1,8);
 });

 it('recovers both numerator terms of a shifted quadratic Laplace inverse', () => {
  const inverse = run('laplace', '(x+2)/(x^2+2*x+5)', {inverse: true});
  expect(inverse.samples?.find(point => point.x === 0)?.re).toBeCloseTo(1, 9);
  expect(inverse.samples?.find(point => point.x === 1)?.re).toBeCloseTo(Math.exp(-1)*(Math.cos(2)+Math.sin(2)/2), 9);
  const repeated = run('laplace', '(x+2)/(x+1)^2', {inverse: true});
  expect(repeated.samples?.find(point => point.x === 1)?.re).toBeCloseTo(2/Math.E, 9);
  const polynomial = run('laplace', 'x^2*exp(-3*x)');
  expect(run('laplace',polynomial.expression!,{variable:'y',target:'x',inverse:true}).samples?.find(p=>p.x===1)?.re)
   .toBeCloseTo(Math.exp(-3),9);
  const shifted = run('laplace', 'cos(2*x+pi/2)');
  expect(run('laplace', shifted.expression!, {variable:'y',target:'x',inverse:true}).samples?.find(p=>p.x===1)?.re)
   .toBeCloseTo(-Math.sin(2),9);
  expect(() => run('laplace', '1/x')).toThrow();
  expect(() => run('laplace', 'x/(x+1)', {inverse: true})).toThrow();
 });

 it('uses the appropriate Laplace support and samples only within the convergence strip', () => {
  const real={lower:'-2',upper:'2',real:'1'};
  const decaying=run('laplace','exp(-a*x)*u(x)',{parameters:{a:'2'},output:real,graph:true});
  expect(decaying.condition).toBe('Re(y) > -2');
  expect(decaying.samples?.find(p=>p.x===0)?.re).toBeCloseTo(1/3,9);
  const sine=run('laplace','sin(x)*u(x)',{output:real,graph:true});
  const cosine=run('laplace','cos(x)*u(x-2)',{output:real,graph:true});
  expect(sine.samples?.find(p=>p.x===0)?.re).toBeCloseTo(.5,9);
  expect(cosine.samples?.find(p=>p.x===0)?.re).toBeCloseTo(Math.exp(-2)*(Math.cos(2)-Math.sin(2))/2,9);
  const options={sidedness:'two-sided' as const,output:{...real,real:'0'},graph:true};
  const twoSided=run('laplace','exp(-x)*u(x)+exp(x)*u(-x)',options);
  expect(twoSided.condition).toBe('Re(y) > -1，Re(y) < 1');
  expect(twoSided.samples?.find(p=>p.x===0)?.re).toBeCloseTo(2,9);
  const outside=run('laplace','exp(-x)*u(x)+exp(x)*u(-x)',{...options,output:{...real,real:'2'}});
  expect(outside.samples).toBeUndefined();
  expect(outside.note).toMatch(/收敛域/);
 });

 it('samples a numerical Laplace slice and honors the bilateral inverse ROC', () => {
  const result=run('laplace','sqrt(x)',{output:{lower:'-2',upper:'2',real:'1'},graph:false});
  expect(result.method).toBe('numeric');
  expect(result.sliceReal).toBe(1);
  expect(result.samples?.find(p=>p.x===0)?.re).toBeCloseTo(Math.sqrt(Math.PI)/2,8);
  const inverse={sidedness:'two-sided' as const,inverse:true,graph:true};
  const right=run('laplace','1/(x+1)',{...inverse,roc:'0'});
  const left=run('laplace','1/(x+1)',{...inverse,roc:'-2'});
  const rightPoint=right.samples!.find(p=>Math.abs(p.x-1)<1e-5)!;
  const leftPoint=left.samples!.find(p=>Math.abs(p.x+1)<1e-5)!;
  expect(rightPoint.re).toBeCloseTo(Math.exp(-rightPoint.x),9);
  expect(right.samples?.find(p=>Math.abs(p.x+1)<1e-5)?.re).toBeCloseTo(0,9);
  expect(left.samples?.find(p=>Math.abs(p.x-1)<1e-5)?.re).toBeCloseTo(0,9);
  expect(leftPoint.re).toBeCloseTo(-Math.exp(-leftPoint.x),9);
  expect(()=>run('laplace','1/(x+1)',{...inverse,roc:'-1'})).toThrow(/极点线/);
  expect(()=>run('laplace','exp(-x)',{sidedness:'two-sided'})).toThrow(/收敛域为空/);
 });

 it('transforms geometric, polynomial weighted and finite sequences', () => {
  expect(run('z', '2^x').condition).toBe('|y| > 2');
  expect(run('z', 'x*2^x').expression).toContain('y');
  expect(run('z', '[1,2,3]').expression).toContain('y');
  expect(run('z', '(-2)^x').condition).toBe('|y| > 2');
  expect(run('z', '0.2^x').condition).toBe('|y| > 1/5');
  expect(run('z', 'x*2^x+1').condition).toBe('|y| > 2');
  const sinusoid = run('z', 'cos(pi*x/2)');
  expect(run('z', sinusoid.expression!, {variable:'y',target:'x',inverse:true}).terms?.slice(0,5)).toEqual(['1','0','-1','0','1']);
 });

 it('inverts rational unilateral Z transforms including delays without dropping n=0', () => {
  expect(run('z', 'x/(x-2)', {inverse: true}).terms?.slice(0,5)).toEqual(['1','2','4','8','16']);
  expect(run('z', '1/x^2', {inverse: true}).terms?.slice(0,5)).toEqual(['0','0','1','0','0']);
  expect(run('z', 'x^2/(x-1)^2', {inverse: true}).terms?.slice(0,5)).toEqual(['1','2','3','4','5']);
  expect(() => run('z', 'x', {inverse: true})).toThrow();
 });

 it('computes shifted impulses and signed geometric Z transforms with their ROC', () => {
  const twice={sidedness:'two-sided' as const};
  expect(run('z','δ[x-2]', twice).expression).toBe('y^(-2)');
  expect(run('z','δ[x+2]', twice).expression).toBe('y^2');
  const right=run('z','a^x*u[x]',{...twice,parameters:{a:'1/2'}});
  const left=run('z','2^x*u[-x-1]',twice);
  const joint=run('z','(1/2)^x*u[x]+2^x*u[-x-1]',twice);
  expect(right.condition).toBe('|y| > 1/2');
  expect(left.condition).toBe('|y| < 2');
  expect(compileExpression(left.expression!,{y:1})(0)).toBeCloseTo(1,10);
  expect(joint.condition).toBe('|y| > 1/2，|y| < 2');
  expect(compileExpression(joint.expression!,{y:1})(0)).toBeCloseTo(3,10);
  expect(()=>run('z','2^x*u[x]+(1/2)^x*u[-x-1]',twice)).toThrow(/没有交集/);
  expect(run('z','2^x*u[x]-2^x*u[x-1]',twice).expression).toBe('1');
 });

 it('uses the ROC to distinguish left- and right-sided inverse Z sequences', () => {
  const inverse={sidedness:'two-sided' as const,inverse:true,graph:true};
  const right=run('z','x/(x-2)',{...inverse,roc:'3'});
  const left=run('z','x/(x-2)',{...inverse,roc:'1'});
  expect(right.samples?.find(p=>p.x===1)?.re).toBe(2);
  expect(right.samples?.find(p=>p.x===-1)?.re).toBe(0);
  expect(left.samples?.find(p=>p.x===1)?.re).toBeCloseTo(0,12);
  expect(left.samples?.find(p=>p.x===-1)?.re).toBe(-.5);
  expect(()=>run('z','x/(x-2)',{...inverse,roc:'2'})).toThrow(/极点圆/);
  expect(()=>run('z','x/(x-2)',inverse)).toThrow(/参考半径/);
  const repeated=run('z','x/(x-2)^3',{...inverse,roc:'1'});
  expect(repeated.samples?.find(p=>p.x===-2)?.re).toBeCloseTo(-3/16,10);
 });

 it('falls back to bounded discrete summation on a certified Z circle', () => {
  const result=run('z','sin(x^2)',{roc:'2',graph:false});
  expect(result.method).toBe('numeric');
  expect(result.circleRadius).toBe(2);
  const expected=Array.from({length:60},(_,n)=>Math.sin(n*n)/2**n).reduce((total,term)=>total+term,0);
  expect(Math.abs(result.samples!.find(p=>p.x===0)!.re-expected)).toBeLessThan(result.sampling!.maxError);
  expect(()=>run('z','sin(x^2)',{roc:'1'})).toThrow(/误差界/);
  const exact=run('z','(1/2)^x',{roc:'2',graph:true});
  expect(exact.samples?.find(p=>p.x===0)?.re).toBeCloseTo(4/3,9);
  expect(run('z','(1/2)^x',{roc:'1/4',graph:true}).note).toMatch(/不在收敛域/);
 });

 it('computes exact finite discrete convolution', () => {
  const result = run('convolution','[1,2,3]',{second:'[2,-1]',discrete:true});
  expect(result.terms).toEqual(['2','3','4','-3']);
  expect(run('convolution','[-2]',{second:'[-3]',discrete:true}).terms).toEqual(['6']);
  expect(() => run('convolution','[1,2]',{second:'2^x',discrete:true})).toThrow(/序列/);
 });

 it('computes convolution using the reversed second argument', () => {
  expect(run('convolution', 'exp(-x^2)', {second: 'exp(-x^2)'}).samples?.find(point => point.x === 0)?.re)
   .toBeCloseTo(Math.sqrt(Math.PI/2), 8);
  const result = run('convolution', 'x', {second: 'x^2', interval: {lower: '0', upper: '1', point: '2'}});
  expect(result.value?.re).toBeCloseTo(11/12, 9);
  expect(() => run('convolution', '1/x', {second: '1', interval: {lower: '-1', upper: '1', point: '0'}})).toThrow();
 });
});
