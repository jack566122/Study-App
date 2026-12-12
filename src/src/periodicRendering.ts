import {phasePeriod,periodicOrdinate,periodicPeriod,periodicRanges,periodicUnit,type PeriodicForm} from './periodicForm';
import {sampleTangent,type CurveClip} from './tangentCurve';
import type {Point3} from './plotRuntime';
type Arc={lo:number;hi:number;min:number;max:number;inverse:(v:number)=>number};
const half=Math.PI/2,clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
function arcs(kind:PeriodicForm['kind']):Arc[]{
 if(kind==='tan')return [{lo:-half,hi:half,min:-Infinity,max:Infinity,inverse:Math.atan}];
 if(kind==='sin')return [{lo:-half,hi:half,min:-1,max:1,inverse:Math.asin},{lo:half,hi:3*half,min:-1,max:1,inverse:v=>Math.PI-Math.asin(v)}];
 if(kind==='sin2')return [{lo:0,hi:half,min:0,max:1,inverse:v=>Math.asin(Math.sqrt(v))},{lo:half,hi:Math.PI,min:0,max:1,inverse:v=>Math.PI-Math.asin(Math.sqrt(v))}];
 if(kind==='csc2')return [{lo:0,hi:half,min:1,max:Infinity,inverse:v=>Math.asin(1/Math.sqrt(v))},{lo:half,hi:Math.PI,min:1,max:Infinity,inverse:v=>Math.PI-Math.asin(1/Math.sqrt(v))}];
 return [{lo:0,hi:half,min:1,max:Infinity,inverse:v=>Math.asin(1/v)},{lo:half,hi:Math.PI,min:1,max:Infinity,inverse:v=>Math.PI-Math.asin(1/v)},
  {lo:Math.PI,hi:3*half,min:-Infinity,max:-1,inverse:v=>Math.PI-Math.asin(1/v)},{lo:3*half,hi:2*Math.PI,min:-Infinity,max:-1,inverse:v=>2*Math.PI+Math.asin(1/v)}];
}
function unitValue(kind:PeriodicForm['kind'],t:number){const s=Math.sin(t);return kind==='sin'?s:kind==='sin2'?s*s:kind==='csc'?1/s:1/(s*s);}
function projection(range:[number,number],project:(p:Point3)=>Point3,clip:CurveClip){
 const origin=clip.origin??project([0,0,0]),n=project([range[0],0,0]),f=project([range[1],0,0]),extent=Math.max(1,range[1]-range[0]),y=project([0,extent,0]);
 const sx=clip.scale?.[0]??(f[0]-n[0])/(range[1]-range[0]),sy=clip.scale?.[1]??(y[1]-origin[1])/extent;
 return [sx,sy,...origin].every(Number.isFinite)&&sx!==0&&sy!==0&&n[1]===origin[1]&&y[0]===origin[0]?{origin,sx,sy}:undefined;
}
export function samplePeriodic(form:PeriodicForm,range:[number,number],project:(p:Point3)=>Point3,clip:CurveClip,tolerance:number):Point3[][]|undefined{
 if(periodicRanges(form).every(([lo,hi])=>Number.isFinite(lo)&&lo===hi))return;
 if(form.kind==='tan')return sampleTangent(form,range,project,clip,tolerance);
 const screen=projection(range,project,clip);if(!screen)return;
 const {origin,sx,sy}=screen,{a,b}=form,period=phasePeriod(form.kind),definitions=arcs(form.kind);
 const left=Math.max(range[0],Math.min((clip.left-origin[0])/sx,(clip.right-origin[0])/sx)),right=Math.min(range[1],Math.max((clip.left-origin[0])/sx,(clip.right-origin[0])/sx));
 const args=[a*left+b,a*right+b].sort((x,y)=>x-y),ys=[(clip.top-origin[1])/sy,(clip.bottom-origin[1])/sy].sort((x,y)=>x-y),lines:Point3[][]=[];
 if(left>=right)return lines;
 for(const arc of definitions){
  const first=Math.ceil((args[0]-arc.hi)/period),last=Math.floor((args[1]-arc.lo)/period),total=last-first+1;
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||total<=0)continue;
  const count=Math.min(total,Math.max(2,Math.ceil((clip.right-clip.left)*2/definitions.length)));
  for(let i=0;i<count;i++){
   const k=first+(count===total?i:Math.round(i*(total-1)/(count-1))),base=k*period,angleLo=args[0]-base,angleHi=args[1]-base;
   if(angleLo>=arc.hi||angleHi<=arc.lo)continue;
   let low=arc.min,high=arc.max;
   const increasing=arc.inverse(low)<arc.inverse(high);
   if(angleLo>arc.lo){const v=unitValue(form.kind,angleLo);if(increasing)low=Math.max(low,v);else high=Math.min(high,v);}
   if(angleHi<arc.hi){const v=unitValue(form.kind,angleHi);if(increasing)high=Math.min(high,v);else low=Math.max(low,v);}
   const values=[periodicOrdinate(form,low),periodicOrdinate(form,high)].sort((x,y)=>x-y),lo=Math.max(values[0],ys[0]),hi=Math.min(values[1],ys[1]);if(!(lo<hi))continue;
   const point=(y:number):Point3=>[(arc.inverse(clamp(periodicUnit(form,y),arc.min,arc.max))+base-b)/a,y,0],line:Point3[]=[point(lo)];let work=0;
   function refine(l:number,r:number,p:Point3,q:Point3,depth:number){
    const t=l/2+r/2,m=point(t),ps=project(p),qs=project(q),ms=project(m),dx=qs[0]-ps[0],dy=qs[1]-ps[1],length=Math.hypot(dx,dy);
    const error=length?Math.abs(dx*(ps[1]-ms[1])-(ps[0]-ms[0])*dy)/length:Math.hypot(ms[0]-ps[0],ms[1]-ps[1]);
    if(++work<128&&depth<16&&t!==l&&t!==r&&error>tolerance){refine(l,t,p,m,depth+1);refine(t,r,m,q,depth+1);}else line.push(q);
   }
   const knots=[lo,...[-2,-1,-.5,0,.5,1,2].map(v=>periodicOrdinate(form,v)).filter(y=>y>lo&&y<hi),hi].sort((x,y)=>x-y);
   for(let j=1;j<knots.length;j++)refine(knots[j-1],knots[j],point(knots[j-1]),point(knots[j]),0);
   if(line.every(p=>p.every(Number.isFinite))){if(line[0][0]>line.at(-1)![0])line.reverse();lines.push(line);}
  }
 }
 return lines.sort((p,q)=>p[0][0]-q[0][0]);
}
export function periodicBlend(pixelPeriod:number,stroke:number){
 if(pixelPeriod<=0)return 1;if(!Number.isFinite(pixelPeriod))return 0;
 const ratio=2*stroke/pixelPeriod,power=ratio**4;return Number.isFinite(power)?power/(1+power):1;
}
function union(intervals:[number,number][]):[number,number][]{
 const result:[number,number][]=[];for(const p of intervals.sort((a,b)=>a[0]-b[0])){const previous=result.at(-1);if(previous&&p[0]<=previous[1])previous[1]=Math.max(previous[1],p[1]);else result.push([...p]);}return result;
}
// Fraction of one period touched by the rectangular pixel/stroke footprint.
// Use inverse monotone intervals and union their wrapped phases, never a sampled guess.
export function periodicCoverage(f:PeriodicForm,low:number,high:number,pixelScaleX:number,stroke:number){
 const period=phasePeriod(f.kind),brush=stroke/2*Math.abs(f.a)/pixelScaleX,intervals:[number,number][]=[];
 if(f.vertical){
  // Clip before inversion: a pixel can straddle the boundary of the
  // transform's range, including zero for exponentials.
  const [[lower,upper]]=periodicRanges(f);
  low=Math.max(low,lower);high=Math.min(high,upper);
  if(low>high)return 0;
 }
 const v=[periodicUnit(f,low),periodicUnit(f,high)].sort((a,b)=>a-b);
 for(const arc of arcs(f.kind)){
  const lo=Math.max(v[0],arc.min),hi=Math.min(v[1],arc.max);if(lo>hi)continue;
  const phases=[arc.inverse(lo),arc.inverse(hi)].sort((a,b)=>a-b),length=phases[1]-phases[0]+2*brush;
  if(length>=period)return 1;
  const start=((phases[0]-brush)%period+period)%period,end=start+length;
  if(end>period)intervals.push([start,period],[0,end-period]);else intervals.push([start,end]);
 }
 return Math.min(1,union(intervals).reduce((sum,[lo,hi])=>sum+hi-lo,0)/period);
}
export type DensityStripe={left:number;right:number;top:number;bottom:number;opacity:number};
export function periodicDensityRows(f:PeriodicForm,clip:CurveClip,stroke:number):DensityStripe[]{
 if(!clip.scale||!clip.origin)return [];
 const [sx,sy]=clip.scale,origin=clip.origin;
 if(periodicBlend(periodicPeriod(f)*sx,stroke)<1/255)return [];
 const bands=union(periodicRanges(f).map(([lo,hi])=>{
  const y=[origin[1]+lo*sy,origin[1]+hi*sy].sort((a,b)=>a-b);
  return [Math.max(clip.top,y[0]-stroke/2),Math.min(clip.bottom,y[1]+stroke/2)] as [number,number];
 }).filter(([lo,hi])=>lo<hi)),rows:DensityStripe[]=[];
 for(const [top,bottom] of bands)for(let y=top;y<bottom;y+=1){
  const end=Math.min(bottom,y+1),values=[(y-stroke/2-origin[1])/sy,(end+stroke/2-origin[1])/sy].sort((a,b)=>a-b);
  const opacity=Math.round(periodicCoverage(f,values[0],values[1],sx,stroke)*255)/255;if(opacity===0)continue;
  const previous=rows.at(-1);if(previous&&previous.opacity===opacity&&previous.bottom===y)previous.bottom=end;
  else rows.push({left:clip.left,right:clip.right,top:y,bottom:end,opacity});
 }
 return rows;
}
