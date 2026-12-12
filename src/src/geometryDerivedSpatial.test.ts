import {describe,expect,it} from 'vitest';
import {derivedDefinitions,type DerivedKind} from './geometryDerived';
import {axisPlane,geometrySnapTargets,worldOnPlane,type DrawingPlane} from './geometryDrawing';
import {buildGeometry} from './geometryRuntime';
import {addGeometryParts,replaceGeometryEdit} from './geometryDependencies';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
import type {Point3} from './plotRuntime';

const make=(type:string,id:string,values:Record<string,string>={}):GeometryObject=>({
 id,name:id,type,dimension:'3d',values:{...initialGeometryValues(type,'3d'),...values},parameters:{},visible:true,color:'#456',transform:{x:0,y:0,z:0,scale:1},
});
const text=(p:Point3)=>`(${p.join(',')})`;
const point=(id:string,p:Point3)=>make('空间点',id,{position:text(p)});
function dependent(kind:DerivedKind,sources:string[],objects:GeometryObject[],plane?:DrawingPlane){
 return {...make(kind,`${kind}-${sources.join('-')}`),derived:derivedDefinitions(kind,sources,objects,plane)[0]};
}
const difference=(a:Point3,b:Point3)=>a.map((v,i)=>v-b[i]) as Point3;
const dot=(a:Point3,b:Point3)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const close=(actual:Point3,expected:Point3)=>actual.forEach((v,i)=>expect(v).toBeCloseTo(expected[i],7));

