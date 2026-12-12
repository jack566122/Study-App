import {describe,expect,it} from 'vitest';
import {buildGeometry,geometryVectorResult} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
import {adjustSketch,axisPlane,constructionDraft,constructionTools,geometrySnapTargets,screenArc} from './geometryDrawing';
import {arcPoint} from './curveSampling';

const object=(type:string,values:Record<string,string>,dimension:GeometryObject['dimension']='2d'):GeometryObject=>({
 id:'test',name:type,type,dimension,values:{...initialGeometryValues(type,dimension),...values},
 parameters:{},color:'#123456',visible:true,transform:{x:0,y:0,z:0,scale:1},
});

describe('geometry constructed in world coordinates',()=>{
 it('constructs an equilateral triangle from two editable endpoints on a 3D plane',()=>{
  expect(constructionTools).toContain('等边三角形');
  const draft=constructionDraft('等边三角形',[[1,2],[4,4]]);
  const triangle={...object(draft.type,draft.values,'3d'),plane:axisPlane('XZ')};
  const [outline]=buildGeometry(triangle).paths;
  expect(outline.closed).toBe(true);
  expect(outline.points).toHaveLength(3);
  expect(outline.points.slice(0,2)).toEqual([[1,0,2],[4,0,4]]);
  const checkSides=(points:typeof outline.points,length:number)=>points.forEach((point,i)=>{
   const next=points[(i+1)%3];
   expect(Math.hypot(...point.map((coordinate,axis)=>next[axis]-coordinate))).toBeCloseTo(length,10);
   expect(point[1]).toBe(0);
  });
  checkSides(outline.points,Math.sqrt(13));
  expect(outline.points[2][2]).toBeGreaterThan(4);
  const reversed=buildGeometry({...triangle,values:{position:triangle.values.end,end:triangle.values.position}}).paths[0].points;
  checkSides(reversed,Math.sqrt(13));
  expect(reversed[2][2]).toBeLessThan(2);
  const reference=object('空间点',{position:'(5,0,5)'},'3d');
  const linked={...triangle,construction:{points:[[1,2],[4,4]] as [[number,number],[number,number]],links:[{id:reference.id,index:1}]}};
  checkSides(buildGeometry(linked,[reference]).paths[0].points,5);
  expect(()=>buildGeometry({...triangle,values:{...triangle.values,end:triangle.values.position}})).toThrow(/不同/);
 });
 it('evaluates parameterized positions and sizes, then scales about the shape center',()=>{
  const circle={...object('圆形',{position:'(2,-3)',radius:'a'}),parameters:{a:'2'},transform:{x:1,y:4,z:0,scale:1.5}};
  const shape=buildGeometry(circle);
  expect(shape.center).toEqual([3,1,0]);
  expect(shape.paths[0].points[0]).toEqual([6,1,0]);
  expect(buildGeometry({...circle,parameters:{a:'3'}}).paths[0].points[0]).toEqual([7.5,1,0]);
 });
 it('updates a linked segment when its source point moves and retains a deleted endpoint snapshot',()=>{
  const point=object('点',{position:'(2,3)'});
  const segment={...object('线段',{}),connections:[{id:'test',name:'A',position:[0,0,0] as [number,number,number]},{id:'gone',name:'B',position:[5,7,0] as [number,number,number]}]};
  expect(buildGeometry(segment,[point]).paths[0].points).toEqual([[2,3,0],[5,7,0]]);
 });
 it('rotates live linked geometry around a world axis without changing its source points',()=>{
  const first=object('空间点',{position:'(0,0,0)'},'3d');
  const second={...first,id:'second',values:{...first.values,position:'(4,0,0)'}};
  const connections=[{id:first.id,name:'A',position:[0,0,0] as [number,number,number]},
   {id:second.id,name:'B',position:[2,0,0] as [number,number,number]}];
  const segment:GeometryObject={...object('空间线段',{},'3d'),connections,transform:{x:1,y:2,z:3,scale:.5,rotation:90,rotationAxis:'y'}};
  const shape=buildGeometry(segment,[first,second]);
  expect(shape.center).toEqual([3,2,3]);
  expect(shape.paths[0].points).toEqual([[3,2,4],[3,2,2]]);
  expect(buildGeometry(second).point).toEqual([4,0,0]);
  const moved={...second,values:{...second.values,position:'(6,0,0)'}};
  expect(buildGeometry(segment,[first,moved]).paths[0].points).toEqual([[4,2,4.5],[4,2,1.5]]);
 });
 it('rotates analytic arc vectors within their construction plane about the scaled shape center',()=>{
  const arc:GeometryObject={...object('圆弧',{position:'(1,2)',radius:'2'},'3d'),
   plane:{...axisPlane('XZ'),origin:[0,4,0]},transform:{x:2,y:-1,z:3,scale:2,rotation:90,rotationAxis:'x'}};
  const shape=buildGeometry(arc),{points,curve}=shape.paths[0];
  expect(shape.center).toEqual([3,3,5]);
  expect(shape.arc?.radius).toBe(4);
  [3,3,9].forEach((value,axis)=>expect(points[0][axis]).toBeCloseTo(value,10));
  [-1,3,5].forEach((value,axis)=>expect(points.at(-1)![axis]).toBeCloseTo(value,10));
  const mid=points[Math.floor(points.length/2)],projected=arcPoint(curve!,Math.floor(points.length/2)/(points.length-1));
  projected.forEach((value,axis)=>expect(value).toBeCloseTo(mid[axis],10));
 });
 it('samples the local input range needed by a rotated expression in a distant viewport',()=>{
  const base=object('函数 / 方程',{expression:'y=x'});
  const rotated:GeometryObject={...base,transform:{...base.transform,rotation:90}};
  const shape=buildGeometry(rotated,[],{left:92,right:108,bottom:-108,top:-92,xScale:40,yScale:30});
  const points=shape.paths.flatMap(line=>line.points);
  expect(points.length).toBeGreaterThan(1);
  expect(points[0][0]).toBeGreaterThan(90);
  expect(points.every(([x,y])=>Math.abs(x+y)<1e-8)).toBe(true);
 });
 it('evaluates a moving point on the specified circle',()=>{
  const shape=buildGeometry(object('点',{pointMode:'动点',path:'(x-2)^2+y^2=4',parameter:'0.25'}));
  expect(shape.point?.[0]).toBeCloseTo(2);
  expect(shape.point?.[1]).toBeCloseTo(2);
 });
 it('constructs an actual sphere and rejects invalid dimensions',()=>{
  const shape=buildGeometry(object('球体',{position:'(1,2,3)',radius:'2'},'3d'));
  for(const path of shape.paths)for(const [x,y,z] of path.points)expect(Math.hypot(x-1,y-2,z-3)).toBeCloseTo(2,9);
  expect(()=>buildGeometry(object('圆形',{radius:'-2'}))).toThrow(/半径/);
  expect(()=>buildGeometry(object('点',{position:'(1,2,3)'}))).toThrow(/2/);
 });
 it('uses the endpoints for vector arithmetic and detects undefined projections',()=>{
  const u=object('空间向量',{position:'(1,1,1)',end:'(3,1,1)',other:'(0,3,0)'},'3d');
  expect(geometryVectorResult(u,'向量积')).toEqual([0,0,6]);
  expect(geometryVectorResult(u,'数量积')).toBe(0);
  expect(()=>geometryVectorResult({...u,values:{...u.values,other:'(0,0,0)'}},'向量投影')).toThrow(/零向量/);
 });
 it('keeps a constructed circle on its plane and reports a displaced reference point',()=>{
  const source=object('空间点',{position:'(1,0,2)'},'3d');
  const circle:GeometryObject={
   ...object('圆形',{position:'(1,2)',radius:'2'},'3d'),id:'circle',plane:axisPlane('XZ'),
   construction:{points:[[1,2],[3,2]],links:[{id:source.id,index:0}]},
  };
  expect(buildGeometry(circle,[source]).center).toEqual([1,0,2]);
  const moved={...source,transform:{...source.transform,x:1}};
  expect(buildGeometry(circle,[moved]).center).toEqual([2,0,2]);
  expect(()=>buildGeometry(circle,[{...source,transform:{...source.transform,y:1}}])).toThrow(/离开构造平面/);
 });
 it('snaps to actual circle intersections within a segment extent',()=>{
  const circle={...object('圆形',{radius:'2'}),id:'circle'};
  const segment={...object('线段',{position:'(-3,0)',end:'(0,0)'}),id:'segment'};
  const objects=[circle,segment],shapes=new Map(objects.map(item=>[item.id,buildGeometry(item)]));
  const hits=geometrySnapTargets(objects,shapes,axisPlane('XY'));
  expect(hits.filter(hit=>hit.label==='交点').map(hit=>hit.point)).toEqual([[-2,0]]);
 });
 it('keeps an arc open and honors editable direction across the 0° seam',()=>{
  const arc=object('圆弧',{position:'(1,2)',radius:'3',startAngle:'350',endAngle:'30'});
  const ccw=buildGeometry(arc);
  expect(ccw.paths[0].closed).toBe(false);
  expect(ccw.arc?.sweep).toBeCloseTo(40*Math.PI/180);
  expect(ccw.paths[0].points.at(-1)?.[1]).toBeCloseTo(3.5);
  expect(screenArc(ccw.arc!,[60,0],[0,-60])).toBe('M60,0 A60,60 0 0 0 0,-60');
  const cw=buildGeometry({...arc,values:{...arc.values,direction:'顺时针'}});
  expect(cw.arc?.sweep).toBeCloseTo(-320*Math.PI/180);
  expect(screenArc(cw.arc!,[60,0],[0,-60])).toBe('M60,0 A60,60 0 1 1 0,-60');
  expect(()=>buildGeometry({...arc,values:{...arc.values,endAngle:'-10'}})).toThrow(/不能相同/);
 });
 it('moves arc previews and adjusts endpoints without altering the opposite endpoint',()=>{
  const shape=buildGeometry(object('圆弧',{radius:'2'}));
  expect(adjustSketch('圆弧',shape,'move',[1,2])).toEqual({position:'(1, 2)'});
  expect(adjustSketch('圆弧',shape,'startAngle',[-2,-2])).toEqual({startAngle:'270'});
  const projected=buildGeometry({...object('圆弧',{radius:'2'},'3d'),plane:axisPlane('XZ')});
  expect(projected.paths[0].points.every(point=>point[1]===0)).toBe(true);
  expect(projected.paths[0].points.at(-1)?.[2]).toBeCloseTo(2);
 });
 it('samples expression geometry at a panned viewport beyond its initial bounds',()=>{
  const line=object('函数 / 方程',{expression:'y=x'});
  const shape=buildGeometry(line,[],{left:92,right:108,bottom:92,top:108,xScale:40,yScale:30});
  const first=shape.paths[0].points[0],last=shape.paths.at(-1)!.points.at(-1)!;
  expect(first).toEqual([92,92,0]);
  expect(last).toEqual([108,108,0]);
 });
});
