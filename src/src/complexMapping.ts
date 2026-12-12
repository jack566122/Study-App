import {gridStep,gridTicks,type ViewportCamera} from './viewport';
import {complex,magnitude,polar} from './expansionComplex';
import {compileComplex,editableComplex,isFiniteComplex,principalArgument,type ComplexEnvironment,type ComplexSample,type ComplexEvent} from './complexExpression';
import type {ComplexValue} from './expansionModel';
import {chordError,curvePixelTolerance} from './curveSampling';
import type {RegionAlgebra} from './complexRegionAlgebra';

export type PlaneSize={w:number;h:number};
export type ShapeKind='point'|'segment'|'circle'|'curve'|'disk'|'rectangle'|'grid';
export type Shape={kind:ShapeKind;center:ComplexValue;width:number;height:number;angle:number};
export type SourcePath=(t:number)=>ComplexValue&{events?:ComplexEvent[]};
export type RegionMask=((z:ComplexValue)=>boolean)&{algebra?:RegionAlgebra;mayContain?:(points:ComplexValue[])=>boolean;latticeContains?:(base:ComplexValue,step:ComplexValue)=>boolean;latticeMayContain?:(bases:ComplexValue[],step:ComplexValue)=>boolean;radialCenter?:ComplexValue};
export const defaultShape=(kind:ShapeKind):Shape=>({kind,center:complex(kind==='point'?1:0,kind==='point'?1:0),width:2,height:2,angle:0});
export const screenPoint=({re,im}:ComplexValue,camera:ViewportCamera,size:PlaneSize)=>complex(size.w/2+(re-camera.x)*camera.s,size.h/2-(im-camera.y)*camera.s);
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
export type CircleRelation='='|'<'|'≤'|'>'|'≥';

export function compileMappingObject(source:string,allowExterior=false){
 const text=source.replace(/\s/g,'').replace(/＝/g,'=').replace(/[−–]/g,'-').replace(/<=/g,'≤').replace(/>=/g,'≥');
 const invalid=allowExterior?'请输入复数或圆的条件，例如 2+3i、|z|=1 或 |z|>1。':'请输入复数或圆的条件，例如 2+3i、|z|=1 或 |z|≤1。';
 const condition=/^(?:\|(.+)\||abs\((.+)\))([=<>≤≥])([^=<>≤≥]+)$/.exec(text);
 const relation=condition?.[3] as CircleRelation|undefined;
 const offset=condition?/^z($|[+-].+)/.exec(condition[1]??condition[2]):null;
 const point=text.replace(/^z=/,'');
 if((condition?!offset:/[=<>≤≥|]/.test(point))||(!allowExterior&&(relation==='>'||relation==='≥')))throw Error(invalid);
 const center=compileComplex(offset?offset[1]||'0':point);
 const radius=condition?compileComplex(condition[4]):undefined;
 const names=[...new Set([...center.names,...(radius?.names??[])])].sort();
 if(names.includes('z'))throw Error(invalid);
 return {
  names,relation,
  evaluate(values:ComplexEnvironment={}):Shape{
   const value=center.evaluate(values).value;
   if(!isFiniteComplex(value))throw Error('请输入有限的复数坐标。');
   if(!radius)return {...defaultShape('point'),center:value};
   const r=radius.evaluate(values).value;
   if(r.im!==0||r.re<=0||!Number.isFinite(2*r.re))throw Error('圆的半径须为有限的正实数。');
   return {...defaultShape(relation==='='?'circle':'disk'),center:complex(-value.re||0,-value.im||0),width:2*r.re,height:2*r.re};
  },
  relocate(center:ComplexValue){
   const value=editableComplex(center);
   return condition?'|z-('+value+')|'+relation+condition[4]:value;
  },
 };
}

