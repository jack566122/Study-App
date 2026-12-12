import {describe,expect,it} from 'vitest';
import {adjustSketch,rotateSketch,sketchControls,sketchSymmetryAxes,sketchValues} from './geometryDrawing';
import {editSketchMeasurement,sketchMeasurements} from './geometryMeasurements';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';

const make=(type:string,values:Record<string,string>):GeometryObject=>({
 id:'edit',name:type,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},color:'#1476ec',visible:true,transform:{x:0,y:0,z:0,scale:1},
});
const triangle=make('三角形',{vertices:'(0,0), (4,0), (1,3)'});
const shape=buildGeometry(triangle);
const patched=(object:GeometryObject,values:Record<string,string>)=>buildGeometry({...object,values:{...object.values,...values}});
const corners=(result:typeof shape)=>result.paths[0].points;
const measured=(type:string,result:typeof shape,key:string)=>Number(sketchMeasurements(type,result).find(item=>item.key===key)?.value);

describe('on-canvas geometry edits',()=>{
 it('starts a new triangle with a horizontal base, three equal sides and a centered pivot',()=>{
  const initial=buildGeometry(make('三角形',{}));
  expect(measured('三角形',initial,'rotation')).toBe(0);
  for(let i=0;i<3;i++)expect(measured('三角形',initial,`angle:${i}`)).toBeCloseTo(60,5);
  expect(initial.center.every(value=>Math.abs(value)<1e-9)).toBe(true);
 });
 it('preserves the last edited triangle angle when another angle changes',()=>{
  const first=patched(triangle,editSketchMeasurement('三角形',shape,'angle:0','50'));
  const lock={index:0,value:50};
  const next=patched(triangle,editSketchMeasurement('三角形',first,'angle:1','70',lock));
  expect(measured('三角形',next,'angle:0')).toBeCloseTo(50,4);
  expect(measured('三角形',next,'angle:1')).toBeCloseTo(70,4);
  expect(measured('三角形',next,'angle:2')).toBeCloseTo(60,4);
  expect(()=>editSketchMeasurement('三角形',first,'angle:1','130',lock)).toThrow(/180/);
 });
 it('offers distinct vertex, midpoint, center and rotation handles',()=>{
  const controls=sketchControls(triangle.type,shape);
  expect(controls.find(item=>item.key==='edge:0')).toMatchObject({kind:'edge',point:[2,0]});
  expect(controls.filter(item=>item.kind==='vertex')).toHaveLength(3);
  expect(controls.filter(item=>item.kind==='move'||item.kind==='rotate')).toHaveLength(2);
 });
 it('moves a vertex alone, an edge as a unit and the full figure without changing the shape',()=>{
  expect(corners(patched(triangle,adjustSketch(triangle.type,shape,'1',[.5,.25])))).toEqual([[0,0,0],[4.5,.25,0],[1,3,0]]);
  expect(corners(patched(triangle,adjustSketch(triangle.type,shape,'edge:0',[1,-2])))).toEqual([[1,-2,0],[5,-2,0],[1,3,0]]);
  expect(corners(patched(triangle,adjustSketch(triangle.type,shape,'move',[1,-2])))).toEqual([[1,-2,0],[5,-2,0],[2,1,0]]);
 });
 it.each([-1,1])('rotates by %i quarter-turns with a fixed center',direction=>{
  const rotated=patched(triangle,rotateSketch(triangle.type,shape,direction*Math.PI/2));
  expect(rotated.center[0]).toBeCloseTo(shape.center[0],6);
  expect(rotated.center[1]).toBeCloseTo(shape.center[1],6);
  expect(measured(triangle.type,rotated,'rotation')).toBeCloseTo(direction*90,5);
  expect(measured(triangle.type,rotated,'area')).toBeCloseTo(6,6);
 });
 it.each(['矩形','正方形'])('keeps the shape constraints after vertex or edge drag for %s',type=>{
  const object=make(type,{position:'(0,0)',size:'4',...(type==='矩形'?{height:'2'}:{})});
  const before=buildGeometry(object),edited=patched(object,adjustSketch(type,before,'0',[-1,-2]));
  expect(corners(edited)[2]).toEqual(corners(before)[2]);
  expect(corners(edited)[0]).not.toEqual(corners(before)[0]);
  expect(measured(type,edited,'angle:0')).toBeCloseTo(90);
  if(type==='正方形')expect(measured(type,edited,'length:0')).toBeCloseTo(measured(type,edited,'length:1'));
  const edge=patched(object,adjustSketch(type,before,'edge:0',[1,-2]));
  expect(measured(type,edge,'length:0')).toBeCloseTo(4);
  expect(measured(type,edge,'angle:1')).toBeCloseTo(90);
  expect(corners(edge)[0][1]).toBe(corners(before)[0][1]-2);
  if(type==='矩形')expect(corners(edge)[2]).toEqual([corners(before)[2][0]+1,corners(before)[2][1],0]);
 });
 it('keeps the full edge displacement and translates only tangentially on the opposite side',()=>{
  const rectangle=make('矩形',{position:'(2,1)',size:'4',height:'2',rotation:'30'}),before=buildGeometry(rectangle);
  const after=patched(rectangle,adjustSketch(rectangle.type,before,'edge:1',[2,0]));
  expect(corners(after)[1][0]-corners(before)[1][0]).toBeCloseTo(2,5);
  expect(corners(after)[1][1]-corners(before)[1][1]).toBeCloseTo(0,5);
  expect(corners(after)[0][0]-corners(before)[0][0]).toBeCloseTo(.5,5);
  expect(corners(after)[0][1]-corners(before)[0][1]).toBeCloseTo(-Math.sqrt(3)/2,5);
  expect(measured(rectangle.type,after,'length:1')).toBeCloseTo(2,5);
  expect(measured(rectangle.type,after,'rotation')).toBeCloseTo(30,5);
 });
 it('retains exact radius and rotates both endpoints of an arc',()=>{
  const arc=make('圆弧',{position:'(1,2)',radius:'3',startAngle:'350',endAngle:'45'}),before=buildGeometry(arc);
  const rotated=patched(arc,rotateSketch(arc.type,before,Math.PI/2));
  expect(rotated.arc?.radius).toBe(3);
  expect(rotated.arc?.sweep).toBeCloseTo(before.arc!.sweep);
  expect(rotated.center).toEqual(before.center);
  expect(Number(sketchValues(arc.type,rotated).startAngle)).toBeCloseTo(80);
  const reversed=patched(arc,editSketchMeasurement(arc.type,before,'direction','顺时针'));
  expect(reversed.arc?.sweep).toBeCloseTo(before.arc!.sweep-2*Math.PI);
 });
});

