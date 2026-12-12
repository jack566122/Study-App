import type {MathObject} from './model';
import {compilePlot,sampleCurve,surfaceTriangles,type Point3} from './plotRuntime';
export function surfaceMesh(object:MathObject,window?:{x:[number,number];y:[number,number];segments:number}){
 const plot=compilePlot(object,'3d');
 if(plot.kind==='implicit'||plot.kind==='region')return {positions:surfaceTriangles(plot,4,32),lines:[] as Point3[][]};
 if(plot.kind==='parametric'&&object.plot?.kind==='parametric'&&object.plot.variables.length===1)return {positions:[],lines:sampleCurve(plot,plot.range,700)};
 const n=window?.segments??60,positions:number[]=[],points:Point3[][]=[],extent=4;
 const param=plot.kind==='parametric',range=param?plot.ranges:[window?.x??[-extent,extent],window?.y??[-extent,extent]],point=(i:number,j:number):Point3=>{
  const x=range[0][0]+(range[0][1]-range[0][0])*i/n,y=range[1][0]+(range[1][1]-range[1][0])*j/n;
  return param?plot.point(x,y):[x,y,plot.value(x,y)];
 };
 for(let j=0;j<=n;j++){points[j]=[];for(let i=0;i<=n;i++)points[j][i]=point(i,j);}
 const finite=(p:Point3)=>p.every(Number.isFinite);
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const a=points[j][i],b=points[j][i+1],c=points[j+1][i],d=points[j+1][i+1],mid=point(i+.5,j+.5);
  if(![a,b,c,d,mid].every(finite))continue;
  // Do not bridge poles/large jumps between finite endpoints.
  if(mid.some((value,k)=>Math.abs(value-(a[k]+b[k]+c[k]+d[k])/4)>1))continue;
  positions.push(...a,...b,...c,...b,...d,...c);
 }
 return {positions,lines:[] as Point3[][]};
}
