import {sketchParameterFields,sketchMeasurements} from './geometryMeasurements';
import {sketchPoints,tupleText} from './geometryDrawing';
import {geometryTuple,type GeometryShape} from './geometryRuntime';
import {editSegmentParameter,segmentParameterKeys,segmentParameterValue} from './segmentParameters';

export type GeometryParameterLocks=Record<string,string>;
export function parameterLockReason(type:string,shape:GeometryShape,locks:GeometryParameterLocks,key:string){
 if(key in locks)return;
 const fields=sketchParameterFields(type,shape),coordinate=(key:string)=>key==='position'||key.startsWith('vertex:');
 const degrees=type==='圆形'?3:type==='椭圆'||type==='圆弧'?5:type==='正方形'?4:type==='矩形'?5:
  type==='射线'||type==='直线'?3:2*sketchPoints(shape).length;
 const keys=[...Object.keys(locks),key];
 const count=keys.reduce((sum,key)=>sum+(coordinate(key)?2:1),0);
 if(keys.length>=fields.length||(type==='线段'?count>degrees:count>=degrees))
  return type==='线段'?'这些条件已有重复约束；两端点，或一个端点加长度和倾斜角，已能确定线段。':'请至少保留一个可调整的自由度，先解锁其他参数。';
}
export function assertParameterLocks(type:string,shape:GeometryShape,locks:GeometryParameterLocks){
 const rows=sketchMeasurements(type,shape);
 for(const [key,value] of Object.entries(locks)){
  const original=rows.find(row=>row.key===key);if(!original)throw Error('锁定参数已不适用于当前图形，请先解锁。');
  const row=['线段','直线','射线'].includes(type)&&segmentParameterKeys.includes(key)?{...original,value:segmentParameterValue(shape,key)}:original;
  const parts=(source:string)=>source.match(/[-+]?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number)??[];
  const before=parts(value),after=parts(row.value);
  const equal=before.length?before.length===after.length&&before.every((v,i)=>{
   const delta=key==='rotation'?Math.abs(((after[i]-v+180)%360+360)%360-180):Math.abs(v-after[i]);
   return delta<=3e-6*Math.max(1,Math.abs(v));
  }):row.value===value;
  if(!equal)throw Error(`“${row.label}”已锁定，请先解锁或修改其他参数。`);
 }
}

/** Move the free endpoint when a segment's length/direction is fixed. */
export function constrainSegmentPatch(type:string,shape:GeometryShape,patch:Record<string,string>,locks:GeometryParameterLocks,editedKey?:string){
 if(!['线段','直线','射线'].includes(type))return patch;
 const ends=sketchPoints(shape),next=ends.map((point,i)=>patch[i?'end':'position']?geometryTuple(patch[i?'end':'position'],'2d',{},'端点').slice(0,2):point);
 if(editedKey&&segmentParameterKeys.includes(editedKey)){
  const candidate={...shape,paths:[{...shape.paths[0],points:next.map(([x,y])=>[x,y,0] as [number,number,number])}]};
  return editSegmentParameter(shape,editedKey,segmentParameterValue(candidate,editedKey),locks);
 }
 if(!Object.keys(locks).length)return patch;
 const changed=next.map((point,i)=>point.some((value,j)=>Math.abs(value-ends[i][j])>1e-8));
 if(!editedKey&&changed[0]!==changed[1]){
  const i=changed[0]?0:1;
  return editSegmentParameter(shape,`vertex:${i}`,tupleText(next[i]),locks);
 }
 return patch;
}
