import {nextGeometryPointName} from './geometryNaming';
import {buildGeometry,geometryMotionFor} from './geometryRuntime';
import {addSegmentPoints,isSegment,syncSegmentPoints} from './geometrySegmentPoints';
import {initialGeometryValues,isGeometryPoint,type GeometryObject} from './geometryUi';
import {localOnPlane,planeThrough,sketchValues,tupleText,type DrawingPlane} from './geometryDrawing';
import {nearestMotionParameter} from './geometryMotion';
import type {Point3} from './plotRuntime';
import {reusableGeometryPoint,segmentVertexIds} from './geometryIdentity';

const identity={x:0,y:0,z:0,scale:1};
const polygon=(type:string)=>['三角形','多边形','空间三角形','空间多边形'].includes(type);
export const localGeometryType=(type:string)=>type==='空间线段'?'线段':type==='空间三角形'?'三角形':type==='空间多边形'?'多边形':type;
const length=(a:Point3,b:Point3)=>Math.hypot(...a.map((n,i)=>n-b[i]));

export function addGeometryParts(object:GeometryObject,objects:GeometryObject[],id:()=>string):GeometryObject[]{
 if(object.derived){const plane=(o:GeometryObject)=>o.derived?.plane?[o.derived.plane.origin,o.derived.plane.u,o.derived.plane.v]:null;const existing=objects.find(o=>o.derived&&o.id!==object.id&&o.derived.kind===object.derived!.kind&&o.derived.branch===object.derived!.branch&&JSON.stringify(o.derived.sources)===JSON.stringify(object.derived!.sources)&&JSON.stringify(o.derived.seed)===JSON.stringify(object.derived!.seed)&&JSON.stringify(plane(o))===JSON.stringify(plane(object)));return [existing??object];}
 if(isGeometryPoint(object)&&object.type!=='动点'&&object.values.pointMode!=='动点'&&!Object.keys(object.parameters).length&&!objects.some(o=>o.id===object.id)){
  const existing=reusableGeometryPoint(buildGeometry(object,objects).point!,objects,object.dimension);if(existing)return [existing];
 }
 if(!polygon(object.type)||Object.keys(object.parameters).length)return addSegmentPoints(object,objects,id);
 if(object.parts)return [object];
 const points=buildGeometry(object,objects).paths[0].points,created:GeometryObject[]=[],names=new Set([...objects,object].map(o=>o.name));
 function name(preferred?:string){for(let n=0;;n++){
  const candidate=preferred?preferred+(n?String(n):''):nextGeometryPointName(names);
  if(!names.has(candidate)){names.add(candidate);return candidate;}
 }}
 const refs=points.map((position,index)=>{
  const linked=object.connections?.[index]?.id??object.construction?.links.find(link=>link.index===index)?.id;
  const existing=objects.find(o=>o.id===linked&&isGeometryPoint(o))??reusableGeometryPoint(position,[...objects,...created],object.dimension);if(existing)return {id:existing.id,name:existing.name,position,live:!!existing.derived};
  const type=object.dimension==='3d'?'空间点':'点',point:GeometryObject={id:id(),name:name(),type,dimension:object.dimension,
   values:{...initialGeometryValues(type,object.dimension),position:tupleText(position.slice(0,object.dimension==='3d'?3:2))},
   parameters:{},color:object.color,visible:true,transform:identity,componentOf:object.id};
  created.push(point);return {id:point.id,name:point.name,position};
 });
 if(!objects.some(o=>o.id===object.id)){
  const duplicate=objects.find(o=>polygon(o.type)&&o.dimension===object.dimension&&o.connections?.length===refs.length&&refs.some((ref,start)=>o.connections![0].id===ref.id&&[1,-1].some(step=>o.connections!.every((point,i)=>point.id===refs[(start+step*i+refs.length)%refs.length].id))));
  if(duplicate)return [duplicate];
 }
 const edges=refs.map((a,index)=>{
  const b=refs[(index+1)%refs.length];
  const existing=objects.find(o=>{
   if(!isSegment(o)||o.dimension!==object.dimension)return false;
   const ends=segmentVertexIds(o,objects);
   return ends.length===2&&ends.includes(a.id)&&ends.includes(b.id);
  });
  if(existing)return existing.id;
  const type=object.dimension==='3d'?'空间线段':'线段',edge:GeometryObject={id:id(),name:name(`${a.name}${b.name}`),type,dimension:object.dimension,
   values:{...initialGeometryValues(type,object.dimension),position:tupleText(a.position.slice(0,object.dimension==='3d'?3:2)),end:tupleText(b.position.slice(0,object.dimension==='3d'?3:2))},
   parameters:{},connections:[a,b],color:object.color,visible:true,transform:identity,componentOf:object.id};
  created.push(edge);return edge.id;
 });
 return [{...object,connections:refs,plane:undefined,construction:undefined,transform:identity,parts:{vertices:refs.map(p=>p.id),edges}},...created];
}

