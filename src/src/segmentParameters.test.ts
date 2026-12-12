import {describe,it,expect} from 'vitest';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
import {editSegmentParameter,segmentParameterValue} from './segmentParameters';
const source:GeometryObject={id:'s',name:'s',type:'线段',dimension:'2d',values:{...initialGeometryValues('线段','2d'),position:'(0,0)',end:'(3,4)'},parameters:{},visible:true,color:'#456',transform:{x:0,y:0,z:0,scale:1}};
const shape=buildGeometry(source);
const edit=(key:string,value:string,locks:Record<string,string>={})=>buildGeometry({...source,values:{...source.values,...editSegmentParameter(shape,key,value,locks)}});
const point=(result:ReturnType<typeof edit>,index:number,expected:number[])=>result.paths[0].points[index].forEach((v,i)=>expect(v).toBeCloseTo(expected[i],9));
describe('independent conditions for segment editing',()=>{
 it('derives length and inclination from two endpoints without requiring either',()=>{
  const result=edit('vertex:1','(2,0)');point(result,0,[0,0,0]);point(result,1,[2,0,0]);
  expect(segmentParameterValue(result,'length:0')).toBe('2');expect(segmentParameterValue(result,'rotation')).toBe('0');
 });
 it('determines the end from a start, length and inclination',()=>{
  const result=edit('vertex:0','(1,2)',{'length:0':'5',rotation:'30'});
  point(result,0,[1,2,0]);point(result,1,[1+5*Math.sqrt(3)/2,4.5,0]);
 });
 it('determines the start from an end, length and inclination',()=>{
  const result=edit('length:0','2',{'vertex:1':'(2,0)',rotation:'90'});point(result,0,[2,-2,0]);point(result,1,[2,0,0]);
 });
 it('allows directly editing a protected endpoint while preserving the other',()=>{
  const result=edit('vertex:0','(1,1)',{'vertex:0':'(0,0)','vertex:1':'(3,4)'});point(result,0,[1,1,0]);point(result,1,[3,4,0]);
 });
 it('allows directly editing protected length and direction while holding the start',()=>{
  const length=edit('length:0','10',{'vertex:0':'(0,0)','length:0':'5',rotation:segmentParameterValue(shape,'rotation')});point(length,1,[6,8,0]);
  const angle=edit('rotation','90',{'vertex:0':'(0,0)','length:0':'5',rotation:'30'});point(angle,1,[0,5,0]);
 });
 it('preserves the start by default when editing inclination',()=>{const result=edit('rotation','30');point(result,0,[0,0,0]);expect(Number(segmentParameterValue(result,'rotation'))).toBeCloseTo(30,10);});
 it('rejects inconsistent endpoint/length constraints instead of moving a protected point',()=>{
  expect(()=>edit('vertex:1','(2,0)',{'vertex:0':'(0,0)','length:0':'5'})).toThrow(/长度冲突/);
  point(edit('vertex:1','(0,5)',{'vertex:0':'(0,0)','length:0':'5'}),1,[0,5,0]);
 });
 it('rejects a length incompatible with two protected endpoints',()=>{expect(()=>edit('length:0','8',{'vertex:0':'(0,0)','vertex:1':'(3,4)'})).toThrow(/长度冲突/);});
 it('rejects an angle incompatible with two protected endpoints',()=>{expect(()=>edit('rotation','0',{'vertex:0':'(0,0)','vertex:1':'(3,4)'})).toThrow(/倾斜角冲突/);});
 it.each(['0','-1','1/0'])('rejects invalid length %s',value=>{expect(()=>edit('length:0',value)).toThrow();});
 it('reports coincident endpoints without producing a direction or NaN coordinates',()=>{expect(()=>edit('vertex:1','(0,0)')).toThrow(/端点不能重合/);});
 it('handles angle wrapping and expression-valued lengths',()=>{
  const result=edit('length:0','sqrt(2)',{'vertex:0':'(0,0)',rotation:'405'});point(result,1,[1,1,0]);
 });
});