describe('dependent geometry in a common three-dimensional mathematical space',()=>{
 it('keeps different construction-plane perpendiculars distinct',()=>{
  const a=point('A',[0,0,0]),source=make('空间线段','AB',{position:'(0,0,0)',end:'(4,0,0)'}),objects=[a,source];
  const xy=dependent('垂线',['A','AB'],objects,axisPlane('XY')),xz={...dependent('垂线',['A','AB'],objects,axisPlane('XZ')),id:'other-plane'};
  expect(addGeometryParts(xz,[...objects,xy],()=>{throw Error('no fixed children');})).toEqual([xz]);
 });
 it.each(['XY','XZ','YZ'] as const)('computes perpendicular and perpendicular bisector in the explicit %s plane',name=>{
  const plane=axisPlane(name),a=worldOnPlane([0,0],plane),b=worldOnPlane([4,0],plane),p=worldOnPlane([1,2],plane);
  const source=make('空间线段','AB',{position:text(a),end:text(b)}),anchor=point('P',p),objects=[source,anchor];
  const perpendicular=dependent('垂线',['P','AB'],objects,plane),bisector=dependent('垂直平分线',['AB'],objects,plane);
  for(const object of [perpendicular,bisector]){
   const shape=buildGeometry(object,[...objects,object]),[from,to]=shape.paths[0].points;
   expect(shape.infinite).toBe('line');expect(dot(difference(to,from),difference(b,a))).toBeCloseTo(0,8);
   const normal=[plane.u[1]*plane.v[2]-plane.u[2]*plane.v[1],plane.u[2]*plane.v[0]-plane.u[0]*plane.v[2],plane.u[0]*plane.v[1]-plane.u[1]*plane.v[0]] as Point3;
   expect(dot(difference(from,plane.origin),normal)).toBeCloseTo(0,8);
   expect(dot(difference(to,plane.origin),normal)).toBeCloseTo(0,8);
  }
  const from=buildGeometry(bisector,[...objects,bisector]).paths[0].points[0];close(from,worldOnPlane([2,0],plane));
 });

 it('requires the actual chosen plane, including its origin offset, for planar spatial constructions',()=>{
  const source=make('空间线段','AB',{position:'(0,0,1)',end:'(4,0,1)'}),p=point('P',[1,2,1]),objects=[source,p],xy=axisPlane('XY');
  for(const [kind,sources] of [['垂线',['P','AB']],['垂直平分线',['AB']]] as [DerivedKind,string[]][]){
   expect(()=>derivedDefinitions(kind,sources,objects,xy)).toThrow(/平面/);
   const offsetPlane={...xy,origin:[0,0,1] as Point3},object=dependent(kind,sources,objects,offsetPlane);
   expect(buildGeometry(object,[...objects,object]).paths[0].points.every(p=>p[2]===1)).toBe(true);
  }
 });

 it.each([
  ['重心',[4/3,1,2]],['外心',[2,1.5,2]],['垂心',[0,0,2]],['内心',[1,1,2]],
 ] as [DerivedKind,Point3][])('keeps %s in the actual translated source triangle plane',(kind,expected)=>{
  const sources=[point('A',[0,0,2]),point('B',[4,0,2]),point('C',[0,3,2])],object=dependent(kind,['A','B','C'],sources);
  close(buildGeometry(object,[...sources,object]).point!,expected);
 });

 it('keeps a spatial midpoint and a midpoint-of-midpoint live after source parameter updates',()=>{
  const a={...point('A',[2,0,2]),values:{...point('A',[2,0,2]).values,position:'(a,0,2)'},parameters:{a:'2'}},b=point('B',[6,0,2]);
  const first=dependent('中点',['A','B'],[a,b]),second=dependent('中点',[first.id,'B'],[a,b,first]);
  close(buildGeometry(first,[a,b,first,second]).point!,[4,0,2]);close(buildGeometry(second,[a,b,first,second]).point!,[5,0,2]);
  const moved={...a,parameters:{a:'4'}},objects=[moved,b,first,second];
  close(buildGeometry(first,objects).point!,[5,0,2]);close(buildGeometry(second,objects).point!,[5.5,0,2]);
 });

 it('bisects the angle in an oblique plane instead of projecting to XY',()=>{
  const a=point('A',[3,0,3]),b=point('B',[0,0,0]),c=point('C',[0,4,4]),object=dependent('角平分线',['A','B','C'],[a,b,c]);
  const [from,to]=buildGeometry(object,[a,b,c,object]).paths[0].points,direction=difference(to,from),norm=Math.hypot(...direction);
  close(from,[0,0,0]);expect(dot(direction,[1/Math.sqrt(2),0,1/Math.sqrt(2)])/norm).toBeCloseTo(dot(direction,[0,1/Math.sqrt(2),1/Math.sqrt(2)])/norm,8);
  expect(to[2]).toBeGreaterThan(0);
 });

 it('does not treat skew spatial lines as having an intersection',()=>{
  const a=make('直线','a',{position:'(0,0,0)',end:'(4,0,0)'}),b=make('直线','b',{position:'(2,-1,1)',end:'(2,1,1)'});
  expect(()=>derivedDefinitions('交点',['a','b'],[a,b])).toThrow(/交点|共面|相交|支持/);
 });

 it('rejects skew lines even when their defining endpoints are very far apart',()=>{
  const a=make('直线','a',{position:'(-1000000000,0,0)',end:'(1000000000,0,0)'}),b=make('直线','b',{position:'(0,-1000000000,1)',end:'(0,1000000000,1)'});
  expect(()=>derivedDefinitions('交点',['a','b'],[a,b])).toThrow(/交点|共面|相交|支持/);
 });

 it('finds both unit-circle intersections without quadratic cancellation on a very long line',()=>{
  const line={...make('直线','line',{position:'(-1000000000000,0)',end:'(1000000000000,0)'}),dimension:'2d' as const};
  const circle={...make('圆形','circle',{position:'(0,0)',radius:'1'}),dimension:'2d' as const},objects=[line,circle];
  const defs=derivedDefinitions('交点',['line','circle'],objects);expect(defs).toHaveLength(2);
  for(const def of defs){const p={...make('交点','intersection'),dimension:'2d' as const,derived:def};const result=buildGeometry(p,[...objects,p]).point!;expect(Math.hypot(result[0],result[1])).toBeCloseTo(1,7);}
 });

 it('validates numerical curve intersections independently of scalar equation normalization',()=>{
  const curve={...make('函数 / 方程','curve',{expression:'1e-20*(y-x^2)=0'}),dimension:'2d' as const},line={...make('直线','line',{position:'(-2,1)',end:'(2,1)'}),dimension:'2d' as const};
  const intersection:GeometryObject={...make('交点','intersection'),dimension:'2d',derived:{kind:'交点',sources:['curve','line'],branch:0,seed:[.5,1,0]}};
  const p=buildGeometry(intersection,[curve,line,intersection]).point!;
  expect(p[1]).toBeCloseTo(1,8);expect(p[1]-p[0]*p[0]).toBeCloseTo(0,7);
 });

 it('does not invent a tangent intersection for a separated line near a large circle',()=>{
  const line={...make('直线','line',{position:'(-2000000000,1000000000.0001)',end:'(2000000000,1000000000.0001)'}),dimension:'2d' as const};
  const circle={...make('圆形','circle',{position:'(0,0)',radius:'1000000000'}),dimension:'2d' as const};
  expect(()=>derivedDefinitions('交点',['line','circle'],[line,circle])).toThrow(/交点|相离|范围/);
 });

 it('does not construct a tangent from a definitively interior point of a large circle',()=>{
  const p={...point('P',[999999999.9,0,0]),dimension:'2d' as const,values:{...initialGeometryValues('点','2d'),position:'(999999999.9,0)'}};
  const circle={...make('圆形','circle',{position:'(0,0)',radius:'1000000000'}),dimension:'2d' as const};
  expect(()=>derivedDefinitions('切线',['P','circle'],[p,circle])).toThrow(/内部|切线/);
 });

 it('does not fall back to a saved point when a derived source disappears',()=>{
  const a=point('A',[0,0,1]),b=point('B',[4,0,1]),first=dependent('中点',['A','B'],[a,b]),second=dependent('中点',[first.id,'B'],[a,b,first]);
  expect(()=>buildGeometry(second,[b,first,second])).toThrow(/不存在|删除|来源|源对象/);
 });

 it('propagates an invalid derived vertex through ordinary connected edges',()=>{
  const a=point('A',[0,0,1]),b=point('B',[4,0,1]),middle=dependent('中点',['A','B'],[a,b]);
  const edge={...make('空间线段','edge'),connections:[{id:middle.id,name:middle.name,position:[2,0,1] as Point3},{id:b.id,name:b.name,position:[4,0,1] as Point3}]};
  expect(()=>buildGeometry(edge,[b,middle,edge])).toThrow(/不存在|删除|来源|源对象/);
 });

 it('does not detach a derived midpoint when editing its incident edge',()=>{
  const a=point('A',[0,0,1]),b=point('B',[4,0,1]),middle=dependent('中点',['A','B'],[a,b]);
  const edge={...make('空间线段','edge'),connections:[{id:middle.id,name:middle.name,position:[2,0,1] as Point3},{id:b.id,name:b.name,position:[4,0,1] as Point3}]};
  expect(()=>replaceGeometryEdit([a,b,middle,edge],{...edge,connections:undefined,values:{...edge.values,position:'(2,2,1)',end:'(4,0,1)'}})).toThrow(/依赖|来源|源对象|构造|附生|决定|控制/);
 });

 it('keeps a dependent midpoint distinct from an unrelated coincident static point',()=>{
  const a=point('A',[0,0,0]),b=point('B',[4,0,0]),staticPoint=point('M',[2,0,0]),middle=dependent('中点',['A','B'],[a,b]);
  expect(addGeometryParts(middle,[a,b,staticPoint],()=>{throw Error('must not create fixed child points');})).toEqual([middle]);
 });

 it('does not attract a dragged source to its own dependent midpoint',()=>{
  const a=point('A',[0,0,0]),b=point('B',[4,0,0]),middle=dependent('中点',['A','B'],[a,b]),objects=[a,b,middle];
  const shapes=new Map(objects.map(object=>[object.id,buildGeometry(object,objects)]));
  const hits=geometrySnapTargets(objects,shapes,axisPlane('XY'),'A');
  expect(hits.some(hit=>hit.id===middle.id)).toBe(false);expect(hits.some(hit=>hit.id==='B')).toBe(true);
 });

 it('does not freeze a connected live vertex after deleting the derived point itself',()=>{
  const b=point('B',[4,0,1]),edge={...make('空间线段','edge'),connections:[{id:'deleted-midpoint',name:'M',position:[2,0,1] as Point3,live:true},{id:b.id,name:b.name,position:[4,0,1] as Point3}]};
  expect(()=>buildGeometry(edge,[b,edge])).toThrow(/不存在|删除|来源|源对象|依赖/);
 });

 it('does not freeze a construction link after deleting its derived source',()=>{
  const edge={...make('线段','edge'),construction:{points:[[2,0],[4,0]] as [number,number][],links:[{index:0,id:'deleted-midpoint',live:true}]}};
  expect(()=>buildGeometry(edge,[edge])).toThrow(/不存在|删除|来源|源对象|依赖/);
 });

 it('keeps a moving point attached to a derived line and rejects a deleted live path',()=>{
  const source=make('空间线段','AB',{position:'(0,0,0)',end:'(4,0,0)'}),bisector=dependent('垂直平分线',['AB'],[source],axisPlane('XY'));
  const snapshot=buildGeometry(bisector,[source,bisector]);
  const moving=make('动点','P',{parameter:'.5',motion:JSON.stringify({mode:'object',objectId:bisector.id,name:'垂直平分线',snapshot,live:true})});
  const original=buildGeometry(moving,[source,bisector,moving]).point!;expect(original[0]).toBeCloseTo(2);
  const shifted={...source,values:{...source.values,position:'(0,0,0)',end:'(0,4,0)'}},current=buildGeometry(moving,[shifted,bisector,moving]).point!;
  expect(current[1]).toBeCloseTo(2);expect(current[0]).not.toBeCloseTo(original[0]);
  expect(()=>buildGeometry(moving,[source,moving])).toThrow(/不存在|删除|来源|源对象|依赖|轨迹/);
 });
});
