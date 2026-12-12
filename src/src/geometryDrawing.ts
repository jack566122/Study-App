import type {Point3} from './plotRuntime';
import type {GeometryShape} from './geometryRuntime';
import type {GeometryObject} from './geometryUi';

export type PlanePoint=[number,number];
export type DrawingPlane={origin:Point3;u:Point3;v:Point3;label?:string};
export const constructionTools=['点','动点','线段','直线','射线','二维向量','圆形','三角形','等边三角形','多边形'] as const;
export type ConstructionTool=typeof constructionTools[number];
export const geometryEditLabels={move:'平移',rotate:'旋转',parameters:'参数'} as const;
export type GeometryEditTool=keyof typeof geometryEditLabels;
export type DrawingDraft={type:string;values:Record<string,string>};
export type DrawingHit={point:PlanePoint;label?:string;id?:string};
export type ConstructionLinks={points:PlanePoint[];links:{index:number;id:string;live?:boolean}[]};
export const geometryUnit=20;

const add3=(a:Point3,b:Point3):Point3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub3=(a:Point3,b:Point3):Point3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul3=(a:Point3,s:number):Point3=>[a[0]*s,a[1]*s,a[2]*s];
const dot3=(a:Point3,b:Point3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const distance=(a:PlanePoint,b:PlanePoint)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const cross=(a:PlanePoint,b:PlanePoint)=>a[0]*b[1]-a[1]*b[0];
const dot=(a:PlanePoint,b:PlanePoint)=>a[0]*b[0]+a[1]*b[1];
const add=(a:PlanePoint,b:PlanePoint):PlanePoint=>[a[0]+b[0],a[1]+b[1]];
const mul=(a:PlanePoint,s:number):PlanePoint=>[a[0]*s,a[1]*s];
const sub=(a:PlanePoint,b:PlanePoint):PlanePoint=>[a[0]-b[0],a[1]-b[1]];
const along=(a:PlanePoint,b:PlanePoint,t:number):PlanePoint=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
export function equilateralTriangle(a:PlanePoint,b:PlanePoint):[PlanePoint,PlanePoint,PlanePoint]{
 if(distance(a,b)<1e-6)throw Error('等边三角形需要两个不同的底边端点。');
 const [dx,dy]=sub(b,a),height=Math.sqrt(3)/2;
 return [a,b,add(along(a,b,.5),[-dy*height,dx*height])];
}
export const coordinateText=(n:number)=>String(Number(n.toFixed(6)));
// Stored coordinates must retain rotation precision; only display labels round.
export const tupleText=(p:readonly number[])=>`(${p.map(String).join(', ')})`;
export function screenArc(arc:NonNullable<GeometryShape['arc']>,start:PlanePoint,end:PlanePoint,xScale=geometryUnit,yScale=xScale){
 return `M${start.join(',')} A${arc.radius*xScale},${arc.radius*yScale} 0 ${Math.abs(arc.sweep)>Math.PI?1:0} ${arc.sweep<0?1:0} ${end.join(',')}`;
}

export function clipGeometryLine([a,b]:PlanePoint[],ray:boolean,bounds:PlanePoint):PlanePoint[]{
 const delta=[b[0]-a[0],b[1]-a[1]];
 let lower=ray?0:-Infinity,upper=Infinity;
 for(const axis of [0,1]){
  const bound=bounds[axis];
  if(delta[axis]===0){if(Math.abs(a[axis])>bound)return [];continue;}
  const first=(-bound-a[axis])/delta[axis],last=(bound-a[axis])/delta[axis];
  lower=Math.max(lower,Math.min(first,last));
  upper=Math.min(upper,Math.max(first,last));
 }
 if(!Number.isFinite(lower)||!Number.isFinite(upper)||lower>upper)return [];
 return [lower,upper].map(t=>[a[0]+t*delta[0],a[1]+t*delta[1]]);
}

export function axisPlane(name:'XY'|'XZ'|'YZ'):DrawingPlane{
 const x:Point3=[1,0,0],y:Point3=[0,1,0],z:Point3=[0,0,1];
 return {origin:[0,0,0],u:name==='YZ'?y:x,v:name==='XY'?y:z,label:`${name} 平面`};
}
export function planeThrough(origin:Point3,a:Point3,b:Point3):DrawingPlane|null{
 const edge=sub3(a,origin),length=Math.hypot(...edge);
 if(length<1e-8)return null;
 const u=mul3(edge,1/length),other=sub3(b,origin),normalSide=sub3(other,mul3(u,dot3(other,u)));
 const width=Math.hypot(...normalSide);
 return width<1e-8?null:{origin,u,v:mul3(normalSide,1/width)};
}
export function worldOnPlane(point:PlanePoint,plane:DrawingPlane){
 return add3(plane.origin,add3(mul3(plane.u,point[0]),mul3(plane.v,point[1])));
}
export function localOnPlane(point:Point3,plane:DrawingPlane):PlanePoint|null{
 const delta=sub3(point,plane.origin),local:PlanePoint=[dot3(delta,plane.u),dot3(delta,plane.v)];
 const residual=sub3(delta,add3(mul3(plane.u,local[0]),mul3(plane.v,local[1])));
 return Math.hypot(...residual)<=1e-7*Math.max(1,Math.hypot(...delta))?local:null;
}
export function constructionDraft(type:ConstructionTool,points:PlanePoint[]):DrawingDraft{
 if(type==='点')return {type,values:{position:tupleText(points[0])}};
 if(points.length<2||points.some((p,i)=>points.slice(0,i).some(q=>distance(p,q)<1e-6)))throw Error('请选择不同的位置。');
 if(type==='圆形')return {type,values:{position:tupleText(points[0]),radius:coordinateText(distance(points[0],points[1]))}};
 if(type==='三角形'||type==='多边形'){
  if(points.length<3||!points.slice(2).some(p=>Math.abs(cross(sub(points[1],points[0]),sub(p,points[0])))>1e-6))throw Error('顶点不能全部共线。');
  const edges=points.map((p,i)=>({a:p,b:points[(i+1)%points.length]}));
  if(edges.some((edge,i)=>edges.some((other,j)=>j>i+1&&!(i===0&&j===edges.length-1)&&lineIntersection(edge,other))))throw Error('边发生交叉，请按边界顺序选点。');
  return {type,values:{vertices:points.map(tupleText).join(', ')}};
 }
 return {type,values:{position:tupleText(points[0]),end:tupleText(points[1])}};
}

type SnapLine={a:PlanePoint;b:PlanePoint;extent?:'ray'|'line'};
type SnapCircle={center:PlanePoint;radius:number};
const onLine=(t:number,line:SnapLine)=>line.extent==='line'||t>=-1e-8&&(line.extent==='ray'||t<=1+1e-8);
export function lineIntersection(a:SnapLine,b:SnapLine):PlanePoint|null{
 const u=sub(a.b,a.a),v=sub(b.b,b.a),between=sub(b.a,a.a),det=cross(u,v);
 if(Math.abs(det)<=1e-9*distance(a.a,a.b)*distance(b.a,b.b)||!det)return null;
 const s=cross(between,v)/det,t=cross(between,u)/det;
 return onLine(s,a)&&onLine(t,b)?along(a.a,a.b,s):null;
}

function lineCircle(line:SnapLine,circle:SnapCircle):PlanePoint[]{
 const [x,y]=sub(line.b,line.a),[u,v]=sub(line.a,circle.center),length=x*x+y*y;
 if(length<1e-12)return [];
 const t=-(x*u+y*v)/length,closest=along(line.a,line.b,t);
 const height=(circle.radius**2-distance(closest,circle.center)**2)/length;
 if(height< -1e-9)return [];
 const half=Math.sqrt(Math.max(0,height));
 return (half>1e-8?[t-half,t+half]:[t]).filter(at=>onLine(at,line)).map(at=>along(line.a,line.b,at));
}
function circleCircle(a:SnapCircle,b:SnapCircle):PlanePoint[]{
 const d=distance(a.center,b.center);
 if(d<1e-8||d>a.radius+b.radius+1e-8||d<Math.abs(a.radius-b.radius)-1e-8)return [];
 const side=(a.radius**2-b.radius**2+d*d)/(2*d),height=Math.sqrt(Math.max(0,a.radius**2-side*side));
 const center=along(a.center,b.center,side/d),[x,y]=sub(b.center,a.center);
 return (height>1e-8?[-height,height]:[0]).map(h=>[center[0]-y*h/d,center[1]+x*h/d]);
}

export function geometrySnapTargets(objects:GeometryObject[],shapes:ReadonlyMap<string,GeometryShape>,plane:DrawingPlane,editingId?:string){
 // Moving geometry must not attract itself through its generated endpoints or
 // other objects whose positions follow this edit.
 const excluded=new Set<string>();
 if(editingId){
  excluded.add(editingId);
  const edited=objects.find(object=>object.id===editingId);
  edited?.connections?.forEach(point=>excluded.add(point.id));
  edited?.construction?.links.forEach(point=>excluded.add(point.id));
  let previous=-1;
  while(previous!==excluded.size){
   previous=excluded.size;
   for(const object of objects)if(object.componentOf&&excluded.has(object.componentOf)
    ||object.segmentEndpoint&&excluded.has(object.segmentEndpoint.segmentId)
    ||object.derived?.sources.some(id=>excluded.has(id))
    ||object.connections?.some(point=>excluded.has(point.id))
    ||object.construction?.links.some(point=>excluded.has(point.id)))excluded.add(object.id);
  }
 }
 const points:DrawingHit[]=[],lines:SnapLine[]=[],circles:SnapCircle[]=[];
 for(const object of objects){
  if(excluded.has(object.id))continue;
  const shape=shapes.get(object.id);
  if(!shape)continue;
  if(shape.point){
   const point=localOnPlane(shape.point,plane);
   if(point)points.push({point,id:object.id,label:object.name});
   continue;
  }
  if(shape.arc){
   const curve=shape.paths[0].points;
   for(const [world,label] of [[shape.center,'圆心'],[curve[0],'端点'],[curve.at(-1)!,'端点']] as const){
    const point=localOnPlane(world,plane);
    if(point)points.push({point,label});
   }
   continue;
  }
  if(['圆形','椭圆','球体'].includes(object.type)){
   const center=localOnPlane(shape.center,plane);
   if(center)points.push({point:center,label:'圆心'});
   if(center&&object.type==='圆形'&&circles.length<30){
    const vertices=shape.paths[0].points,edge=localOnPlane(vertices[0],plane),quarter=localOnPlane(vertices[vertices.length/4],plane);
    if(edge&&quarter)circles.push({center,radius:distance(center,edge)});
   }
   continue;
  }
  if(['函数 / 方程','圆柱体','圆锥体'].includes(object.type))continue;
  for(const path of shape.paths){
   if(path.points.length>100)continue;
   const vertices=path.points.map(point=>localOnPlane(point,plane));
   for(const vertex of vertices)if(vertex)points.push({point:vertex,label:'端点'});
   for(let i=0;i<vertices.length-(path.closed?0:1);i++){
    const a=vertices[i],b=vertices[(i+1)%vertices.length];
    if(!a||!b)continue;
    points.push({point:along(a,b,.5),label:'中点'});
    if(lines.length<80)lines.push({a,b,extent:shape.infinite});
   }
  }
 }
 for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){
  const point=lineIntersection(lines[i],lines[j]);
  if(point&&[i,j].every(k=>distance(point,lines[k].a)>1e-6&&distance(point,lines[k].b)>1e-6))points.push({point,label:'交点'});
 }
 for(let i=0;i<circles.length;i++){
  for(const line of lines)for(const point of lineCircle(line,circles[i]))points.push({point,label:'交点'});
  for(let j=i+1;j<circles.length;j++)for(const point of circleCircle(circles[i],circles[j]))points.push({point,label:'交点'});
 }
 return points;
}

