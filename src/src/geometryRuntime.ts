import {buildDerivedGeometry} from './geometryDerived';
import {geometryAffine} from './geometryAffine';
import {canonicalExpression,freeVariables} from './expression';
import {compileExpression} from './math';
import {ellipseEquation2D,roundSurfaceEquation} from './equationGeometry';
import {compileRelation,contourPaths} from './implicit';
import {arcPoint,curvePixelTolerance,type EllipticArc} from './curveSampling';
import {compilePlot,sampleCurve,surfaceTriangles,type Point3} from './plotRuntime';
import {GEOMETRY_EXPRESSION,isGeometryPoint,type GeometryObject,type GeometryRotationAxis} from './geometryUi';
import {axisPlane,constructionDraft,equilateralTriangle,localOnPlane,worldOnPlane,type ConstructionTool} from './geometryDrawing';
import {motionParameter,readMotion,resolveMotion} from './geometryMotion';

type GeometryPath={points:Point3[];closed?:boolean;curve?:EllipticArc};
type GeometryPlotWindow={left:number;right:number;bottom:number;top:number;xScale:number;yScale:number};
export type GeometryShape={
 note?:string;
 rationalLine?:boolean;
 center:Point3;paths:GeometryPath[];point?:Point3;
 infinite?:'line'|'ray';arrow?:boolean;arc?:{radius:number;sweep:number};
};
const origin:Point3=[0,0,0];
const add=(a:Point3,b:Point3):Point3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a:Point3,b:Point3):Point3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const scale=(p:Point3,s:number):Point3=>[p[0]*s,p[1]*s,p[2]*s];
const dot=(a:Point3,b:Point3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Point3,b:Point3):Point3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const centerOf=(points:Point3[])=>points.reduce((sum,p)=>add(sum,scale(p,1/points.length)),origin);
const path=(points:Point3[],closed=false):GeometryPath=>({points,closed});
const normalize=(text:string)=>text.replace(/（/g,'(').replace(/）/g,')').replace(/，/g,',').trim();
type Constants=Record<string,number>;

function constantsFor(object:GeometryObject):Constants{
 return Object.fromEntries(Object.entries(object.parameters).map(([name,text])=>{
  const value=Number(text);
  if(!text.trim()||!Number.isFinite(value))throw Error(`参数 ${name} 必须是有限数值。`);
  return [name,value];
 }));
}

function scalar(source:string,params:Constants,label:string){
 try{
  if(freeVariables(source,[]).some(name=>!Object.hasOwn(params,name)))throw Error();
  const value=compileExpression(source,params)(0);
  if(Number.isFinite(value))return value;
 }catch{/* Keep the error tied to its field. */}
 throw Error(`${label}必须是有限实数表达式。`);
}

function splitTopLevel(source:string){
 let depth=0,start=0;
 const parts:string[]=[];
 for(let i=0;i<source.length;i++){
  if(source[i]==='(')depth++;
  else if(source[i]===')')depth--;
  if(depth<0)throw Error('坐标括号不匹配。');
  if(!depth&&/[,;；]/.test(source[i])){parts.push(source.slice(start,i).trim());start=i+1;}
 }
 if(depth!==0)throw Error('坐标括号不匹配。');
 return [...parts,source.slice(start).trim()];
}

