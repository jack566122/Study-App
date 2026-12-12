import {constructionDraft,coordinateText,distance,rotateSketch,sketchCenter,sketchPoints,sketchRotation,sketchValues,tupleText,type ConstructionTool,type PlanePoint} from './geometryDrawing';
import {geometryScalar,geometryTuple,type GeometryShape} from './geometryRuntime';

export type SketchMeasurement={key:string;label:string;value:string;editable?:true};
export type TriangleAngleLock={index:number;value:number};
const degrees=180/Math.PI;
const subtract=([x,y]:PlanePoint,[u,v]:PlanePoint):PlanePoint=>[x-u,y-v];
const cross=([x,y]:PlanePoint,[u,v]:PlanePoint)=>x*v-y*u;
const dot=([x,y]:PlanePoint,[u,v]:PlanePoint)=>x*u+y*v;
const polygonArea2=(points:PlanePoint[])=>points.reduce((sum,point,index)=>sum+cross(subtract(point,points[0]),subtract(points[(index+1)%points.length],points[0])),0);
const free=(type:string)=>['三角形','多边形','线段','直线','射线'].includes(type);
const polygon=(type:string)=>['三角形','多边形','矩形','正方形'].includes(type);
const vertexName=(index:number)=>index<26?String.fromCharCode(65+index):`V${index+1}`;
const measured=(key:string,label:string,value:string|number,editable=false):SketchMeasurement=>({key,label,value:typeof value==='number'?coordinateText(value):value,...(editable?{editable:true}:{})});
const displayTuple=(point:readonly number[])=>`(${point.map(coordinateText).join(', ')})`;

function vertexAngle(points:PlanePoint[],index:number,winding:number){
 const vertex=points[index],before=subtract(points[(index+points.length-1)%points.length],vertex),after=subtract(points[(index+1)%points.length],vertex);
 const angle=winding*Math.atan2(cross(after,before),dot(after,before))*degrees;
 return (angle+360)%360;
}

export function sketchMeasurements(type:string,shape:GeometryShape):SketchMeasurement[]{
 const points=sketchPoints(shape),center=sketchCenter(type,shape);
 const conic=type==='圆形'||type==='椭圆'||type==='圆弧';
 const rows=[measured('position',type==='圆形'||type==='圆弧'?'圆心坐标':'中心坐标',displayTuple(center),true)];
 if(conic){
  const values=sketchValues(type,shape),radius=Number(values.radius);
  if(type==='椭圆'){
   const rotation=Number(values.rotation),perpendicular=(rotation+90)%180;
   rows.push(measured('radius','长半轴 a',radius,true),measured('height','短半轴 b',values.height,true),
    measured('majorAxis','长轴',2*radius,true),measured('minorAxis','短轴',2*Number(values.height),true),measured('rotation','倾斜角（°）',rotation,true),
    measured('axisDirection','对称轴方向',`${coordinateText((rotation+180)%180)}° / ${coordinateText((perpendicular+180)%180)}°`));
  }else{
   rows.push(measured('radius','半径',radius,true),measured('diameter','直径',radius*2,true));
   if(type==='圆形')rows.push(measured('perimeter','周长',2*Math.PI*radius),measured('area','面积',Math.PI*radius**2),measured('symmetry','对称轴','任意过圆心的直线'));
   else rows.push(measured('startAngle','起始角（°）',values.startAngle,true),measured('endAngle','终止角（°）',values.endAngle,true),
    measured('direction','弧线方向',values.direction,true),measured('arcLength','弧长',Math.abs(shape.arc!.sweep)*radius));
  }
  return rows;
 }
 const isPolygon=polygon(type),editableVertices=free(type),area2=isPolygon?polygonArea2(points):0;
 if(type==='正方形'||type==='矩形')rows.push(measured('size',type==='正方形'?'边长':'宽度',distance(points[0],points[1]),true));
 if(type==='矩形')rows.push(measured('height','高度',distance(points[1],points[2]),true));
 rows.push(measured('rotation',type==='三角形'?'底边旋转角（°）':isPolygon?'首边旋转角（°）':'倾斜角（°）',sketchRotation(type,shape)*degrees,true));
 let perimeter=0;
 for(let i=0;i<points.length;i++){
  const vertex=vertexName(i),next=(i+1)%points.length;
  rows.push(measured(`vertex:${i}`,`顶点 ${vertex}`,displayTuple(points[i]),editableVertices||isPolygon));
  if(isPolygon||next>i){
   const length=distance(points[i],points[next]);perimeter+=length;
   rows.push(measured(`length:${i}`,isPolygon?`边长 ${vertex}${vertexName(next)}`:type==='线段'?'长度':'方向参考长度',length,true));
  }
  if(isPolygon)rows.push(measured(`angle:${i}`,`内角 ${vertex}（°）`,vertexAngle(points,i,Math.sign(area2)),editableVertices));
 }
 if(isPolygon)rows.push(measured('perimeter','周长',perimeter),measured('area','面积',Math.abs(area2)/2));
 return rows;
}

