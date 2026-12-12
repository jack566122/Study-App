import {nextGeometryPointName} from './geometryNaming';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
import {geometryHasDynamicDefinition,reusableGeometryPoint,sameGeometryPoint,segmentVertexIds} from './geometryIdentity';
const positionText=(values:readonly number[])=>`(${values.join(', ')})`;
const identity={x:0,y:0,z:0,scale:1};
export const isSegment=(object:GeometryObject)=>['线段','空间线段'].includes(object.type);
export function addSegmentPoints(segment:GeometryObject,objects:GeometryObject[],id:()=>string):GeometryObject[]{
 if(!isSegment(segment))return [segment];
 const points=buildGeometry(segment,objects).paths[0]?.points;if(!points||points.length!==2)return [segment];
 if(!objects.some(o=>o.id===segment.id)&&!Object.keys(segment.parameters).length){
  const refs=segmentVertexIds(segment,objects);
  const duplicate=objects.find(o=>isSegment(o)&&o.dimension===segment.dimension&&!Object.keys(o.parameters).length&&(()=>{try{const other=segmentVertexIds(o,objects);if(refs.length===2&&other.length===2&&refs.every(id=>other.includes(id)))return true;if(geometryHasDynamicDefinition(segment,objects)||geometryHasDynamicDefinition(o,objects))return false;const ends=buildGeometry(o,objects).paths[0].points;return sameGeometryPoint(points[0],ends[0])&&sameGeometryPoint(points[1],ends[1])||sameGeometryPoint(points[0],ends[1])&&sameGeometryPoint(points[1],ends[0]);}catch{return false;}})());
  if(duplicate)return [duplicate];
 }
 const names=new Set([...objects,segment].map(object=>object.name));
 function pointName(){const name=nextGeometryPointName(names);names.add(name);return name;}
 const reused=new Map<number,GeometryObject>();
 const endpoints=points.flatMap((position,index)=>{
  if(segment.connections?.[index]||segment.construction?.links.some(link=>link.index===index)||objects.some(o=>o.segmentEndpoint?.segmentId===segment.id&&o.segmentEndpoint.index===index))return [];
  const existing=!Object.keys(segment.parameters).length?reusableGeometryPoint(position,objects,segment.dimension):undefined;
  if(existing){reused.set(index,existing);return [];}
  const type=segment.dimension==='3d'?'空间点':'点';
  return [{id:id(),name:pointName(),type,dimension:segment.dimension,
   values:{...initialGeometryValues(type,segment.dimension),position:positionText(position.slice(0,segment.dimension==='3d'?3:2))},
   parameters:{},color:segment.color,visible:true,transform:identity,segmentEndpoint:{segmentId:segment.id,index:index as 0|1}}];
 });
 if(reused.size){
  const refs=points.map((position,index)=>{
   const previous=segment.connections?.[index]??segment.construction?.links.find(link=>link.index===index);
   const point=reused.get(index)??objects.find(o=>o.id===previous?.id)??endpoints.find(o=>o.segmentEndpoint?.index===index)??objects.find(o=>o.segmentEndpoint?.segmentId===segment.id&&o.segmentEndpoint.index===index);
   return {id:point?.id??previous?.id??'',name:point?.name??String(index),position,live:!!(point as GeometryObject|undefined)?.derived};
  });
  return [{...segment,connections:refs,construction:undefined,plane:undefined,transform:identity,values:{...segment.values,position:positionText(points[0].slice(0,segment.dimension==='3d'?3:2)),end:positionText(points[1].slice(0,segment.dimension==='3d'?3:2))}},...endpoints];
 }
 return [segment,...endpoints];
}
/** Keep explicit endpoint objects and their segment synchronized at scene updates. */
export function syncSegmentPoints(previous:GeometryObject[],input:GeometryObject[]):GeometryObject[]{
 if(previous===input)return previous;
 let next=[...input];
 const previousById=new Map(previous.map(item=>[item.id,item]));
 const changedSegments=new Set(input.filter(item=>isSegment(item)&&item!==previousById.get(item.id)).map(item=>item.id));
 // An explicit endpoint edit changes the corresponding world endpoint of the line.
 for(const point of next){
  const link=point.segmentEndpoint,old=previousById.get(point.id);
  if(!link||!old||old.values.position===point.values.position&&JSON.stringify(old.transform)===JSON.stringify(point.transform)&&JSON.stringify(old.parameters)===JSON.stringify(point.parameters))continue;
  const parent=next.find(p=>p.id===link.segmentId);
  if(!parent||changedSegments.has(parent.id))continue;
  if(parent.connections?.some(ref=>ref.id===point.id))continue;
  try{
   const ends=buildGeometry(parent,next).paths[0].points.map(p=>[...p]);
   ends[link.index]=buildGeometry({...point,segmentEndpoint:undefined},next).point!;
   const count=parent.dimension==='3d'?3:2;
   next=next.map(item=>item.id!==parent.id?item:{...parent,plane:undefined,construction:undefined,connections:undefined,transform:identity,
    values:{...parent.values,position:positionText(ends[0].slice(0,count)),end:positionText(ends[1].slice(0,count))}});
  }catch{/* Incomplete edits keep the last valid geometry until corrected. */}
 }
 return next.map(point=>{
  const link=point.segmentEndpoint;if(!link)return point;
  const parent=next.find(p=>p.id===link.segmentId);
  if(!parent)return point; // Retain coordinates; undo can restore the same parent ID.
  try{
   const position=buildGeometry(parent,next).paths[0].points[link.index],value=positionText(position.slice(0,point.dimension==='3d'?3:2));
   const current=buildGeometry({...point,segmentEndpoint:undefined},next).point!;
   if(current.every((n,i)=>Math.abs(n-position[i])<=1e-12*Math.max(1,Math.abs(n),Math.abs(position[i]))))return point;
   if(point.values.position===value&&JSON.stringify(point.transform)===JSON.stringify(identity))return point;
   return {...point,values:{...point.values,position:value},transform:identity};
  }catch{return point;}
 });
}
