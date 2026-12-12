import {describe,it,expect} from 'vitest';
import {assertParameterLocks,constrainSegmentPatch,parameterLockReason} from './geometryParameterLocks';
import {buildGeometry} from './geometryRuntime';
import {editSketchMeasurement,sketchParameterFields} from './geometryMeasurements';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const object=(type='线段'):GeometryObject=>({id:'s',name:type,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...(type==='线段'?{position:'(0,0)',end:'(3,4)'}:{})},parameters:{},color:'#456',visible:true,transform:{x:0,y:0,z:0,scale:1}});
describe('geometry parameter locks',()=>{
 it('preserves length and direction when moving a free endpoint',()=>{
  const source=object(),shape=buildGeometry(source),locks={'length:0':'5',rotation:'53.130102'};
  const patch=constrainSegmentPatch('线段',shape,{position:'(1,2)'},locks,'vertex:0');
  const result=buildGeometry({...source,values:{...source.values,...patch}});
  result.paths[0].points.forEach((point,i)=>point.forEach((value,j)=>expect(value).toBeCloseTo([[1,2,0],[4,6,0]][i][j],6)));
  expect(()=>assertParameterLocks('线段',result,locks)).not.toThrow();
 });
 it.each(['length:0','rotation'])('keeps a locked end fixed when editing %s',key=>{
  const source=object(),shape=buildGeometry(source),locks={'vertex:1':'(3,4)'};
  const patch=constrainSegmentPatch('线段',shape,editSketchMeasurement('线段',shape,key,'10'),locks,key);
  const result=buildGeometry({...source,values:{...source.values,...patch}});
  result.paths[0].points[1].forEach((value,i)=>expect(value).toBeCloseTo([3,4,0][i],10));
  expect(()=>assertParameterLocks('线段',result,locks)).not.toThrow();
 });
 it('allows length changes while direction is locked',()=>{
  const source=object(),shape=buildGeometry(source),locks={rotation:'53.130102'};
  const patch=constrainSegmentPatch('线段',shape,editSketchMeasurement('线段',shape,'length:0','10'),locks,'length:0');
  const result=buildGeometry({...source,values:{...source.values,...patch}});
  expect(()=>assertParameterLocks('线段',result,locks)).not.toThrow();
  expect(sketchParameterFields('线段',result).find(row=>row.key==='length:0')?.value).toBe('10');
 });
 it('rejects conflicting endpoint edits without accepting changed locked values',()=>{
  const source=object(),shape=buildGeometry({...source,values:{...source.values,end:'(4,4)'}});
  expect(()=>assertParameterLocks('线段',shape,{'length:0':'5'})).toThrow(/已锁定/);
 });
 it('allows a complete independent definition but refuses redundant constraints',()=>{
  const shape=buildGeometry(object());
  expect(parameterLockReason('线段',shape,{'vertex:0':'(0,0)'},'length:0')).toBeUndefined();
  expect(parameterLockReason('线段',shape,{'vertex:0':'(0,0)'},'vertex:1')).toBeUndefined();
  expect(parameterLockReason('线段',shape,{'vertex:0':'(0,0)','length:0':'5'},'rotation')).toBeUndefined();
  expect(parameterLockReason('线段',shape,{'vertex:0':'(0,0)','vertex:1':'(3,4)'},'length:0')).toMatch(/重复约束/);
 });
 it.each(['圆形','椭圆','射线','矩形','正方形','三角形','圆弧'])('%s validates locked values and prevents locking every input',type=>{
  const shape=buildGeometry(object(type)),rows=sketchParameterFields(type,shape),locks=Object.fromEntries(rows.slice(0,-1).map(row=>[row.key,row.value]));
  expect(()=>assertParameterLocks(type,shape,locks)).not.toThrow();
  expect(parameterLockReason(type,shape,locks,rows.at(-1)!.key)).toMatch(/自由度/);
 });
});
