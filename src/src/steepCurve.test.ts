import {describe,it,expect} from 'vitest';
import {compilePlot,sampleCurve,type Point3} from './plotRuntime';
const clip={left:-80,right:470,top:-80,bottom:924};
function draw(source:string,center:number,scale:number,offset=.17){
 const plot=compilePlot({id:'f',name:'f',expression:source,visible:true,color:'#fff'},'2d');
 let calls=0;const fn=plot.point;plot.point=x=>{calls++;return fn(x);};
 const project=(p:Point3):Point3=>[195+(p[0]-offset)*scale,422-(p[1]-center)*scale,0];
 const lines=sampleCurve(plot,[offset-275/scale,offset+275/scale],275,.6,project,clip);
 return {lines,calls,project};
}
describe('general steep-branch screen sampling',()=>{
 it.each(['1/x^2','1/(x-.137)^2','1/(x-.137)^4','exp(1/(x-.137)^2)','e^(1/(x-.137)^2)','1/(sin(x)^2+x^2)'])('retains narrow positive branches of %s while zooming out',source=>{
  for(const scale of [1e-3,1e-5,1e-9])for(const offset of [.17,-.29,1.31]){
   const {lines,calls,project}=draw(source,0,scale,offset);
   expect(lines.flat().some(p=>project(p)[1]<=0),`${source} scale ${scale}, offset ${offset}`).toBe(true);
   expect(calls).toBeLessThan(12000);
  }
 });
 it.each(['1/x^2','1/(x-.137)^2','1/(x-.137)^4'])('keeps BOTH branches of %s at far positive heights',source=>{
  const pole=source==='1/x^2'?0:.137;
  for(const center of [1e6,1e10]){
   const {lines,calls,project}=draw(source,center,60);
   for(const sign of [-1,1]){
    const points=lines.flat().filter(p=>(p[0]-pole)*sign>0).map(project);
    expect(points.length).toBeGreaterThan(1);
    expect(Math.min(...points.map(p=>p[1]))).toBeLessThanOrEqual(0);
    expect(Math.max(...points.map(p=>p[1]))).toBeGreaterThanOrEqual(844);
   }
   expect(calls).toBeLessThan(7000);
  }
 });

 it('finds a narrow defined branch between undefined samples',()=>{
  const {lines}=draw('1/sqrt(.000001-(x-.137)^2)',0,.001);
  expect(lines.flat().length).toBeGreaterThan(1);
  expect(lines.flat().every(p=>Math.abs(p[0]-.137)<=.0010000001)).toBe(true);
 });
 it('matches actual function points within screen tolerance at ordinary scales',()=>{
  for(const source of ['1/(x-.137)^2','1/(x-.137)^4','exp(x)','exp(x)-x','x^2','x^3','x^4','sqrt(x)','x^(1/3)','sin(x)+x']){
   const {lines,project}=draw(source,0,60);const segments=lines.flatMap(line=>line.slice(1).map((p,i)=>[project(line[i]),project(p)]));
   const plot=compilePlot({id:'f',name:'f',expression:source,visible:true,color:'#fff'},'2d');
   for(let i=0;i<1500;i++){
    const p=project(plot.point(-4.4+9*i/1499));if(!p.every(Number.isFinite)||p[1]<0||p[1]>844)continue;
    const distance=Math.min(...segments.map(([a,b])=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)||0));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);}));
    expect(distance,source).toBeLessThan(.9);
   }
  }
 });
 it('does not bridge poles, invalid domains or finite jumps',()=>{
  for(const source of ['1/(x-.137)','1/(x-.137)^2','sqrt(x-.137)','floor(x)']){
   const {lines}=draw(source,0,60);
   for(const line of lines)for(let i=1;i<line.length;i++){
    if(source.startsWith('1/'))expect(line[i-1][0]<.137&&line[i][0]>.137).toBe(false);
    if(source.startsWith('sqrt'))expect(line[i][0]).toBeGreaterThanOrEqual(.137);
    if(source==='floor(x)')expect(line[i][1]).toBeCloseTo(line[i-1][1],8);
   }
  }
 });
});
