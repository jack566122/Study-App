import {describe,it,expect} from 'vitest';
import {analyzePlot,transformPlot} from './plotAnalysis';
import {compilePlot} from './plotRuntime';
import {evaluate} from './math';
import type {MathObject} from './model';
const obj=(expression:string,plot?:MathObject['plot']):MathObject=>({id:'a',name:'f',expression,plot,color:'#587bea',visible:true});
describe('function toolbar computations',()=>{
 it('finds repeated zeros, cusps and rejects poles',()=>{
  expect(analyzePlot(obj('(x-.123)^4'),'2d','zeros',[-2,2]).points[0].x).toBeCloseTo(.123,4);
  expect(analyzePlot(obj('abs(x-.123)'),'2d','extrema',[-2,2]).points[0].x).toBeCloseTo(.123,4);
  expect(analyzePlot(obj('1/x'),'2d','zeros',[-2,2]).points).toEqual([]);
  expect(analyzePlot(obj('0.000000000001'),'2d','zeros',[-2,2]).points).toEqual([]);
  expect(analyzePlot(obj('1e-10*(x^2+1)'),'2d','zeros',[-5,5]).points).toEqual([]);
  expect(analyzePlot(obj('1e-12*sin(x)+1e-10'),'2d','zeros',[-5,5]).points).toEqual([]);
 });
 it('finds implicit x intercepts and vertical extrema',()=>{
  expect(analyzePlot(obj('x^2+y^2=4'),'2d','zeros',[-3,3]).points.map(p=>p.x)).toEqual(expect.arrayContaining([expect.closeTo(-2,4),expect.closeTo(2,4)]));
  const p=analyzePlot(obj('x^2+y^2=4'),'2d','extrema',[-3,3]).points;
  expect(p.some(p=>Math.abs(p.y-2)<1e-4)).toBe(true);expect(p.some(p=>Math.abs(p.y+2)<1e-4)).toBe(true);
 });
 it('finds height extrema of implicit surfaces',()=>{
  const points=analyzePlot(obj('x^2+y^2+z^2=4'),'3d','extrema',[-3,3]).points;
  expect(points.some(p=>p.kind==='max'&&Math.abs(p.z!-2)<1e-4)).toBe(true);
  expect(points.some(p=>p.kind==='min'&&Math.abs(p.z!+2)<1e-4)).toBe(true);
 });
 it('produces higher derivatives, implicit derivatives and primitives',()=>{
  const d=transformPlot(obj('x^4'),'2d','derivative','x',3);expect(compilePlot(d,'2d').value(2)).toBeCloseTo(48);
  const i=transformPlot(obj('1/x'),'2d','antiderivative','x',1);expect(compilePlot(i,'2d').value(-2)).toBeCloseTo(Math.log(2));
  const implicit=transformPlot(obj('x^2+y^2=4'),'2d','derivative','x',1);expect(implicit.expression).toContain('/');
  expect(evaluate(implicit.expression,1,{},Math.sqrt(3))).toBeCloseTo(-1/Math.sqrt(3));
  expect(()=>transformPlot(obj('x^2+y^2=4'),'2d','antiderivative','x',1)).toThrow(/唯一|分支/);
 });
 it('differentiates multiargument logs, hyperbolic functions, partials and parametric curves',()=>{
  for(const [s,x,expected] of [['log(x,2)',2,1/(2*Math.log(2))],['sinh(x)',1,Math.cosh(1)]] as const){const d=transformPlot(obj(s),'2d','derivative','x',1);expect(compilePlot(d,'2d').value(x)).toBeCloseTo(expected,7);}
  const d=transformPlot(obj('x^2+y^3'),'3d','derivative','y',1);expect(compilePlot(d,'3d').value(1,2)).toBeCloseTo(12);
  const param=transformPlot(obj('参数方程',{kind:'parametric',expressions:['cos(t)','sin(t)'],variables:['t'],ranges:[[0,6.28]]}),'2d','derivative','t',1);
  expect(compilePlot(param,'2d').point(0)[1]).toBeCloseTo(1);
 });
});