// The input panel shows only the independent, useful controls for each object.
// These rows use the same measurement keys as the canvas manipulation tools.
export function sketchParameterFields(type:string,shape:GeometryShape):SketchMeasurement[]{
 const rows=sketchMeasurements(type,shape);
 const keys=type==='线段'?['vertex:0','vertex:1','length:0','rotation']
  :type==='射线'?['vertex:0','rotation']
  :type==='直线'?['vertex:0','vertex:1','rotation']
  :type==='圆形'?['position','radius']
  :type==='椭圆'?['position','majorAxis','minorAxis','rotation']
  :type==='圆弧'?['position','radius','startAngle','endAngle','direction']
  :type==='正方形'?['position','size','rotation']
  :type==='矩形'?['position','size','height','rotation']
  :rows.filter(row=>row.editable).map(row=>row.key);
 return keys.flatMap(key=>{
  const row=rows.find(row=>row.key===key);
  if(!row)return [];
  const label=key==='vertex:0'&&['线段','直线','射线'].includes(type)?type==='射线'?'端点坐标':'起点坐标'
   :key==='vertex:1'&&['线段','直线'].includes(type)?type==='直线'?'参考点坐标':'终点坐标'
   :key==='position'?type==='圆形'||type==='圆弧'?'圆心':'中心'
   :key==='rotation'&&['线段','直线','射线','椭圆'].includes(type)?'倾斜角（°）':row.label;
  return [{...row,label}];
 });
}