export function snapHit(point:PlanePoint,targets:{hit:DrawingHit;screenPoint:PlanePoint}[],screen:(point:PlanePoint)=>PlanePoint,radius:number,axisNames:readonly [string,string]=['X','Y']){
 const cursor=screen(point);
 let best:DrawingHit={point},bestDistance=radius;
 for(const {hit,screenPoint} of targets){
  const pixels=distance(screenPoint,cursor);
  if(pixels>radius||best.id&&!hit.id)continue;
  if(pixels<bestDistance||hit.id&&!best.id){best=hit;bestDistance=pixels;}
 }
 if(best.label)return best;
 const origin:PlanePoint=[0,0];
 if(distance(screen(origin),cursor)<radius)return {point:origin,label:'原点'};
 // Prefer an actual nearby lattice point before an axis projection, which
 // otherwise wins at distance zero for every point already on that axis.
 const grid:PlanePoint=[Math.round(point[0]),Math.round(point[1])];
 if(distance(screen(grid),cursor)<radius*.56)return {point:grid,label:'网格点'};
 const axes:DrawingHit[]=[{point:[point[0],0],label:`${axisNames[0]} 轴`},{point:[0,point[1]],label:`${axisNames[1]} 轴`}];
 for(const hit of axes){
  const pixels=distance(screen(hit.point),cursor);
  if(pixels<bestDistance){best=hit;bestDistance=pixels;}
 }
 return best;
}

