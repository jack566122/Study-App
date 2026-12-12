import {geometryScalar,geometryTuple,type GeometryShape} from './geometryRuntime';
import {sketchPoints,tupleText,type PlanePoint} from './geometryDrawing';
import type {GeometryParameterLocks} from './geometryParameterLocks';

export const segmentParameterKeys=['vertex:0','vertex:1','length:0','rotation'];
const tuple=(value:string)=>geometryTuple(value,'2d',{},'端点坐标').slice(0,2) as PlanePoint;
const scalar=(value:string)=>geometryScalar(value.replace(/°/g,''),{},'长度或倾斜角');
const delta=(a:PlanePoint,b:PlanePoint):PlanePoint=>[b[0]-a[0],b[1]-a[1]];
const heading=(a:PlanePoint,b:PlanePoint)=>Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
const angleDistance=(a:number,b:number)=>Math.abs(((a-b+180)%360+360)%360-180);

export function segmentParameterValue(shape:GeometryShape,key:string):string{
 const [a,b]=sketchPoints(shape);
 if(key==='vertex:0'||key==='vertex:1')return tupleText(key==='vertex:0'?a:b);
 if(key==='length:0')return String(Math.hypot(...delta(a,b)));
 if(key==='rotation')return String(heading(a,b));
 throw Error('请选择线段的端点、长度或倾斜角。');
}

/** The edited condition and protected conditions define one consistent pair
 * of endpoints. Unspecified freedoms retain their previous position/direction. */
export function editSegmentParameter(shape:GeometryShape,key:string,input:string,locks:GeometryParameterLocks):Record<string,string>{
 const previous=sketchPoints(shape),conditions={...locks,[key]:input};
 let a=conditions['vertex:0']===undefined?undefined:tuple(conditions['vertex:0']);
 let b=conditions['vertex:1']===undefined?undefined:tuple(conditions['vertex:1']);
 const length=conditions['length:0']===undefined?undefined:scalar(conditions['length:0']);
 const angle=conditions.rotation===undefined?undefined:scalar(conditions.rotation);
 if(length!==undefined&&length<=0)throw Error('线段长度必须大于 0。');
 const oldLength=Math.hypot(...delta(previous[0],previous[1])),oldAngle=heading(previous[0],previous[1]);
 if(!a||!b){
  const l=length??oldLength,t=(angle??oldAngle)*Math.PI/180,vector:PlanePoint=[l*Math.cos(t),l*Math.sin(t)];
  if(b&&!a)a=[b[0]-vector[0],b[1]-vector[1]];
  else {a??=previous[0];b??=[a[0]+vector[0],a[1]+vector[1]];}
  // Without protected length/direction, editing an endpoint leaves the other
  // endpoint fixed. Its length and inclination are derived, never extra inputs.
  if(length===undefined&&angle===undefined){a=conditions['vertex:0']===undefined?previous[0]:a;b=conditions['vertex:1']===undefined?previous[1]:b;}
 }
 const actualLength=Math.hypot(...delta(a,b));
 if(!actualLength)throw Error('两个端点不能重合，否则无法确定线段方向。');
 if(length!==undefined&&Math.abs(actualLength-length)>1e-9*Math.max(length,1e-6))
  throw Error('端点坐标与锁定的长度冲突，请修改坐标或解除相应锁定。');
 if(angle!==undefined&&angleDistance(heading(a,b),angle)>1e-6)
  throw Error('端点坐标与锁定的倾斜角冲突，请修改坐标或解除相应锁定。');
 return {position:tupleText(a),end:tupleText(b)};
}
