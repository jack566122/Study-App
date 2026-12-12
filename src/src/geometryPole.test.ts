import {describe,it,expect} from 'vitest';
import {geometryAffine} from './geometryAffine';
import {buildGeometry} from './geometryRuntime';
import {derivedDefinitions} from './geometryDerived';
import type {GeometryObject} from './geometryUi';
import {compileInformationExpression,evaluateInformationExpression} from './geometryInformationExpression';
const make=(id:string,expression:string,parameters:Record<string,string>={}):GeometryObject=>({id,name:id,type:'函数 / 方程',dimension:'2d',values:{expression},parameters,visible:true,color:'#abc',transform:{x:0,y:0,z:0,scale:1}});
describe('reciprocal-parameter line and intersection recovery',()=>{
 it('keeps a unique line-line intersection and its dependent triangle information through a slope pole',()=>{
  const l=make('l','y=-x/a+1',{a:'1'}),m=make('m','y=a*x+1',{a:'1'});
  const q={...make('Q',''),type:'交点',derived:derivedDefinitions('交点',['l','m'],[l,m],undefined,[0,1,0])[0]};
  const a={...make('A',''),type:'点',values:{position:'(2,0)'}},b={...make('B',''),type:'点',values:{position:'(0,0)'}};
  const t={...make('triangle',''),serial:7,type:'三角形',connections:[a,b,q].map(p=>({id:p.id,name:p.name,live:!!p.derived,position:[0,0,0] as [number,number,number]}))};
  const initial=[l,m,q,a,b,t],expression=compileInformationExpression('C(7)',initial),perimeter=compileInformationExpression('S(7)',initial);
  for(const value of [1,.1,.001,0,-.001,-.1,-1.95,0,2]){
   const scene=initial.map(o=>o===l||o===m?{...o,parameters:{a:String(value)}}:o);
   const point=buildGeometry(q,scene).point!;expect(point[0]).toBeCloseTo(0,12);expect(point[1]).toBeCloseTo(1,12);
   const shapes=new Map([q,a,b,t].map(o=>[o.id,buildGeometry(o,scene)]));
   expect(evaluateInformationExpression(expression,shapes,scene).value).toBeCloseTo(1,12);
   expect(evaluateInformationExpression(perimeter,shapes,scene).value).toBeCloseTo(3+Math.sqrt(5),12);
   // Previously saved scenes used a signed quadratic branch for this single
   // intersection. They must recover without recreating the point or triangle.
   for(const quadraticBranch of [-1,1]){
    const saved={...q,derived:{...q.derived,quadraticBranch}},restored=scene.map(o=>o===q?saved:o);
    expect(buildGeometry(saved,restored).point![1]).toBeCloseTo(1,12);
    shapes.set(t.id,buildGeometry(t,restored));
    expect(evaluateInformationExpression(expression,shapes,restored).value).toBeCloseTo(1,12);
   }
  }
 });
 it('does not replace genuinely parallel lines with a stale intersection',()=>{
  const l=make('l','y=x/a',{a:'2'}),m=make('m','y=a*x+1',{a:'2'}),q={...make('Q',''),type:'交点',derived:derivedDefinitions('交点',['l','m'],[l,m])[0]};
  const scene=(a:number)=>[... [l,m].map(o=>({...o,parameters:{a:String(a)}})),q];
  expect(buildGeometry(q,scene(2)).point![0]).toBeCloseTo(-2/3,12);
  expect(()=>buildGeometry(q,scene(1))).toThrow(/交点|不存在/);
  expect(buildGeometry(q,scene(0)).point![1]).toBeCloseTo(1,12);
  expect(buildGeometry(q,scene(2)).point![0]).toBeCloseTo(-2/3,12);
 });
 it('updates the area formed by a parabola and perpendicular parameter lines at and across the pole',()=>{
  const l=make('l','y=-x/a+1',{a:'1'}),m=make('m','y=a*x+1',{a:'1'}),p=make('p','y=x^2'),sources=[l,m,p];
  const q=(name:string,ids:string[],seed:[number,number,number])=>({...make(name,''),type:'交点',derived:derivedDefinitions('交点',ids,sources,undefined,seed)[0]});
  const A=q('A',['l','p'],[.618,.382,0]),B=q('B',['m','p'],[1.618,2.618,0]),C=q('C',['l','m'],[0,1,0]);
  const triangle={...make('triangle',''),serial:7,type:'三角形',connections:[A,B,C].map(o=>({id:o.id,name:o.name,live:true,position:[0,0,0] as [number,number,number]}))};
  const initial=[...sources,A,B,C,triangle],area=compileInformationExpression('C(7)',initial),pointArea=compileInformationExpression('C(ABC)',initial);
  for(const value of [1,.1,0,-.1,-1.95,0,1]){
   const scene=initial.map(o=>o===l||o===m?{...o,parameters:{a:String(value)}}:o),shapes=new Map(scene.map(o=>[o.id,buildGeometry(o,scene)]));
   const result=evaluateInformationExpression(area,shapes,scene).value;
   expect(Number.isFinite(result)).toBe(true);expect(result).toBeCloseTo(evaluateInformationExpression(pointArea,shapes,scene).value,10);
   if(value===0)expect(result).toBeCloseTo(.5,7);
   if(value===1)expect(result).toBeCloseTo(1,7);
  }
 });
 it('uses homogeneous coefficients and explicitly labels the limiting vertical line',()=>{
  for(const expression of ['y=(1/a)*x','y=x/a','y=2*x/a+3']){
   const s=buildGeometry(make('l',expression,{a:'0'}));expect(s.infinite).toBe('line');expect(s.note).toContain('极限');const [p,q]=s.paths[0].points;expect(p[0]).toBeCloseTo(0);expect(q[0]).toBeCloseTo(0);
  }
  expect(geometryAffine('y=x/0',{})).toBeNull();expect(geometryAffine('y=x/(0*a)',{a:0})).toBeNull();expect(geometryAffine('y=x/(a-a)',{a:0})).toBeNull();expect(geometryAffine('y=x/x',{})).toBeNull();expect(geometryAffine('y=x^2',{a:0})).toBeNull();
 });
 it('preserves the finite root, distinguishes the escaping root and restores it after crossing zero repeatedly',()=>{
  const p=make('p','y=x^2'),line=make('l','y=(1/a)*x',{a:'1'}),defs=[0,1].map(x=>derivedDefinitions('交点',['p','l'],[p,line],undefined,[x,x,0])[0]);
  const roots=defs.map((derived,i)=>({...make('r'+i,''),type:'交点',derived}));
  for(const a of [1,.1,.001,0,-.001,-.1,-1,0,2]){
   const l={...line,parameters:{a:String(a)}},origin=buildGeometry(roots[0],[p,l,...roots]).point!;expect(origin[0]).toBeCloseTo(0);expect(origin[1]).toBeCloseTo(0);
   if(a===0)expect(()=>buildGeometry(roots[1],[p,l,...roots])).toThrow(/无穷远/);
   else{const result=buildGeometry(roots[1],[p,l,...roots]).point!;expect(result[0]).toBeCloseTo(1/a,5);expect(result[1]).toBeCloseTo(1/a**2,3);}
  }
 });
 it('recovers existing numeric intersection definitions using their saved creation equations',()=>{
  const p=make('p','y=x^2'),l=make('l','y=x/a',{a:'-1'});
  const derived={kind:'交点' as const,sources:['p','l'],branch:0,seed:[1,1,0] as [number,number,number],numeric:true,intersectionAnchor:[{kind:'equation' as const,expression:'y=x^2',parameters:{},transform:[0,0,1,0] as [number,number,number,number]},{kind:'equation' as const,expression:'y=x/a',parameters:{a:1},transform:[0,0,1,0] as [number,number,number,number]}] as import('./geometryDerivedTypes').DerivedGeometry['intersectionAnchor']};
  const result=buildGeometry({...make('r',''),type:'交点',derived},[p,l]).point!;expect(result[0]).toBeCloseTo(-1);expect(result[1]).toBeCloseTo(1);
 });
});
