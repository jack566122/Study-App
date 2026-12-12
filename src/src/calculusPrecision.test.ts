import {describe,it,expect} from 'vitest';
import {calculateCalculus,integrateTransformPart} from './calculusEngine';
import {checkDerivativeStep} from './calculusDerivative';
import {compileExpression} from './math';
import {polynomialPotential} from './exactIntegral';

describe('exact integral proofs and numerical uncertainty',()=>{
 const definite=(expression:string,lower='0',upper='1')=>calculateCalculus({operation:'定积分',expression,parameters:{variable:'x',lower,upper},constants:{}});
 const circle=(expression:string)=>calculateCalculus({operation:'第二类曲线积分',expression,parameters:{},constants:{},geometry:{mode:'equation',dimension:'3d',equations:[{id:'e1',expression:'x^2+y^2=4'},{id:'e2',expression:'z=0'}],conditions:[],direction:'从 +Z 方向看逆时针'}});
 it('proves polynomial finite integrals exactly, without rounding away tiny constants',()=>{
  expect(definite('x')).toMatchObject({value:.5,display:'1/2',precision:{kind:'exact'}});
  expect(definite('x^3','-1','1')).toMatchObject({value:0,display:'0',precision:{kind:'exact'}});
  const tiny=definite('0.000000000000000001');
  expect(tiny.precision?.kind).toBe('exact');expect(tiny.value).toBe(1e-18);expect(tiny.display).not.toBe('0');
  expect(definite('1','1e-18','2e-18').value).toBe(1e-18);
 });
 it('uses a verified global potential for exact closed-path zero',()=>{
  expect(circle('(2*x,y^2,0)')).toMatchObject({value:0,display:'0',precision:{kind:'exact'}});
  expect(circle('(-y,x,0)').precision?.kind).toBe('approximate');
  expect(polynomialPotential(['-y/(x^2+y^2)','x/(x^2+y^2)','0'])).toBeUndefined();
  const open=calculateCalculus({operation:'第二类曲线积分',expression:'(1e-18,0,0)',parameters:{path:'(t,0,0)',interval:'0<=t<=1'},constants:{}});
  expect(open.value).toBe(1e-18);expect(open.precision?.kind).toBe('exact');
 });
 it('keeps numerical uncertainty and the stored residual separate from exact zero',()=>{
  const result=circle('(x,x^2,y)');
  expect(result.precision?.kind).toBe('approximate');expect(result.display).toBe('≈0');
  expect(result.errorEstimate).toBeGreaterThanOrEqual(Math.abs(result.value!));
  const tiny=integrateTransformPart(x=>1e-12*x,0,1,9);
  expect(Math.abs(tiny.value/5e-13-1)).toBeLessThan(1e-12);expect(tiny.error).toBeLessThan(1e-25);
 });
 it('does not certify a wrong derivative merely because the function is tiny',()=>{
  expect(checkDerivativeStep('1e-12*x','0','x')).toBe('inconsistent');
  expect(checkDerivativeStep('1e-12*x','1e-12','x')).toBe('consistent');
 });
 it('keeps plotted tiny values and actual singularities intact',()=>{
  expect(compileExpression('1e-12')(2)).toBe(1e-12);
  expect(Number.isFinite(compileExpression('1/x')(0))).toBe(false);
 });
});
