import type {GeometryObject} from './geometryUi';
import {buildGeometry,type GeometryShape} from './geometryRuntime';
import {compileRelation} from './implicit';
import {quadraticCoefficients2D} from './equationGeometry';
import type {Point3} from './plotRuntime';
import type {DrawingPlane} from './geometryDrawing';
import type {DerivedGeometry,DerivedKind,IntersectionSource} from './geometryDerivedTypes';
export {derivedKinds,isDerivedKind,derivedPointKinds} from './geometryDerivedTypes';
export type {DerivedKind,DerivedGeometry} from './geometryDerivedTypes';
const add=(a:Point3,b:Point3):Point3=>a.map((v,i)=>v+b[i]) as Point3;
const sub=(a:Point3,b:Point3):Point3=>a.map((v,i)=>v-b[i]) as Point3;
const mul=(a:Point3,t:number):Point3=>a.map(v=>v*t) as Point3;
const dot=(a:Point3,b:Point3)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=(a:Point3,b:Point3):Point3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Point3)=>Math.hypot(...a);
const unit=(a:Point3)=>{const n=norm(a);if(n<1e-12)throw Error('源图形退化，无法确定方向。');return mul(a,1/n);};
const at=(a:Point3,b:Point3,t:number)=>add(a,mul(sub(b,a),t));
const point=(p:Point3):GeometryShape=>({point:p,center:p,paths:[]});
const line=(p:Point3,d:Point3,ray=false):GeometryShape=>({center:p,paths:[{points:[p,add(p,unit(d))]}],infinite:ray?'ray':'line'});
const within=(shape:GeometryShape,t:number)=>{
 const [a,b]=shape.paths[0].points,length=norm(sub(b,a)),epsilon=(1e-8+8*Number.EPSILON*Math.max(1,...a.map(Math.abs),...b.map(Math.abs)))/Math.max(1e-300,length);
 return shape.infinite==='line'||t>=-epsilon&&(shape.infinite==='ray'||t<=1+epsilon);
};
const lineLike=(s:GeometryShape)=>s.paths.length===1&&s.paths[0].points.length===2&&!s.paths[0].curve;
const conic=(s:GeometryShape)=>s.paths.length===1?s.paths[0].curve:undefined;
const unique=(points:Point3[])=>points.filter((p,i)=>p.every(Number.isFinite)&&!points.slice(0,i).some(q=>norm(sub(p,q))<1e-7));
function ellipseCoordinates(shape:GeometryShape,p:Point3){
 const c=conic(shape);if(!c)throw Error('请选择圆、椭圆或可识别的圆锥曲线。');
 const v=sub(p,c.center),normal=unit(cross(c.u,c.v));
 if(Math.abs(dot(v,normal))>1e-8+32*Number.EPSILON*Math.max(1,...p.map(Math.abs),...c.center.map(Math.abs),norm(c.u),norm(c.v)))return null;
 const uu=dot(c.u,c.u),vv=dot(c.v,c.v),uv=dot(c.u,c.v),det=uu*vv-uv*uv;
 if(det<1e-20)throw Error('椭圆退化。');
 return [(dot(v,c.u)*vv-dot(v,c.v)*uv)/det,(dot(v,c.v)*uu-dot(v,c.u)*uv)/det] as [number,number];
}
function onArc(shape:GeometryShape,p:Point3){
 const c=conic(shape)!,q=ellipseCoordinates(shape,p);if(!q)return false;
 if(Math.abs(c.sweep)>=Math.PI*2-1e-7)return true;
 const angle=Math.atan2(q[1],q[0]),turn=((Math.sign(c.sweep)*(angle-c.start))%(2*Math.PI)+2*Math.PI)%(2*Math.PI);
 return turn<=Math.abs(c.sweep)+1e-7;
}
function lineIntersection(a:GeometryShape,b:GeometryShape){
 const [p,q]=a.paths[0].points,[r,s]=b.paths[0].points,u=sub(q,p),v=sub(s,r),n=cross(u,v),nn=dot(n,n);
 if(nn<1e-20*Math.max(1,dot(u,u)*dot(v,v)))return [];
 const t=dot(cross(sub(r,p),v),n)/nn,k=dot(cross(sub(r,p),u),n)/nn;
 const x=at(p,q,t),y=at(r,s,k);
 return within(a,t)&&within(b,k)&&norm(sub(x,y))<1e-8+16*Number.EPSILON*Math.max(1,...x.map(Math.abs),...y.map(Math.abs))?[x]:[];
}
function lineConic(a:GeometryShape,b:GeometryShape){
 const [p,q]=a.paths[0].points,c=conic(b)!,normal=unit(cross(c.u,c.v)),d=sub(q,p),planeDistance=dot(sub(p,c.center),normal),slope=dot(d,normal);
 if(Math.abs(slope)>1e-12){const t=-planeDistance/slope,x=at(p,q,t),coords=ellipseCoordinates(b,x);return within(a,t)&&coords&&Math.abs(coords[0]**2+coords[1]**2-1)<1e-8&&onArc(b,x)?[x]:[];}
 const start=ellipseCoordinates(b,p),end=ellipseCoordinates(b,q);if(!start||!end)return [];
 const dx=end[0]-start[0],dy=end[1]-start[1],length=Math.hypot(dx,dy);if(length<1e-15)return [];
 const ux=dx/length,uy=dy/length,offset=start[0]*uy-start[1]*ux,gap=1-offset*offset;
 if(gap<-64*Number.EPSILON)return [];
 const center:[number,number]=[offset*uy,-offset*ux],along=-(start[0]*ux+start[1]*uy),step=Math.sqrt(Math.max(0,gap));
 return (step<1e-10?[0]:[-step,step]).filter(k=>within(a,(along+k)/length)).map(k=>add(c.center,add(mul(c.u,center[0]+ux*k),mul(c.v,center[1]+uy*k)))).filter(p=>onArc(b,p));
}
function bisect(fn:(x:number)=>number,a:number,b:number){let fa=fn(a);for(let i=0;i<60;i++){const m=(a+b)/2,fm=fn(m);if(Math.abs(fm)<1e-13)return m;if(fa*fm<=0)b=m;else{a=m;fa=fm;}}return (a+b)/2;}
function conicIntersections(a:GeometryShape,b:GeometryShape){
 const c=conic(a)!,other=conic(b)!;
 const circle=(q:typeof c)=>Math.abs(norm(q.u)-norm(q.v))<1e-10*Math.max(1,norm(q.u))&&Math.abs(dot(q.u,q.v))<1e-10*Math.max(1,norm(q.u)*norm(q.v));
 if(circle(c)&&circle(other)){
  const delta=sub(other.center,c.center),d=norm(delta),r=norm(c.u),s=norm(other.u),normal=unit(cross(c.u,c.v));
  if(Math.abs(dot(delta,normal))>1e-8||norm(cross(normal,unit(cross(other.u,other.v))))>1e-8)throw Error('当前仅支持同一平面内的圆求交。');
  if(d<1e-12){if(Math.abs(r-s)<1e-10)throw Error('曲线重合，交点不唯一。');return [];}
  if(d>r+s+1e-10||d<Math.abs(r-s)-1e-10)return [];
  const x=(r*r-s*s+d*d)/(2*d),h=Math.sqrt(Math.max(0,r*r-x*x)),direction=mul(delta,1/d),base=add(c.center,mul(direction,x)),side=cross(normal,direction);
  return (h<1e-8?[base]:[add(base,mul(side,h)),add(base,mul(side,-h))]).filter(p=>onArc(a,p)&&onArc(b,p));
 }
 const p=(t:number)=>add(c.center,add(mul(c.u,Math.cos(t)),mul(c.v,Math.sin(t))));
 // Coplanar conics give a degree-two trigonometric polynomial. Split at
 // derivative roots to find crossings and repeated (tangent) roots reliably.
 const center=ellipseCoordinates(b,c.center),u=ellipseCoordinates(b,add(c.center,c.u)),v=ellipseCoordinates(b,add(c.center,c.v));
 if(!center||!u||!v)throw Error('当前仅支持同一平面内的两条圆或椭圆求交。');
 const f=(t:number)=>{const q=ellipseCoordinates(b,p(t))!;return q[0]**2+q[1]**2-1;};
 const df=(t:number)=>{const q=ellipseCoordinates(b,p(t))!,d=[0,1].map(i=>-(u[i]-center[i])*Math.sin(t)+(v[i]-center[i])*Math.cos(t));return 2*(q[0]*d[0]+q[1]*d[1]);};
 if(Array.from({length:9},(_,i)=>Math.abs(f(i*Math.PI/4))).every(x=>x<1e-10))throw Error('曲线重合，交点不唯一。');
 const cuts=[0,2*Math.PI];for(let i=0;i<96;i++){const x=i*Math.PI/48,y=(i+1)*Math.PI/48;if(df(x)*df(y)<0)cuts.push(bisect(df,x,y));if(Math.abs(df(x))<1e-11)cuts.push(x);}
 cuts.sort((a,b)=>a-b);const roots=cuts.filter(t=>Math.abs(f(t))<1e-9);
 for(let i=1;i<cuts.length;i++)if(f(cuts[i-1])*f(cuts[i])<0)roots.push(bisect(f,cuts[i-1],cuts[i]));
 return unique(roots.sort((a,b)=>a-b).map(p).filter(x=>onArc(a,x)&&onArc(b,x)));
}
type Residual=(p:Point3)=>number;
function lineQuadratic(a:GeometryObject,b:GeometryObject,sa:GeometryShape,sb:GeometryShape){
 const [lineShape,curve]=lineLike(sa)&&sa.infinite==='line'?[sa,b]:lineLike(sb)&&sb.infinite==='line'?[sb,a]:[];
 if(!lineShape?.rationalLine||!curve||curve.type!=='函数 / 方程'||curve.dimension!=='2d')return null;
 let expression=curve.values.expression.replace(/^\s*[a-z]\(x\)\s*=/i,'');if(!expression.includes('='))expression='y=('+expression+')';
 const c=quadraticCoefficients2D(expression,Object.fromEntries(Object.entries(curve.parameters).map(([k,v])=>[k,Number(v)])));if(!c)return null;
 const sign=Math.sign(c.find(value=>value!==0)??1);for(let i=0;i<c.length;i++)c[i]*=sign;
 const [p,q]=lineShape.paths[0].points,d=unit(sub(q,p)),transform=curve.transform,angle=-(transform.rotation??0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
 const rotate=(v:Point3):Point3=>[(v[0]*cos-v[1]*sin)/transform.scale,(v[0]*sin+v[1]*cos)/transform.scale,0];
 const [x,y]=rotate(sub(p,[transform.x,transform.y,0])),[u,v]=rotate(d),[xx,xy,yy,lx,ly,k]=c;
 let A=xx*u*u+xy*u*v+yy*v*v,B=2*xx*x*u+xy*(x*v+y*u)+2*yy*y*v+lx*u+ly*v,C=xx*x*x+xy*x*y+yy*y*y+lx*x+ly*y+k;
 const scale=Math.max(Math.abs(A),Math.abs(B),Math.abs(C));if(!Number.isFinite(scale)||!scale)return null;A/=scale;B/=scale;C/=scale;
 const make=(t:number,branch:number)=>({point:add(p,mul(d,t)),branch});
 // A genuinely linear equation has one intersection, irrespective of the
 // orientation of its coefficients. Reserve signed branches for quadratics
 // whose other root can escape to infinity as A approaches zero.
 if(A===0)return B===0?[]:[make(-C/B,xx===0&&xy===0&&yy===0?0:Math.sign(B))];
 const disc=B*B-4*A*C;if(disc<0)return [];if(disc===0)return [make(-B/(2*A),0)];
 const s=Math.sqrt(disc),qroot=-.5*(B+(B>=0?s:-s)),first=qroot/A,second=C/qroot;
 return [make(first,B>=0?-1:1),make(second,B>=0?1:-1)].filter(hit=>hit.point.every(Number.isFinite));
}
function intersectionSource(object:GeometryObject,shape:GeometryShape):IntersectionSource{
 // Recognized conics rotate/scale about their own center in geometryRuntime.
 // Use that exact world geometry, not an origin-transformed raw equation.
 if(conic(shape)){
  const curve=conic(shape)!,r=norm(curve.u),s=norm(curve.v);
  // A full planar circle has no geometric rotation. Canonicalize its frame so
  // turning the source cannot manufacture a shrinking intermediate ellipse.
  if(Math.abs(curve.sweep)>=2*Math.PI-1e-8&&Math.abs(curve.u[2])+Math.abs(curve.v[2])<1e-12*Math.max(r,s)&&Math.abs(r-s)<1e-10*Math.max(r,s)&&Math.abs(dot(curve.u,curve.v))<1e-10*r*s)return {kind:'conic',curve:{...curve,u:[r,0,0],v:[0,r,0],start:0,sweep:2*Math.PI}};
  return {kind:'conic',curve};
 }
 if(lineLike(shape)&&shape.infinite==='line')return {kind:'line',points:shape.paths[0].points as [Point3,Point3],extent:'line'};
 if(object.type==='函数 / 方程'&&object.dimension==='2d')return {kind:'equation',expression:object.values.expression,parameters:Object.fromEntries(Object.entries(object.parameters).map(([k,v])=>[k,Number(v)])),transform:[object.transform.x,object.transform.y,object.transform.scale,object.transform.rotation??0]};
 if(lineLike(shape))return {kind:'line',points:shape.paths[0].points as [Point3,Point3],extent:shape.infinite??'segment'};
 throw Error('当前无法可靠跟踪该曲线的交点。');
}
type InterpolatedSource=IntersectionSource|{kind:'transition';from:IntersectionSource;to:IntersectionSource;t:number;alignment:[number,number]};
function sourceResidual(source:InterpolatedSource):Residual{
 if(source.kind==='transition'){const from=sourceResidual(source.from),to=sourceResidual(source.to);return p=>(1-source.t)*source.alignment[0]*from(p)+source.t*source.alignment[1]*to(p);}
 if(source.kind==='line'){const [a,b]=source.points,d=unit(sub(b,a));return p=>(p[0]-a[0])*d[1]-(p[1]-a[1])*d[0];}
 if(source.kind==='conic'){const shape:GeometryShape={center:source.curve.center,paths:[{points:[],curve:source.curve}]};return p=>{const q=ellipseCoordinates(shape,p);return q?q[0]**2+q[1]**2-1:NaN;};}
 let expression=source.expression.replace(/^\s*[a-z]\([^)]*\)\s*=/i,'');if(!/[=＝]/.test(expression))expression='y=('+expression+')';
 const fn=compileRelation(expression,source.parameters),[tx,ty,scale,rotation]=source.transform,angle=-rotation*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
 return p=>{const x=(p[0]-tx)/scale,y=(p[1]-ty)/scale;return fn(x*cos-y*sin,x*sin+y*cos);};
}
function residual(object:GeometryObject,shape:GeometryShape):Residual{
 if(lineLike(shape)||conic(shape))return sourceResidual(lineLike(shape)?{kind:'line',points:shape.paths[0].points as [Point3,Point3],extent:shape.infinite??'segment'}:{kind:'conic',curve:conic(shape)!});
 if(object.type!=='函数 / 方程'||object.dimension!=='2d')throw Error('当前无法可靠计算该曲线的交点或切线，请使用平面直线、圆、椭圆或二维函数方程。');
 return sourceResidual(intersectionSource(object,shape));
}
function gradient(fn:Residual,p:Point3):Point3{
 const h=1e-5*Math.max(1,Math.min(100,Math.hypot(p[0],p[1])));
 return [(fn(add(p,[h,0,0]))-fn(add(p,[-h,0,0])))/(2*h),(fn(add(p,[0,h,0]))-fn(add(p,[0,-h,0])))/(2*h),0];
}
function refine(a:Residual,b:Residual,seed:Point3,guard?:{orientation:number;radius:number}){
 let p:Point3=[...seed];
 for(let i=0;i<32;i++){
  let f=a(p),g=b(p),u=gradient(a,p),v=gradient(b,p);const nu=norm(u),nv=norm(v);
  if(![f,g,...u,...v].every(Number.isFinite)||nu<1e-300||nv<1e-300)return null;
  f/=nu;g/=nv;u=mul(u,1/nu);v=mul(v,1/nv);const det=u[0]*v[1]-u[1]*v[0];
  if(guard&&(det*guard.orientation<=1e-10||norm(sub(p,seed))>guard.radius))return null;
  if(Math.abs(f)<1e-8&&Math.abs(g)<1e-8)return p;
  if(Math.abs(det)<1e-12)return null;
  const dx=(f*v[1]-g*u[1])/det,dy=(u[0]*g-v[0]*f)/det;
  if(!Number.isFinite(dx+dy)||Math.hypot(dx,dy)>1e8)return null;p=[p[0]-dx,p[1]-dy,0];
 }
 return null;
}

