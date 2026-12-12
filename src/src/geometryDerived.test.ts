import {describe,it,expect} from 'vitest';
import {buildGeometry} from './geometryRuntime';
import {derivedDefinitions,type DerivedKind} from './geometryDerived';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const make=(type:string,id:string,values:Record<string,string>={}):GeometryObject=>({id,name:id,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},color:'#456',visible:true,transform:{x:0,y:0,z:0,scale:1}});
const point=(id:string,x:number,y:number)=>make('点',id,{position:`(${x},${y})`});
function derived(kind:DerivedKind,sources:string[],objects:GeometryObject[],branch=0){return {...make(kind,kind),derived:derivedDefinitions(kind,sources,objects)[branch]};}
describe('live dependent geometry',()=>{
 it('recomputes line intersections after a source changes, and rejects parallel lines',()=>{
  const a=make('直线','a',{position:'(0,0)',end:'(2,2)'}),b=make('直线','b',{position:'(0,2)',end:'(2,0)'}),p=derived('交点',['a','b'],[a,b]);
  expect(buildGeometry(p,[a,b,p]).point).toEqual([1,1,0]);
  expect(buildGeometry(p,[a,{...b,values:{...b.values,position:'(0,4)',end:'(4,0)'}},p]).point).toEqual([2,2,0]);
  expect(()=>buildGeometry(p,[a,{...b,values:a.values},p])).toThrow(/平行|重合|交点/);
 });
 it('keeps circle-line branches and invalidates them when intersection disappears',()=>{
  const c=make('圆形','c',{radius:'2'}),l=make('直线','l',{position:'(-4,0)',end:'(4,0)'}),objects=[c,l];
  const defs=derivedDefinitions('交点',['l','c'],objects);expect(defs).toHaveLength(2);
  for(const def of defs){const p={...make('交点','p'),derived:def};expect(Math.abs(buildGeometry(p,[...objects,p]).point![0])).toBeCloseTo(2);expect(()=>buildGeometry(p,[c,{...l,values:{...l.values,position:'(-4,3)',end:'(4,3)'}},p])).toThrow(/交点/);}
 });
 it('computes circle-circle intersections and a tangent intersection once',()=>{
  const c=make('圆形','c',{radius:'2'}),d=make('圆形','d',{position:'(2,0)',radius:'2'});
  expect(derivedDefinitions('交点',['c','d'],[c,d])).toHaveLength(2);
  expect(derivedDefinitions('交点',['c','d'],[c,{...d,values:{...d.values,position:'(4,0)'}}])).toHaveLength(1);
 });
 it('makes midpoints of a segment or two live points',()=>{
  const a=point('A',0,0),b=point('B',4,0),m=derived('中点',['A','B'],[a,b]);
  expect(buildGeometry(m,[a,b,m]).point).toEqual([2,0,0]);
  expect(buildGeometry(m,[a,{...b,values:{...b.values,position:'(6,2)'}},m]).point).toEqual([3,1,0]);
  const s=make('线段','s',{position:'(1,2)',end:'(5,4)'});expect(buildGeometry(derived('中点',['s'],[s]),[s]).point).toEqual([3,3,0]);
 });
 it.each(['垂线','垂直平分线'] as DerivedKind[])('maintains %s when a line rotates',kind=>{
  const p=point('P',2,3),line=make('线段','l',{position:'(0,0)',end:'(4,0)'}),sources=kind==='垂线'?['P','l']:['l'];
  const o=derived(kind,sources,[p,line]);
  const rotated={...line,values:{...line.values,end:'(3,4)'}};const shape=buildGeometry(o,[p,rotated,o]),[a,b]=shape.paths[0].points;
  expect((b[0]-a[0])*3+(b[1]-a[1])*4).toBeCloseTo(0);expect(shape.infinite).toBe('line');
 });
 it.each([['重心',[4/3,1]],['垂心',[0,0]],['内心',[1,1]],['外心',[2,1.5]]] as [DerivedKind,number[]][])('calculates and updates triangle %s',(kind,value)=>{
  const points=[point('A',0,0),point('B',4,0),point('C',0,3)],o=derived(kind,['A','B','C'],points),p=buildGeometry(o,[...points,o]).point!;
  expect(p[0]).toBeCloseTo(value[0]);expect(p[1]).toBeCloseTo(value[1]);
  expect(()=>buildGeometry(o,[points[0],points[1],point('C',2,0),o])).toThrow(/共线|退化/);
 });
 it('bisects the angle at the second point without detaching its sources',()=>{
  const points=[point('A',3,0),point('B',0,0),point('C',0,5)],o=derived('角平分线',['A','B','C'],points),[a,b]=buildGeometry(o,[...points,o]).paths[0].points;
  expect(a).toEqual([0,0,0]);expect(b[0]).toBeCloseTo(b[1]);
 });
 it('constructs both external tangents and preserves tangency after a radius change',()=>{
  const p=point('P',4,0),c=make('圆形','c',{radius:'2'}),defs=derivedDefinitions('切线',['P','c'],[p,c]);expect(defs).toHaveLength(2);
  for(const def of defs){const o={...make('切线','t'),derived:def};const [a,b]=buildGeometry(o,[p,{...c,values:{...c.values,radius:'3'}},o]).paths[0].points;
   const cross=a[0]*(b[1]-a[1])-a[1]*(b[0]-a[0]);expect(Math.abs(cross)/Math.hypot(b[0]-a[0],b[1]-a[1])).toBeCloseTo(3);
  }
 });
 it('rejects missing/cyclic sources instead of using stale coordinates',()=>{
  const p=point('A',0,0),q=point('B',2,0),m=derived('中点',['A','B'],[p,q]);expect(()=>buildGeometry(m,[p,m])).toThrow(/不存在|删除/);
  const cyclic={...m,derived:{...m.derived!,sources:['中点','B']}};expect(()=>buildGeometry(cyclic,[cyclic,q])).toThrow(/循环/);
 });
 it('refines and follows both numeric intersections of a function and an equation',()=>{
  const f=make('函数 / 方程','f',{expression:'x^2'}),g=make('函数 / 方程','g',{expression:'y=1'}),defs=derivedDefinitions('交点',['f','g'],[f,g]);expect(defs).toHaveLength(2);
  expect(defs.every(d=>d.numeric&&d.seed)).toBe(true);
  const current={...g,values:{...g.values,expression:'y=4'}};
  for(const d of defs){const p=buildGeometry({...make('交点','p'),derived:d},[f,current]).point!;expect(Math.abs(p[0])).toBeCloseTo(2,6);expect(p[1]).toBeCloseTo(4,6);expect(Math.sign(p[0])).toBe(Math.sign(d.seed![0]));}
 });
 it('keeps the two selected parabola/parameter-line roots distinct throughout forward and reverse parameter sweeps',()=>{
  const f=make('函数 / 方程','f',{expression:'y=x^2'}),g={...make('函数 / 方程','g',{expression:'y=a*x+1'}),parameters:{a:'0'}};
  for(const sign of [-1,1]){
   const definition=derivedDefinitions('交点',['f','g'],[f,g],undefined,[sign,1,0])[0],p={...make('交点','p'),derived:definition};
   const values=[0,...Array.from({length:100},(_,i)=>sign*(i+1)/10),...Array.from({length:100},(_,i)=>sign*(99-i)/10)];
   for(const a of values){
    const result=buildGeometry(p,[f,{...g,parameters:{a:String(a)}},p]).point!;
    const x=(a+sign*Math.sqrt(a*a+4))/2;
    expect(result[0]).toBeCloseTo(x,6);expect(result[1]).toBeCloseTo(x*x,5);
   }
  }
 });
 it('follows a selected periodic intersection through whole-period parameter changes rather than relabeling a nearby root',()=>{
  const f={...make('函数 / 方程','f',{expression:'y=sin(x-a)'}),parameters:{a:'0'}},g=make('函数 / 方程','g',{expression:'y=0'}),p={...make('交点','p'),derived:derivedDefinitions('交点',['f','g'],[f,g],undefined,[0,0,0])[0]};
  for(const a of [0,4*Math.PI,4*Math.PI+.1,0,-2*Math.PI])expect(buildGeometry(p,[{...f,parameters:{a:String(a)}},g,p]).point![0]).toBeCloseTo(a,5);
 });
 it('does not alias a nonlinear periodic parameter path whose endpoints have identical residuals',()=>{
  for(const power of [2,3]){const f={...make('函数 / 方程','f',{expression:`y=sin(x-a^${power})`}),parameters:{a:'0'}},g=make('函数 / 方程','g',{expression:'y=0'}),p={...make('交点','p'),derived:derivedDefinitions('交点',['f','g'],[f,g],undefined,[0,0,0])[0]};
   const a=(8*Math.PI)**(1/power);expect(buildGeometry(p,[{...f,parameters:{a:String(a)}},g,p]).point![0]).toBeCloseTo(a**power,5);
  }
 });
 it('distinguishes three translated roots even when two have the same Jacobian orientation',()=>{
  const f={...make('函数 / 方程','f',{expression:'y=(x-a)*(x-a-2)*(x-a-4)'}),parameters:{a:'0'}},g=make('函数 / 方程','g',{expression:'y=0'});
  for(const root of [0,2,4]){const p={...make('交点','p'+root),derived:derivedDefinitions('交点',['f','g'],[f,g],undefined,[root,0,0])[0]};
   for(const a of [0,10,12,-5,0])expect(buildGeometry(p,[{...f,parameters:{a:String(a)}},g,p]).point![0]).toBeCloseTo(root+a,5);
  }
 });
 it('invalidates a disappearing branch instead of switching to a separate surviving intersection',()=>{
  const f={...make('函数 / 方程','f',{expression:'y=(x^2-a)*(x-3)'}),parameters:{a:'1'}},g=make('函数 / 方程','g',{expression:'y=0'});
  for(const root of [-1,1]){const p={...make('交点','p'+root),derived:derivedDefinitions('交点',['f','g'],[f,g],undefined,[root,0,0])[0]};
   expect(buildGeometry(p,[f,g,p]).point![0]).toBeCloseTo(root);expect(()=>buildGeometry(p,[{...f,parameters:{a:'-1'}},g,p])).toThrow(/分支|交点/);expect(buildGeometry(p,[f,g,p]).point![0]).toBeCloseTo(root);
  }
 });
 it('tracks intersections on the actual transformed off-origin conic rather than an origin-scaled equation',()=>{
  const c={...make('函数 / 方程','c',{expression:'(x-3)^2+y^2=4'}),transform:{x:0,y:0,z:0,scale:2,rotation:30}},g={...make('函数 / 方程','g',{expression:'y=a*(x-3)^2'}),parameters:{a:'1'}};
  const u=Math.sqrt((Math.sqrt(65)-1)/2),p={...make('交点','p'),derived:derivedDefinitions('交点',['c','g'],[c,g],undefined,[3+u,u*u,0])[0]};
  for(const a of [1,2,3,1]){const result=buildGeometry(p,[c,{...g,parameters:{a:String(a)}},p]).point!;expect((result[0]-3)**2+result[1]**2).toBeCloseTo(16,5);expect(result[1]).toBeCloseTo(a*(result[0]-3)**2,5);expect(result[0]).toBeGreaterThan(3);}
 });
 it('does not confuse a nested oscillating parameter path with motion through other periodic roots',()=>{
  for(const amplitude of [1,2]){const f={...make('函数 / 方程','f',{expression:`y=sin(x-${amplitude}*sin(a))`}),parameters:{a:'0'}},g=make('函数 / 方程','g',{expression:'y=0'}),p={...make('交点','p'),derived:derivedDefinitions('交点',['f','g'],[f,g],undefined,[0,0,0])[0]};
   for(const a of [4*Math.PI,0,-4*Math.PI])expect(buildGeometry(p,[{...f,parameters:{a:String(a)}},g,p]).point![0]).toBeCloseTo(amplitude*Math.sin(a),5);
  }
 });
 it('does not invent shrinking circles during source rotation',()=>{
  const c=make('圆形','c',{radius:'2'}),g=make('函数 / 方程','g',{expression:'y=1.9+0.01*x^2'}),p={...make('交点','p'),derived:derivedDefinitions('交点',['c','g'],[c,g],undefined,[-.613,1.904,0])[0]};
  const initial=buildGeometry(p,[c,g,p]).point!;for(const rotation of [90,180,270,360])expect(buildGeometry(p,[{...c,transform:{...c.transform,rotation}},g,p]).point).toEqual(initial);
 });
 it('preserves branch identity when an equation is rewritten with opposite residual sign',()=>{
  const f=make('函数 / 方程','f',{expression:'y=x^2'}),g=make('函数 / 方程','g',{expression:'y=1'}),p={...make('交点','p'),derived:derivedDefinitions('交点',['f','g'],[f,g],undefined,[1,1,0])[0]};
  for(const expression of ['y=x^2','x^2=y','-y=-x^2','1e-20*(x^2-y)=0']){const result=buildGeometry(p,[{...f,values:{...f.values,expression}},g,p]).point!;expect(result[0]).toBeCloseTo(1,6);expect(result[1]).toBeCloseTo(1,6);}
 });
 it('supports numeric picking far beyond the initial sampled window',()=>{
  const f=make('函数 / 方程','f',{expression:'x^2'}),g=make('函数 / 方程','g',{expression:'y=10000'}),def=derivedDefinitions('交点',['f','g'],[f,g],undefined,[99.9,10000,0])[0];
  const p=buildGeometry({...make('交点','p'),derived:def},[f,g]).point!;expect(p[0]).toBeCloseTo(100,6);expect(p[1]).toBeCloseTo(10000,6);
 });
 it('intersects polygon edges without collapsing all points onto the first branch',()=>{
  const square=make('正方形','s',{position:'(0,0)',size:'4'}),axis=make('直线','l',{position:'(-5,0)',end:'(5,0)'}),defs=derivedDefinitions('交点',['s','l'],[square,axis]);expect(defs).toHaveLength(2);
  const xs=defs.map(d=>buildGeometry({...make('交点','p'),derived:d},[square,axis]).point![0]);expect(xs.sort((a,b)=>a-b)).toEqual([-2,2]);
 });
 it('constructs an ordinary function tangent at a live point on the graph',()=>{
  const f=make('函数 / 方程','f',{expression:'x^2'}),p=point('P',2,4),def=derivedDefinitions('切线',['P','f'],[p,f])[0];expect(def.numeric).toBe(true);
  const [a,b]=buildGeometry({...make('切线','t'),derived:def},[p,f]).paths[0].points;expect((b[1]-a[1])/(b[0]-a[0])).toBeCloseTo(4,5);
 });
 it('gives commutative intersections the same source identities and branches',()=>{
  const c=make('圆形','c',{radius:'2'}),l=make('直线','l',{position:'(-4,0)',end:'(4,0)'});
  expect(derivedDefinitions('交点',['l','c'],[c,l])).toEqual(derivedDefinitions('交点',['c','l'],[c,l]));
 });
 it('does not extend a huge finite segment or ray beyond its endpoints',()=>{
  const circle=make('圆形','c',{position:'(-2,0)',radius:'1'});
  for(const type of ['线段','射线']){const source=make(type,'s',{position:'(0,0)',end:'(1000000000000,0)'});expect(()=>derivedDefinitions('交点',['s','c'],[source,circle])).toThrow(/交点/);}
 });
});