function movedPoint(object:GeometryObject,position:Point3,objects:GeometryObject[]):GeometryObject{
 const old=buildGeometry(object,objects).point!;
 if(length(old,position)<=1e-11*Math.max(1,...old.map(Math.abs)))return object;
 if(object.derived)throw Error('该点由源图形决定，请编辑源图形或重新选择来源。');
 if(object.type==='动点'){
  const motion=geometryMotionFor(object,objects),current=Number(object.values.parameter)||0;
  // Two projections provide candidates; verify all three coordinates before
  // accepting a constrained moving point. Never detach it from its path.
  const candidates=[nearestMotionParameter(motion,[position[0],position[1]],p=>p,[-10,10],current),nearestMotionParameter(motion,[position[0],position[2]],p=>[p[0],p[2]],[-10,10],current)];
  const t=candidates.sort((a,b)=>length(motion.at(a),position)-length(motion.at(b),position))[0];
  if(length(motion.at(t),position)>1e-6*Math.max(1,length(position,[0,0,0])))throw Error(`${object.name} 受运动轨迹约束，请沿轨迹调整该点。`);
  return {...object,values:{...object.values,parameter:String(t)}};
 }
 if(Object.keys(object.parameters).length)throw Error(`${object.name} 由参数表达式控制，请先编辑该点的表达式或参数。`);
 return {...object,plane:undefined,construction:undefined,values:{...object.values,position:tupleText(position.slice(0,object.dimension==='3d'?3:2))},transform:identity};
}

/** Apply an editable coordinate snapshot back to the original dependency graph.
 * The same function is used for live preview and confirmation. */