export function shapePaths(shape:Shape,camera:ViewportCamera,size:PlaneSize,curve?:SourcePath,outlineOnly=false):SourcePath[]{
 const {kind,center,width,height,angle}=shape;
 const cos=Math.cos(angle),sin=Math.sin(angle);
 const placed=(x:number,y:number)=>complex(center.re+x*cos-y*sin,center.im+x*sin+y*cos);
 const horizontal=(y:number,x1=-width/2,x2=width/2):SourcePath=>t=>placed(lerp(x1,x2,t),y);
 const vertical=(x:number,y1=-height/2,y2=height/2):SourcePath=>t=>placed(x,lerp(y1,y2,t));
 const circle:SourcePath=t=>{const {re,im}=polar(width/2,t*2*Math.PI);return placed(re,im);};
 if(kind==='point')return [];
 if(kind==='segment')return [horizontal(0)];
 if(kind==='circle')return [circle];
 if(kind==='curve')return curve?[t=>{const z=curve(t);return {...placed(z.re*width/2,z.im*height/2),events:z.events};}]:[];
 if(kind==='disk'){
  if(outlineOnly)return [circle];
  const r=width/2,paths:SourcePath[]=[circle];
  for(let k=-2;k<=2;k++){
   const d=r*k/3,reach=Math.sqrt(r*r-d*d);
   paths.push(horizontal(d,-reach,reach),vertical(d,-reach,reach));
  }
  return paths;
 }
 if(kind==='rectangle'){
  if(outlineOnly)return [horizontal(-height/2),vertical(width/2),horizontal(height/2,width/2,-width/2),vertical(-width/2,height/2,-height/2)];
  const paths:SourcePath[]=[];
  for(let k=-3;k<=3;k++)paths.push(horizontal(height*k/6),vertical(width*k/6));
  return paths;
 }
 const xRadius=size.w/(2*camera.s),yRadius=size.h/(2*camera.s);
 const left=camera.x-xRadius,right=camera.x+xRadius,bottom=camera.y-yRadius,top=camera.y+yRadius,step=gridStep(camera.s);
 return [...gridTicks(left,right,step).map(x=>(t:number)=>complex(x,lerp(bottom,top,t))),
  ...gridTicks(bottom,top,step).map(y=>(t:number)=>complex(lerp(left,right,t),y))];
}

function risky(a:ComplexSample,b:ComplexSample){
 if(a.events.length!==b.events.length)return true;
 return a.events.some(({kind,argument:p},i)=>{
  const {argument:q}=b.events[i];
  if(!isFiniteComplex(p)||!isFiniteComplex(q))return true;
  if(kind==='cut')return Math.abs(principalArgument(p)-principalArgument(q))>Math.PI;
  const scale=Math.max(magnitude(p),magnitude(q));
  if(!scale)return true;
  const x=p.re/scale,y=p.im/scale,dx=q.re/scale-x,dy=q.im/scale-y;
  if(!dx&&!dy)return false;
  const t=-(x*dx+y*dy)/(dx*dx+dy*dy);
  return t>=0&&t<=1&&Math.hypot(x+t*dx,y+t*dy)<.025;
 });
}

