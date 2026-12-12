import {describe,it,expect} from 'vitest';
import {compilePlot,sampleCurve} from './plotRuntime';
import {tangentForm} from './tangentCurve';
const object=(expression:string,parameters={})=>({id:'f',name:'f',expression,parameters,color:'#587bea',visible:true});
function render(span:number,sy:number,center=0){
 const plot=compilePlot(object('tan(x)'),'2d'),s=800/span;let calls=0,projectCalls=0;const original=plot.point;
 plot.point=x=>{calls++;return original(x);};
 const lines=sampleCurve(plot,[center-span/2,center+span/2],480,.6,p=>{projectCalls++;return [400+(p[0]-center)*s,300-p[1]*sy,0];},{left:0,right:800,top:0,bottom:600});
 return {lines,calls,projectCalls};
}
describe('tangent branch coverage while zooming out',()=>{
 it('structurally recognizes parameterized affine transforms and rejects other expressions',()=>{
  expect(tangentForm('a*tan(b*x+c)+d',{a:2,b:3,c:4,d:5})).toEqual({a:3,b:4,c:2,d:5});
  expect(tangentForm('2tan(-x/2+pi)-3')).toEqual({a:-.5,b:Math.PI,c:2,d:-3});
  for(const source of ['tan(x^2)','tan(sin(x))','tan(x)+x','x/tan(x)','tan(0)','arctan(x)'])expect(tangentForm(source)).toBeUndefined();
 });
 it.each(['2*tan(-x/2+1)-3','-2*tan(3*x-1)+4'])('clips transformed %s without reversing branches',source=>{
  const plot=compilePlot(object(source),'2d');
  const lines=sampleCurve(plot,[-8,8],480,.6,p=>[400+p[0]*50,300-p[1]*30,0],{left:0,right:800,top:0,bottom:600});
  for(const line of lines){expect(line[0][0]).toBeLessThan(line.at(-1)![0]);for(const [x,y] of line){expect(Math.abs(plot.value(x)-y)).toBeLessThan(1e-7);expect(y).toBeGreaterThanOrEqual(-10.00001);expect(y).toBeLessThanOrEqual(10.00001);}}
 });
 it.each([40,100,300,1000,3000])('retains every resolved branch over span %s',span=>{
  for(const sy of [800/span,60])for(const center of [0,2.7]){
   const {lines,projectCalls}=render(span,sy,center);
   for(let k=Math.ceil((center-span/2)/Math.PI);k<=Math.floor((center+span/2)/Math.PI);k++){
    const zero=k*Math.PI;
    expect(lines.some(l=>l[0][0]<=zero&&l.at(-1)![0]>=zero),`missing k=${k}, sy=${sy}`).toBe(true);
   }
   for(const line of lines){
    expect(Math.floor((line[0][0]+Math.PI/2)/Math.PI)).toBe(Math.floor((line.at(-1)![0]+Math.PI/2)/Math.PI));
   }
   expect(projectCalls).toBeLessThan(50000);
  }
 });
 it('keeps dense subpixel branches distributed across the whole viewport',()=>{
  const {lines,projectCalls}=render(100000,60);
  const bins=Array(8).fill(0);for(const l of lines){const x=(l[0][0]+l.at(-1)![0])/2;bins[Math.min(7,Math.max(0,Math.floor((x+50000)/100000*8)))]++;}
  expect(Math.min(...bins)).toBeGreaterThan(100);expect(projectCalls).toBeLessThan(50000);
 });
 it('does not lose the edges when world scale is very small',()=>{
  const s=1e-13,plot=compilePlot(object('tan(x)'),'2d');
  const lines=sampleCurve(plot,[-400/s,400/s],480,.6,p=>[400+p[0]*s,300-p[1]*s,0],{left:0,right:800,top:0,bottom:600});
  const xs=lines.flat().map(p=>400+p[0]*s);
  expect(Math.min(...xs)).toBeLessThan(1);expect(Math.max(...xs)).toBeGreaterThan(799);
 });
 it.each(['1e-16*tan(x)','tan(x)-10000000000'])('retains exact viewport heights for %s despite phase rounding',source=>{
  const plot=compilePlot(object(source),'2d');
  const lines=sampleCurve(plot,[-4,4],480,.6,p=>[400+p[0]*100,300-p[1]*100,0],{left:0,right:800,top:0,bottom:600});
  const ys=lines.flat().map(p=>300-p[1]*100);
  expect(Math.min(...ys)).toBeLessThan(.01);expect(Math.max(...ys)).toBeGreaterThan(599.99);
 });
});