export function replaceGeometryEdit(objects:GeometryObject[],draft:GeometryObject):GeometryObject[]{
 const target=objects.find(o=>o.id===draft.id);if(!target)return objects;
 const desired=buildGeometry({...draft,connections:undefined},objects);
 const linked=target.connections??(isSegment(target)&&(target.construction||objects.some(o=>o.segmentEndpoint?.segmentId===target.id))?buildGeometry(target,objects).paths[0].points.map((position,index)=>{
  const linkedId=target.construction?.links.find(link=>link.index===index)?.id??objects.find(o=>o.segmentEndpoint?.segmentId===target.id&&o.segmentEndpoint.index===index)?.id;
  const point=objects.find(o=>o.id===linkedId);return {id:linkedId??'',name:point?.name??String(index),position};
 }):undefined);
 if(!linked)return syncSegmentPoints(objects,objects.map(o=>o.id===target.id?{...target,...draft,name:target.name,color:target.color,visible:target.visible,type:target.type,parts:target.parts,componentOf:target.componentOf,segmentEndpoint:target.segmentEndpoint}:o));
 const points=desired.paths[0]?.points;
 if(!points||points.length!==linked.length)throw Error('编辑不能改变关联顶点数量，请使用连接功能重新选点。');
 let next=objects;
 const pending=linked.map((ref,index)=>({ref,index})).filter(({ref})=>objects.find(o=>o.id===ref.id)?.type==='动点');
 linked.forEach((ref,index)=>{const source=next.find(o=>o.id===ref.id);if(source&&source.type!=='动点'){const updated=movedPoint(source,points[index],next);if(updated!==source)next=next.map(o=>o.id===source.id?updated:o);}});
 next=syncSegmentPoints(objects,next);
 // Free points can move a path's defining objects. Resolve constrained points
 // only against that updated path, so input order cannot change the result.
 let unresolved=pending,lastError:unknown;
 while(unresolved.length){
  const remaining:typeof unresolved=[];
  for(const entry of unresolved){try{
   const source=next.find(o=>o.id===entry.ref.id)!;const updated=movedPoint(source,points[entry.index],next);
   if(updated!==source)next=next.map(o=>o.id===source.id?updated:o);
  }catch(error){lastError=error;remaining.push(entry);}}
  if(remaining.length===unresolved.length)throw lastError;
  unresolved=remaining;
 }
 for(const {ref,index} of linked.map((ref,index)=>({ref,index}))){
  const source=next.find(o=>o.id===ref.id);
  if(source&&length(buildGeometry(source,next).point!,points[index])>1e-6*Math.max(1,length(points[index],[0,0,0])))throw Error(`${source.name} 的几何约束与本次编辑冲突。`);
 }
 const values:Record<string,string>=points.length===2?{position:tupleText(points[0].slice(0,draft.dimension==='3d'?3:2)),end:tupleText(points[1].slice(0,draft.dimension==='3d'?3:2))}:{vertices:points.map(p=>tupleText(p.slice(0,draft.dimension==='3d'?3:2))).join(', ')};
 next=next.map(o=>o.id===target.id?{...target,values:{...target.values,...values},connections:linked.map((ref,i)=>({...ref,position:points[i]})),plane:undefined,construction:undefined,transform:identity}:o);
 return syncSegmentPoints(objects,next);
}

export function connectedEditingDraft(object:GeometryObject,objects:GeometryObject[]){
 const shape=buildGeometry(object,objects),type=localGeometryType(object.type),points=shape.paths[0]?.points??[];
 let plane:DrawingPlane|undefined;
 if(object.dimension==='3d'&&points.length>=2){
  plane=(points.length>=3?planeThrough(points[0],points[1],points[2]):null)??planeThrough(points[0],points[1],[points[0][0],points[0][1],points[0][2]+1])??planeThrough(points[0],points[1],[points[0][0]+1,points[0][1],points[0][2]])??undefined;
  if(plane&&points.some(p=>!localOnPlane(p,plane!)))plane=undefined;
 }
 const local=plane?{...shape,center:[...localOnPlane(shape.center,plane)!,0] as Point3,paths:shape.paths.map(path=>({...path,points:path.points.map(p=>[...localOnPlane(p,plane!)!,0] as Point3)}))}:shape;
 const values=object.dimension==='2d'||plane?sketchValues(type,local):points.length===2?{position:tupleText(points[0]),end:tupleText(points[1])}:{vertices:points.map(tupleText).join(', ')};
 return {type,values:{...object.values,...values},plane};
}

export function geometryPartIds(object:GeometryObject,objects:GeometryObject[]){
 return object.parts?[...object.parts.vertices,...object.parts.edges]:isSegment(object)?segmentVertexIds(object,objects):[];
}

export function dependentEdgeIds(object:GeometryObject,objects:GeometryObject[]){
 return objects.filter(o=>o.componentOf===object.id&&isSegment(o)&&!objects.some(other=>other.id!==object.id&&other.parts?.edges.includes(o.id))).map(o=>o.id);
}

export function syncPartColors(previous:GeometryObject[],next:GeometryObject[]){
 return next.map(object=>{
  if(!object.componentOf)return object;
  const before=previous.find(o=>o.id===object.componentOf),after=next.find(o=>o.id===object.componentOf);
  return before&&after&&before.color!==after.color&&object.color===before.color?{...object,color:after.color}:object;
 });
}
