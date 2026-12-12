import {periodicForm} from './periodicForm';
import type {ParameterValues} from './expression';
import type {Point3} from './plotRuntime';
export type TangentForm={a:number;b:number;c:number;d:number};
export function tangentForm(source:string,parameters:ParameterValues={}):TangentForm|undefined{const f=periodicForm(source,parameters);if(f?.kind==='tan'){const {a,b,c,d}=f;return {a,b,c,d};}}

export type CurveClip={left:number;right:number;top:number;bottom:number;origin?:[number,number];scale?:[number,number]};
export function sampleTangent(form:TangentForm,range:[number,number],project:(p:Point3)=>Point3,clip:CurveClip,tolerance:number):Point3[][]|undefined{
 const origin=clip.origin??project([0,0,0]);
 // Use a viewport-sized baseline: unit differences vanish at very small scales.
 const extent=Math.max(1,Math.abs(range[1]-range[0])),xNear=project([range[0],0,0]),xFar=project([range[1],0,0]),yFar=project([0,extent,0]);
 const sx=clip.scale?.[0]??(xFar[0]-xNear[0])/(range[1]-range[0]),sy=clip.scale?.[1]??(yFar[1]-origin[1])/extent;
 if(![sx,sy,...origin].every(Number.isFinite)||sx===0||sy===0||xNear[1]!==origin[1]||yFar[0]!==origin[0])return;
 const {a,b,c,d}=form;
 const xs=[(clip.left-origin[0])/sx,(clip.right-origin[0])/sx];
 const left=Math.max(Math.min(...range),Math.min(...xs)),right=Math.min(Math.max(...range),Math.max(...xs));
 if(left>=right)return [];
 const ys=[(clip.top-origin[1])/sy,(clip.bottom-origin[1])/sy].sort((x,y)=>x-y),args=[a*left+b,a*right+b].sort((x,y)=>x-y);
 const first=Math.ceil((args[0]-Math.PI/2)/Math.PI),last=Math.floor((args[1]+Math.PI/2)/Math.PI),total=last-first+1;
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||total<=0)return [];
 // Beyond display resolution, sample actual independent branches evenly over the entire view.
 const slots=Math.min(total,Math.max(2,Math.ceil((clip.right-clip.left)*2))),lines:Point3[][]=[];
 for(let i=0;i<slots;i++){
  const k=first+(slots===total?i:Math.round(i*(total-1)/(slots-1))),base=k*Math.PI;
  const angleLo=args[0]-base,angleHi=args[1]-base;if(angleLo>=Math.PI/2||angleHi<=-Math.PI/2)continue;
  let lo=ys[0],hi=ys[1];
  if(angleLo>-Math.PI/2){const y=c*Math.tan(angleLo)+d;if(c>0)lo=Math.max(lo,y);else hi=Math.min(hi,y);}
  if(angleHi<Math.PI/2){const y=c*Math.tan(angleHi)+d;if(c>0)hi=Math.min(hi,y);else lo=Math.max(lo,y);}
  if(!(lo<hi))continue;
  // Parameterize by the visible height, preserving exact clipped endpoints even
  // when atan rounds close to a pole. Never round-trip atan back through tan.
  const point=(y:number):Point3=>[(Math.atan((y-d)/c)+base-b)/a,y,0];
  const start=point(lo),end=point(hi),line:Point3[]=[start];let work=0;
  if(Math.abs((end[0]-start[0])*sx)>tolerance){
   function refine(l:number,r:number,p:Point3,q:Point3,depth:number){
    const t=l/2+r/2,m=point(t),ps=project(p),qs=project(q),ms=project(m);
    const dx=qs[0]-ps[0],dy=qs[1]-ps[1],length=Math.hypot(dx,dy);
    const error=length?Math.abs(dx*(ps[1]-ms[1])-(ps[0]-ms[0])*dy)/length:Math.hypot(ms[0]-ps[0],ms[1]-ps[1]);
    if(++work<128&&depth<16&&t!==l&&t!==r&&error>tolerance){refine(l,t,p,m,depth+1);refine(t,r,m,q,depth+1);}else line.push(q);
   }
   // Include inflection and its neighborhoods: large viewport heights must not
   // hide the horizontal bend around y=d between far-away height samples.
   const knots=[lo,...[d-Math.abs(c),d,d+Math.abs(c)].filter(y=>y>lo&&y<hi),hi].sort((x,y)=>x-y);
   for(let j=1;j<knots.length;j++)refine(knots[j-1],knots[j],point(knots[j-1]),point(knots[j]),0);
  }else line.push(end);
  if(line.every(p=>p.every(Number.isFinite))){if(a*c<0)line.reverse();lines.push(line);}
 }
 return lines.sort((p,q)=>p[0][0]-q[0][0]);
}
