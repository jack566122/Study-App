import {describe,it,expect} from 'vitest';
import {compilePlot,sampleCurve} from './plotRuntime';
const rect={left:0,right:800,top:0,bottom:600};
function draw(source:string,center:number,sy:number,range:[number,number]=[-6,6]){
 const plot=compilePlot({id:'f',name:'f',expression:source,color:'#587bea',visible:true},'2d');
 let calls=0;const point=plot.point;plot.point=t=>{calls++;return point(t);};
 const project=(p:[number,number,number]):[number,number,number]=>[400+(p[0]-(source==='exp(x)'&&center>0?6:0))*60,300-(p[1]-center)*sy,0];
 const lines=sampleCurve(plot,range,400,.6,project,rect);
 return {lines:lines.map(l=>l.map(project)),calls};
}
describe('visible steep curves and asymptote clipping',()=>{
 it('reserves work for the right side when left-hand intervals are expensive',()=>{
  const plot=compilePlot({id:'f',name:'f',expression:'sin(x)',color:'#587bea',visible:true},'2d');
  plot.periodic=undefined;plot.bounds=undefined; // synthetic evaluator below replaces the compiled function
  plot.point=x=>[x,x<0?Math.sin(10000*x):x,0];
  const lines=sampleCurve(plot,[-6,6],400,.6,p=>[400+p[0]*60,300-p[1]*60,0],rect);
  expect(lines.flat().some(p=>p[0]>4.9)).toBe(true);
 });
 it.each(['tan(x)','1/x','1/(x-1)','1/x^2','exp(x)'])('%s reaches both viewport edges at large visible values',source=>{
  for(const [center,sy] of [[1000,1],[10000,1],[2000,.25],[1000,4]]){
   const {lines,calls}=draw(source,center,sy,source==='exp(x)'?[0,12]:[-6,6]);
   const ys=lines.flat().map(p=>p[1]);
   expect(ys.length).toBeGreaterThan(1);
   expect(Math.min(...ys)).toBeLessThan(.2);expect(Math.max(...ys)).toBeGreaterThan(599.8);
   expect(calls).toBeLessThan(16000);
  }
 });
 it('recovers visible logarithm next to an invalid endpoint and clips finite overflow transitions',()=>{
  for(const [source,range] of [['ln(x)',[-1,4]],['exp(x)',[0,1000]]] as const){
   const {lines}=draw(source,0,60,[...range]);expect(lines.length).toBeGreaterThan(0);
   expect(lines.flat().every(p=>p.every(Number.isFinite)&&p[1]>=-.01&&p[1]<=600.01)).toBe(true);
  }
 });
 it('never joins opposite sides of reciprocal or tangent poles',()=>{
  for(const source of ['1/x','1/(x-1)','tan(x)']){
   const {lines}=draw(source,0,20);
   for(const line of lines)for(let i=1;i<line.length;i++){
    const x1=(line[i-1][0]-400)/60,x2=(line[i][0]-400)/60;
    const poles=source==='tan(x)'?[-3,-1,1,3].map(n=>n*Math.PI/2):[source==='1/x'?0:1];
    expect(poles.some(p=>x1<p&&x2>p)).toBe(false);
   }
  }
 });
 it('preserves steep continuous lines and finite step breaks at different scales',()=>{
  for(const sy of [.1,1,60]){
   const {lines}=draw('100000000*x',0,sy);const ys=lines.flat().map(p=>p[1]);
   expect(Math.min(...ys)).toBeLessThan(.2);expect(Math.max(...ys)).toBeGreaterThan(599.8);
   for(const line of (sy===60?draw('floor(x)',0,sy).lines:[]))expect(Math.max(...line.map(p=>p[1]))-Math.min(...line.map(p=>p[1]))).toBeLessThan(.01);
  }
 });
 it('retains logarithm at large negative visible heights',()=>{const {lines,calls}=draw('ln(x)',-50,60,[-1,4]);const ys=lines.flat().map(p=>p[1]);expect(Math.min(...ys)).toBeLessThan(.2);expect(Math.max(...ys)).toBeGreaterThan(599.8);expect(calls).toBeLessThan(16000);});
 it('preserves the shape and domain of shifted, reflected and scaled logarithms',()=>{
  const project=(p:[number,number,number]):[number,number,number]=>[400+p[0]*60,300-p[1]*60,0];
  const plot=compilePlot({id:'f',name:'f',expression:'2*log(3-2*x, 4)+1',color:'#587bea',visible:true},'2d');
  const [line]=sampleCurve(plot,[-6,6],400,.6,project,rect);
  expect(line.length).toBeGreaterThan(3);
  expect(line.every(([x,y])=>x<1.5&&Math.abs(plot.value(x)-y)<1e-9)).toBe(true);
  expect(sampleCurve(plot,[1.5,6],400,.6,project,rect)).toEqual([]);
 });
 it('does not bypass restrictions or substitute a logarithm with a nonaffine argument',()=>{
  const object={id:'f',name:'f',expression:'ln(x)',color:'#587bea',visible:true};
  expect(compilePlot({...object,expression:'ln(x^2)'},'2d').logarithm).toBeUndefined();
  expect(compilePlot({...object,restrictions:[{expression:'sqrt(x-1)'}]},'2d').logarithm).toBeUndefined();
 });
 it('bounds pathological oscillation work independently of singularity magnitude',()=>{
  expect(draw('sin(1/x)',0,60).calls).toBeLessThanOrEqual(16000);
 });
});