describe('on-canvas geometry measurements',()=>{
 it('edits coordinates, lengths and angles with fixed mathematical anchors',()=>{
  const vertex=patched(triangle,editSketchMeasurement(triangle.type,shape,'vertex:1','(3/2, √(4))'));
  expect(corners(vertex)[1]).toEqual([1.5,2,0]);
  const edge=patched(triangle,editSketchMeasurement(triangle.type,shape,'length:0','sqrt(36)'));
  expect(corners(edge)).toEqual([[0,0,0],[6,0,0],[1,3,0]]);
  const angle=patched(triangle,editSketchMeasurement(triangle.type,shape,'angle:1','90°'));
  expect(corners(angle).slice(0,2)).toEqual(corners(shape).slice(0,2));
  expect(measured(triangle.type,angle,'angle:1')).toBeCloseTo(90,5);
 });
 it('applies an exact constrained size and rejects inputs that would break the square',()=>{
  const square=make('正方形',{size:'4'}),before=buildGeometry(square);
  expect(editSketchMeasurement(square.type,before,'size','6')).toEqual({size:'6'});
  const after=patched(square,editSketchMeasurement(square.type,before,'length:0','3*2'));
  expect(sketchSymmetryAxes(square.type,after)).toHaveLength(4);
  expect([0,1,2,3].map(index=>measured(square.type,after,`length:${index}`))).toEqual([6,6,6,6]);
  expect(()=>editSketchMeasurement(square.type,before,'vertex:0','(-3, -2)')).toThrow(/四边等长/);
  expect(()=>editSketchMeasurement(square.type,before,'angle:0','89')).toThrow(/由图形决定/);
 });
 it('reports true symmetry and distinguishes a reflex interior angle',()=>{
  const symmetric=buildGeometry(make('三角形',{vertices:'(-2,0), (2,0), (0,3)'}));
  expect(sketchSymmetryAxes('三角形',shape)).toHaveLength(0);
  const axes=sketchSymmetryAxes('三角形',symmetric);
  expect(axes).toHaveLength(1);
  expect(axes[0][0][0]).toBeCloseTo(0);
  expect(axes[0][1][0]).toBeCloseTo(0);
  const concave=buildGeometry(make('多边形',{vertices:'(0,0), (4,0), (2,1), (4,4), (0,4)'}));
  expect(measured('多边形',concave,'angle:2')).toBeGreaterThan(180);
 });
 it('shows conic parameters and supports changing a diameter and ellipse orientation',()=>{
  const circle=make('圆形',{radius:'2'}),round=buildGeometry(circle);
  expect(measured(circle.type,round,'diameter')).toBe(4);
  expect(measured(circle.type,round,'area')).toBeCloseTo(4*Math.PI,5);
  expect(editSketchMeasurement(circle.type,round,'diameter','10')).toEqual({radius:'5'});
  const ellipse=make('椭圆',{radius:'3',height:'1',rotation:'45'}),oval=buildGeometry(ellipse);
  expect(sketchSymmetryAxes(ellipse.type,oval)).toHaveLength(2);
  expect(editSketchMeasurement(ellipse.type,oval,'rotation','60')).toEqual({rotation:'60'});
 });
});
