import {describe,it,expect,vi} from 'vitest';
import nerdamer from 'nerdamer';
import {calculateCalculus,type CalculusRequest} from './calculusEngine';
import {compileExpression} from './math';

const run=(operation:CalculusRequest['operation'],expression:string,parameters:Record<string,string>={},constants:Record<string,number>={})=>calculateCalculus({operation,expression,parameters,constants});
const number=(operation:CalculusRequest['operation'],expression:string,parameters:Record<string,string>={})=>run(operation,expression,parameters).value!;
describe('real calculator calculus',()=>{
 it('uses the selected variable, public inverse names and parameter values',()=>{
  const result=run('求导','f(t)=a*sin(t)+t^3',{variable:'t',order:'2'},{a:2});
  expect(compileExpression(result.expression!,{t:.4,a:2})(0)).toBeCloseTo(-2*Math.sin(.4)+2.4,7);
  expect(compileExpression(run('求导','asin(x)',{variable:'x'},{a:3}).expression!,{a:3})(.2)).toBeCloseTo(3*Math.cos(.2));
  expect(compileExpression(run('求导','log(x)',{variable:'x'}).expression!)(2)).toBeCloseTo(1/(2*Math.log(10)));
 });
 it('returns real antiderivatives and actual partial derivatives',()=>{
  const integral=run('不定积分','1/x',{variable:'x'});expect(compileExpression(integral.expression!)(-2)).toBeCloseTo(Math.log(2));
  const partial=run('偏导','x^2*y+sin(z)',{variable:'y',order:'1'});expect(compileExpression(partial.expression!)(3,2,.5)).toBeCloseTo(9);
  expect(compileExpression(run('不定积分','sin(a*x)',{variable:'x'},{a:0}).expression!)(.7)).toBeCloseTo(0);
 });
 it.each([
  ['sqrt(4-x^2)',[-1.7,-.7,.4,1.8]],
  ['sqrt(1-x^2)',[-.8,-.3,.4,.9]],
  ['1/sqrt(1-x^2)',[-.8,-.3,.4,.9]],
  ['x*sqrt(4-x^2)',[-1.7,-.7,.4,1.8]],
  ['x*exp(x)',[-2,-.4,.7,2]],
  ['ln(x)',[.15,.8,1.8,5]],
  ['1/(x^2+1)',[-2,-.2,.6,2]],
  ['1/(x^2-1)',[-2,-.6,.3,2]],
  ['sin(x)^2',[-2,-.6,.3,2]],
 ] satisfies [string,number[]][])('validates an exact primitive of %s on its real domain',(source,points)=>{
  const result=run('不定积分',source,{variable:'x'});
  const value=compileExpression(result.expression!), integrand=compileExpression(source);
  for(const x of points)expect((value(x+1e-5)-value(x-1e-5))/2e-5).toBeCloseTo(integrand(x),6);
  expect(result.display).toBe(result.expression+' + C');
  expect(result.verification).toBe('symbolic');
 });
 it('checks a translated narrow radical domain away from the default sample points',()=>{
  const result=run('不定积分','sqrt(1/400-(t-100)^2)',{variable:'t'});
  const value=(t:number)=>compileExpression(result.expression!,{t})(0);
  expect((value(100.01+1e-6)-value(100.01-1e-6))/2e-6).toBeCloseTo(Math.sqrt(.0024),8);
  expect(result.verification).toBe('symbolic');
 });
 it('retains other declared coordinates symbolically when integrating in one variable',()=>{
  const result=run('不定积分','f(x,y)=y*sin(x)',{variable:'x'});
  expect(result.verification).toBe('symbolic');
  expect(compileExpression(result.expression!)(0,3)).toBeCloseTo(-3);
  expect(result.graph?.dimension).toBe(3);
 });
 it('preserves both tails of a convex quadratic radical and the singular domain of partial fractions',()=>{
  const source='sqrt(x^2-4)',result=run('不定积分',source),primitive=compileExpression(result.expression!);
  for(const x of [-4,-2.1,2.1,4])expect((primitive(x+1e-5)-primitive(x-1e-5))/2e-5).toBeCloseTo(Math.sqrt(x*x-4),6);
  expect(result.verification).toBe('symbolic');
  expect(result.graph?.objects.find(object=>object.id==='result')?.restrictions).toEqual([{expression:source}]);
  const rational=run('不定积分','1/(x^2+5*x+6)'),F=compileExpression(rational.expression!);
  for(const x of [-4,-2.5,0])expect((F(x+1e-5)-F(x-1e-5))/2e-5).toBeCloseTo(1/(x*x+5*x+6),6);
 });
 it('solves integrals by substitution and parts beyond the radical rule',()=>{
  for(const source of ['x*cos(x^2)','ln(1+x^2)','exp(2*x)*sin(x)']){
   const result=run('不定积分',source),f=compileExpression(source),F=compileExpression(result.expression!);
   for(const x of [-1.4,-.3,.7,1.3])expect((F(x+1e-5)-F(x-1e-5))/2e-5).toBeCloseTo(f(x),6);
  }
 });
 it('reports a complex branch or unsupported elementary primitive without claiming no integral exists',()=>{
  expect(()=>run('不定积分','1/(x+i)')).toThrow(/复数.*分支/);
  expect(()=>run('不定积分','exp(-x^2)')).toThrow(/当前算法/);
 });
 it('distinguishes a disproved CAS result from a candidate with no verifiable real interval',()=>{
  const integrate=vi.spyOn(nerdamer,'integrate').mockReturnValue(nerdamer('0'));
  try{
   expect(()=>run('不定积分','cos(x)')).toThrow(/发现候选原函数.*不一致/);
   expect(()=>run('不定积分','1/sqrt(-1-x^2)')).toThrow(/暂无法.*确认/);
  }finally{integrate.mockRestore();}
 });
 it('integrates finite intervals, reversed limits and integrable endpoint singularities',()=>{
  expect(number('定积分','x^2',{lower:'0',upper:'1',variable:'x'})).toBeCloseTo(1/3,8);
  expect(number('定积分','sin(t)',{lower:'pi',upper:'0',variable:'t'})).toBeCloseTo(-2,8);
  expect(number('定积分','1/sqrt(x)',{lower:'0',upper:'1',variable:'x'})).toBeCloseTo(2,7);
  expect(number('定积分','ln(x)',{lower:'0',upper:'1',variable:'x'})).toBeCloseTo(-1,7);
  expect(number('定积分','cos(80*pi*x)',{lower:'0',upper:'1',variable:'x'})).toBeCloseTo(0,7);
 });
 it('composes a verified antiderivative with both variable limits',()=>{
  const result=run('定积分','t',{variable:'t',lower:'0',upper:'x^2'});
  expect(compileExpression(result.expression!)(-2)).toBeCloseTo(8,9);
  expect(result.graph?.objects.some(o=>o.id==='result')).toBe(true);
  const reversed=run('定积分','x^2',{variable:'x',lower:'2*x',upper:'x'});
  expect(compileExpression(reversed.expression!)(3)).toBeCloseTo(-63,9);
  const parameter=run('定积分','a*t',{variable:'t',lower:'0',upper:'b*x'},{a:2,b:3});
  expect(compileExpression(parameter.expression!)(2)).toBeCloseTo(36,9);
  const radical=run('定积分','sqrt(4-t^2)',{variable:'t',lower:'0',upper:'x'});
  expect(compileExpression(radical.expression!)(1)).toBeCloseTo(Math.sqrt(3)/2+Math.PI/3,9);
 });
 it('does not graph a symbolic integral through a pole or accept disjoint limits',()=>{
  const local=run('定积分','1/t',{variable:'t',lower:'1',upper:'x'});
  expect(compileExpression(local.expression!)(2)).toBeCloseTo(Math.log(2));
  expect(local.graph).toBeUndefined();
  const near=run('定积分','1/(t-50)',{variable:'t',lower:'51',upper:'x'});
  expect(compileExpression(near.expression!)(53)).toBeCloseTo(Math.log(3));
  expect(()=>run('定积分','1/t',{variable:'t',lower:'-1',upper:'x^2+1'})).toThrow(/积分|奇点/);
 });
 it('resolves a narrow Gaussian and cross-checks initially missed features',()=>{
  expect(number('定积分','exp(-1000000*(x-0.3)^2)',{lower:'0',upper:'1',variable:'x'})).toBeCloseTo(Math.sqrt(Math.PI)/1000,9);
 });
 it('keeps parameters distinct from renamed plot and region coordinates',()=>{
  const result=run('定积分','x*t',{variable:'t',lower:'0',upper:'1'},{x:2});
  expect(result.value).toBeCloseTo(1,8);
  const graph=result.graph!.objects[0];expect(compileExpression(graph.expression,graph.parameters)(.5)).toBeCloseTo(1,8);
  const domain={variables:'u,v',domainMode:'domain',domain:'0<=u<=1,0<=v<=1,u+v<=x'};
  expect(run('二重积分','1',domain,{x:.5}).value).toBeCloseTo(.125,6);
  expect(run('第一类曲面积分','1',{surface:'(u,v,0)',domain:domain.domain,normal:'向上'},{x:.5}).value).toBeCloseTo(.125,6);
 });
 it('handles improper integrals without mistaking a principal value for convergence',()=>{
  expect(number('定积分','exp(-x^2)',{lower:'-∞',upper:'+∞',variable:'x'})).toBeCloseTo(Math.sqrt(Math.PI),6);
  expect(number('定积分','1/(1+x^2)',{lower:'-Infinity',upper:'Infinity',variable:'x'})).toBeCloseTo(Math.PI,6);
  expect(()=>number('定积分','1/x',{lower:'-1',upper:'1',variable:'x'})).toThrow();
  expect(()=>number('定积分','1/x',{lower:'1',upper:'Infinity',variable:'x'})).toThrow();
  expect(()=>number('定积分','1/(x-.123)',{lower:'-1',upper:'1',variable:'x'})).toThrow();
 });
 it('checks two sides independently and rejects oscillatory or unequal limits',()=>{
  expect(number('极限','sin(x)/x',{variable:'x',point:'0',direction:'双侧'})).toBeCloseTo(1,5);
  expect(number('极限','abs(x)/x',{variable:'x',point:'0',direction:'左侧'})).toBeCloseTo(-1,5);
  expect(number('极限','abs(x)/x',{variable:'x',point:'0',direction:'右侧'})).toBeCloseTo(1,5);
  expect(()=>run('极限','abs(x)/x',{variable:'x',point:'0',direction:'双侧'})).toThrow(/左右|不存在/);
  expect(()=>run('极限','sin(1/x)',{variable:'x',point:'0',direction:'双侧'})).toThrow();
  expect(number('极限','1/x',{variable:'x',point:'Infinity',direction:'双侧'})).toBeCloseTo(0,5);
  expect(number('极限','1/x',{variable:'x',point:'0',direction:'左侧'})).toBe(-Infinity);
  expect(number('极限','1/(x^2+1e-20)',{variable:'x',point:'0',direction:'双侧'})/1e20).toBeCloseTo(1,10);
  expect(number('极限','(1-cos(x))/x^2',{variable:'x',point:'0',direction:'双侧'})).toBeCloseTo(.5,5);
  let tinyLimit:ReturnType<typeof run>|undefined;
  try{tinyLimit=run('极限','1/(x^2+1e-40)',{variable:'x',point:'0',direction:'双侧'});}catch(error){expect((error as Error).message).toMatch(/精度|确认|冲突/);}
  if(tinyLimit)expect(tinyLimit.value!/1e40).toBeCloseTo(1,8);
 });
 it('finds repeated zeros and stationary inflections while excluding a cusp',()=>{
  expect(run('零点','(x-.123)^2',{start:'-1',end:'1',variable:'x'}).points![0].x).toBeCloseTo(.123,5);
  expect(run('驻点','x^3',{start:'-1',end:'1',variable:'x'}).points![0].x).toBeCloseTo(0,5);
  expect(run('驻点','abs(x)',{start:'-1',end:'1',variable:'x'}).points).toEqual([]);
  expect(run('驻点','1',{start:'-1',end:'1',variable:'x'}).display).toContain('可导点均为驻点');
 });
 it('supports iterated and expression-defined double integrals',()=>{
  const bounds={variables:'x,y',domainMode:'bounds',outerLower:'0',outerUpper:'1',innerLower:'0',innerUpper:'y'};
  expect(number('二重积分','x+y',bounds)).toBeCloseTo(.5,7);
  expect(number('二重积分','1',{variables:'x,y',domainMode:'domain',domain:'x^2+y^2<=1'})).toBeCloseTo(Math.PI,6);
  expect(number('二重积分','x^2+y^2',{variables:'x,y',domainMode:'domain',domain:'x^2+y^2<=1'})).toBeCloseTo(Math.PI/2,6);
 });
 it('integrates three-dimensional regions',()=>{
  expect(number('三重积分','1',{variables:'x,y,z',domain:'x^2+y^2+z^2<=1',domainMode:'domain'})).toBeCloseTo(4*Math.PI/3,6);
  const bounds={variables:'x,y,z',domainMode:'bounds',outerLower:'0',outerUpper:'1',middleLower:'0',middleUpper:'1',innerLower:'0',innerUpper:'1'};
  expect(number('三重积分','x+y+z',bounds)).toBeCloseTo(1.5,7);
 });
 it('uses a real parametrized path and respects orientation',()=>{
  const p={path:'(cos(t),sin(t),0)',interval:'0<=t<=2*pi',orientation:'参数 t 增大方向'};
  expect(number('第一类曲线积分','1',p)).toBeCloseTo(2*Math.PI,6);
  expect(number('第二类曲线积分','(-y,x,0)',p)).toBeCloseTo(2*Math.PI,6);
  expect(number('第二类曲线积分','(-y,x,0)',{...p,orientation:'反向'})).toBeCloseTo(-2*Math.PI,6);
 });
 it('uses the surface Jacobian and oriented normal for flux',()=>{
  const p={surface:'(u,v,0)',domain:'0<=u<=1,0<=v<=1',normal:'向上'};
  expect(number('第一类曲面积分','1',p)).toBeCloseTo(1,7);
  expect(number('第一类曲面积分','1',{...p,surface:'(u,0,v)'})).toBeCloseTo(1,7);
  expect(number('第二类曲面积分','(0,0,1)',p)).toBeCloseTo(1,7);
  expect(number('第二类曲面积分','(0,0,1)',{...p,normal:'向下'})).toBeCloseTo(-1,7);
  expect(number('第二类曲面积分','(0,0,z)',{...p,surface:'(u,v,u^2+v^2)'})).toBeCloseTo(2/3,7);
 });
 it('does not guess a domain, a missing parameter or malformed notation',()=>{
  expect(()=>run('二重积分','1',{variables:'x,y',domainMode:'domain',domain:'sin(x)>0'})).toThrow(/范围|区域|有限/);
  expect(()=>run('求导','foo(x)',{variable:'x'})).toThrow();
  expect(()=>run('定积分','a*x',{variable:'x',lower:'0',upper:'1'})).toThrow(/参数/);
  expect(()=>run('求导','x=3',{variable:'x'})).toThrow();
  expect(()=>run('偏导','x^2',{variable:'x',order:'-1'})).toThrow(/阶/);
 });
});