function tuple(source:string,dimension:GeometryObject['dimension'],params:Constants,label:string):Point3{
 const text=normalize(source).replace(/^\p{L}\w*\s*(?=\()/u,'');
 const parts=splitTopLevel(text.startsWith('(')&&text.endsWith(')')?text.slice(1,-1):text);
 if(parts.length!==(dimension==='3d'?3:2))throw Error(`${label}需要 ${dimension==='3d'?3:2} 个坐标分量。`);
 const values=parts.map(part=>scalar(part,params,label));
 return [values[0],values[1],values[2]??0];
}
export {scalar as geometryScalar,tuple as geometryTuple};

function circle(center:Point3,u:Point3,v:Point3,samples=72){
 const curve={center,u,v,start:0,sweep:2*Math.PI};
 return {...path(Array.from({length:samples},(_,i)=>arcPoint(curve,i/samples)),true),curve};
}

function sphere(center:Point3,r:number){
 const paths:GeometryPath[]=[];
 for(let i=1;i<8;i++){
  const latitude=Math.PI*(i/8-.5),width=r*Math.cos(latitude);
  paths.push(circle(add(center,[0,0,r*Math.sin(latitude)]),[width,0,0],[0,width,0],40));
 }
 for(let i=0;i<8;i++){
  const angle=Math.PI*i/8;
  paths.push(circle(center,[r*Math.cos(angle),r*Math.sin(angle),0],[0,0,r],48));
 }
 return paths;
}

function tube(center:Point3,u:Point3,v:Point3,top:Point3,cone=false){
 const base=circle(center,u,v,48),roof=cone?undefined:circle(top,u,v,48);
 const edges=base.points.filter((_,i)=>i%6===0).map((point,i)=>path([point,roof?.points[i*6]??top]));
 return [base,...(roof?[roof]:[]),...edges];
}

function euler(point:Point3,angles:Point3):Point3{
 const [x,y,z]=angles.map(angle=>angle*Math.PI/180);
 const [px,py,pz]=point;
 const y1=py*Math.cos(x)-pz*Math.sin(x),z1=py*Math.sin(x)+pz*Math.cos(x);
 const x2=px*Math.cos(y)+z1*Math.sin(y);
 return [x2*Math.cos(z)-y1*Math.sin(z),x2*Math.sin(z)+y1*Math.cos(z),z1*Math.cos(y)-px*Math.sin(y)];
}

function rotationFor(degrees:number,axis:GeometryRotationAxis='z'):(point:Point3)=>Point3{
 if(!Number.isFinite(degrees))throw Error('旋转角必须是有限实数。');
 const angle=degrees%360*Math.PI/180;
 if(!angle)return point=>point;
 const sin=Math.sin(angle),cos=Math.cos(angle);
 const fixed=axis==='x'?0:axis==='y'?1:2,a=(fixed+1)%3,b=(fixed+2)%3;
 return point=>{
  const rotated:Point3=[...point];
  rotated[a]=point[a]*cos-point[b]*sin;
  rotated[b]=point[a]*sin+point[b]*cos;
  return rotated;
 };
}

function expressionShape(object:GeometryObject,params:Constants,window?:GeometryPlotWindow):GeometryShape{
 let expression=normalize(object.values.expression).replace(/＝/g,'=');
 const binding=expression.match(/^\p{L}+\s*\(([^()]*)\)\s*=\s*(.+)$/u);
 if(binding){
  const variables=binding[1].split(',').map(v=>v.trim());
  if(variables.length!==(object.dimension==='3d'?2:1)||new Set(variables).size!==variables.length||variables.some(v=>!/^\p{L}$/u.test(v)))throw Error('请检查函数的自变量。');
  expression=canonicalExpression(binding[2]).replace(/\p{L}+/gu,name=>{
   const index=variables.indexOf(name);
   return index===-1?name:index===0?'x':'y';
  });
 }
 if(object.dimension==='2d'){
  const affine=/[/÷]/.test(expression)?geometryAffine(expression,params):null;
  if(affine?.parametricDenominator){const [a,b,c]=affine.coefficients,p:Point3=[-c*a,-c*b,0];return {center:origin,paths:[path([p,add(p,[b,-a,0])])],infinite:'line',rationalLine:affine.parametricDenominator,note:affine.limit?'原式在此参数无定义，显示极限直线':undefined};}
 }
 const plot=compilePlot({...object,expression,parameters:params},object.dimension);
 if(plot.kind==='region')throw Error('几何表达式请输入函数或等式。');
 if(object.dimension==='2d'){
  const ellipse=plot.kind==='implicit'?ellipseEquation2D(plot.source,params):null;
  if(ellipse){
   const center:Point3=[...ellipse.center,0];
   return {center,paths:[circle(center,[...ellipse.u,0],[...ellipse.v,0])]};
  }
  const {x,y,scale:ratio,rotation=0}=object.transform;
  let bounds=window?{left:(window.left-x)/ratio,right:(window.right-x)/ratio,bottom:(window.bottom-y)/ratio,top:(window.top-y)/ratio}
   :{left:-11,right:11,bottom:-9,top:9};
  let sx=(window?.xScale??25)*ratio,sy=(window?.yScale??25)*ratio;
  if(window&&rotation%360){
   // Sample the bounding box of the viewport in the equation's coordinates.
   const inverse=rotationFor(-rotation);
   const corners=[bounds.left,bounds.right].flatMap(u=>[bounds.bottom,bounds.top].map(v=>inverse([u,v,0])));
   const xs=corners.map(point=>point[0]),ys=corners.map(point=>point[1]);
   bounds={left:Math.min(...xs),right:Math.max(...xs),bottom:Math.min(...ys),top:Math.max(...ys)};
   sx=sy=Math.max(sx,sy);
  }
  if(plot.kind==='implicit'){
   const lines=contourPaths(compileRelation(expression,params),bounds,window?[sx,sy]:[25,25]);
   return {center:origin,paths:lines.map(line=>path(line.map(([x,y])=>[x,y,0])))};
  }
  const interval:[number,number]=[bounds.left,bounds.right];
  if(!window)return {center:origin,paths:sampleCurve(plot,interval,180).map(line=>path(line))};
  const clip={left:0,right:(bounds.right-bounds.left)*sx,top:0,bottom:(bounds.top-bounds.bottom)*sy,
   origin:[-bounds.left*sx,bounds.top*sy] as [number,number],scale:[sx,-sy] as [number,number]};
  const project=([px,py]:Point3):Point3=>[(px-bounds.left)*sx,(bounds.top-py)*sy,0];
  return {center:origin,paths:sampleCurve(plot,interval,Math.ceil(Math.max(60,Math.min(520,clip.right/3))),curvePixelTolerance,project,clip).map(line=>path(line))};
 }
 const round=plot.kind==='implicit'?roundSurfaceEquation(plot.source,params):null;
 if(round?.kind==='sphere')return {center:round.center,paths:sphere(round.center,round.radius)};
 if(round?.kind==='cylinder')return {center:round.center,paths:tube(add(round.center,[0,0,-8]),[round.radius,0,0],[0,round.radius,0],add(round.center,[0,0,8]))};
 if(plot.kind==='implicit'){
  const vertices=surfaceTriangles(plot,6,18),paths:GeometryPath[]=[];
  for(let i=0;i<vertices.length;i+=9)paths.push(path([vertices.slice(i,i+3) as Point3,vertices.slice(i+3,i+6) as Point3,vertices.slice(i+6,i+9) as Point3],true));
  return {center:origin,paths};
 }
 const paths:GeometryPath[]=[];
 for(let fixed=-6;fixed<=6;fixed++){
  for(const swap of [false,true]){
   const line={...plot,point:(t:number):Point3=>swap?[fixed,t,plot.value(fixed,t)]:[t,fixed,plot.value(t,fixed)]};
   paths.push(...sampleCurve(line,[-6,6],48).map(points=>path(points)));
  }
 }
 return {center:origin,paths};
}

function movingPoint(object:GeometryObject,params:Constants,center:Point3):Point3{
 const source=normalize(object.values.path).replace(/＝/g,'='),t=scalar(object.values.parameter,params,'路径参数 t');
 if(t<0||t>1)throw Error('路径参数 t 必须在 0 到 1 之间。');
 const angle=2*Math.PI*t;
 if(source==='圆周')return add(center,[Math.cos(angle),Math.sin(angle),0]);
 if(source.includes('=')){
  const sides=source.split('=');
  const circle=sides.length===2?roundSurfaceEquation(`(${sides[0]})-(${sides[1]})`,params):null;
  if(circle?.kind==='cylinder')return [circle.center[0]+circle.radius*Math.cos(angle),circle.center[1]+circle.radius*Math.sin(angle),center[2]];
  throw Error('动点方程目前支持圆周，也可输入含 t 的参数坐标。');
 }
 const entries=splitTopLevel(source);
 if(entries.length===2&&entries.every(entry=>entry.includes('(')&&entry.endsWith(')'))){
  const [a,b]=entries.map(entry=>tuple(entry,object.dimension,params,'路径端点'));
  return add(a,scale(sub(b,a),t));
 }
 return tuple(source,object.dimension,{...params,t},'动点参数坐标');
}

function verticesShape(object:GeometryObject,params:Constants):GeometryShape{
 const points=splitTopLevel(normalize(object.values.vertices)).map(text=>tuple(text,object.dimension,params,'顶点'));
 const expected=object.type==='三角形'?3:object.type==='其他空间几何体'?4:undefined;
 if(points.length<3||points.length>100||(expected&&points.length!==expected))throw Error(expected?`请输入 ${expected} 个顶点。`:'请输入 3 到 100 个顶点。');
 const [a,b,c,d]=points;
 if(expected===4){
  if(dot(cross(sub(b,a),sub(c,a)),sub(d,a))===0)throw Error('四面体的四个顶点不能共面。');
  return {center:centerOf(points),paths:[path([a,b,c],true),...points.slice(0,3).map(point=>path([point,d]))]};
 }
 if(object.dimension==='2d')constructionDraft(object.type==='三角形'?'三角形':'多边形',points.map(([x,y])=>[x,y]));
 if(!points.slice(2).some(point=>Math.hypot(...cross(sub(b,a),sub(point,a)))>0))throw Error('顶点不能全部共线。');
 return {center:centerOf(points),paths:[path(points,true)]};
}

function construct(object:GeometryObject,params:Constants,window?:GeometryPlotWindow):GeometryShape{
 const {type,values,dimension}=object;
 if(type===GEOMETRY_EXPRESSION)return expressionShape(object,params,window);
 if(values.vertices!==undefined)return verticesShape(object,params);
 const center=tuple(values.position,dimension,params,'位置坐标');
 if(isGeometryPoint(object))return {center,paths:[],point:values.pointMode==='动点'?movingPoint(object,params,center):center};
 if(values.end!==undefined){
  const end=tuple(values.end,dimension,params,'终点坐标');
  if(type==='等边三角形'){
   const points=equilateralTriangle([center[0],center[1]],[end[0],end[1]]).map(([x,y]):Point3=>[x,y,0]);
   return {center:centerOf(points),paths:[path(points,true)]};
  }
  const infinite=type==='直线'?'line':type==='射线'?'ray':undefined;
  if(infinite&&center.every((value,i)=>value===end[i]))throw Error('直线或射线需要两个不同的点。');
  return {center,paths:[path([center,end])],infinite,arrow:type.includes('向量')};
 }
 function length(key:string,label:string){
  const value=scalar(values[key],params,label);
  if(value<=0)throw Error(`${label}必须大于 0。`);
  return value;
 }
 if(values.radius!==undefined){
  const radius=length('radius',type==='椭圆'?'长半轴':'半径');
  if(type==='圆弧'){
   const radians=(value:string,label:string)=>(scalar(value.replace(/°/g,''),params,label)%360)*Math.PI/180;
   const start=radians(values.startAngle,'起始角'),end=radians(values.endAngle,'终止角'),turn=2*Math.PI;
   const ccw=((end-start)%turn+turn)%turn;
   if(Math.min(ccw,turn-ccw)<1e-9)throw Error('圆弧的起始角和终止角不能相同。');
   if(values.direction!=='逆时针'&&values.direction!=='顺时针')throw Error('请选择圆弧方向。');
   const sweep=values.direction==='顺时针'?ccw-turn:ccw;
   const segments=Math.max(6,Math.ceil(Math.abs(sweep)*36));
   const curve:EllipticArc={center,u:[radius,0,0],v:[0,radius,0],start,sweep};
   const points=Array.from({length:segments+1},(_,i)=>arcPoint(curve,i/segments));
   return {center,paths:[{...path(points),curve}],arc:{radius,sweep}};
  }
  if(type==='圆形'||type==='椭圆'){
   const angle=type==='椭圆'&&values.rotation?scalar(values.rotation.replace(/°/g,''),params,'旋转角'):0;
   const rotation:Point3=[0,0,angle],short=type==='椭圆'?length('height','短半轴'):radius;
   return {center,paths:[circle(center,euler([radius,0,0],rotation),euler([0,short,0],rotation))]};
  }
  if(type==='球体')return {center,paths:sphere(center,radius)};
  const height=length('height','高度'),axis=tuple(values.direction,dimension,params,'轴向'),norm=Math.hypot(...axis);
  if(!norm)throw Error('轴向不能是零向量。');
  const normal=scale(axis,1/norm),side=cross(normal,Math.abs(normal[2])>.9?[1,0,0]:[0,0,1]);
  const u=scale(side,radius/Math.hypot(...side)),v=cross(normal,u),top=add(center,scale(normal,height));
  return {center,paths:tube(center,u,v,top,type==='圆锥体')};
 }
 const width=length('size','边长或宽度'),height=values.height===undefined?width:length('height','高度');
 const angles:Point3=values.rotation
  ?dimension==='3d'?tuple(values.rotation.replace(/°/g,''),dimension,params,'欧拉角'):[0,0,scalar(values.rotation.replace(/°/g,''),params,'旋转角')]
  :origin;
 const corners=(z:number)=>[[-width/2,-height/2,z],[width/2,-height/2,z],[width/2,height/2,z],[-width/2,height/2,z]].map(p=>add(center,euler(p as Point3,angles)));
 if(dimension==='2d'||type==='平面')return {center,paths:[path(corners(0),true)]};
 const depth=values.depth===undefined?width:length('depth','深度'),base=corners(-depth/2),roof=corners(depth/2);
 return {center,paths:[path(base,true),path(roof,true),...base.map((point,i)=>path([point,roof[i]]))]};
}

export function resolveConstructionPoints(object:GeometryObject,objects:GeometryObject[],visited=new Set<GeometryObject>()){
 const construction=object.construction;
 if(!construction)return undefined;
 const hits=[...construction.points],plane=object.plane??axisPlane('XY');
 for(const {index,id,live} of construction.links){
  const source=objects.find(item=>item.id===id&&isGeometryPoint(item));
  if(!source){if(live)throw Error('源对象不存在或已删除。');continue;}
  const point=buildGeometry(source,objects,undefined,visited).point!;
  const local=localOnPlane(point,plane);
  if(!local)throw Error(`${source.name} 已离开构造平面。`);
  hits[index]=local;
 }
 return hits;
}

export function resolveConstructionValues(object:GeometryObject,objects:GeometryObject[],visited=new Set<GeometryObject>()){
 const points=resolveConstructionPoints(object,objects,visited);
 return points?{...object.values,...constructionDraft(object.type as ConstructionTool,points).values}:object.values;
}

export function geometryMotionFor(object:GeometryObject,objects:GeometryObject[]=[],visited=new Set<GeometryObject>([object])){
 return resolveMotion(readMotion(object.values.motion),object.dimension,constantsFor(object),id=>{
  const source=objects.find(item=>item.id===id);return source?buildGeometry(source,objects,undefined,visited):undefined;
 });
}
export function buildGeometry(object:GeometryObject,objects:GeometryObject[]=[],window?:GeometryPlotWindow,visited=new Set<GeometryObject>()):GeometryShape{
 if(visited.has(object))throw Error('几何对象存在循环依赖。');
 const next=new Set(visited);next.add(object);
 if(object.derived)return buildDerivedGeometry(object,id=>{const source=objects.find(item=>item.id===id);if(!source)throw Error('源对象不存在或已删除。');return {object:source,shape:buildGeometry(source,objects,window,next)};});
 const points=object.connections?.map(endpoint=>{
  const source=objects.find(item=>item.id===endpoint.id&&isGeometryPoint(item));
  if(source)try{return buildGeometry(source,objects,undefined,next).point??endpoint.position;}catch(error){if(source.derived||source.type==='动点'||(error as Error).message.includes('循环'))throw error;/* Keep the saved endpoint until the point is valid again. */}
  if(endpoint.live)throw Error('源对象不存在或已删除。');
  return endpoint.position;
 });
 const values=resolveConstructionValues(object,objects,next);
 let moving:GeometryShape|undefined;
 if(object.type==='动点'){
  const motion=geometryMotionFor(object,objects,next),t=motionParameter(motion,scalar(object.values.parameter,constantsFor(object),'路径参数'));
  const point=motion.at(t);moving={center:point,point,paths:[]};
 }
 const shape=points?{center:centerOf(points),paths:[path(points,points.length>=3)]}
  :moving??construct({...object,values,dimension:object.plane?'2d':object.dimension},constantsFor(object),window);
 const {x,y,z,scale:ratio,rotation=0,rotationAxis}=object.transform,translation:Point3=[x,y,z];
 const rotate=rotationFor(rotation,object.plane||object.dimension==='2d'?'z':rotationAxis);
 const orient=(vector:Point3)=>scale(rotate(vector),ratio);
 const placed=(point:Point3)=>object.plane?worldOnPlane([point[0],point[1]],object.plane):point;
 const transform=(point:Point3)=>{
  const value=add(placed(add(shape.center,orient(sub(point,shape.center)))),translation);
  if(!value.every(Number.isFinite))throw Error('对象坐标超出数值范围。');
  return value;
 };
 return {...shape,arc:shape.arc&&{...shape.arc,radius:shape.arc.radius*ratio},center:transform(shape.center),point:shape.point?transform(shape.point):undefined,
  paths:shape.paths.map(line=>{
   const points=line.points.map(transform);
   if(!line.curve)return {...line,points};
   const {curve}=line,center=transform(curve.center);
   const vector=(value:Point3)=>{
    const oriented=orient(value);
    return object.plane?add(scale(object.plane.u,oriented[0]),scale(object.plane.v,oriented[1])):oriented;
   };
   return {...line,points,curve:{...curve,center,u:vector(curve.u),v:vector(curve.v)}};
  })};
}

export function geometryVectorResult(object:GeometryObject,action:string,objects:GeometryObject[]=[]):number|Point3|{length:number;direction:Point3|null}{
 const shape=buildGeometry(object,objects),[start,end]=shape.paths[0].points,u=sub(end,start);
 if(action==='长度与方向'){
  const length=Math.hypot(...u);
  return {length,direction:length?scale(u,1/length):null};
 }
 const v=tuple(object.values.other,object.dimension,constantsFor(object),'另一向量');
 switch(action){
  case '向量加法':return add(u,v);
  case '向量减法':return sub(u,v);
  case '数量积':return dot(u,v);
  case '向量积':return cross(u,v);
  case '向量投影':{
   const length=Math.hypot(...v);
   if(!length)throw Error('无法向零向量投影。');
   const direction=scale(v,1/length);
   return scale(direction,dot(u,direction));
  }
  default:throw Error('请选择向量运算。');
 }
}
