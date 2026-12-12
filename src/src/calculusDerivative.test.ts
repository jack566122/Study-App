import {describe,it,expect} from 'vitest';
import {calculateCalculus} from './calculusEngine';
import {compileExpression} from './math';
import {checkDerivativeStep} from './calculusDerivative';
import {compilePlot} from './plotRuntime';

const derivative=(expression:string,order=1,variable='x',constants:Record<string,number>={})=>calculateCalculus({operation:'求导',expression,parameters:{variable,order:String(order)},constants});
function matches(source:string,order:number,expected:string,points:number[]){
 const result=derivative(source,order),actual=compileExpression(result.expression!),reference=compileExpression(expected);
 for(const x of points)expect(actual(x),`${source}, order ${order}, x=${x}`).toBeCloseTo(reference(x),9);
 expect(result.source).toBe(source);
 return result;
}

describe('calculus recursive real differentiation',()=>{
 it.each([[6,'-45*(1+12*x^2+8*x^4)/(1-x^2)^(11/2)'],[7,'-315*x*(5+20*x^2+8*x^4)/(1-x^2)^(13/2)']] as const)('collects higher radical derivatives into one quotient at order %i',(order,expected)=>{
  const result=matches('sqrt(1-x^2)',order,expected,[-.4,-.1,0,.2,.5]);
  expect((result.expression!.match(/1-x\^2/g)??[]).length).toBe(1);
 });
 it('combines distinct rational denominators without extending the domain',()=>{
  const result=matches('ln(x)+ln(1+x)',1,'(1+2*x)/(x*(1+x))',[.1,.3,1,2]);
  expect((result.expression!.match(/\//g)??[]).length).toBe(1);
  expect(Number.isNaN(compilePlot(result.graph!.objects.find(o=>o.id==='result')!,'2d').value(-2))).toBe(true);
 });
 it.each([[8,'-315*(5+120*x^2+240*x^4+64*x^6)/(1-x^2)^(15/2)'],[9,'-2835*x*(35+280*x^2+336*x^4+64*x^6)/(1-x^2)^(17/2)'],[10,'-14175*(7+280*x^2+1120*x^4+896*x^6+128*x^8)/(1-x^2)^(19/2)']] as const)('retains a compact single radical denominator at order %i',(order,expected)=>{
  const result=derivative('sqrt(1-x^2)',order),f=compileExpression(result.expression!),g=compileExpression(expected);
  for(const x of [0,.1,.3])expect(Math.abs(f(x)-g(x))).toBeLessThan(1e-12*(1+Math.abs(g(x))));
  expect((result.expression!.match(/1-x\^2/g)??[]).length).toBe(1);
 });
 it.each([[4,'-3*(1+4*x^2)/(1-x^2)^(7/2)'],[5,'-15*x*(3+4*x^2)/(1-x^2)^(9/2)']] as const)('collects the radical denominator at order %i',(order,expected)=>{
  const result=matches('sqrt(1-x^2)',order,expected,[-.6,-.2,0,.3,.7]);
  expect((result.expression!.match(/1-x\^2/g)??[]).length).toBe(1);
  expect(result.expression!.length).toBeLessThan(42);
 });
 it.each([
  [1,'-x/sqrt(1-x^2)'],[2,'-1/(1-x^2)^(3/2)'],[3,'-3*x/(1-x^2)^(5/2)'],
 ] as const)('differentiates a concave radical to order %i',(order,expected)=>{
  const result=matches('sqrt(1-x^2)',order,expected,[-.81,-.29,0,.17,.72]);
  expect(Number.isNaN(compileExpression(result.expression!)(1.1))).toBe(true);
 });
 it.each([[1,'-x/sqrt(4-x^2)'],[2,'-4/(4-x^2)^(3/2)']] as const)('keeps the radical scale at order %i',(order,expected)=>{
  matches('sqrt(4-x^2)',order,expected,[-1.7,-.4,.3,1.8]);
 });
 it('does not reject a narrow translated real domain missed by fixed probes',()=>{
  const result=derivative('sqrt(1/400-(t-100)^2)',2,'t'),fn=(t:number)=>compileExpression(result.expression!,{t})(0);
  for(const t of [99.98,100,100.01])expect(fn(t)).toBeCloseTo(-.0025/(.0025-(t-100)**2)**1.5,6);
 });
 it('combines exponential and trigonometric chain rules',()=>{
  matches('exp(sin(x^2))',2,'exp(sin(x^2))*(4*x^2*cos(x^2)^2+2*cos(x^2)-4*x^2*sin(x^2))',[-1.1,-.3,.2,.9]);
  matches('ln(1+x^2)',3,'4*x*(x^2-3)/(1+x^2)^3',[-1.4,-.3,.2,1.7]);
  matches('sin(x)*cos(x)',3,'-4*cos(2*x)',[-1.4,-.3,.2,1.7]);
 });
 it('applies the quotient rule repeatedly without changing poles',()=>{
  matches('(x^2+1)/(x^3-1)',2,'(2*x^6+12*x^4+14*x^3+6*x+2)/(x^3-1)^3',[-1.4,-.3,.2,1.7]);
 });
 it('handles a variable base and exponent on the positive real domain',()=>{
  matches('x^x',1,'x^x*(ln(x)+1)',[.13,.4,1,2.3]);
  matches('x^x',2,'x^x*((ln(x)+1)^2+1/x)',[.13,.4,1,2.3]);
 });
 it('differentiates nested radicals without unsafe power flattening',()=>{
  const result=derivative('sqrt(1+exp(sin(x^2)))',2),fn=compileExpression(result.expression!);
  for(const x of [-1.1,-.3,.2,.9]){
   const e=Math.exp(Math.sin(x*x)),a=2*x*Math.cos(x*x)*e,b=e*(4*x*x*Math.cos(x*x)**2+2*Math.cos(x*x)-4*x*x*Math.sin(x*x));
   expect(fn(x)).toBeCloseTo(b/(2*Math.sqrt(1+e))-a*a/(4*(1+e)**1.5),9);
  }
 });
 it('preserves symbolic parameters and selected differentiation variables',()=>{
  const result=derivative('a*sqrt(4-t^2)+t^3',2,'t',{a:2});
  expect(compileExpression(result.expression!,{a:2,t:.3})(0)).toBeCloseTo(-8/(4-.09)**1.5+1.8,9);
  const partial=calculateCalculus({operation:'偏导',expression:'sqrt(4-x^2)*y^3',parameters:{variable:'y',order:'2'},constants:{}});
  expect(compileExpression(partial.expression!)(.3,2)).toBeCloseTo(12*Math.sqrt(3.91),9);
  const restriction=partial.graph!.objects.find(o=>o.id==='result')!.restrictions![0];
  expect(Number.isFinite(compileExpression(restriction.expression)(3,.3))).toBe(true);
  expect(Number.isNaN(compileExpression(restriction.expression)(.3,3))).toBe(true);
 });
 it('allows high finite polynomial orders and terminates at zero',()=>{
  matches('x^12',12,'479001600',[-1,.2,2]);
  matches('x^12',13,'0',[-1,.2,2]);
 });
 it('distinguishes empty real domains from an inconclusive auxiliary check',()=>{
  expect(()=>derivative('sqrt(-1-x^2)',2)).toThrow(/实定义域|实数.*区间/);
  expect(checkDerivativeStep('x^2','x','x')).toBe('inconsistent');
  expect(checkDerivativeStep('x^2','sqrt(-1-x^2)','x')).toBe('inconsistent');
 });
 it('resolves a rapidly varying derivative without rejecting it due to a fixed step',()=>{
  const result=matches('sin(100000000*x)',1,'100000000*cos(100000000*x)',[-.3,.2]);
  expect(result.verification).toBe('symbolic');
 });
 it('retains real branches and derivative-domain holes through simplification',()=>{
  matches('sqrt(x^2)',1,'x/abs(x)',[-2,-.3,.2,1.7]);
  const result=matches('sqrt(x^2)',2,'0',[-2,-.3,.2,1.7]);
  expect(result.graph!.objects.find(o=>o.id==='result')!.restrictions!.some(r=>!Number.isFinite(compileExpression(r.expression)(0)))).toBe(true);
  matches('cbrt(x)',2,'-2/(9*x^(5/3))',[-2,-.3,.2,1.7]);
 });
 it.each([
  ['arcsin(x)','1/sqrt(1-x^2)',.3],['arccos(x)','-1/sqrt(1-x^2)',.3],['arctan(x)','1/(1+x^2)',.3],
  ['arcsec(x)','1/(abs(x)*sqrt(x^2-1))',-2],['arccsc(x)','-1/(abs(x)*sqrt(x^2-1))',-2],['arccot(x)','-1/(1+x^2)',-.7],
  ['arcsinh(x)','1/sqrt(1+x^2)',-.7],['arccosh(x)','1/sqrt(x^2-1)',2],['arctanh(x)','1/(1-x^2)',.3],
  ['sinh(x)','cosh(x)',.3],['cosh(x)','sinh(x)',.3],['tanh(x)','1/cosh(x)^2',.3],
  ['sech(x)','-sech(x)*tanh(x)',.3],['csch(x)','-csch(x)*coth(x)',.3],['coth(x)','-1/sinh(x)^2',.3],
  ['log(x,2)','1/(x*ln(2))',2],['log(x,x)','0',2],['atan2(x,x^2)','-1/(1+x^2)',.3],
 ] as [string,string,number][])('uses the real elementary rule for %s',(source,expected,x)=>{matches(source,1,expected,[x]);});
 it('reports uncertainty without rejecting a rule-derived expression when no stable stencil fits',()=>{
  const result=derivative('sqrt(1e-30-(x-100000)^2)',2);
  expect(compileExpression(result.expression!)(100000)).toBeCloseTo(-1e15,-1);
  expect(result.derivativeCheck).toBe('inconclusive');
 });
 it.each(['sin(x-1000000000)','sin(x-1000000000000)','cos(x+1000000000000)'])('does not mistake internal argument rounding for a bad derivative of %s',source=>{
  const expected=source.startsWith('sin')?source.replace('sin','cos'):'-'+source.replace('cos','sin');
  matches(source,1,expected,[-.3,.2]);
 });
 it.each([['sqrt(x^4)',1,'2*x'],['sqrt(x^4)',2,'2'],['cbrt(x)^3',1,'1'],['root(x^3,3)',1,'1'],['sqrt(x^2)^2',2,'2']] as const)('does not introduce a hole at zero in %s, order %i',(source,order,expected)=>{
  const result=matches(source,order,expected,[-2,-.3,0,.2,1.7]);
  expect(compilePlot(result.graph!.objects.find(o=>o.id==='result')!,'2d').value(0)).toBeCloseTo(compileExpression(expected)(0),9);
 });
 it.each([['atan2(x,-1)',0],['atan2(sin(x),cos(x))',Math.PI]] as const)('excludes the branch cut of %s from the derivative graph',(source,cut)=>{
  const result=derivative(source),plot=compilePlot(result.graph!.objects.find(o=>o.id==='result')!,'2d');
  expect(Number.isNaN(plot.value(cut))).toBe(true);
  expect(Number.isFinite(plot.value(cut+.2))).toBe(true);
 });
});
