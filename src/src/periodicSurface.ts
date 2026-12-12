import {surfaceStripBuilder,type SurfaceVertex} from './surfaceStrip';
import type {Point3} from './plotRuntime';

export type PeriodicSurfaceProfile={axis:Point3;kind:'tangent'|'secant';order:number;scale:number;offset:number};
type Range=[number,number];
const sorted=(a:number,b:number):Range=>[Math.min(a,b),Math.max(a,b)];

export function samplePeriodicSurface(profile:PeriodicSurfaceProfile,x:Range,y:Range,height:Range,tolerance?:number,separation=0){
 const {axis,kind,order,scale,offset}=profile,[a,b]=axis,length=Math.hypot(a,b);
 const builder=surfaceStripBuilder(axis,x,y),{minimum,maximum}=builder;
 const triangles:SurfaceVertex[]=[];
 if(![minimum,maximum].every(Number.isFinite))return {triangles,error:Infinity};
 let first=Math.ceil((minimum-Math.PI/2)/Math.PI),last=Math.floor((maximum+Math.PI/2)/Math.PI),error=0;
 // Bound unresolved far-field work. Keep neighbouring complete branches,
 // and report the resolution limit instead of joining or stretching them.
 const maxBranches=tolerance===undefined?32:4096;
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last))return {triangles,error:Infinity};
 if(last-first+1>maxBranches){
  const center=Math.floor((first+last)/2);first=center-maxBranches/2;last=first+maxBranches-1;error=Infinity;
 }
 for(let branch=first;branch<=last;branch++){
  const center=branch*Math.PI,amplitude=scale*(kind==='secant'&&order%2&&Math.abs(branch%2)===1?-1:1);
  const sides=kind==='secant'||order%2===0?[-1,1]:[0];
  for(const side of sides){
   const left=center+(side===1?0:-Math.PI/2),right=center+(side===-1?0:Math.PI/2);
   const gap=separation*length;
   const lo=Math.max(minimum,left+(side===1?0:gap)),hi=Math.min(maximum,right-(side===-1?0:gap));
   if(!(lo<hi))continue;
   const rAt=(u:number)=>{
    const pole=u===left&&side!==1||u===right&&side!==-1;
    if(kind==='secant')return pole?Infinity:1/Math.cos(u-center);
    if(side===0)return u===left?-Infinity:u===right?Infinity:Math.tan(u-center);
    return pole?Infinity:Math.abs(Math.tan(u-center));
   };
   const inverse=(r:number)=>center+(kind==='secant'?side*Math.acos(1/r):(side||1)*Math.atan(r));
   const root=(z:number)=>order%2?Math.sign(z)*Math.abs(z)**(1/order):z>=0?z**(1/order):NaN;
   let [low,high]=sorted((height[0]-offset)/amplitude,(height[1]-offset)/amplitude);
   const nonnegative=kind==='secant'||side!==0;
   low=Math.max(low,kind==='secant'?1:nonnegative?0:-Infinity);
   if(high<low)continue;
   const range=sorted(rAt(lo),rAt(hi));
   const start=Math.asinh(Math.max(range[0],root(low))),end=Math.asinh(Math.min(range[1],root(high)));
   if(!Number.isFinite(start)||!Number.isFinite(end)||!(start<end))continue;
   const uAt=(q:number)=>q===Math.asinh(rAt(lo))?lo:q===Math.asinh(rAt(hi))?hi:inverse(Math.sinh(q));
   const zAt=(q:number)=>{
    const r=Math.sinh(q);
    return r===0?offset:offset+Math.sign(amplitude)*(Math.sign(r)**order)*Math.exp(Math.log(Math.abs(amplitude))+order*Math.log(Math.abs(r)));
   };
   const logSlope=(q:number)=>{
    const r=Math.abs(Math.sinh(q));
    if(kind==='secant')return Math.log(Math.abs(amplitude)*length*order)+order*Math.log(r)+Math.log(Math.sqrt(Math.max(0,(r-1)*(r+1))));
    return Math.log(Math.abs(amplitude)*length*order)+(order===1?0:(order-1)*Math.log(r))+Math.log1p(r*r);
   };
   function vertex(px:number,py:number,q:number):SurfaceVertex{
    const slope=logSlope(q),inv=Math.exp(-Math.abs(slope)),norm=Math.hypot(1,inv);
    const horizontal=-(slope>=0?1:inv)/norm*Math.sign(amplitude)*(side||1);
    return {point:[px,py,Math.max(height[0],Math.min(height[1],zAt(q)))],normal:[a/length*horizontal,b/length*horizontal,(slope>=0?inv:1)/norm]};
   }
   let refinements=0;
   const refine=(q0:number,q1:number,depth:number)=>{
    const u0=uAt(q0),u1=uAt(q1),dx=(u1-u0)/length,dz=zAt(q1)-zAt(q0),norm=Math.hypot(dx,dz);
    const deviation=norm?Math.max(...[.25,.5,.75].map(t=>{
     const q=q0*(1-t)+q1*t;
     return Math.abs(dx/norm*(zAt(q)-zAt(q0))-dz/norm*((uAt(q)-u0)/length));
    })):0;
    if(tolerance!==undefined&&deviation>tolerance&&depth<14&&refinements<192){
     const mid=q0/2+q1/2;refinements++;refine(q0,mid,depth+1);refine(mid,q1,depth+1);
    }else{
     error=Math.max(error,deviation);
     triangles.push(...builder.strip({u:u0,t:q0},{u:u1,t:q1},u=>Math.asinh(rAt(u)),vertex));
    }
   };
   // Shared parameter levels give every neighbouring chunk identical cuts.
   // Allocate detail around the change in normal, even for tiny amplitudes.
   const base=kind==='secant'?Math.asinh(1):0;
   let lowQ=base,highQ=Math.max(base+1,-Math.log(Math.abs(amplitude)*length)/(order+1)+4);
   for(let i=0;i<32;i++){const q=(lowQ+highQ)/2;if(logSlope(q)>0)highQ=q;else lowQ=q;}
   const bend=(lowQ+highQ)/2,knots=[start];
   const levels=new Set<number>();
   if(tolerance===undefined){
    for(const sign of nonnegative?[1]:[-1,1])for(let i=-64;i<=64;i++){
     const q=sign*(bend+i/8);
     if(q>start&&q<end)levels.add(q);
    }
   }else for(const q of [-bend,0,bend])if(q>start&&q<end)levels.add(q);
   knots.push(...[...levels].sort((a,b)=>a-b),end);
   for(let i=1;i<knots.length;i++)refine(knots[i-1],knots[i],0);
  }
 }
 return {triangles,error};
}
