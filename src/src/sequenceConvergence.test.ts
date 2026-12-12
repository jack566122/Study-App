import {describe,expect,it} from 'vitest';
import {calculateSequence} from './sequence';
import {analyzeSequence} from './sequenceAnalysis';

const inspect=(formula:string,sumStart?:0|1)=>calculateSequence({action:'inspect',source:{kind:'formula',formula,parameters:{}},sumStart});
const approximate=(text:string)=>Number(text.replace(/^≈\s*/,''));
describe('convergent sequence numerical analysis',()=>{
 it('reports the cubic reciprocal partial-sum limit and supremum with numerical evidence',()=>{
  for(const result of [inspect('1/n^3',1),inspect('sum(1,n,1/n^3)')]){
   const properties=result.properties!;
   expect(properties.convergence).toBe('收敛');expect(properties.limit).toMatch(/^≈/);
   expect(approximate(properties.limit)).toBeCloseTo(1.202056903159594,11);
   expect(properties.supremum).toBe(properties.limit);expect(result.limitValue).toBeCloseTo(1.202056903159594,13);
   expect(properties.limitError).toBeGreaterThan(0);expect(properties.limitError).toBeLessThan(1e-11);
   expect(Math.abs(approximate(properties.limit)-1.202056903159594)).toBeLessThanOrEqual(properties.limitError!);
  }
  expect(inspect('sum(1,n,1/n^3)').properties?.infimum).toBe('0');
  expect(inspect('1/n^3',1).properties?.infimum).toBe('1');
 });
 it.each([
  ['1/(n+1)^4',Math.PI**4/90],['1/(n+2)^3',1.202056903159594-1],
  ['1/(n+.5)^3',7*1.202056903159594],['1/(n+1)^1.5',2.612375348685488],
  ['1/(n+1)^1.01',100.57794333849687],['1e-12/(n+1)^3',1.202056903159594e-12],
 ] as const)('computes a scaled or shifted p-series without sampling the original sequence: %s',(general,expected)=>{
  const p=analyzeSequence({general,candidates:[],at:()=>{throw Error('Do not scan the infinite original sequence');}});
  expect(p.infiniteSum).toMatch(/^≈/);expect(Math.abs(p.infiniteSumValue!/expected-1)).toBeLessThan(2e-13);
  expect(Math.abs(p.infiniteSumValue!-expected)).toBeLessThanOrEqual(p.infiniteSumError!);
 });
 it('keeps exact formulas and divergent series distinct from numerical estimates',()=>{
  expect(inspect('1/(n+1)^2',0).properties?.limit).toBe('π²/6');
  expect(inspect('1/n',1).properties).toMatchObject({convergence:'发散',limit:'+∞',supremum:'+∞'});
  expect(inspect('1/(n+1)^.9',0).properties?.convergence).toBe('发散');
  expect(inspect('sin(n)',0).properties?.convergence).toBe('发散');
  expect(inspect('sin(n^2)').properties?.limit).toBe('暂无法证明');
 });
 it('computes alternating limits and the actual extrema of their partial sums',()=>{
  const result=inspect('(-1)^n/(n+1)^3',0),p=result.properties!;
  expect(approximate(p.limit)).toBeCloseTo(.9015426773696957,11);
  expect(p).toMatchObject({convergence:'收敛',monotonicity:'非单调',supremum:'1',infimum:'0.875'});
  const conditional=inspect('(-1)^n/(n+1)^.5',0).properties!;
  expect(approximate(conditional.limit)).toBeCloseTo(.6048986434216304,11);
  const negative=inspect('-1/(n+1)^3',0).properties!;
  expect(negative.infimum).toBe(negative.limit);expect(negative.supremum).toBe('-1');
  expect(approximate(inspect('(-1)^n/(n+2)^.5',0).properties!.limit)).toBeCloseTo(1-.6048986434216304,11);
 });
 it('updates both convergence and estimates when parameters cross the convergence boundary',()=>{
  const run=(a:number,p:number)=>calculateSequence({action:'inspect',source:{kind:'formula',formula:'a/(n+1)^p',parameters:{a,p}},sumStart:0});
  expect(run(1,1.001).properties?.convergence).toBe('收敛');
  expect(run(1,.999).properties?.convergence).toBe('发散');
  const positive=run(2,3),negative=run(-3,3);
  expect(positive.limitValue).toBeCloseTo(2*1.202056903159594,12);
  expect(negative.limitValue).toBeCloseTo(-3*1.202056903159594,12);
  expect(negative.properties?.infimum).toBe(negative.properties?.limit);
 });
});