export function meshComplexRegion(shape:Shape,map:(z:ComplexValue)=>ComplexSample,camera:ViewportCamera,size:PlaneSize,contains?:RegionMask):ComplexValue[][]{
 if(shape.kind!=='disk'&&shape.kind!=='rectangle')return [];
 const disk=shape.kind==='disk',columns=disk?48:16,rows=disk?8:16;
 const cos=Math.cos(shape.angle),sin=Math.sin(shape.angle);
 type SampleKey=number|string;
 const samples=new Map<SampleKey,ComplexSample>(),included=new Map<SampleKey,boolean>(),sourcePoints=new Map<SampleKey,ComplexValue>(),triangles:ComplexValue[][]=[];
 type Vertex=[number,number];
 type Cell={vertices:[Vertex,Vertex,Vertex];depth:number;safe:boolean;error:number;values:ComplexValue[]};
 // Common refinements use integer keys. Deeper dyadic probes need a pair key to avoid collisions.
 const resolution=1024,stride=columns*resolution+1,limit=14000;
 const keyOf=([u,v]:Vertex)=>Number.isInteger(u)&&Number.isInteger(v)?v*stride+u:`${u},${v}`;
 const coordinateScale=Math.max(1,Math.abs(shape.center.re),Math.abs(shape.center.im),shape.width,shape.height);
 const relativePrecision=Number.EPSILON*coordinateScale/Math.min(shape.width,shape.height);
 const maxDepth=Math.max(0,Math.min(40,Math.floor(-Math.log2(relativePrecision))-5));
 function sample([u,v]:Vertex){
  const key=keyOf([u,v]),previous=samples.get(key);
  if(previous)return previous;
  const s=u/(columns*resolution),t=v/(rows*resolution);
  const {re:x,im:y}=disk?polar(shape.width/2*t,2*Math.PI*s):complex(shape.width*(s-.5),shape.height*(t-.5));
  const point=complex(shape.center.re+x*cos-y*sin,shape.center.im+x*sin+y*cos);
  if(contains){included.set(key,contains(point));sourcePoints.set(key,point);}
  const next=map(point);
  samples.set(key,next);
  return next;
 }
 const halfway=(a:Vertex,b:Vertex):Vertex=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
 function cell(a:Vertex,b:Vertex,c:Vertex,depth:number):Cell|undefined{
  const ab=halfway(a,b),bc=halfway(b,c),ca=halfway(c,a);
  const ends=[a,b,c].map(sample),midpoints=[ab,bc,ca].map(sample);
  let inside=true;
  if(contains){
   const vertices=[a,b,c,ab,bc,ca];
   const accepted=vertices.map(vertex=>included.get(keyOf(vertex)));
   if(!accepted.some(Boolean)&&!contains.mayContain?.(vertices.map(vertex=>sourcePoints.get(keyOf(vertex))!)))return;
   inside=accepted.every(Boolean);
  }
  const points=[...ends,...midpoints].map(({value})=>screenPoint(value,camera,size));
  const finite=points.every(isFiniteComplex);
  if(!points.some(isFiniteComplex))return;
  const continuous=finite&&midpoints.every((midpoint,i)=>
   !risky(ends[i],midpoint)&&!risky(midpoint,ends[(i+1)%3]));
  const error=finite?Math.max(...midpoints.map((_,i)=>{
   const p=points[i],q=points[(i+1)%3],m=points[i+3];
   return Math.hypot(m.re-(p.re+q.re)/2,m.im-(p.im+q.im)/2);
  })):Infinity;
  if(continuous){
   // A shared outside half-plane with a curvature margin is safe to skip before subdivision.
   const margin=2*error+2;
   if(points.every(p=>p.re < -margin)||points.every(p=>p.re > size.w+margin)||
      points.every(p=>p.im < -margin)||points.every(p=>p.im > size.h+margin))return;
  }
  return {vertices:[a,b,c],depth,safe:inside&&continuous,error,values:ends.map(end=>end.value)};
 }
 const leaves=new Set<Cell>(),queue:Cell[]=[];
 function add(next:Cell|undefined){if(next){leaves.add(next);queue.push(next);}}
 // Cover every coarse cell before spending the remaining budget on finer levels.
 for(let row=0;row<rows;row++)for(let column=0;column<columns;column++){
  const x=column*resolution,y=row*resolution;
  add(cell([x,y],[x+resolution,y],[x+resolution,y+resolution],maxDepth));
  add(cell([x,y],[x+resolution,y+resolution],[x,y+resolution],maxDepth));
 }
 for(let index=0;index<queue.length;index++){
  const parent=queue[index];
  if(parent.depth===0||parent.safe&&parent.error<=curvePixelTolerance||samples.size+24>limit)continue;
  const [a,b,c]=parent.vertices,ab=halfway(a,b),bc=halfway(b,c),ca=halfway(c,a),depth=parent.depth-1;
  const children=[cell(a,ab,ca,depth),cell(ab,b,bc,depth),cell(ca,bc,c,depth),cell(ab,bc,ca,depth)];
  leaves.delete(parent);
  children.forEach(add);
 }
 const left=camera.x-size.w/(2*camera.s),right=camera.x+size.w/(2*camera.s);
 const bottom=camera.y-size.h/(2*camera.s),top=camera.y+size.h/(2*camera.s);
 const clipEdges=[['re',left,1],['re',right,-1],['im',bottom,1],['im',top,-1]] as const;
 function clipped(polygon:ComplexValue[]){
  if(polygon.every(p=>p.re>=left&&p.re<=right&&p.im>=bottom&&p.im<=top))return polygon;
  for(const [coordinate,bound,side] of clipEdges){
   const result:ComplexValue[]=[];
   for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length],insideA=side*(a[coordinate]-bound)>=0,insideB=side*(b[coordinate]-bound)>=0;
    if(insideA)result.push(a);
    if(insideA!==insideB){
     const t=(bound-a[coordinate])/(b[coordinate]-a[coordinate]);
     result.push(complex(lerp(a.re,b.re,t),lerp(a.im,b.im,t)));
    }
   }
   polygon=result;
  }
  return polygon;
 }
 for(const leaf of leaves){
  if(!leaf.safe)continue;
  const polygon=clipped(leaf.values);
  for(let i=1;i+1<polygon.length;i++){
   const [a,b,c]=[polygon[0],polygon[i],polygon[i+1]];
   const cross=(b.re-a.re)*(c.im-a.im)-(b.im-a.im)*(c.re-a.re);
   if(Math.abs(cross)<1e-14/(camera.s*camera.s))continue;
   triangles.push(cross>0?[a,b,c]:[a,c,b]);
  }
 }
 return triangles;
}

