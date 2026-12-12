import {describe,expect,it} from 'vitest';
import {adjustSketch,axisPlane,geometrySnapTargets,snapHit,snapSketchDrag,type DrawingHit,type PlanePoint} from './geometryDrawing';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const object=(type:string,values:Record<string,string>={}):GeometryObject=>({id:'draft',name:type,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},color:'#333',visible:true,transform:{x:0,y:0,z:0,scale:1}});
const screen=([x,y]:PlanePoint):PlanePoint=>[40*x,-40*y];
describe('geometry drag snapping',()=>{
 it('prefers an integer axis point to a fractional projection onto the axis',()=>{
  expect(snapHit([3.08,.05],[],screen,13)).toEqual({point:[3,0],label:'网格点'});
 });
 it.each(['线段','直线','射线'])('translates %s rigidly when either endpoint snaps',type=>{
  const source=object(type,{position:'(0,0)',end:'(2,1)'}),shape=buildGeometry(source);
  const hit:DrawingHit={point:[5.37,2.44],id:'target',label:'目标点'};
  const result=snapSketchDrag(type,shape,'move',[3.3,1.4],[{hit,screenPoint:screen(hit.point)}],screen,13);
  expect(result.hit).toEqual(hit);
  const next=buildGeometry({...source,values:{...source.values,...adjustSketch(type,shape,'move',result.delta)}}).paths[0].points;
  expect(next[1][0]).toBeCloseTo(5.37);expect(next[1][1]).toBeCloseTo(2.44);
  expect(next[1][0]-next[0][0]).toBeCloseTo(2);expect(next[1][1]-next[0][1]).toBeCloseTo(1);
 });
 it('snaps translated endpoints to axes and grid without stretching the segment',()=>{
  const shape=buildGeometry(object('线段',{position:'(1,1)',end:'(3,2)'}));
  const axis=snapSketchDrag('线段',shape,'move',[.37,-.91],[],screen,13);
  expect(axis.hit?.label).toBe('X 轴');expect(axis.delta[1]).toBeCloseTo(-1);
  const grid=snapSketchDrag('线段',shape,'move',[.94,.96],[],screen,13);
  expect(grid.hit?.label).toBe('网格点');expect(grid.delta).toEqual([1,1]);
 });
 it.each([['u',[.93,.12],5,2],['v',[.12,.9],4,3]] as [string,PlanePoint,number,number][])('snaps ellipse %s without moving its center or rotating it',(key,delta,radius,height)=>{
  const source=object('椭圆',{position:'(0,0)',radius:'4',height:'2',rotation:'0'}),shape=buildGeometry(source);
  const snapped=snapSketchDrag('椭圆',shape,key,delta,[],screen,13);
  expect(snapped.hit?.label).toBe('网格点');
  const patch=adjustSketch('椭圆',shape,key,snapped.delta);
  expect(patch).toEqual(key==='u'?{radius:String(radius)}:{height:String(height)});
 });
 it('supports vertical ellipse axes and actual on-axis targets while rejecting off-axis targets',()=>{
  const vertical=buildGeometry(object('椭圆',{position:'(0,0)',radius:'4',height:'2',rotation:'90'}));
  expect(snapSketchDrag('椭圆',vertical,'u',[.1,.9],[],screen,13).hit?.point[1]).toBe(5);
  const shape=buildGeometry(object('椭圆',{position:'(0,0)',radius:'4',height:'2',rotation:'30'}));
  const unit:PlanePoint=[Math.sqrt(3)/2,.5],delta=unit.map(n=>n*.9) as PlanePoint;
  const off:DrawingHit={point:[5*unit[0],2.6],id:'off',label:'偏轴点'};
  expect(snapSketchDrag('椭圆',shape,'u',delta,[{hit:off,screenPoint:screen(off.point)}],screen,13).hit).toBeUndefined();
  const on:DrawingHit={point:[5*unit[0],2.5],id:'on',label:'轴上点'};
  const result=snapSketchDrag('椭圆',shape,'u',delta,[{hit:on,screenPoint:screen(on.point)}],screen,13);
  expect(result.hit).toEqual(on);expect(adjustSketch('椭圆',shape,'u',result.delta)).toEqual({radius:'5'});
 });
 it('does not advertise unreachable snaps beyond the other ellipse axis',()=>{
  const shape=buildGeometry(object('椭圆',{position:'(0,0)',radius:'4',height:'2',rotation:'0'}));
  expect(snapSketchDrag('椭圆',shape,'v',[0,2.9],[],screen,13).hit).toBeUndefined();
 });
 it('snaps a tilted axis only at its true intersection with a coordinate axis',()=>{
  const source=object('椭圆',{position:'(1,1)',radius:'4',height:'1',rotation:'45'}),shape=buildGeometry(source);
  const result=snapSketchDrag('椭圆',shape,'v',[-.27,.27],[],screen,13);
  expect(result.hit).toEqual({point:[0,2],label:'网格点'});
  const patch=adjustSketch('椭圆',shape,'v',result.delta);
  expect(Number(patch.height)).toBeCloseTo(Math.sqrt(2),5);expect(Object.keys(patch)).toEqual(['height']);
 });
 it('excludes the edited object, its moving endpoints and dependent geometry from targets',()=>{
  const line=object('线段',{position:'(0,0)',end:'(2,1)'});
  const a={...object('点',{position:'(0,0)'}),id:'a',name:'A',segmentEndpoint:{segmentId:'draft',index:0 as const}};
  const b={...object('点',{position:'(2,1)'}),id:'b',name:'B',segmentEndpoint:{segmentId:'draft',index:1 as const}};
  const target={...object('点',{position:'(5,5)'}),id:'target',name:'目标'};
  const dependent={...object('线段'),id:'dependent',connections:[{id:a.id,name:a.name,position:[0,0,0] as [number,number,number]},{id:target.id,name:target.name,position:[5,5,0] as [number,number,number]}]};
  const objects=[line,a,b,target,dependent],shapes=new Map(objects.map(o=>[o.id,buildGeometry(o,objects)]));
  expect(geometrySnapTargets(objects,shapes,axisPlane('XY'),'draft')).toEqual([{point:[5,5],id:'target',label:'目标'}]);
 });
});