export const editableSketchTypes=['线段','直线','射线','三角形','多边形','矩形','正方形','圆形','椭圆','圆弧'];
export const primitiveSketchTypes=['线段','直线','射线','圆形','椭圆'];
type Control={key:string;point:PlanePoint;label:string;kind:'vertex'|'edge'|'move'|'rotate'|'size'};
const xy=([x,y]:Point3):PlanePoint=>[x,y];
const segment=(type:string)=>type==='线段'||type==='直线'||type==='射线';
const freePolygon=(type:string)=>type==='三角形'||type==='多边形';
const box=(type:string)=>type==='矩形'||type==='正方形';
const heading=(point:PlanePoint)=>Math.atan2(point[1],point[0]);
const degrees=(radians:number)=>radians*180/Math.PI;
const wrapAngle=(radians:number)=>Math.atan2(Math.sin(radians),Math.cos(radians));
const angleText=(radians:number)=>coordinateText((degrees(radians)%360+360)%360);
const unit=(vector:PlanePoint)=>mul(vector,1/Math.hypot(...vector));

export function sketchPoints(shape:GeometryShape){return shape.paths[0]?.points.map(xy)??[];}
export function sketchCenter(type:string,shape:GeometryShape):PlanePoint{
 if(segment(type)){
  const [start,end]=sketchPoints(shape);
  return along(start,end,.5);
 }
 return xy(shape.center);
}
export function sketchRotation(type:string,shape:GeometryShape){
 const points=sketchPoints(shape),center=xy(shape.center);
 return heading(segment(type)||freePolygon(type)||box(type)?sub(points[1],points[0]):sub(points[0],center));
}
function pointPatch(type:string,points:PlanePoint[]){
 return constructionDraft(type as ConstructionTool,points).values;
}
export function sketchValues(type:string,shape:GeometryShape):Record<string,string>{
 const points=sketchPoints(shape),center=xy(shape.center),position=tupleText(center);
 if(segment(type)||freePolygon(type))return pointPatch(type,points);
 if(box(type))return {position,rotation:coordinateText(degrees(sketchRotation(type,shape))),size:coordinateText(distance(points[0],points[1])),
  ...(type==='矩形'?{height:coordinateText(distance(points[1],points[2]))}:{})};
 const radius=coordinateText(shape.arc?.radius??distance(center,points[0]));
 if(type==='圆弧')return {position,radius,startAngle:angleText(heading(sub(points[0],center))),endAngle:angleText(heading(sub(points.at(-1)!,center))),direction:shape.arc!.sweep<0?'顺时针':'逆时针'};
 if(type==='圆形')return {position,radius};
 const long=distance(center,points[0]),short=distance(center,points[points.length/4]);
 const angle=sketchRotation(type,shape)+(long<short?Math.PI/2:0);
 return {position,radius:coordinateText(Math.max(long,short)),height:coordinateText(Math.min(long,short)),rotation:coordinateText(degrees(wrapAngle(angle)))};
}
export function sketchControls(type:string,shape:GeometryShape,project?:(point:PlanePoint)=>PlanePoint,bounds?:PlanePoint):Control[]{
 const points=sketchPoints(shape);
 if(points.length<2||!editableSketchTypes.includes(type))return [];
 const center=sketchCenter(type,shape),move:Control={key:'move',point:center,label:'移动图形',kind:'move'};
 const rotate=(axisPoint:PlanePoint):Control=>{
  let factor=1.3;
  if(project&&primitiveSketchTypes.includes(type)){
   const extent=distance(project(center),project(axisPoint));
   if(Number.isFinite(extent)&&extent>1e-8)factor=Math.max(factor,1+32/extent);
  }
  const candidate=along(center,axisPoint,factor);
  let point=!project||project(candidate).every(Number.isFinite)?candidate:along(center,axisPoint,1.3);
  if(project&&bounds){
   const [dx,dy]=sub(point,center);
   const choices=[point,add(center,[-dx,-dy]),add(center,[-dy,dx]),add(center,[dy,-dx])];
   point=choices.find(p=>{const [x,y]=project(p);return Number.isFinite(x)&&Number.isFinite(y)&&x>=-bounds[0]+20&&x<=bounds[0]-72&&y>=-bounds[1]+65&&y<=bounds[1]-22;})??point;
  }
  return {key:'rotate',point,label:'旋转图形',kind:'rotate'};
 };
 if(type==='圆弧')return [
  move,{key:'radius',point:points[Math.floor(points.length/2)],label:'调整半径',kind:'size'},
  {key:'startAngle',point:points[0],label:'调整起始角',kind:'vertex'},
  {key:'endAngle',point:points.at(-1)!,label:'调整终止角',kind:'vertex'},rotate(points[0]),
 ];
 if(segment(type)||freePolygon(type)||box(type)){
  const controls:Control[]=[move,...points.map((point,i):Control=>({key:String(i),point,label:`调整顶点 ${i+1}`,kind:'vertex'}))];
  if(!segment(type))points.forEach((point,i)=>controls.push({key:`edge:${i}`,point:along(point,points[(i+1)%points.length],.5),label:`移动边 ${i+1}`,kind:'edge'}));
  const farthest=points.reduce((far,point)=>distance(point,center)>distance(far,center)?point:far,points[0]);
  return [...controls,rotate(farthest)];
 }
 const u:Control={key:'u',point:points[0],label:type==='圆形'?'调整半径':'调整长半轴',kind:'size'};
 return type==='圆形'?[move,u]:[move,u,{key:'v',point:points[points.length/4],label:'调整短半轴',kind:'size'},rotate(points[0])];
}

