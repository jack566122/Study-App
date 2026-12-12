import type {ComplexValue} from './expansionModel';
import type {Shape} from './complexMapping';
export type Intervals=[number,number][];
export function intersectIntervals(a:Intervals,b:Intervals):Intervals{
 const intersections=a.flatMap(x=>b.map(y=>[Math.max(x[0],y[0]),Math.min(x[1],y[1])] as [number,number]).filter(x=>x[0]<=x[1]));
 intersections.sort((x,y)=>x[0]-y[0]||y[1]-x[1]);const result:Intervals=[];
 for(const interval of intersections){const last=result.at(-1);
  // Keep touching intervals separate: their shared endpoint may be excluded
  // by a strict condition. Remove contained/duplicate point intervals.
  if(last&&(interval[0]<last[1]||interval[1]<=last[1]))last[1]=Math.max(last[1],interval[1]);else result.push(interval);
 }return result;
}
export function linearIntervals(a:number,b:number,operator:string):Intervals{
 if(operator==='<'||operator==='≤'){a=-a;b=-b;}
 if(a===0)return b>=0?[[-Infinity,Infinity]]:[];
 return a>0?[[-b/a,Infinity]]:[[-Infinity,-b/a]];
}
export function diskIntervals(base:ComplexValue,step:ComplexValue,center:ComplexValue,radius:number,exterior=false):Intervals{
 const length=Math.hypot(step.re,step.im),ux=step.re/length,uy=step.im/length,dx=center.re-base.re,dy=center.im-base.im;
 const along=(dx*ux+dy*uy)/length,perpendicular=Math.abs(dx*uy-dy*ux);
 if(perpendicular>radius)return exterior?[[-Infinity,Infinity]]:[];
 const half=Math.sqrt(Math.max(0,(radius-perpendicular)*(radius+perpendicular)))/length;
 return exterior?[[-Infinity,along-half],[along+half,Infinity]]:[[along-half,along+half]];
}
export function shapeIntervals(base:ComplexValue,step:ComplexValue,shape:Shape):Intervals{
 if(shape.kind==='disk')return diskIntervals(base,step,shape.center,shape.width/2);
 const c=Math.cos(shape.angle),s=Math.sin(shape.angle),dx=base.re-shape.center.re,dy=base.im-shape.center.im;
 let ranges:Intervals=[[-Infinity,Infinity]];
 for(const [a,b,r] of [[step.re*c+step.im*s,dx*c+dy*s,shape.width/2],[-step.re*s+step.im*c,-dx*s+dy*c,shape.height/2]]){
  ranges=intersectIntervals(ranges,linearIntervals(a,b+r,'≥'));ranges=intersectIntervals(ranges,linearIntervals(-a,r-b,'≥'));
 }return ranges;
}
export function latticeContains(base:ComplexValue,step:ComplexValue,ranges:Intervals,contains:(z:ComplexValue)=>boolean){
 for(const [lo,hi] of ranges){
  const first=Math.ceil(lo),last=Math.floor(hi);if(first>last)continue;
  const near=Math.max(first,Math.min(last,0));
  for(const k of [near,Math.max(first,Math.min(last,near+1)),Math.max(first,Math.min(last,near-1))]){
   if(!Number.isFinite(k))continue;
   if(contains({re:base.re+step.re*k,im:base.im+step.im*k}))return true;
  }
 }return false;
}
