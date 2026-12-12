import {describe,it,expect} from 'vitest';
import {compilePlot,sampleCurve} from './plotRuntime';
import {createPlotRenderer} from './plotRenderer';
import {periodicForm,periodicRanges} from './periodicForm';
import {periodicBlend,periodicCoverage} from './periodicRendering';
import {transformPlot} from './plotAnalysis';
const object=(expression:string,parameters={})=>({id:'f',name:'f',expression,parameters,color:'#587bea',visible:true});
function frame(expression:string,s=.05,sy=60){return createPlotRenderer()({objects:[object(expression)],view:'2d',camera:{x:0,y:0,s,sy},size:{w:800,h:600}});}
describe('pixel-limited periodic rendering',()=>{
 it('keeps every resolved sec² minimum across a wide viewport without crossing its poles',()=>{
  const plot=compilePlot(object('sec(x)^2'),'2d');
  const lines=sampleCurve(plot,[-500,500],480,.6,p=>[400+p[0]*.8,300-p[1]*60,0],{left:0,right:800,top:0,bottom:600});
  for(let k=-159;k<=159;k++){const x=k*Math.PI;expect(lines.some(l=>l[0][0]<=x+1e-10&&l.at(-1)![0]>=x-1e-10),`missing minimum ${k}`).toBe(true);}
  for(const l of lines)expect(Math.floor((l[0][0]+Math.PI/2)/Math.PI)).toBe(Math.floor((l.at(-1)![0]+Math.PI/2)/Math.PI));
 });
 it.each(['tan(x)','sec(x)^2','sin(x)','cos(x)'])('%s has a dense pixel coverage layer',source=>{
  const f=frame(source) as ReturnType<typeof frame>&{densities?:Record<string,{top:number;bottom:number;opacity:number}[]>};
  expect(f.densities?.f?.length??0).toBeGreaterThan(0);
 });
 it('does not assign periodic density to polynomials or nonlinear-phase expressions',()=>{
  for(const source of ['x^2','exp(x)','1/x','sin(x^2)','sin(x)+x']){
   const f=frame(source) as ReturnType<typeof frame>&{densities?:Record<string,unknown>};expect(f.densities?.f).toBeUndefined();
  }
 });
 it.each([
  ['sin(x)',[[-1,1]]],['cos(x)',[[-1,1]]],['sin(x)^2',[[0,1]]],['cos(x)^2',[[0,1]]],
  ['sec(x)^2',[[1,Infinity]]],['1/cos(x)^2',[[1,Infinity]]],['cos(x)^(-2)',[[1,Infinity]]],['1+tan(x)^2',[[1,Infinity]]],
  ['tan(x)^2',[[0,Infinity]]],['cot(x)^2',[[0,Infinity]]],['sec(x)',[[-Infinity,-1],[1,Infinity]]],['csc(x)',[[-Infinity,-1],[1,Infinity]]],
  ['-2sec(x)^2+3',[[-Infinity,1]]],['3sin(2x-4)+5',[[2,8]]],
 ] as [string,[number,number][]][])('proves the actual value range of %s',(source,ranges)=>{
  const profile=periodicForm(source);expect(profile).toBeDefined();expect(periodicRanges(profile!)).toEqual(ranges);
 });
 it('confines bounded density and one-sided sec² coverage to their ranges plus the stroke footprint',()=>{
  for(const [source,top,bottom] of [['sin(x)',238.5,361.5],['sin(x)^2',238.5,301.5],['sec(x)^2',-80,241.5],['-2sec(x)^2+3',238.5,680]] as const){
   const rows=frame(source).densities.f;expect(rows.length).toBeGreaterThan(0);
   for(const r of rows){expect(r.top).toBeGreaterThanOrEqual(top);expect(r.bottom).toBeLessThanOrEqual(bottom);}
  }
  expect(frame('sec(x)').densities.f.every(r=>r.bottom<300||r.top>300)).toBe(true);
 });
 it('uses value-tested inverse coverage instead of filling outside the range',()=>{
  expect(periodicCoverage(periodicForm('sec(x)^2')!,0,.9,.01,3)).toBe(0);
  expect(periodicCoverage(periodicForm('sin(x)')!,1.1,1.2,.01,3)).toBe(0);
  expect(periodicCoverage(periodicForm('tan(x)')!,100,101,.01,3)).toBe(1);
 });
 it('changes blend continuously with pixel period and stroke rather than world range',()=>{
  let previous=0;
  for(let i=0;i<1000;i++){const blend=periodicBlend(100*Math.exp(-i*.01),3);expect(blend).toBeGreaterThanOrEqual(previous);expect(blend-previous).toBeLessThan(.02);previous=blend;}
  expect(periodicBlend(100,3)).toBeLessThan(.001);expect(periodicBlend(.1,3)).toBeGreaterThan(.999);
 });
 it('keeps phase shifts from moving dense coverage and bounds work at extreme ranges',()=>{
  const a=frame('sec(x)^2'),b=frame('sec(x+123)^2');expect(a.densities.f).toEqual(b.densities.f);
  const extreme=frame('sec(x)^2',1e-100);expect(extreme.densities.f.length).toBeGreaterThan(0);expect(extreme.densities.f.length).toBeLessThanOrEqual(760);
  expect(extreme.paths.f.length).toBeLessThan(300000);
 });
 it('handles derivative-domain guards conservatively',()=>{
  const derivative=transformPlot(object('tan(x)'),'2d','derivative');
  expect(compilePlot(derivative,'2d').periodic?.kind).toBe('csc2');
  const restricted={...object('sec(x)^2'),restrictions:[{expression:'ln(x)'}]};
  expect(compilePlot(restricted,'2d').periodic).toBeUndefined();
 });
 it.each(['sin(x)^2','cos(x)^2'])('preserves normal-scale curvature of %s instead of a triangle wave',source=>{
  const plot=compilePlot(object(source),'2d');
  const lines=sampleCurve(plot,[-4,4],400,.6,p=>[400+p[0]*60,300-p[1]*60,0],{left:0,right:800,top:0,bottom:600});
  for(const line of lines)for(let i=1;i<line.length;i++)for(const t of [.25,.5,.75]){
   const a=line[i-1],b=line[i],x=a[0]*(1-t)+b[0]*t,y=a[1]*(1-t)+b[1]*t;
   expect(Math.abs(plot.value(x)-y)*60).toBeLessThan(1);
  }
 });
 it('keeps nearly constant sine visible when its world period exceeds floating-point range',()=>{
  const f=frame('sin(1e-308*x)',60);expect(f.paths.f.length).toBeGreaterThan(20);expect(f.densities.f.length).toBe(0);
 });
 it('falls back to the compiled constant-height curve when tiny amplitude rounds into the offset',()=>{
  const f=frame('1e-20*sin(x)+1',60);expect(f.paths.f.length).toBeGreaterThan(20);
 });
});