/** Snap only realizable drag positions; translation always uses one rigid delta. */
export function snapSketchDrag(type:string,shape:GeometryShape,key:string,delta:PlanePoint,targets:{hit:DrawingHit;screenPoint:PlanePoint}[],screen:(point:PlanePoint)=>PlanePoint,radius:number,axisNames:readonly [string,string]=['X','Y']):{delta:PlanePoint;hit?:DrawingHit}{
 const control=sketchControls(type,shape).find(item=>item.key===key);
 if(!control)return {delta};
 if(type==='椭圆'&&(key==='u'||key==='v')){
  const center=sketchCenter(type,shape),axis=unit(sub(control.point,center)),points=sketchPoints(shape);
  const other=distance(center,key==='u'?points[points.length/4]:points[0]);
  const moved=add(control.point,delta),point=add(center,mul(axis,dot(sub(moved,center),axis)));
  const eligible=(hit:DrawingHit)=>{
   const offset=sub(hit.point,center),size=dot(offset,axis);
   return size>1e-5&&Math.abs(cross(offset,axis))<1e-8*Math.max(1,size)
    &&(key==='u'?size>=other-1e-8:size<=other+1e-8);
  };
  const candidates=targets.filter(({hit})=>eligible(hit));
  const grid:DrawingHit={point:[Math.round(point[0]),Math.round(point[1])],label:'网格点'};
  if(eligible(grid)&&distance(screen(grid.point),screen(point))<radius*.56)candidates.push({hit:grid,screenPoint:screen(grid.point)});
  for(const i of [0,1])if(Math.abs(axis[i])>1e-12){
   const position=add(center,mul(axis,-center[i]/axis[i]));position[i]=0;
   const hit:DrawingHit={point:position,label:distance(position,[0,0])<1e-10?'原点':`${axisNames[1-i]} 轴`};
   if(eligible(hit))candidates.push({hit,screenPoint:screen(position)});
  }
  const hit=snapHit(point,candidates,screen,radius,axisNames);
  return hit.label&&eligible(hit)?{delta:sub(hit.point,control.point),hit}:{delta};
 }
 const anchors=key==='move'&&segment(type)?sketchPoints(shape)
  :control.kind==='vertex'||control.kind==='move'&&['圆形','椭圆','圆弧'].includes(type)?[control.point]:[];
 let best:{delta:PlanePoint;hit:DrawingHit;pixels:number;priority:number}|undefined;
 for(const anchor of anchors){
  const moved=add(anchor,delta),hit=snapHit(moved,targets,screen,radius,axisNames);
  if(!hit.label)continue;
  const pixels=distance(screen(moved),screen(hit.point)),priority=hit.id?0:1;
  if(!best||priority<best.priority||priority===best.priority&&pixels<best.pixels)
   best={delta:sub(hit.point,anchor),hit,pixels,priority};
 }
 return best?{delta:best.delta,hit:best.hit}:{delta};
}

