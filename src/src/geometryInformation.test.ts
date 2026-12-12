import {describe,it,expect} from 'vitest';
import {geometryInformation} from './geometryInformation';
import {buildGeometry} from './geometryRuntime';
import {axisPlane} from './geometryDrawing';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const make=(type:string,values:Record<string,string>={},id=type):GeometryObject=>({id,name:id,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},visible:true,color:'#458',transform:{x:0,y:0,z:0,scale:1}});
const metric=(object:GeometryObject,key:string,objects:GeometryObject[]=[object])=>geometryInformation(object,buildGeometry(object,objects)).find(row=>row.key===key)?.numeric;
describe('live geometry information',()=>{
 it('measures circle area and circumference after world scaling',()=>{
  const circle=make('圆形',{radius:'3'});circle.transform={x:5,y:2,z:0,scale:2};
  expect(metric(circle,'area')).toBeCloseTo(36*Math.PI,10);
  expect(metric(circle,'perimeter')).toBeCloseTo(12*Math.PI,10);
 });
 it('evaluates parameterized dimensions using the current shape',()=>{
  const circle=make('圆形',{radius:'a'});circle.parameters.a='2';
  expect(metric(circle,'area')).toBeCloseTo(4*Math.PI,10);
  circle.parameters.a='4';expect(metric(circle,'area')).toBeCloseTo(16*Math.PI,10);
 });
 it('uses ellipse geometry rather than a polygon approximation',()=>{
  const ellipse=make('椭圆',{radius:'2',height:'1',rotation:'32'});
  expect(metric(ellipse,'area')).toBeCloseTo(2*Math.PI,10);
  expect(metric(ellipse,'perimeter')).toBeCloseTo(9.6884482205,8);
  expect(geometryInformation(ellipse,buildGeometry(ellipse)).find(row=>row.key==='perimeter')?.value).toMatch(/^≈/);
 });
 it('measures planar 3D polygons in their own plane',()=>{
  const triangle={...make('三角形',{vertices:'(0,0), (4,0), (0,3)'}),dimension:'3d' as const,plane:axisPlane('XZ')};
  expect(metric(triangle,'area')).toBeCloseTo(6,10);
  expect(metric(triangle,'perimeter')).toBeCloseTo(12,10);
 });
 it('updates the area and perimeter of a triangle attached to a moving point',()=>{
  const p=make('动点',{motion:JSON.stringify({mode:'parametric',coordinates:['0','t'],lower:'0',upper:'4',conditions:[]}),parameter:'1'},'P');
  const a=make('点',{position:'(2,0)'},'A'),b=make('点',{position:'(0,0)'},'B');
  const triangle={...make('三角形'),connections:[p,a,b].map(point=>({id:point.id,name:point.name,position:[0,0,0] as [number,number,number]}))};
  const scene=[p,a,b,triangle],before=metric(triangle,'perimeter',scene);
  expect(metric(triangle,'area',scene)).toBeCloseTo(1,10);
  const next=scene.map(object=>object.id===p.id?{...p,values:{...p.values,parameter:'3'}}:object);
  expect(metric(triangle,'area',next)).toBeCloseTo(3,10);
  expect(metric(triangle,'perimeter',next)).not.toBe(before);
  expect(metric(triangle,'area',scene)).toBeCloseTo(1,10);
 });
 it('does not report a finite length for an infinite line',()=>{
  const line=make('直线');expect(metric(line,'length')).toBeUndefined();
 });
 it('reports the scaled arc length',()=>{
  const arc=make('圆弧',{radius:'2',startAngle:'0',endAngle:'90',direction:'逆时针'});arc.transform.scale=3;
  expect(metric(arc,'length')).toBeCloseTo(3*Math.PI,10);
 });
 it('does not invent an area for self intersections or nonplanar polygons',()=>{
  const object=make('多边形');
  for(const points of [[[0,0,0],[2,2,0],[0,2,0],[2,0,0]],[[0,0,0],[2,0,0],[2,2,1],[0,2,0]]]){
   const rows=geometryInformation(object,{center:[0,0,0],paths:[{points:points as [number,number,number][],closed:true}]});
   expect(rows.find(row=>row.key==='area')?.numeric).toBeUndefined();
   expect(rows.find(row=>row.key==='area')?.value).toMatch(/无法确定/);
  }
 });
 it('does not measure viewport-clipped implicit contours as complete objects',()=>{
  const expression=make('函数 / 方程');
  expect(geometryInformation(expression,{center:[0,0,0],paths:[{closed:true,points:[[0,0,0],[1,0,0],[0,1,0]]}]})).toEqual([]);
 });
});