type IntersectionState={models:[IntersectionSource,IntersectionSource];point:Point3;attempted:string;result:Point3|null};
// A definition owns its continuation state. Repeated render/dependency reads
// reuse the same result; definitions and mathematical source objects stay immutable.
const intersectionStates=new WeakMap<DerivedGeometry,IntersectionState>();
function interpolateSource(a:IntersectionSource,b:IntersectionSource,t:number,alignment:[number,number]):InterpolatedSource|null{
 const lerp=(x:number,y:number)=>x+(y-x)*t,vector=(x:Point3,y:Point3)=>x.map((v,i)=>lerp(v,y[i])) as Point3;
 if(a.kind==='equation'&&b.kind==='equation'){
  if(a.expression!==b.expression||Object.keys(a.parameters).sort().join('\0')!==Object.keys(b.parameters).sort().join('\0'))return {kind:'transition',from:a,to:b,t,alignment};
  return {...a,parameters:Object.fromEntries(Object.entries(a.parameters).map(([key,value])=>[key,lerp(value,b.parameters[key])])),transform:a.transform.map((value,i)=>lerp(value,b.transform[i])) as typeof a.transform};
 }
 if(a.kind==='line'&&b.kind==='line'&&a.extent===b.extent)return {...a,points:[vector(a.points[0],b.points[0]),vector(a.points[1],b.points[1])]};
 if(a.kind==='conic'&&b.kind==='conic'){
  if([...a.curve.u,...a.curve.v,...b.curve.u,...b.curve.v].every((value,i)=>i%3!==2||Math.abs(value)<1e-12)){
   const angle=Math.atan2(a.curve.u[1],a.curve.u[0]),end=Math.atan2(b.curve.u[1],b.curve.u[0]),rotation=angle+t*Math.atan2(Math.sin(end-angle),Math.cos(end-angle));
   const side=Math.sign(cross(a.curve.u,a.curve.v)[2]);if(side!==Math.sign(cross(b.curve.u,b.curve.v)[2]))return null;
   const u=lerp(norm(a.curve.u),norm(b.curve.u)),v=lerp(norm(a.curve.v),norm(b.curve.v)),cos=Math.cos(rotation),sin=Math.sin(rotation);
   return {kind:'conic',curve:{center:vector(a.curve.center,b.curve.center),u:[u*cos,u*sin,0],v:[-side*v*sin,side*v*cos,0],start:lerp(a.curve.start,b.curve.start),sweep:lerp(a.curve.sweep,b.curve.sweep)}};
  }
  return {kind:'conic',curve:{center:vector(a.curve.center,b.curve.center),u:vector(a.curve.u,b.curve.u),v:vector(a.curve.v,b.curve.v),start:lerp(a.curve.start,b.curve.start),sweep:lerp(a.curve.sweep,b.curve.sweep)}};
 }
 return null;
}
function localTravelLimit(fns:Residual[],p:Point3,delta:Point3){
 const travel=norm(delta);if(!travel)return Infinity;const direction=mul(delta,1/travel),h=1e-3*Math.max(1,Math.min(100,norm(p)));let variation=0;
 for(const fn of fns){const g=gradient(fn,p),size=norm(g);if(size<1e-300)return 0;
  for(const probe of [h,h/Math.SQRT2]){
   const forward=gradient(fn,add(p,mul(direction,probe))),backward=gradient(fn,add(p,mul(direction,-probe)));
   variation=Math.max(variation,norm(sub(forward,backward))/(2*probe*size),Math.sqrt(norm(sub(add(forward,backward),mul(g,2)))/(probe*probe*size)));
  }
 }
 return variation>0?.3/variation:Infinity;
}
function onSource(source:InterpolatedSource,p:Point3){
 if(source.kind==='equation'||source.kind==='transition')return true;
 if(source.kind==='conic')return onArc({center:source.curve.center,paths:[{points:[],curve:source.curve}]},p);
 return within({center:source.points[0],paths:[{points:source.points}],infinite:source.extent==='segment'?undefined:source.extent},dot(sub(p,source.points[0]),sub(source.points[1],source.points[0]))/dot(sub(source.points[1],source.points[0]),sub(source.points[1],source.points[0])));
}
function trackIntersection(d:DerivedGeometry,models:[IntersectionSource,IntersectionSource]):Point3|null{
 const key=JSON.stringify(models);let state=intersectionStates.get(d);
 if(state?.attempted===key)return state.result;
 if(!state){
  const anchor=d.intersectionAnchor??models,fa=sourceResidual(anchor[0]),fb=sourceResidual(anchor[1]),seed=d.seed!;
  // Older definitions can contain a coarse pick hint; refine it once, then
  // retain the resolved branch instead of restarting from that hint each frame.
  const initial=refine(fa,fb,seed);if(!initial)return null;
  state={models:anchor,point:initial,attempted:'',result:null};intersectionStates.set(d,state);
 }
 if(key===JSON.stringify(state.models)){state.attempted=key;state.result=models.every(model=>onSource(model,state!.point))?state.point:null;return state.result;}
 const from=state.models,start=state.point;
 const alignments=from.map((source,i):[number,number]=>{
  const target=models[i];if(source.kind!=='equation'||target.kind!=='equation'||source.expression===target.expression)return [1,1];
  const a=gradient(sourceResidual(source),start),b=gradient(sourceResidual(target),start),na=norm(a),nb=norm(b);
  return na>1e-300&&nb>1e-300?[1/na,(dot(mul(a,1/na),mul(b,1/nb))<0?-1:1)/nb]:[1,1];
 });
 const atTime=(t:number)=>from.map((model,i)=>interpolateSource(model,models[i],t,alignments[i])) as [InterpolatedSource|null,InterpolatedSource|null];
 const rate=Math.max(1,...from.flatMap((source,i)=>{
  const target=models[i];
  if(source.kind==='equation'&&target.kind==='equation')return [...Object.entries(source.parameters).map(([name,value])=>Math.abs(value-(target.parameters[name]??value))),...source.transform.map((value,j)=>Math.abs(value-target.transform[j]))];
  if(source.kind==='line'&&target.kind==='line')return source.points.flatMap((p,j)=>p.map((value,k)=>Math.abs(value-target.points[j][k])));
  if(source.kind==='conic'&&target.kind==='conic')return (['center','u','v'] as const).flatMap(key=>source.curve[key].map((value,j)=>Math.abs(value-target.curve[key][j])));
  return [];
 }));
 function velocity(time:number,position:Point3){
  const current=atTime(time);if(current.some(model=>!model))return null;
  const fns=current.map(model=>sourceResidual(model!)),u=gradient(fns[0],position),v=gradient(fns[1],position),nu=norm(u),nv=norm(v),a=mul(u,1/nu),b=mul(v,1/nv),det=a[0]*b[1]-a[1]*b[0];
  if(!Number.isFinite(det)||Math.abs(det)<1e-10)return null;
  const probe=Math.min((1-time)/4,1e-4/rate),probed=atTime(time+probe);
  const drift=probed.map((model,i)=>(sourceResidual(model!)(position)-fns[i](position))/probe),f=drift[0]/nu,g=drift[1]/nv;
  const vector:Point3=[-(f*b[1]-g*a[1])/det,-(a[0]*g-b[0]*f)/det,0];return vector.every(Number.isFinite)?{vector,det}:null;
 }
 let p=start,t=0,step=1,orientation=0,attempts=0;
 while(t<1&&attempts++<256){
  const nextTime=Math.min(1,t+step),nextModels=atTime(nextTime),dt=nextTime-t,first=velocity(t,p);
  if(!first||nextModels.some(model=>!model))break;
  if(!orientation)orientation=Math.sign(first.det);if(first.det*orientation<=0)break;
  // Differentiate the actual parameter path, not just its endpoints: a change
  // by a whole period must still move the same root through that whole period.
  // A midpoint velocity also detects nonlinear parameter paths with zero
  // initial velocity, rather than aliasing back onto an equivalent nearby root.
  const mid=velocity(t+dt/2,add(p,mul(first.vector,dt/2))),tolerance=1e-7+64*Number.EPSILON*Math.max(1,norm(p));
  const delta=mid?mul(mid.vector,dt):[NaN,NaN,0] as Point3,prediction=add(p,delta);
  const probes=[first,mid,...[.21132486540518713,.7886751345948129].map(fraction=>velocity(t+dt*fraction,add(p,mul(delta,fraction))))];
  const fastest=probes.filter((v):v is NonNullable<typeof v>=>!!v).reduce((a,b)=>norm(a.vector)>norm(b.vector)?a:b),travel=norm(fastest.vector)*dt,radius=travel*.5+tolerance;
  // Bound actual local travel, not net displacement. At a turning point the
  // endpoint motion can be zero although the same branch moves out and back.
  const reliable=mid&&probes.every(sample=>sample&&sample.det*orientation>1e-10&&norm(mul(sub(sample.vector,mid.vector),dt))<=1.5*travel+tolerance)
   &&travel<=localTravelLimit(atTime(t).map(model=>sourceResidual(model!)),p,mul(fastest.vector,dt));
  const nextFns=nextModels.map(model=>sourceResidual(model!));
  const corrected=reliable?refine(nextFns[0],nextFns[1],prediction,{orientation,radius}):null;
  if(!corrected||nextModels.some(model=>!onSource(model!,corrected))){step/=2;if(step<1/1048576)break;continue;}
  p=corrected;t=nextTime;step=Math.min(1-t,step*1.8);
 }
 const result=t===1?p:null;
 if(result){state.models=models;state.point=result;}state.attempted=key;state.result=result;
 return result;
}
function sampledIntersections(a:GeometryObject,b:GeometryObject,sa:GeometryShape,sb:GeometryShape,seed?:Point3){
 const fa=residual(a,sa),fb=residual(b,sb);
 if(seed){const p=refine(fa,fb,seed);return p?[p]:[];}
 const segments=(shape:GeometryShape)=>shape.paths.flatMap(path=>{const pts=path.points;return pts.slice(1).map((p,i)=>[pts[i],p] as [Point3,Point3]);}).slice(0,600);
 const linesA=segments(sa),linesB=segments(sb),hits:Point3[]=[];
 for(const [p,q] of linesA)for(const [r,s] of linesB){
  const x=lineIntersection({center:p,paths:[{points:[p,q]}],infinite:sa.infinite},{center:r,paths:[{points:[r,s]}],infinite:sb.infinite});
  if(x.length){const hit=refine(fa,fb,x[0]);if(hit)hits.push(hit);}
 }
 return unique(hits).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
}
function intersections(a:GeometryObject,b:GeometryObject,sa:GeometryShape,sb:GeometryShape,seed?:Point3):Point3[]{
 const polygon=(o:GeometryObject)=>['三角形','空间三角形','矩形','正方形','多边形','空间多边形'].includes(o.type);
 const edges=(shape:GeometryShape)=>shape.paths.flatMap(path=>path.points.map((p,i)=>({center:p,paths:[{points:[p,path.points[(i+1)%path.points.length]]}]}))).slice(0,100);
 if(polygon(a)&&!lineLike(sa))return unique(edges(sa).flatMap(edge=>intersections(a,b,edge,sb)));
 if(polygon(b)&&!lineLike(sb))return unique(edges(sb).flatMap(edge=>intersections(a,b,sa,edge)));
 if(lineLike(sa)&&lineLike(sb))return lineIntersection(sa,sb);
 if(lineLike(sa)&&conic(sb))return lineConic(sa,sb);
 if(conic(sa)&&lineLike(sb))return lineConic(sb,sa);
 if(conic(sa)&&conic(sb))return conicIntersections(sa,sb);
 return sampledIntersections(a,b,sa,sb,seed);
}
function trianglePoints(shapes:GeometryShape[]):Point3[]{
 const p=shapes.length===1?shapes[0].paths[0]?.points:shapes.map(s=>s.point!);
 if(!p||p.length!==3||p.some(x=>!x))throw Error('请选择一个三角形或三个点。');
 if(norm(cross(sub(p[1],p[0]),sub(p[2],p[0])))<1e-10*Math.max(1,norm(sub(p[1],p[0]))*norm(sub(p[2],p[0]))))throw Error('三点共线或三角形退化。');return p;
}
function planeNormal(plane:DrawingPlane|undefined,dimension:string){
 if(plane)return unit(cross(plane.u,plane.v));if(dimension==='2d')return [0,0,1] as Point3;
 throw Error('空间中该构造不唯一，请先选择构造平面。');
}
function tangentShapes(p:Point3,curve:GeometryObject,shape:GeometryShape):GeometryShape[]{
 const c=conic(shape);
 if(c){
  const q=ellipseCoordinates(shape,p);if(!q)throw Error('点与曲线不在同一平面内。');
  const r=Math.hypot(...q);if(r<1-64*Number.EPSILON)throw Error('点在曲线内部，没有实切线。');
  const angle=Math.atan2(q[1],q[0]),offset=Math.acos(Math.min(1,1/r));
  return (offset<1e-8?[angle]:[angle-offset,angle+offset]).flatMap(t=>{
   const contact=add(c.center,add(mul(c.u,Math.cos(t)),mul(c.v,Math.sin(t))));
   return onArc(shape,contact)?[line(contact,add(mul(c.u,-Math.sin(t)),mul(c.v,Math.cos(t))))]:[];
  });
 }
 const f=residual(curve,shape),g=gradient(f,p);if(!g.every(Number.isFinite)||norm(g)<1e-300||!Number.isFinite(f(p))||Math.abs(f(p))/norm(g)>1e-7)throw Error('一般曲线暂只支持曲线上已确定点的切线；外点切线请选择圆或椭圆。');
 return [line(p,[-g[1],g[0],0])];
}
export function resolveDerivedShapes(object:GeometryObject,resolve:(id:string)=>{object:GeometryObject;shape:GeometryShape}):GeometryShape[]{
 const d=object.derived!;if(!d.sources.length||d.sources.some(id=>!id))throw Error('请完成源对象选择。');
 const entries=d.sources.map(resolve),shapes=entries.map(e=>e.shape),[a,b,c]=shapes;
 if(d.kind==='交点'){
  if(entries.length!==2||d.sources[0]===d.sources[1])throw Error('请选择两条不同的线或曲线。');
  return intersections(entries[0].object,entries[1].object,a,b,d.seed).map(point);
 }
 if(d.kind==='切线'){
  if(entries.length!==2||!a.point||b.point)throw Error('请先选择点，再选择圆、椭圆或曲线。');return tangentShapes(a.point,entries[1].object,b);
 }
 if(d.kind==='中点'||d.kind==='垂直平分线'){
  const ends=shapes.length===1&&lineLike(a)&&!a.infinite?a.paths[0].points:shapes.length===2&&a.point&&b.point?[a.point,b.point]:null;
  if(!ends)throw Error('请选择线段或两个点。');const mid=at(ends[0],ends[1],.5);
  if(d.kind==='中点')return [point(mid)];
  const direction=sub(ends[1],ends[0]),n=planeNormal(d.plane,object.dimension);if(d.plane&&Math.abs(dot(sub(mid,d.plane.origin),n))>1e-8)throw Error('源线段不在指定构造平面中。');if(Math.abs(dot(direction,n))>1e-7*norm(direction))throw Error('线段不在指定构造平面中。');
  return [line(mid,cross(n,direction))];
 }
 if(d.kind==='垂线'){
  if(entries.length!==2||!a.point||!lineLike(b))throw Error('请先选择点，再选择直线、射线或线段。');
  const [u,v]=b.paths[0].points,direction=unit(sub(v,u)),foot=add(u,mul(direction,dot(sub(a.point,u),direction))),delta=sub(a.point,foot);
  if(object.dimension==='3d'&&norm(delta)>1e-10&&!d.plane)return [line(a.point,delta)];
  const n=planeNormal(d.plane,object.dimension);if(d.plane&&Math.abs(dot(sub(a.point,d.plane.origin),n))>1e-8)throw Error('源点不在指定构造平面中。');if(Math.abs(dot(direction,n))>1e-7||Math.abs(dot(sub(a.point,u),n))>1e-7)throw Error('点和直线不在指定构造平面中。');
  return [line(a.point,cross(n,direction))];
 }
 if(d.kind==='角平分线'){
  if(shapes.length!==3||!a.point||!b.point||!c.point)throw Error('请依次选择角的一边点、顶点、另一边点。');
  return [line(b.point,add(unit(sub(a.point,b.point)),unit(sub(c.point,b.point))),true)];
 }
 const [A,B,C]=trianglePoints(shapes),sum=add(add(A,B),C);
 if(d.kind==='重心')return [point(mul(sum,1/3))];
 if(d.kind==='内心'){const x=norm(sub(B,C)),y=norm(sub(A,C)),z=norm(sub(A,B));return [point(mul(add(add(mul(A,x),mul(B,y)),mul(C,z)),1/(x+y+z)))];}
 const u=sub(B,A),v=sub(C,A),n=cross(u,v),denom=2*dot(n,n);
 const center=add(A,mul(add(mul(cross(v,n),dot(u,u)),mul(cross(n,u),dot(v,v))),1/denom));
 return [point(d.kind==='外心'?center:sub(sum,mul(center,2)))];
}
export function derivedDefinitions(kind:DerivedKind,sources:string[],objects:GeometryObject[],plane?:DrawingPlane,hint?:Point3):DerivedGeometry[]{
 if(kind==='交点'||['中点','垂直平分线','重心','垂心','内心','外心'].includes(kind)&&sources.length>1)sources=[...sources].sort();
 const base:DerivedGeometry={kind,seed:hint,sources:[...sources],branch:0,plane,names:sources.map(id=>objects.find(o=>o.id===id)?.name??id)};
 const object:GeometryObject={id:'derived-preview',name:kind,type:kind,dimension:objects.find(o=>o.id===sources[0])?.dimension??'2d',values:{},parameters:{},visible:true,color:'#567',transform:{x:0,y:0,z:0,scale:1},derived:base};
 if(kind==='交点'&&sources.length===2&&sources[0]!==sources[1]){
  const entries=sources.map(id=>objects.find(o=>o.id===id));if(entries.every(o=>!!o)){
   const hits=lineQuadratic(entries[0]!,entries[1]!,buildGeometry(entries[0]!,objects),buildGeometry(entries[1]!,objects));
   if(hits?.length){const chosen=hint?[...hits].sort((a,b)=>norm(sub(a.point,hint))-norm(sub(b.point,hint))).slice(0,1):hits;
    return chosen.map(hit=>({...base,seed:hit.point,quadraticBranch:hit.branch}));}
  }
 }
 const shapes=resolveDerivedShapes(object,id=>{const source=objects.find(o=>o.id===id);if(!source)throw Error('源对象不存在或已删除。');return {object:source,shape:buildGeometry(source,objects)};});
 if(!shapes.length)throw Error(kind==='交点'?'未找到可靠的交点：可能平行、相离或超出当前曲线求交范围。':'当前源对象不能确定该元素。');
 const generic=kind==='交点'&&sources.some(id=>{const s=buildGeometry(objects.find(o=>o.id===id)!,objects);return objects.find(o=>o.id===id)!.type==='函数 / 方程'&&!lineLike(s)&&!conic(s);});
 const numeric=generic||kind==='切线'&&!conic(buildGeometry(objects.find(o=>o.id===sources[1])!,objects));
 const intersectionAnchor=generic?sources.map(id=>{const source=objects.find(o=>o.id===id)!;return intersectionSource(source,buildGeometry(source,objects));}) as [IntersectionSource,IntersectionSource]:undefined;
 return shapes.map((shape,branch)=>({...base,branch:generic?0:branch,seed:generic?shape.point:undefined,numeric,intersectionAnchor}));
}
const migratedQuadraticBranches=new WeakMap<DerivedGeometry,number|null>();
export function buildDerivedGeometry(object:GeometryObject,resolve:(id:string)=>{object:GeometryObject;shape:GeometryShape}):GeometryShape{
 const definition=object.derived!;
 let quadraticBranch=definition.quadraticBranch;
 if(quadraticBranch===undefined&&migratedQuadraticBranches.has(definition))quadraticBranch=migratedQuadraticBranches.get(definition)??undefined;
 if(definition.kind==='交点'&&quadraticBranch===undefined&&!migratedQuadraticBranches.has(definition)&&definition.seed&&definition.intersectionAnchor){
  try{const entries=definition.intersectionAnchor.map((model,i)=>{
   const source:GeometryObject={id:String(i),name:'',type:'函数 / 方程',dimension:'2d',values:{},parameters:{},visible:true,color:'',transform:{x:0,y:0,z:0,scale:1}};
   if(model.kind==='equation'){source.values.expression=model.expression;source.parameters=Object.fromEntries(Object.entries(model.parameters).map(([k,v])=>[k,String(v)]));const [x,y,scale,rotation]=model.transform;source.transform={x,y,z:0,scale,rotation};return {object:source,shape:buildGeometry(source)};}
   if(model.kind==='line')return {object:source,shape:{center:model.points[0],paths:[{points:model.points}],infinite:model.extent==='segment'?undefined:model.extent} as GeometryShape};
   throw Error();
  });const initial=lineQuadratic(entries[0].object,entries[1].object,entries[0].shape,entries[1].shape);quadraticBranch=initial?.sort((a,b)=>norm(sub(a.point,definition.seed!))-norm(sub(b.point,definition.seed!)))[0]?.branch;}catch{/* Other existing intersections retain their continuation path. */}
  migratedQuadraticBranches.set(definition,quadraticBranch??null);
  }
 if(definition.kind==='交点'&&quadraticBranch!==undefined){
  const entries=object.derived!.sources.map(resolve);if(entries.length!==2)throw Error('请选择两条不同的曲线。');
  const hits=lineQuadratic(entries[0].object,entries[1].object,entries[0].shape,entries[1].shape),hit=hits?.find(hit=>hit.branch===quadraticBranch||hit.branch===0);
  if(!hit)throw Error('该交点当前趋向无穷远或不存在；参数恢复后会自动重现。');return point(hit.point);
 }
 if(object.derived!.kind==='交点'&&object.derived!.seed){
  const entries=object.derived!.sources.map(resolve);if(entries.length!==2||object.derived!.sources[0]===object.derived!.sources[1])throw Error('请选择两条不同的线或曲线。');
  const result=trackIntersection(object.derived!,entries.map(e=>intersectionSource(e.object,e.shape)) as [IntersectionSource,IntersectionSource]);
  if(!result)throw Error('该交点分支已消失或暂时无法连续确认，请恢复参数或重新选择交点。');return point(result);
 }
 const shapes=resolveDerivedShapes(object,resolve),shape=shapes[object.derived!.branch];
 if(!shape)throw Error('该交点或切线分支当前不存在。');return shape;
}