export function rotateSketch(type:string,shape:GeometryShape,radians:number):Record<string,string>{
 if(!Number.isFinite(radians)||type==='圆形')return {};
 const center=sketchCenter(type,shape),points=sketchPoints(shape);
 if(segment(type)||freePolygon(type)){
  const cos=Math.cos(radians),sin=Math.sin(radians);
  return pointPatch(type,points.map(point=>{
   const [x,y]=sub(point,center);
   return add(center,[x*cos-y*sin,x*sin+y*cos]);
  }));
 }
 if(type==='圆弧')return {startAngle:angleText(heading(sub(points[0],center))+radians),endAngle:angleText(heading(sub(points.at(-1)!,center))+radians)};
 return {rotation:coordinateText(degrees(wrapAngle(sketchRotation(type,shape)+radians)))};
}

function resizeBox(type:string,shape:GeometryShape,index:number,kind:Control['kind'],delta:PlanePoint){
 const points=sketchPoints(shape),u=unit(sub(points[1],points[0])),v=unit(sub(points[3],points[0]));
 let width=distance(points[0],points[1]),height=distance(points[0],points[3]),center=xy(shape.center);
 if(kind==='edge'){
  if(type==='正方形')return {position:tupleText(add(center,delta))};
  // Only the selected side moves normally; both parallel sides share tangential motion.
  const a=points[index],b=points[(index+1)%4],midpoint=along(a,b,.5),outward=unit(sub(midpoint,center));
  const dimension=index%2===0?height:width,normal=dot(delta,outward),offset=Math.max(1e-5-dimension,normal);
  center=add(center,add(sub(delta,mul(outward,normal)),mul(outward,offset/2)));
  if(index%2===0)height+=offset;else width+=offset;
 }else{
  const anchor=points[(index+2)%4],move=add(points[index],delta),difference=sub(move,anchor);
  const signU=index===0||index===3?-1:1,signV=index<2?-1:1;
  width=dot(difference,u)*signU;height=dot(difference,v)*signV;
  if(type==='正方形')width=height=Math.max(1e-5,(width+height)/2);
  else {width=Math.max(1e-5,width);height=Math.max(1e-5,height);}
  center=add(anchor,mul(add(mul(u,width*signU),mul(v,height*signV)),.5));
 }
 return {position:tupleText(center),size:coordinateText(width),...(type==='矩形'?{height:coordinateText(height)}:{})};
}

