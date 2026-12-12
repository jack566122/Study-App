import {compileExpression} from './math';
import {compileCurveBounds,type CurveBounder} from './curveBounds';
import {periodicForm,compatiblePeriodicDomain,type PeriodicForm} from './periodicForm';
import {samplePeriodic} from './periodicRendering';
import {tangentForm,sampleTangent,type TangentForm,type CurveClip} from './tangentCurve';
import {logarithmForm,sampleLogarithm,type LogarithmForm} from './logarithmCurve';
import {compileSurfaceProfile,type SurfaceProfile} from './surfaceProfile';
import {expressionTokens,freeVariables,type ParameterValues} from './expression';
import {formatExpressionDisplay} from './expressionDisplay';
import type {MathObject,View} from './model';
import {chordError} from './curveSampling';
export type Point3=[number,number,number];
export type CompiledPlot={bounds?:CurveBounder;periodic?:PeriodicForm;tangent?:TangentForm;logarithm?:LogarithmForm;surfaceProfile?:SurfaceProfile;kind:'explicit'|'implicit'|'region'|'parametric'|'polar';value:(x:number,y?:number)=>number;residual:(x:number,y:number,z?:number)=>number;contains:(x:number,y:number,z?:number)=>boolean;point:(t:number,u?:number)=>Point3;range:[number,number];ranges:[number,number][];source:string};
const clean=(s:string)=>s.replace(/＝/g,'=').replace(/≤/g,'<=').replace(/≥/g,'>=').replace(/≠/g,'!=').trim();
export function compileDomain(source:string,parameters:ParameterValues={},independent=['x','y','z']):(x:number,y?:number,z?:number)=>boolean {
 const text=clean(source).replace(/且|∧/g,'&&').replace(/或|∨/g,'||').replace(/[,，;]/g,'&&');
 const ors=text.split(/\|\|/).map(or=>or.split(/&&/).map(raw=>{
  const parts=raw.trim().split(/(<=|>=|!=|<|>|=)/);if(parts.length<3||parts.length%2!==1)throw Error('定义域请使用比较式，例如 x<0 或 0<=x<=2');
  const terms=parts.filter((_,i)=>i%2===0);for(const s of terms)if(freeVariables(s,independent).some(n=>parameters[n]===undefined))throw Error('定义域中存在未设置的参数');
  const fns=terms.map(s=>compileExpression(s,parameters)),ops=parts.filter((_,i)=>i%2===1);
  return (x:number,y=0,z=0)=>{const values=fns.map(f=>f(x,y,z));return values.every(Number.isFinite)&&ops.every((op,i)=>op==='<'?values[i]<values[i+1]:op==='>'?values[i]>values[i+1]:op==='<='?values[i]<=values[i+1]:op==='>='?values[i]>=values[i+1]:op==='!='?values[i]!==values[i+1]:values[i]===values[i+1]);};
 }));return (x,y=0,z=0)=>ors.some(and=>and.every(f=>f(x,y,z)));
}
export function relationSource(expression:string,view:View){
 const s=clean(expression),parts=s.split(/(<=|>=|!=|<|>|=)/);
 if(parts.length===1){const tokens=expressionTokens(s),implicit=view==='3d'?tokens.includes('z'):view==='2d'?tokens.includes('y'):false;return {kind:implicit?'implicit' as const:'explicit' as const,source:implicit?s:s,operator:'',left:s,right:'0'};}
 if(parts.length!==3||!parts[0]||!parts[2])throw Error('请输入一个完整关系式，例如 x^2+y^2=4');
 const [left,operator,right]=parts,target=view==='3d'?'z':'y';
 const declaredName=view==='2d'&&operator==='='?left.trim().match(/^([a-z])\s*\(\s*x\s*\)$/i)?.[1]:undefined;
 const namedFunction=declaredName&&!['e','x','z'].includes(declaredName.toLowerCase());
 if(operator==='='&&(left.trim()===target||namedFunction)&&!expressionTokens(right).includes(target))return {kind:'explicit' as const,source:right,operator,left,right};
 if(operator==='='&&right.trim()===target&&!expressionTokens(left).includes(target))return {kind:'explicit' as const,source:left,operator,left,right};
 return {kind:operator==='='?'implicit' as const:'region' as const,source:`(${left})-(${right})`,operator,left,right};
}
export function plotParameters(object:MathObject,view:View):string[]{
 const p=object.plot,independent=p?.kind==='parametric'?p.variables:p?.kind==='polar'||view==='polar'?['θ','t']:view==='3d'?['x','y','z']:['x','y'];
 const sources=p?.kind==='piecewise'?p.branches.flatMap(b=>[b.expression,...clean(b.domain).split(/<=|>=|!=|<|>|=|&&|\|\||[,，;]|且|或|∧|∨/)]):p?.kind==='parametric'?p.expressions:[view==='polar'?object.expression.replace(/^r\s*[=＝]\s*/,''):relationSource(object.expression,view).source];
 return [...new Set([...sources.flatMap(s=>freeVariables(s,independent)),...(object.restrictions??[]).flatMap(r=>plotParameters({...object,expression:r.expression,plot:r.plot,restrictions:undefined},view))])].sort();
}
export function validatePlot(object:MathObject,view:View){
 const p=object.plot;
 if(p?.kind==='piecewise'&&(!Array.isArray(p.branches)||p.branches.length<1||p.branches.length>30||p.branches.some(b=>typeof b.expression!=='string'||typeof b.domain!=='string'||b.expression.length>499||b.domain.length>200)))throw Error('分段定义不正确');
 if(p?.kind==='parametric'&&(!Array.isArray(p.expressions)||p.expressions.length!==(view==='3d'?3:2)||!Array.isArray(p.variables)||p.variables.length<1||p.variables.length>2||p.variables.some(v=>!['t','u','v'].includes(v))||new Set(p.variables).size!==p.variables.length||p.ranges?.length!==p.variables.length))throw Error('参数方程定义不正确');
 if(p&& !['piecewise','parametric','polar'].includes(p.kind))throw Error('未知绘图类型');
 const ranges=p?.kind==='parametric'?p.ranges:p?.kind==='polar'?[p.range]:[];
 if(ranges.some(r=>!Array.isArray(r)||r.length!==2||!r.every(Number.isFinite)||r[0]>=r[1]||Math.max(...r.map(Math.abs))>10000||r[1]-r[0]>2000))throw Error('参数范围必须递增，长度不超过 2000');
 const params=Object.fromEntries(plotParameters(object,view).map(n=>[n,object.parameters?.[n]??1]));compilePlot({...object,parameters:params},view);return params;
}
export function compilePlot(object:MathObject,view:View):CompiledPlot {
 const result=compileUnrestricted(object,view);
 if(result.kind==='explicit'&&!object.plot&&view==='2d'){
  if(!object.restrictions?.length)result.bounds=compileCurveBounds(result.source,object.parameters,true);
  const profile=periodicForm(result.source,object.parameters);
  if(profile&&(object.restrictions??[]).every(r=>{if(r.plot||r.differentiable)return false;const guard=periodicForm(relationSource(r.expression,view).source,object.parameters);return guard&&compatiblePeriodicDomain(profile,guard);}))result.periodic=profile;
  if(!object.restrictions?.length){
   result.tangent=tangentForm(result.source,object.parameters);
   result.logarithm=logarithmForm(result.source,object.parameters);
  }
 }
 if(!object.restrictions?.length){
  if(view==='3d'&&result.kind==='explicit'&&!object.plot)result.surfaceProfile=compileSurfaceProfile(result.source,object.parameters);
  return result;
 }
 const guards=object.restrictions.map(r=>({plot:compileUnrestricted({...object,expression:r.expression,plot:r.plot,restrictions:undefined},view),variable:r.differentiable}));
 const regular=(fn:(offset:number)=>number,h:number)=>{
  const v=fn(0),a=fn(-h),b=fn(h),c=fn(-h/2),d=fn(h/2);if(![v,a,b,c,d].every(Number.isFinite))return false;
  const left=(v-a)/h,right=(b-v)/h,half=(d-c)/h,tolerance=.005*(1+Math.max(Math.abs(left),Math.abs(right)));
  return Math.abs(left-right)<tolerance&&Math.abs(half-(left+right)/2)<tolerance;
 };
 const validPoint=(t:number,u=0)=>guards.every(g=>{
  if(!g.plot.point(t,u).every(Number.isFinite))return false;if(!g.variable)return true;
  const second=object.plot?.kind==='parametric'&&object.plot.variables.indexOf(g.variable)===1,h=1e-5*Math.max(1,Math.abs(second?u:t));
  return [0,1,2].every(i=>regular(d=>g.plot.point(t+(second?0:d),u+(second?d:0))[i],h));
 });
 return {...result,point:(t,u=0)=>validPoint(t,u)?result.point(t,u):[NaN,NaN,NaN],value:(x,y=0)=>guards.every(g=>Number.isFinite(g.plot.value(x,y))&&(!g.variable||regular(d=>g.plot.value(x+(g.variable==='y'?0:d),y+(g.variable==='y'?d:0)),1e-5*Math.max(1,Math.abs(g.variable==='y'?y:x)))))?result.value(x,y):NaN};
}
function compileUnrestricted(object:MathObject,view:View):CompiledPlot {
 const params=object.parameters??{},p=object.plot,ranges:[number,number][]=p?.kind==='parametric'?p.ranges:p?.kind==='polar'?[p.range]:[[0,2*Math.PI]];
 const base={range:ranges[0],ranges,source:object.expression};
 if(p?.kind==='parametric'){
  const functions=p.expressions.map(s=>{expressionTokens(s);return s;});
  // Compile once with a mutable private parameter context; no object/project mutation.
  const values={...params},fns=functions.map(s=>compileExpression(s,values));
  const point=(t:number,u=0):Point3=>{values[p.variables[0]]=t;if(p.variables[1])values[p.variables[1]]=u;return [fns[0](0),fns[1](0),fns[2]?.(0)??0];};
  return {...base,kind:'parametric',point,value:t=>point(t)[1],residual:()=>NaN,contains:()=>false};
 }
 if(view==='polar'||p?.kind==='polar'){
  const s=object.expression.replace(/^r\s*[=＝]\s*/,''),values={...params,θ:0,t:0},fn=compileExpression(s,values),value=(t:number)=>{values.θ=t;values.t=t;return fn(t);};
  return {...base,kind:'polar',source:s,value,point:t=>{const r=value(t);return [r*Math.cos(t),r*Math.sin(t),0];},residual:()=>NaN,contains:()=>false};
 }
 if(p?.kind==='piecewise'){
  const branches=p.branches.map(b=>({fn:compileExpression(b.expression,params),test:compileDomain(b.domain,params)}));
  const value=(x:number,y=0)=>{const branch=branches.find(b=>b.test(x,y));return branch?branch.fn(x,y):NaN;};
  return {...base,kind:'explicit',value,residual:(x,y,z=0)=>view==='3d'?z-value(x,y):y-value(x),contains:()=>false,point:t=>[t,value(t),0]};
 }
 const r=relationSource(object.expression,view),fn=compileExpression(r.source,params);
 if(r.kind==='explicit')return {...base,kind:'explicit',source:r.source,value:fn,residual:(x,y,z=0)=>view==='3d'?z-fn(x,y):y-fn(x),contains:()=>false,point:t=>[t,fn(t),0]};
 return {...base,kind:r.kind,source:r.source,value:x=>fn(x,0),residual:fn,contains:r.kind==='region'?compileDomain(clean(object.expression),params):()=>false,point:()=>[NaN,NaN,NaN]};
}
export function objectLabel(object:MathObject,view:View,formatted=true){
 const f=formatted?formatExpressionDisplay:(s:string)=>s,p=object.plot;
 if(p?.kind==='piecewise')return `${view==='3d'?'z':object.name+'(x)'} = { ${p.branches.map(b=>`${f(b.expression)}, ${b.domain}`).join(' ; ')} }`;
 if(p?.kind==='parametric')return p.expressions.map((s,i)=>`${['x','y','z'][i]}(${p.variables.join(',')}) = ${f(s)}`).join('; ');
 if(view==='polar'||p?.kind==='polar')return `r = ${f(object.expression.replace(/^r\s*=/,''))}`;
 try{const r=relationSource(object.expression,view);return (r.kind==='explicit'?`${view==='3d'?'z':object.name+'(x)'} = ${f(r.source)}`:f(object.expression))+ (object.operation==='antiderivative'?' + C':'');}catch{return object.expression;}
}
// Adaptive midpoint checks reject both poles and finite jumps instead of drawing bridges.
export function sampleCurve(plot:Pick<CompiledPlot,'kind'|'point'|'bounds'|'periodic'|'tangent'|'logarithm'>,range:[number,number],count=600,tolerance=.012,project?:(point:Point3)=>Point3,clip?:CurveClip,anchors?:readonly {x:number;y:number}[]):Point3[][]{
 const pinned=new Map(anchors?.map(({x,y})=>[x,y]));
 if(!pinned.size&&plot.periodic&&project&&clip){const lines=samplePeriodic(plot.periodic,range,project,clip,tolerance);if(lines)return lines;}
 if(!pinned.size&&plot.tangent&&project&&clip){const lines=sampleTangent(plot.tangent,range,project,clip,tolerance);if(lines)return lines;}
 if(!pinned.size&&plot.logarithm&&project&&clip){const lines=sampleLogarithm(plot.logarithm,range,project,clip,tolerance);if(lines)return lines;}
 const lines:Point3[][]=[];let current:Point3[]=[];
 const bounder=project&&clip?plot.bounds:undefined;
 const originY=clip?.origin?.[1]??project?.([0,0,0])[1]??0,scaleY=clip?.scale?.[1]??(project?project([0,1,0])[1]-originY:1);
 const visibleY=clip&&scaleY?[ (clip.top-originY)/scaleY,(clip.bottom-originY)/scaleY ].sort((a,b)=>a-b):undefined;
 // Bound refinement independently of coordinate magnitude on mobile devices.
 const budget=project?Math.max(12000,Math.min(3000,count)*40):Infinity;let evaluations=0,ceiling=budget;
 const point=(t:number):Point3=>{
  if(++evaluations>ceiling)return [NaN,NaN,NaN];
  const p=plot.point(t),y=pinned.get(t);
  return y!==undefined&&Number.isFinite(p[1])?[p[0],y,p[2]]:p;
 };
 const finite=(p:Point3)=>p.every(Number.isFinite)&&(Boolean(project)||p.every(v=>Math.abs(v)<1e7));
 const flush=()=>{if(current.length>1)lines.push(current);current=[];};
 // Clip only accepted continuous chords; keep boundary intersections in world space.
 function emit(pa:Point3,pb:Point3,a:Point3,b:Point3){
  let lo=0,hi=1;
  if(project&&clip){
   for(const [axis,min,max] of [[0,clip.left,clip.right],[1,clip.top,clip.bottom]]){
    const delta=b[axis]-a[axis];
    if(delta===0){if(a[axis]<min||a[axis]>max){flush();return;}continue;}
    const t1=(min-a[axis])/delta,t2=(max-a[axis])/delta;
    lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));
    if(lo>hi){flush();return;}
   }
  }
  const at=(t:number):Point3=>pa.map((v,i)=>v*(1-t)+pb[i]*t) as Point3;
  if(lo>0)flush();if(!current.length)current.push(at(lo));current.push(at(hi));if(hi<1)flush();
 }
 function join(a:number,b:number,pa:Point3,pb:Point3,depth:number){
  if(evaluations>=ceiling){flush();return;}
  const enclosure=bounder?.(a,b);
  // Unlike a few offscreen samples, an enclosing range can safely reject a
  // whole interval, including invalid domains and overflow beyond the view.
  if(enclosure&&visibleY&&(enclosure.lo>enclosure.hi||enclosure.lo>visibleY[1]||enclosure.hi<visibleY[0])){flush();return;}
  const mid=a/2+b/2,pm=point(mid);
  if(!finite(pa)||!finite(pb)||!finite(pm)){
   // A range guard can also reveal a tiny valid island between invalid samples.
   // Proven empty intervals were rejected above; unknown cases stay budgeted.
   if(project&&depth<(clip?128:12)&&mid!==a&&mid!==b&&(enclosure?enclosure.lo<=enclosure.hi:[pa,pm,pb].some(finite))){join(a,mid,pa,pm,depth+1);join(mid,b,pm,pb,depth+1);}else flush();return;
  }
  const aScreen=project?project(pa):pa,bScreen=project?project(pb):pb,mScreen=project?project(pm):pm;
  if(!finite(aScreen)||!finite(bScreen)||!finite(mScreen)){
   if(project&&depth<(clip?128:12)&&mid!==a&&mid!==b&&(enclosure?enclosure.lo<=enclosure.hi:[aScreen,mScreen,bScreen].some(finite))){join(a,mid,pa,pm,depth+1);join(mid,b,pm,pb,depth+1);}else flush();return;
  }
  if(project&&clip){
   const outside=(points:Point3[])=>points.every(p=>p[0]<clip.left)||points.every(p=>p[0]>clip.right)||points.every(p=>p[1]<clip.top)||points.every(p=>p[1]>clip.bottom);
   if(!enclosure&&outside([aScreen,mScreen,bScreen])){
    const q1=project(point(a*.75+b*.25)),q3=project(point(a*.25+b*.75));
    if(finite(q1)&&finite(q3)){
     const probes=[aScreen,q1,mScreen,q3,bScreen];
     // A same-side test alone loses narrow visible vertices between probes.
     // Retain a curvature margin before deciding an entire segment is safely offscreen.
     const bend=(axis:number)=>Math.max(...probes.map((p,i)=>Math.abs(p[axis]-(aScreen[axis]*(1-i/4)+bScreen[axis]*(i/4)))));
     const beyond=(axis:number,edge:number,sign:number)=>Math.min(...probes.map(p=>(p[axis]-edge)*sign))>4*bend(axis)+tolerance;
     const deltas=probes.slice(1).map((p,i)=>p[1]-probes[i][1]);
     // A reversal can hide a pole's thin visible branch between offscreen probes.
     const monotoneY=deltas.every(d=>d>=0)||deltas.every(d=>d<=0);
     if(beyond(0,clip.left,-1)||beyond(0,clip.right,1)||(monotoneY&&(beyond(1,clip.top,-1)||beyond(1,clip.bottom,1)))){flush();return;}
    }
   }
  }
  let error=Math.hypot(...mScreen.map((v,i)=>v-(aScreen[i]/2+bScreen[i]/2))),distance=Math.hypot(...bScreen.map((v,i)=>v-aScreen[i]));
  if(enclosure&&project&&clip){
   const low=Math.min(pa[1],pm[1],pb[1]),high=Math.max(pa[1],pm[1],pb[1]);
   // A finite chord cannot cross a pole. Range information also detects a
   // narrow spike missed by every midpoint sample in a large x interval.
   if(!enclosure.continuous)error=Infinity;
   else if(enclosure.lo<low-tolerance/Math.abs(scaleY)||enclosure.hi>high+tolerance/Math.abs(scaleY)){
    error=Infinity;
    const slope=!pinned.has(a)&&!pinned.has(b)?bounder?.slope?.(a,b):undefined;
    if(slope?.continuous&&slope.lo<=slope.hi&&Number.isFinite(slope.lo)&&Number.isFinite(slope.hi)){
     const monotone=slope.lo>=0||slope.hi<=0;
     if(monotone&&(Math.max(aScreen[1],bScreen[1])<clip.top||Math.min(aScreen[1],bScreen[1])>clip.bottom)){flush();return;}
     // For f′ in [lo, hi], the difference from its secant is bounded
     // by (b-a)(hi-lo)/4. A monotone curve projects within the chord.
     const verticalError=(b-a)*((slope.hi-slope.lo)*.25)*Math.abs(scaleY);
     const factor=monotone&&distance>0&&Number.isFinite(distance)?Math.abs(bScreen[0]-aScreen[0])/distance:1;
     const screenError=verticalError*factor;
     if(Number.isFinite(screenError))error=Math.max(screenError,chordError(mScreen,aScreen,bScreen));
    }
   }else if(error>tolerance){
    // Measure geometric distance, not parameter speed: steep continuous
    // curves may be almost perfectly straight on screen despite huge dy/dx.
    if(aScreen[0]!==bScreen[0]||aScreen[1]!==bScreen[1]){
     const probes=[mScreen,project(point(a*.75+b*.25)),project(point(a*.25+b*.75))];
     error=Math.max(...probes.map(p=>finite(p)?chordError(p,aScreen,bScreen):Infinity));
    }
   }
  }
  if(project&&error<=tolerance&&(plot.kind==='parametric'||plot.kind==='polar')){
   const probe=project(point(a*.618033988749895+b*.381966011250105));
   error=Math.max(error,finite(probe)?chordError(probe,aScreen,bScreen):Infinity);
  }
  if(error>tolerance||(!(project&&clip)&&distance>(project?40:2))){if(depth<(project&&clip?128:8)&&mid!==a&&mid!==b){join(a,mid,pa,pm,depth+1);join(mid,b,pm,pb,depth+1);}else flush();return;}
  emit(pa,pb,aScreen,bScreen);
 }
 const n=Math.max(2,Math.min(3000,count));
 const position=(i:number)=>range[0]+(range[1]-range[0])*(i+1)/n;
 const stops=pinned.size?[...new Set([...Array.from({length:n},(_,i)=>position(i)),...[...pinned.keys()].filter(x=>x>range[0]&&x<range[1])])].sort((a,b)=>a-b):undefined;
 const intervals=stops?.length??n;
 let a=range[0],pa=point(a);
 for(let i=0;i<intervals;i++){
  const reserve=stops?Math.min((intervals-i-1)*8,budget/2):(n-i-1)*8;
  ceiling=Math.min(budget-reserve,evaluations+2048);
  const b=stops?.[i]??position(i),pb=point(b);
  join(a,b,pa,pb,0);a=b;pa=pb;
 }
 flush();return lines;
}
// Marching tetrahedra: fixed domain sampling, with bisection and residual checks at edges.
export function surfaceTriangles(plot:CompiledPlot,extent=4,count=30):number[]{
 const triangles:number[]=[],n=Math.max(6,Math.min(48,count)),step=2*extent/n,vertices:Point3[]=[],values:number[]=[];
 const index=(x:number,y:number,z:number)=>(z*(n+1)+y)*(n+1)+x;
 for(let z=0;z<=n;z++)for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){const p:Point3=[-extent+x*step,-extent+y*step,-extent+z*step];vertices.push(p);values.push(plot.residual(...p));}
 const tetra=[[0,5,1,6],[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6]],edges=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
 for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const ids=[index(x,y,z),index(x+1,y,z),index(x+1,y+1,z),index(x,y+1,z),index(x,y,z+1),index(x+1,y,z+1),index(x+1,y+1,z+1),index(x,y+1,z+1)];
  for(const t of tetra){const points:Point3[]=[];for(const [ia,ib] of edges){let a=vertices[ids[t[ia]]],b=vertices[ids[t[ib]]],fa=values[ids[t[ia]]],fb=values[ids[t[ib]]];if(!Number.isFinite(fa)||!Number.isFinite(fb)||(fa<0)===(fb<0))continue;
    const initial=Math.max(Math.abs(fa),Math.abs(fb));let mid:Point3=a,fm=fa;
    for(let k=0;k<15;k++){mid=a.map((v,i)=>(v+b[i])/2) as Point3;fm=plot.residual(...mid);if(!Number.isFinite(fm))break;if((fm<0)===(fa<0)){a=mid;fa=fm;}else{b=mid;fb=fm;}}
    if(Number.isFinite(fm)&&Math.abs(fm)<Math.max(1e-7,initial*.001))points.push(mid);
   }if(points.length===3)triangles.push(...points.flat());if(points.length===4){const center=points[0].map((_,i)=>points.reduce((s,p)=>s+p[i],0)/4),a=points[0].map((v,i)=>v-center[i]),v1=points[1].map((v,i)=>v-center[i]),normal=[a[1]*v1[2]-a[2]*v1[1],a[2]*v1[0]-a[0]*v1[2],a[0]*v1[1]-a[1]*v1[0]],b=[normal[1]*a[2]-normal[2]*a[1],normal[2]*a[0]-normal[0]*a[2],normal[0]*a[1]-normal[1]*a[0]];points.sort((p,q)=>Math.atan2(p.reduce((s,v,i)=>s+(v-center[i])*b[i],0),p.reduce((s,v,i)=>s+(v-center[i])*a[i],0))-Math.atan2(q.reduce((s,v,i)=>s+(v-center[i])*b[i],0),q.reduce((s,v,i)=>s+(v-center[i])*a[i],0)));triangles.push(...points[0],...points[1],...points[2],...points[0],...points[2],...points[3]);}
  }
 }return triangles;
}