export function editSketchMeasurement(type:string,shape:GeometryShape,key:string,input:string,lockedAngle?:TriangleAngleLock):Record<string,string>{
 const points=sketchPoints(shape),center=sketchCenter(type,shape);
 const expression=input.replace(/√\s*(?=\()/g,'sqrt');
 const angle=()=>geometryScalar(expression.replace(/°/g,''),{},'角度');
 function length(){
  const value=geometryScalar(expression,{},'长度');
  if(value<1e-6)throw Error('长度至少为 0.000001。');
  return value;
 }
 function position(){
  const [x,y]=geometryTuple(expression,'2d',{},'坐标');
  return [x,y] as PlanePoint;
 }
 const patch=(result:PlanePoint[])=>constructionDraft(type as ConstructionTool,result).values;
 if(key==='position'){
  const [x,y]=position();
  if(free(type))return patch(points.map(([u,v])=>[u+x-center[0],v+y-center[1]]));
  return {position:tupleText([x,y])};
 }
 if(key==='rotation'){
  if(type==='椭圆')return {rotation:coordinateText(angle()%360)};
  return rotateSketch(type,shape,angle()/degrees-sketchRotation(type,shape));
 }
 if(key==='size'||key==='height'&&type==='矩形')return {[key]:coordinateText(length())};
 if(key==='radius'||key==='diameter'||key==='height'||key==='majorAxis'||key==='minorAxis'){
  const short=key==='height'||key==='minorAxis';
  const value=length()/(['diameter','majorAxis','minorAxis'].includes(key)?2:1),values=sketchValues(type,shape);
  if(type==='椭圆'&&(short?value>Number(values.radius):value<Number(values.height)))throw Error('长半轴不能小于短半轴。');
  return {[short?'height':'radius']:coordinateText(value)};
 }
 if(key==='startAngle'||key==='endAngle'){
  const values=sketchValues(type,shape),value=(angle()%360+360)%360,other=Number(values[key==='startAngle'?'endAngle':'startAngle']);
  if(Math.abs(Math.sin((value-other)/degrees/2))<1e-8)throw Error('圆弧的起始角和终止角不能相同。');
  return {[key]:coordinateText(value)};
 }
 if(key==='direction'&&type==='圆弧'){
  if(input!=='顺时针'&&input!=='逆时针')throw Error('请选择圆弧方向。');
  return {direction:input};
 }
 const [kind,rawIndex]=key.split(':'),index=Number(rawIndex);
 if(!Number.isInteger(index)||index<0||index>=points.length)throw Error('请选择有效的图形参数。');
 const next=(index+1)%points.length;
 if(kind==='vertex'){
  const coordinate=position();
  if(free(type))return patch(points.map((point,i)=>i===index?coordinate:point));
  // Fit the requested corner in the current orthogonal axes about the opposite corner.
  const anchor=points[(index+2)%4],u=subtract(points[1],points[0]),v=subtract(points[3],points[0]);
  const dx=(index===0||index===3?-1:1)*dot(subtract(coordinate,anchor),u)/Math.hypot(...u);
  const dy=(index<2?-1:1)*dot(subtract(coordinate,anchor),v)/Math.hypot(...v);
  if(Math.min(dx,dy)<1e-6)throw Error('顶点不能越过固定的对角顶点。');
  if(type==='正方形'&&Math.abs(dx-dy)>1e-6*Math.max(1,dx,dy))throw Error('请沿对角线输入顶点坐标，以保持四边等长。');
  return {position:tupleText([(coordinate[0]+anchor[0])/2,(coordinate[1]+anchor[1])/2]),size:coordinateText(dx),...(type==='矩形'?{height:coordinateText(dy)}:{})};
 }
 if(kind==='length'){
  const value=length();
  if(type==='正方形'||type==='矩形')return {[type==='矩形'&&index%2===1?'height':'size']:coordinateText(value)};
  // Keep the first endpoint and the direction of the edited side fixed.
  const [x,y]=points[index],[u,v]=subtract(points[next],points[index]),scale=value/Math.hypot(u,v);
  return patch(points.map((point,i)=>i===next?[x+u*scale,y+v*scale]:point));
 }
 if(kind==='angle'&&(type==='三角形'||type==='多边形')){
  const value=angle();
  if(value<=0||value>=(type==='三角形'?180:360))throw Error(type==='三角形'?'三角形内角必须大于 0° 且小于 180°。':'多边形内角必须大于 0° 且小于 360°。');
  const before=points[(index+points.length-1)%points.length],vertex=points[index],direction=subtract(before,vertex);
  const winding=Math.sign(polygonArea2(points));
  if(type==='三角形'&&lockedAngle&&lockedAngle.index!==index){
   const remaining=180-value-lockedAngle.value;
   if(remaining<=1e-7)throw Error('新内角与锁定内角之和必须小于 180°。');
   const angles=[remaining,remaining,remaining];
   angles[index]=value;angles[lockedAngle.index]=lockedAngle.value;
   const [a,b]=points,base=subtract(b,a),baseLength=Math.hypot(...base);
   const theta=Math.atan2(base[1],base[0])+winding*angles[0]/degrees;
   const length=baseLength*Math.sin(angles[1]/degrees)/Math.sin(angles[2]/degrees);
   return patch([a,b,[a[0]+length*Math.cos(theta),a[1]+length*Math.sin(theta)]]);
  }
  // Keep the vertex and its incoming side fixed. Turn only the outgoing side about the vertex.
  const theta=Math.atan2(direction[1],direction[0])-winding*value/degrees,side=distance(vertex,points[next]);
  const result=points.map((point,i):PlanePoint=>i===next?[vertex[0]+Math.cos(theta)*side,vertex[1]+Math.sin(theta)*side]:point);
  if(Math.sign(polygonArea2(result))!==winding)throw Error('该角度会改变多边形的绕行方向，请调整其他顶点。');
  return patch(result);
 }
 throw Error('该测量值由图形决定。');
}