export function adjustSketch(type:string,shape:GeometryShape,key:string,delta:PlanePoint):Record<string,string>{
 const control=sketchControls(type,shape).find(item=>item.key===key);
 if(!control)return {};
 const moved=add(control.point,delta),center=sketchCenter(type,shape);
 if(key==='rotate')return distance(moved,center)>1e-9?rotateSketch(type,shape,heading(sub(moved,center))-heading(sub(control.point,center))):{};
 const points=sketchPoints(shape),edge=control.kind==='edge'?Number(key.slice(5)):-1;
 if(segment(type)||freePolygon(type)){
  const result=points.map((point,i)=>key==='move'||i===edge||edge>=0&&i===(edge+1)%points.length?add(point,delta):String(i)===key?moved:point);
  try{return pointPatch(type,result);}catch{return {};}
 }
 if(key==='move')return {position:tupleText(moved)};
 if(box(type))return resizeBox(type,shape,edge>=0?edge:Number(key),control.kind,delta);
 const axis=sub(control.point,center),offset=sub(moved,center);
 if(type==='圆弧'){
  if(key==='radius')return {radius:coordinateText(Math.max(1e-5,Math.hypot(...offset)))};
  const angle=heading(offset),opposite=heading(sub(key==='startAngle'?points.at(-1)!:points[0],center));
  if(Math.hypot(...offset)>1e-6&&Math.abs(wrapAngle(angle-opposite))>1e-7)return {[key]:angleText(angle)};
  return {};
 }
 const size=Math.max(1e-5,type==='圆形'?Math.hypot(...offset):dot(unit(axis),offset));
 if(key==='v')return {height:coordinateText(Math.min(size,distance(center,points[0])))};
 return {radius:coordinateText(type==='椭圆'?Math.max(size,distance(center,points[points.length/4])):size)};
}

