import {describe,it,expect} from 'vitest';
import {transformPlot} from './plotAnalysis';
import {compilePlot} from './plotRuntime';
import {surfaceMesh} from './surfaceMesh';
import type {MathObject} from './model';
const obj=(expression:string,plot?:MathObject['plot']):MathObject=>({id:'a',name:'f',expression,plot,color:'#587bea',visible:true});
describe('common elementary calculus and surfaces',()=>{
 it.each([
  ['x^5-3x+2',1,2],['1/(1+x^2)',1,-.5],['sin(x)',1,Math.cos(1)],['cos(x)',1,-Math.sin(1)],['tan(x)',.3,1/Math.cos(.3)**2],
  ['cot(x)',1,-1/Math.sin(1)**2],['sec(x)',.4,Math.sin(.4)/Math.cos(.4)**2],['csc(x)',1,-Math.cos(1)/Math.sin(1)**2],
  ['arcsin(x)',.3,1/Math.sqrt(.91)],['arccos(x)',.3,-1/Math.sqrt(.91)],['arctan(x)',2,.2],
  ['cosh(x)',1,Math.sinh(1)],['tanh(x)',1,1/Math.cosh(1)**2],['arcsinh(x)',1,1/Math.sqrt(2)],
  ['arccosh(x)',2,1/Math.sqrt(3)],['arctanh(x)',.3,1/.91],['exp(x)',1,Math.E],['ln(x)',2,.5],
  ['log(x)',2,1/(2*Math.log(10))],['sqrt(x)',4,.25],['cbrt(x)',-8,1/12],['abs(x)',-2,-1],
 ])('d/dx %s',(source,x,answer)=>{const d=transformPlot(obj(source),'2d','derivative');expect(compilePlot(d,'2d').value(x)).toBeCloseTo(answer,6);});
 it.each(['x^3','sin(x)','cos(x)','exp(x)','1/x','1/(1+x^2)','sinh(x)','cosh(x)','ln(x)','sqrt(x)'])('primitive of %s differentiates back',source=>{
  const original=compilePlot(obj(source),'2d'),integral=compilePlot(transformPlot(obj(source),'2d','antiderivative'),'2d'),h=1e-5,x=1.23;
  expect((integral.value(x+h)-integral.value(x-h))/(2*h)).toBeCloseTo(original.value(x),5);
 });
 it('has actual vertices for piecewise, sphere, plane, parametric surface and space curve',()=>{
  for(const o of [obj('x+y'),obj('x^2+y^2+z^2=4'),obj('分段平面',{kind:'piecewise',branches:[{expression:'x+y',domain:'x>=0'},{expression:'x-y',domain:'x<0'}]}),obj('参数曲面',{kind:'parametric',expressions:['cos(u)*sin(v)','sin(u)*sin(v)','cos(v)'],variables:['u','v'],ranges:[[0,2*Math.PI],[0,Math.PI]]})]){
   const mesh=surfaceMesh(o);expect(mesh.positions.length).toBeGreaterThan(100);expect(mesh.positions.every(Number.isFinite)).toBe(true);
  }
  expect(surfaceMesh(obj('曲线',{kind:'parametric',expressions:['cos(t)','sin(t)','t/3'],variables:['t'],ranges:[[0,6.28]]})).lines[0].length).toBeGreaterThan(100);
 });
 it('excludes derivative corners and discontinuities',()=>{
  const d=compilePlot(transformPlot(obj('abs(x)'),'2d','derivative'),'2d');expect(d.value(0)).toBeNaN();
  const step=compilePlot(transformPlot(obj('sign(x)'),'2d','derivative'),'2d');expect(step.value(0)).toBeNaN();expect(step.value(2)).toBe(0);
  const floor=compilePlot(transformPlot(obj('x*floor(x)'),'2d','derivative'),'2d');expect(floor.value(1.3)).toBeCloseTo(1);expect(floor.value(1)).toBeNaN();
  const max=compilePlot(transformPlot(obj('max(x,2)'),'2d','derivative'),'2d');expect(max.value(1)).toBe(0);expect(max.value(3)).toBe(1);expect(max.value(2)).toBeNaN();
 });
 it('rejects unverifiable high-order CAS results rather than publishing them',()=>{
  try{const d=compilePlot(transformPlot(obj('arcsin(sin(x))'),'2d','derivative','x',2),'2d');expect(d.value(-2)).toBeCloseTo(0,6);}catch(e){expect((e as Error).message).toMatch(/校验|可靠/);}
 });
 it('does not bridge singularities of any parametric coordinate',()=>{
  const data=surfaceMesh(obj('曲面',{kind:'parametric',expressions:['1/(u-.04)','v','0'],variables:['u','v'],ranges:[[-4,4],[-4,4]]}));
  for(let i=0;i<data.positions.length;i+=9){const xs=[data.positions[i],data.positions[i+3],data.positions[i+6]];expect(Math.min(...xs)<0&&Math.max(...xs)>0).toBe(false);}
 });
});