export function traceComplex(paths:SourcePath[],map:(z:ComplexValue)=>ComplexSample,camera:ViewportCamera,size:PlaneSize,initialSegments=24){
 const output:ComplexValue[][]=[];
 // Every source line receives its own share, so a pole cannot exhaust the budget for the entire mesh.
 const budget=Math.min(1200,Math.max(120,Math.floor(14000/Math.max(1,paths.length))));
 for(const path of paths){
  let work=0,line:ComplexValue[]=[];
  const flush=()=>{if(line.length>1)output.push(line);line=[];};
  const sample=(t:number)=>{
   work++;
   const input=path(t),output=map(input);
   return input.events?.length?{...output,events:[...input.events,...output.events]}:output;
  };
  const project=(p:ComplexSample)=>screenPoint(p.value,camera,size);
  function append(a:ComplexSample,b:ComplexSample){
   const p=project(a),q=project(b),dx=q.re-p.re,dy=q.im-p.im;let lo=0,hi=1;
   for(const [origin,delta,min,max] of [[p.re,dx,-16,size.w+16],[p.im,dy,-16,size.h+16]]){
    if(delta===0){if(origin<min||origin>max){flush();return;}continue;}
    let first=(min-origin)/delta,last=(max-origin)/delta;if(first>last)[first,last]=[last,first];lo=Math.max(lo,first);hi=Math.min(hi,last);
   }
   if(lo>hi){flush();return;}
   const at=(t:number)=>complex(lerp(a.value.re,b.value.re,t),lerp(a.value.im,b.value.im,t));
   if(lo>0)flush();if(!line.length)line.push(at(lo));line.push(at(hi));if(hi<1)flush();
  }
  function visit(t1:number,t2:number,a:ComplexSample,b:ComplexSample,depth:number){
   if(work>=budget){flush();return;}
   const mid=(t1+t2)/2,m=sample(mid),p=project(a),q=project(b),r=project(m);
   const finite=[p,q,r].every(isFiniteComplex);
   if(!finite&&![p,q,r].some(isFiniteComplex)){flush();return;}
   const jump=!finite||risky(a,m)||risky(m,b);
   if(!jump){
    const outside=(s:ComplexValue)=>s.re<-16&&p.re<-16&&q.re<-16||s.re>size.w+16&&p.re>size.w+16&&q.re>size.w+16||
     s.im<-16&&p.im<-16&&q.im<-16||s.im>size.h+16&&p.im>size.h+16&&q.im>size.h+16;
    const chord=(point:ComplexValue)=>chordError([point.re,point.im],[p.re,p.im],[q.re,q.im]);
    const error=chord(r);
    if(error<2||outside(r)){
     // Check off the midpoint lattice before accepting an apparently straight chord.
     const u=.3819660112501051,probe=sample(lerp(t1,t2,u)),s=project(probe);
     if(isFiniteComplex(s)&&!risky(a,probe)&&!risky(probe,m)){
      const deviation=chord(s);
      const margin=2*Math.max(error,deviation)+2,points=[p,q,r,s];
      if(points.every(v=>v.re< -margin)||points.every(v=>v.re>size.w+margin)||points.every(v=>v.im< -margin)||points.every(v=>v.im>size.h+margin)){flush();return;}
      if(Math.max(error,deviation)<=curvePixelTolerance){
       append(a,b);return;
      }
     }
    }
   }
   if(depth>=40||mid===t1||mid===t2){flush();return;}
   visit(t1,mid,a,m,depth+1);visit(mid,t2,m,b,depth+1);
  }
  let a=sample(0);
  for(let k=0;k<initialSegments;k++){const next=sample((k+1)/initialSegments);visit(k/initialSegments,(k+1)/initialSegments,a,next,0);a=next;}
  flush();
 }
 return output;
}
