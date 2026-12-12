import {describe,expect,it} from 'vitest';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
import {defaultMotion,resolveMotion,nearestMotionParameter,type MotionDefinition} from './geometryMotion';

const make=(type:string,values:Record<string,string>={},id=type):GeometryObject=>({id,name:id,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},visible:true,color:'#587bea',transform:{x:0,y:0,z:0,scale:1}});
const moving=(definition:MotionDefinition,t='0')=>make('动点',{motion:JSON.stringify(definition),parameter:t},'P');
const row=(expression:string)=>({id:expression,expression});
describe('moving point geometry',()=>{
 it('evaluates circle equations with independent AND conditions',()=>{
  const motion=resolveMotion({...defaultMotion('2d'),equations:[row('x^2+y^2=4')],conditions:[row('x>=0'),row('y>=0')]},'2d',{});
  const t=nearestMotionParameter(motion,[-2,2],p=>[p[0],p[1]],[0,1]);
  const point=motion.at(t);
  expect(point[0]).toBeGreaterThanOrEqual(-1e-9);expect(point[1]).toBeGreaterThanOrEqual(0);
  expect(point[0]**2+point[1]**2).toBeCloseTo(4,8);
 });
 it('supports an unbounded explicit function and chained range conditions',()=>{
  const def={...defaultMotion('2d'),equations:[row('y=sin(x)')],conditions:[row('0<=x<=2')]};
  const motion=resolveMotion(def,'2d',{});
  const t=nearestMotionParameter(motion,[5,0],p=>[p[0],p[1]],[-10,10]);
  expect(t).toBeLessThanOrEqual(2);expect(t).toBeGreaterThanOrEqual(0);
  expect(motion.at(t)[1]).toBeCloseTo(Math.sin(t),9);
 });
 it('supports parameterized paths and rejects contradictory ranges',()=>{
  const def:MotionDefinition={mode:'parametric',coordinates:['a*cos(t)','a*sin(t)'],lower:'0',upper:'2*pi',conditions:[]};
  expect(resolveMotion(def,'2d',{a:3}).at(Math.PI/2)[1]).toBeCloseTo(3);
  expect(()=>resolveMotion({...def,lower:'2',upper:'1'},'2d',{})).toThrow();
  expect(()=>resolveMotion({...defaultMotion('2d'),equations:[row('x^2+y^2=4')],conditions:[row('x>3'),row('x<0')]},'2d',{})).toThrow();
 });
 it('resolves a 3D curve defined by two surfaces',()=>{
  const motion=resolveMotion({...defaultMotion('3d'),equations:[row('x^2+y^2=4'),row('z=x+y')]},'3d',{});
  const p=motion.at(.3);expect(p[0]**2+p[1]**2).toBeCloseTo(4,9);expect(p[2]).toBeCloseTo(p[0]+p[1],9);
 });
 it('clips a 3D intersection line with independent coordinate ranges',()=>{
  const motion=resolveMotion({...defaultMotion('3d'),equations:[row('y=x'),row('z=2*x')],conditions:[row('0<=x<=3')]},'3d',{});
  const p=motion.at(.5);expect(p[0]).toBeCloseTo(1.5);expect(p[1]).toBeCloseTo(p[0]);expect(p[2]).toBeCloseTo(2*p[0]);
 });
 it.each(['线段','直线','射线','圆形','椭圆'])('uses the true %s path and updates connected vertices',type=>{
  const source=make(type,['圆形','椭圆'].includes(type)?{position:'(0,0)',radius:'2',height:'1'}:{position:'(0,0)',end:'(4,0)'} ,'path');
  const shape=buildGeometry(source);
  const p=moving({mode:'object',objectId:source.id,name:source.name,snapshot:shape},'.25');
  const a=make('点',{position:'(-2,-2)'},'A'),b=make('点',{position:'(3,-2)'},'B');
  const triangle={...make('三角形',{},'triangle'),connections:[p,a,b].map(point=>({id:point.id,name:point.name,position:[0,0,0] as [number,number,number]}))};
  const scene=[source,p,a,b,triangle];
  const location=buildGeometry(p,scene).point!;
  if(type==='圆形')expect(location[0]**2+location[1]**2).toBeCloseTo(4,9);
  if(type==='椭圆')expect(location[0]**2/4+location[1]**2).toBeCloseTo(1,9);
  buildGeometry(triangle,scene).paths[0].points[0].forEach((value,i)=>expect(value).toBeCloseTo(location[i],12));
  const changed={...p,values:{...p.values,parameter:'.6'}};
  expect(buildGeometry(triangle,[source,changed,a,b]).paths[0].points[0]).not.toEqual(buildGeometry(p,scene).point);
  expect(buildGeometry(p,[]).point).toEqual(buildGeometry(p,scene).point);
 });
 it('detects circular dependencies instead of overflowing the stack',()=>{
  const p=moving({mode:'object',objectId:'line',name:'line',snapshot:buildGeometry(make('线段'))});
  const line={...make('线段',{},'line'),connections:[{id:'P',name:'P',position:[0,0,0] as [number,number,number]},{id:'gone',name:'B',position:[3,0,0] as [number,number,number]}]};
  expect(()=>buildGeometry(p,[p,line])).toThrow(/循环/);
 });
 it('projects to an unbounded reference line far beyond its two defining points',()=>{
  const line=buildGeometry(make('直线',{position:'(1000,1000)',end:'(1004,1000)'}));
  const motion=resolveMotion({mode:'object',objectId:'line',name:'line',snapshot:line},'2d',{});
  const t=nearestMotionParameter(motion,[100000,1000],p=>p,[-10,10]);
  expect(motion.at(t)[0]).toBeCloseTo(100000,6);
 });
 it('follows source transforms and updates a point-linked construction from a moving source',()=>{
  const source=make('圆形',{position:'(1,2)',radius:'2'},'circle');
  const p=moving({mode:'object',objectId:source.id,name:source.name,snapshot:buildGeometry(source)},'.25');
  const moved={...source,transform:{x:5,y:3,z:0,scale:2}};
  const point=buildGeometry(p,[moved,p]).point!;
  expect(point[0]).toBeCloseTo(6);expect(point[1]).toBeCloseTo(9);
  const line={...make('线段',{},'line'),construction:{points:[[0,0],[1,0]] as [[number,number],[number,number]],links:[{id:p.id,index:0}]}};
  buildGeometry(line,[moved,p,line]).paths[0].points[0].forEach((value,i)=>expect(value).toBeCloseTo(point[i],10));
 });
});
