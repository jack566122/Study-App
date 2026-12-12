import {buildGeometry} from './geometryRuntime';
import {isGeometryPoint,type GeometryObject} from './geometryUi';
import type {Point3} from './plotRuntime';
export const sameGeometryPoint=(a:Point3,b:Point3)=>a.every((n,i)=>Math.abs(n-b[i])<=1e-10+4*Number.EPSILON*Math.max(Math.abs(n),Math.abs(b[i])));
export function geometryHasDynamicDefinition(object:GeometryObject,objects:GeometryObject[],seen=new Set<string>()):boolean{
 if(seen.has(object.id))return false;seen.add(object.id);
 if(object.derived||object.type==='动点'||object.values.pointMode==='动点'||Object.keys(object.parameters).length)return true;
 const refs=[...(object.connections?.map(p=>p.id)??[]),...(object.construction?.links.map(p=>p.id)??[]),...(object.segmentEndpoint?[object.segmentEndpoint.segmentId]:[])];
 return refs.some(id=>{const source=objects.find(o=>o.id===id);return source?geometryHasDynamicDefinition(source,objects,seen):false;});
}
export function reusableGeometryPoint(position:Point3,objects:GeometryObject[],dimension:GeometryObject['dimension'],excludeId?:string){
 return objects.find(point=>{
  if(point.id===excludeId||point.dimension!==dimension||!isGeometryPoint(point)||point.type==='动点'||point.values.pointMode==='动点'||Object.keys(point.parameters).length)return false;
  if(geometryHasDynamicDefinition(point,objects))return false;
  try{return sameGeometryPoint(buildGeometry(point,objects).point!,position);}catch{return false;}
 });
}
export function segmentVertexIds(object:GeometryObject,objects:GeometryObject[]){
 return object.connections?.map(point=>point.id)??[0,1].map(index=>object.construction?.links.find(link=>link.index===index)?.id??objects.find(point=>point.segmentEndpoint?.segmentId===object.id&&point.segmentEndpoint.index===index)?.id).filter((id):id is string=>!!id);
}