export function sketchSymmetryAxes(type:string,shape:GeometryShape):[PlanePoint,PlanePoint][]{
 const points=sketchPoints(shape),center=xy(shape.center);
 if(type==='椭圆'){
  const directions=[sub(points[0],center),sub(points[points.length/4],center)];
  return directions.map(direction=>[sub(center,direction),add(center,direction)]);
 }
 if(type==='圆弧'){
  const angle=sketchRotation(type,shape)+shape.arc!.sweep/2,extent=shape.arc!.radius;
  const direction:PlanePoint=[Math.cos(angle)*extent,Math.sin(angle)*extent];
  return [[sub(center,direction),add(center,direction)]];
 }
 if(!freePolygon(type)&&!box(type))return [];
 const relative=points.map(point=>sub(point,center));
 const extent=Math.max(...relative.map(point=>Math.hypot(...point))),tolerance=extent*1e-6+1e-6;
 const midpoints=relative.map((point,i)=>along(point,relative[(i+1)%relative.length],.5));
 const directions:PlanePoint[]=[];
 // Reflection reverses the boundary order. Verify the complete ring, not just a pair of vertices.
 for(const point of [...relative,...midpoints]){
  if(Math.hypot(...point)<=tolerance)continue;
  const direction=unit(point);
  if(directions.some(other=>Math.abs(cross(other,direction))<1e-6))continue;
  const reflect=(vertex:PlanePoint)=>sub(mul(direction,2*dot(vertex,direction)),vertex);
  const first=reflect(relative[0]),index=relative.findIndex(vertex=>distance(vertex,first)<=tolerance);
  if(index<0||relative.some((vertex,i)=>distance(reflect(vertex),relative[(index-i+relative.length)%relative.length])>tolerance))continue;
  directions.push(direction);
 }
 return directions.map(direction=>[sub(center,mul(direction,extent)),add(center,mul(direction,extent))]);
}
