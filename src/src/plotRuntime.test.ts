import {describe,it,expect} from 'vitest';
import {compilePlot,plotParameters,validatePlot,objectLabel,sampleCurve,surfaceTriangles} from './plotRuntime';
import {parseProject,initialWorkspace,type MathObject,switchPage} from './model';
const obj=(expression:string,plot?:MathObject['plot']):MathObject=>({id:'a',name:'f',expression,plot,color:'#587bea',visible:true});
describe('plot definitions and real samples',()=>{
 it('treats a named function declaration as explicit without inventing a coefficient',()=>{
  const polynomial=obj('f(x)=ax²+bx+c');polynomial.parameters={a:-.48,b:-10,c:4.22};
  expect(plotParameters(polynomial,'2d')).toEqual(['a','b','c']);
  const plot=compilePlot(polynomial,'2d');
  expect(plot.kind).toBe('explicit');
  expect(plot.point(-10)[1]).toBeCloseTo(56.22);
  expect(compilePlot(obj('x(x)=4'),'2d').kind).toBe('implicit');
 });
 it('evaluates piecewise domains with first matching branch and holes',()=>{
  const o=obj('分段函数',{kind:'piecewise',branches:[{expression:'-x',domain:'x<0'},{expression:'x^2',domain:'0<=x<=2'}]});
  const f=compilePlot(o,'2d');expect(f.value(-2)).toBe(2);expect(f.value(2)).toBe(4);expect(f.value(3)).toBeNaN();
  expect(()=>validatePlot(obj('分段函数',{kind:'piecewise',branches:[{expression:'x',domain:'hello'}]}),'2d')).toThrow();
 });
 it('evaluates parametric and polar coordinates and parameters',()=>{
  const o=obj('参数方程',{kind:'parametric',expressions:['a*cos(t)','a*sin(t)'],variables:['t'],ranges:[[0,2*Math.PI]]});o.parameters={a:2};
  expect(compilePlot(o,'2d').point(Math.PI/2)[1]).toBeCloseTo(2);
  expect(plotParameters(o,'2d')).toEqual(['a']);
  const p=compilePlot(obj('2cos(θ)',{kind:'polar',range:[0,2*Math.PI]}),'polar');
  expect(p.point(0)).toEqual([2,0,0]);expect(p.point(Math.PI/2)[0]).toBeCloseTo(0);
 });
 it('supports implicit surfaces and inequality regions',()=>{
  const f=compilePlot(obj('x^2+y^2+z^2=1'),'3d');expect(f.kind).toBe('implicit');expect(f.residual(0,0,1)).toBe(0);
  const region=compilePlot(obj('x^2+y^2<=1'),'2d');expect(region.contains(.2,.2)).toBe(true);expect(region.contains(2,0)).toBe(false);
  expect(surfaceTriangles(f,2,16).length).toBeGreaterThan(50);
 });
 it('does not bridge reciprocal poles or step discontinuities',()=>{
  for(const s of ['1/x','tan(x)','floor(x)']){
   const lines=sampleCurve(compilePlot(obj(s),'2d'),[-2,2],401);
   expect(lines.length).toBeGreaterThan(1);
   if(s==='1/x')expect(lines.every(line=>!(line[0][0]<0&&line.at(-1)![0]>0))).toBe(true);
  }
 });
 it('keeps the real domain of generated functions',()=>{
  const o=obj('1/x');o.restrictions=[{expression:'ln(x)'}];
  expect(compilePlot(o,'2d').value(-1)).toBeNaN();expect(compilePlot(o,'2d').value(2)).toBe(.5);
 });
 it('round trips special objects and independent polar page, rejects corrupt metadata',()=>{
  const o=obj('分段函数',{kind:'piecewise',branches:[{expression:'x','domain':'x>0'}]});
  const w={...initialWorkspace,objects:[o]};expect(parseProject(JSON.stringify(w)).objects[0].plot).toEqual(o.plot);
  const p=switchPage(w,'polar');expect(p.objects).toEqual([]);expect(switchPage(p,'2d').objects[0].plot).toEqual(o.plot);
  expect(()=>parseProject(JSON.stringify({...w,objects:[{...o,plot:{kind:'parametric',expressions:['x'],variables:['t'],ranges:[[1,0]]}}]}))).toThrow();
  expect(objectLabel(o,'2d')).toContain('x>0');
 });
});
