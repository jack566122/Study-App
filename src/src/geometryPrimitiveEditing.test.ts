import {describe,expect,it} from 'vitest';
import {adjustSketch,sketchControls,sketchValues,snapHit,type PlanePoint} from './geometryDrawing';
import {sketchMeasurements,sketchParameterFields,editSketchMeasurement} from './geometryMeasurements';
import {placeGeometryLabels} from './geometryCanvasLabels';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';

const object=(type:string,values:Record<string,string>={}):GeometryObject=>({
 id:'draft',type,name:type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},
 parameters:{},color:'#1476ec',visible:true,transform:{x:0,y:0,z:0,scale:1},
});
const screen=([x,y]:PlanePoint):PlanePoint=>[x*40,-y*40];

describe('primitive preview editing',()=>{
 it.each([.001,.01,1,5])('preserves a requested inclination on a segment of length %s',length=>{
  let source=object('线段',{position:'(0,0)',end:`(${length},0)`});
  for(let i=0;i<10;i++){
   const shape=buildGeometry(source),patch=editSketchMeasurement('线段',shape,'rotation','30');
   source={...source,values:{...source.values,...patch}};
   expect(sketchMeasurements('线段',buildGeometry(source)).find(row=>row.key==='rotation')?.value).toBe('30');
  }
 });
 it.each([
  ['线段',['vertex:0','vertex:1','length:0','rotation']],
  ['圆形',['position','radius']],
  ['椭圆',['position','majorAxis','minorAxis','rotation']],
  ['射线',['vertex:0','rotation']],
 ])('%s exposes compact independent input controls', (type,keys)=>{
  const rows=sketchParameterFields(type as string,buildGeometry(object(type as string)));
  expect(rows.map(row=>row.key)).toEqual(keys);
  expect(rows.every(row=>row.editable)).toBe(true);
 });
 it('uses the ray endpoint rather than its center as the editable coordinate',()=>{
  const rows=sketchParameterFields('射线',buildGeometry(object('射线',{position:'(1,2)',end:'(4,6)'})));
  expect(rows[0]).toMatchObject({key:'vertex:0',label:'端点坐标',value:'(1, 2)'});
 });
 it.each(['线段','射线','直线'])('%s supports independent endpoints, translation, length and inclination',type=>{
  const source=object(type,{position:'(1,2)',end:'(4,6)'}),shape=buildGeometry(source);
  expect(sketchControls(type,shape).map(control=>control.key)).toEqual(['move','0','1','rotate']);
  const length=editSketchMeasurement(type,shape,'length:0','10');
  const stretched=buildGeometry({...source,values:{...source.values,...length}});
  expect(stretched.paths[0].points).toEqual([[1,2,0],[7,10,0]]);
  const rotated=buildGeometry({...source,values:{...source.values,...editSketchMeasurement(type,shape,'rotation','90')}});
  expect(rotated.paths[0].points).toEqual([[2.5,1.5,0],[2.5,6.5,0]]);
  expect(rotated.infinite).toBe(shape.infinite);
  const translated=buildGeometry({...source,values:{...source.values,...adjustSketch(type,shape,'move',[2,-1])}});
  expect(translated.paths[0].points).toEqual([[3,1,0],[6,5,0]]);
  expect(sketchValues(type,translated)).toMatchObject({position:'(3, 1)',end:'(6, 5)'});
 });
 it.each(['圆形','椭圆'])('places an editable center next to %s',type=>{
  const shape=buildGeometry(object(type,{position:'(1,2)',radius:'3',height:'1'}));
  const rows=sketchMeasurements(type,shape);
  const labels=placeGeometryLabels(type,shape,rows,p=>[200+p[0]*25,230-p[1]*25],{w:600,h:500},0,{left:400,top:350,width:180,height:90});
  expect(labels.find(label=>label.row.key==='position')?.row).toMatchObject({value:'(1, 2)',editable:true});
  expect(editSketchMeasurement(type,shape,'position','(0, 3)')).toEqual({position:'(0, 3)'});
 });
 it('supports full ellipse axis lengths without changing center or inclination',()=>{
  const source=object('椭圆',{position:'(1,2)',radius:'3',height:'1',rotation:'30'}),shape=buildGeometry(source);
  const rows=sketchMeasurements('椭圆',shape);
  expect(rows.find(row=>row.key==='majorAxis')).toMatchObject({value:'6',editable:true});
  expect(rows.find(row=>row.key==='minorAxis')).toMatchObject({value:'2',editable:true});
  expect(editSketchMeasurement('椭圆',shape,'majorAxis','8')).toEqual({radius:'4'});
  expect(editSketchMeasurement('椭圆',shape,'minorAxis','4')).toEqual({height:'2'});
  expect(()=>editSketchMeasurement('椭圆',shape,'minorAxis','8')).toThrow(/长半轴/);
 });
});

describe('screen-space snapping for endpoints and centers',()=>{
 it('snaps to axes away from integer grid points and uses a pixel tolerance',()=>{
  expect(snapHit([2.37,.16],[],screen,13)).toEqual({point:[2.37,0],label:'X 轴'});
  expect(snapHit([-.13,2.37],[],screen,13)).toEqual({point:[0,2.37],label:'Y 轴'});
  expect(snapHit([.1,-.1],[],screen,13)).toEqual({point:[0,0],label:'原点'});
  expect(snapHit([-.13,2.37],[],screen,13,['X','Z']).label).toBe('Z 轴');
  expect(snapHit([2.37,.16],[],p=>screen(p).map(value=>value*10) as PlanePoint,13)).toEqual({point:[2.37,.16]});
 });
 it('prioritizes a real existing point over the axis and leaves free positions unsnapped',()=>{
  const hit={point:[2.4,.1] as PlanePoint,id:'point',label:'A'};
  expect(snapHit([2.37,.16],[{hit,screenPoint:screen(hit.point)}],screen,13)).toEqual(hit);
  expect(snapHit([2.4,2.4],[],screen,13)).toEqual({point:[2.4,2.4]});
 });
});
