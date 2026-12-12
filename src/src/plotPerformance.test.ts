import {describe,it,expect} from 'vitest';
import {compilePlot,sampleCurve} from './plotRuntime';
describe('viewport-sized sampling work',()=>{
 it('bounds work for a visible vertex with opposing parameter terms',()=>{
  const plot=compilePlot({id:'f',name:'f',expression:'ax²+bx+c',parameters:{a:-.48,b:-10,c:4.22},color:'#587bea',visible:true},'2d');
  let calls=0;const original=plot.point;plot.point=t=>{calls++;return original(t);};
  const project=(p:[number,number,number]):[number,number,number]=>[195+(p[0]+8)*19,280-(p[1]-54)*65,0];
  const lines=sampleCurve(plot,[-8-275/19,-8+275/19],275,.2,project,{left:-80,right:470,top:-80,bottom:640});
  expect(lines).toHaveLength(1);
  expect(lines[0].at(-1)![0]).toBeGreaterThan(-7);
  expect(calls).toBeLessThan(2000);
 });
 it('does not recursively sample invisible quadratic tails across a large domain',()=>{
  const plot=compilePlot({id:'f',name:'f',expression:'x^2',color:'#587bea',visible:true},'2d');
  let calls=0;const original=plot.point;plot.point=t=>{calls++;return original(t);};
  const started=performance.now(),lines=sampleCurve(plot,[-4e6,4e6],400,.6,p=>[400+p[0]*1e-4,300-p[1]*1e-4,0],{left:-50,right:850,top:-50,bottom:650});
  console.log(JSON.stringify({case:'large-domain x²',calls,ms:performance.now()-started,points:lines.reduce((n,l)=>n+l.length,0)}));
  expect(calls).toBeLessThan(12000);
 });
 it('retains narrow visible quadratic vertices while panning the sampling phase',()=>{
  const plot=compilePlot({id:'f',name:'f',expression:'x^2',color:'#587bea',visible:true},'2d');
  for(const center of [2500,7500,12500,17500]){
   const lines=sampleCurve(plot,[-4e6+center,4e6+center],400,.6,p=>[400+(p[0]-center)*1e-4,300-p[1]*1e-4,0],{left:-50,right:850,top:-50,bottom:650});
   expect(lines.flat().some(p=>Math.abs(p[0])<1500)).toBe(true);
  }
 });
});
