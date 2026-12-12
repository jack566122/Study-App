import {describe, expect, it} from 'vitest';
import nerdamer from 'nerdamer';
import {compileExpression} from './math';
import {eulerForcing,eulerOperator,higherOrderBasis,higherOrderParticular} from './odeLinearExtensions';

const x='msodeX';
const read=(source:string,value:number)=>compileExpression(source.replaceAll(x,'x').replace(/\blog\(/g,'ln('),{})(value);

describe('higher-order linear ODEs',()=>{
 it('uses the exact factors of the characteristic polynomial, including multiplicity',()=>{
  const basis=higherOrderBasis(['-1','1','-1','1'],x,false)!;
  expect(basis).toHaveLength(3);
  const values=basis.map(s=>read(s,1)).sort((a,b)=>a-b);
  [Math.cos(1),Math.sin(1),Math.E].forEach((want,i)=>expect(values[i]).toBeCloseTo(want,11));
  const repeated=higherOrderBasis(['1','-4','6','-4','1'],x,false)!;
  expect(repeated).toHaveLength(4);
  repeated.forEach((s,i)=>expect(read(s,2)).toBeCloseTo(2**i*Math.exp(2),11));
 });

 it('gives a complete basis for an even quartic with no rational factors',()=>{
  const basis=higherOrderBasis(['1','0','0','0','1'],x,false)!;
  expect(basis).toHaveLength(4);
  const r=Math.SQRT1_2;
  const expected=[Math.exp(r)*Math.cos(r),Math.exp(r)*Math.sin(r),Math.exp(-r)*Math.cos(r),Math.exp(-r)*Math.sin(r)].sort((a,b)=>a-b);
  basis.map(s=>read(s,1)).sort((a,b)=>a-b).forEach((value,i)=>expect(value).toBeCloseTo(expected[i],10));
 });

 it('keeps cubic roots exact when the characteristic polynomial is a binomial',()=>{
  const basis=higherOrderBasis(['-2','0','0','1'],x,false)!;
  expect(basis).toHaveLength(3);
  const root=Math.cbrt(2);
  expect(basis.some(s=>Math.abs(read(s,1)-Math.exp(root))<1e-10)).toBe(true);
  expect(basis.join(',')).toContain('1/3');
  for(const mode of basis){
   const symbolic=mode.replaceAll('sqrt(3)','msrad').replaceAll('2^(-2/3)','msroot');
   const differentiated=nerdamer.diff(symbolic,x,3).text('fractions').replaceAll('msrad','sqrt(3)').replaceAll('msroot','(2^(-2/3))');
   const residual=nerdamer(`(${differentiated})-2*(${mode})`).expand().text('fractions');
   const canonicalResidual=residual.replace(/sqrt\(3\)\^(\d+)/g,(_,power)=>`(${3**Math.floor(+power/2)}${+power%2?'*sqrt(3)':''})`);
   expect(nerdamer(canonicalResidual).expand().text('fractions')).toBe('0');
  }
 });

 it('computes resonant and mixed nonhomogeneous solutions using the full operator',()=>{
  expect(read(higherOrderParticular(`exp(${x})`,['-1','0','0','1'],x)!,2)).toBeCloseTo(2*Math.exp(2)/3,10);
  const rhs=`${x}*exp(${x})*sin(2*${x})+3*${x}^2`;
  const operator=['1','2','0','1'];
  const answer=higherOrderParticular(rhs,operator,x)!;
  const residual=operator.map((c,k)=>`(${c})*(${k?nerdamer.diff(answer,x,k).text('fractions'):answer})`).join('+');
  expect(nerdamer(`(${residual})-(${rhs})`).expand().text('fractions')).toBe('0');
  const wave=higherOrderParticular(`cos(${x})`,['0','1','0','1'],x)!;
  expect(read(wave,1)).toBeCloseTo(-Math.cos(1)/2,11);
 });

 it('integrates non-polynomial forcing for a pure higher derivative',()=>{
  const rhs=`${x}^(-1/2)`,result=higherOrderParticular(rhs,['0','0','0','1'],x)!;
  expect(read(result,1)).toBeCloseTo(8/15,11);
  expect(nerdamer(`(${nerdamer.diff(result,x,3).text('fractions')})-(${rhs})`).expand().text('fractions')).toBe('0');
 });
});

describe('Euler-Cauchy ODEs',()=>{
 it('normalizes both sides and keeps the sign of the independent half-axis',()=>{
  const operator=['-6',`2*${x}`,`${x}^2`];
  expect(eulerOperator(operator,x)).toEqual(['-6','1','1']);
  expect(read(eulerForcing(`${x}`,operator,x,-1),2)).toBeCloseTo(-Math.exp(2),11);
  const scaled=operator.map(coefficient=>`(${coefficient})*${x}^3`);
  expect(eulerOperator(scaled,x)).toEqual(['-6','1','1']);
  expect(eulerForcing(`${x}^3`,scaled,x,1)).toBe('1');
  expect(eulerForcing(`log(${x})`,operator,x,1)).toBe(x);
  expect(eulerOperator(['1','0',`1+${x}^2`],x)).toBeUndefined();
 });
});
