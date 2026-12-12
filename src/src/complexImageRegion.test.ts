import {describe,expect,it} from 'vitest';
import {compileComplex} from './complexExpression';
import {compileMappingDefinition} from './complexMappingDefinition';
import {complex} from './expansionComplex';
import {mappedComplexRegion} from './complexImageRegion';

const size={w:390,h:422};
const covers=(mesh:{re:number;im:number}[][],point:{re:number;im:number})=>mesh.some(polygon=>{
 const signs=polygon.map((a,i)=>{const b=polygon[(i+1)%polygon.length];return (b.re-a.re)*(point.im-a.im)-(b.im-a.im)*(point.re-a.re);});
 return signs.every(value=>value>=-1e-14)||signs.every(value=>value<=1e-14);
});
describe('unbounded complex image coverage',()=>{
 it.each(['1/z','z^2'])('keeps the unbounded image of %s when zooming far out',expression=>{
  const definition=compileMappingDefinition({equations:[{id:'a',expression:expression==='1/z'?'|z|≤1':'|z|≥1'}],constraints:[]});
  const program=compileComplex(expression);
  for(const s of [85,1,.001,.000001]){
   const camera={x:0,y:0,s},geometry=definition.geometry({},camera,size);
   const mappedBoundary=geometry.paths.map(path=>path.map(z=>program.evaluate({z}).value));
   const mesh=mappedComplexRegion(geometry.seed,program,{},camera,size,geometry.contains,mappedBoundary);
   const radius=Math.max(1.5,70/s);
   for(let i=0;i<16;i++){
    const a=(i+.37)*Math.PI/8;
    expect(covers(mesh,complex(radius*Math.cos(a),radius*Math.sin(a))),`${expression} at scale ${s}`).toBe(true);
   }
   if(s>=1)expect(covers(mesh,complex(0))).toBe(false);
  }
 });
 it('keeps the exterior image of |z|<4 under 1/(z-3) even when pole offsets fall below machine precision',()=>{
  const shape={kind:'disk' as const,center:complex(0),width:8,height:8,angle:0};
  const program=compileComplex('1/(z-3)');
  for(const s of [85,1,.001,1e-6,1e-12,1e-16]){
   const camera={x:0,y:0,s},mesh=mappedComplexRegion(shape,program,{},camera,size);
   const radius=Math.max(2,70/s);
   for(let i=0;i<16;i++){
    const angle=(i+.31)*Math.PI/8;
    expect(covers(mesh,complex(radius*Math.cos(angle),radius*Math.sin(angle))),`shifted pole at ${s}`).toBe(true);
   }
   if(s>=1)expect(covers(mesh,complex(3/7))).toBe(false);
  }
  const camera={x:0,y:0,s:85},mesh=mappedComplexRegion(shape,program,{},camera,size);
  for(let x=0;x<24;x++)for(let y=0;y<24;y++){
   const point=complex(-2+x*4/23,-2+y*4/23),distance=Math.hypot(point.re-3/7,point.im)-4/7;
   if(Math.abs(distance)*camera.s<2)continue;
   expect(covers(mesh,point)).toBe(distance>0);
  }
 });
 it('does not invent image area for a constant quotient and handles a linear-fractional map',()=>{
  const shape={kind:'disk' as const,center:complex(0),width:4,height:4,angle:0},camera={x:0,y:0,s:85};
  expect(mappedComplexRegion(shape,compileComplex('z/z'),{},camera,size)).toEqual([]);
  const definition=compileMappingDefinition({equations:[{id:'a',expression:'re(z)≥0'}],constraints:[]});
  const geometry=definition.geometry({},camera,size);
  const mesh=mappedComplexRegion(geometry.seed,compileComplex('(z-1)/(z+1)'),{},camera,size,geometry.contains);
  expect(covers(mesh,complex(0))).toBe(true);
  expect(covers(mesh,complex(.7,.2))).toBe(true);
  expect(covers(mesh,complex(1.2,.2))).toBe(false);
 });
 it('continues refining a pole for expressions using the forward mesh fallback',()=>{
  const shape={kind:'disk' as const,center:complex(0),width:8,height:8,angle:0},camera={x:0,y:0,s:1e-6};
  const program=compileComplex('1/(z-3)+z');
  const mesh=mappedComplexRegion(shape,program,{},camera,size);
  const point=program.evaluate({z:complex(3+1e-8,1e-8)}).value;
  expect(covers(mesh,point)).toBe(true);
 });
 it('reflects a half-plane even when its preimages are outside the shared viewport',()=>{
  const camera={x:-1000,y:0,s:.2},definition=compileMappingDefinition({equations:[{id:'a',expression:'re(z)≥0'}],constraints:[]});
  const geometry=definition.geometry({},camera,size);
  expect(covers(mappedComplexRegion(geometry.seed,compileComplex('-z'),{},camera,size,geometry.contains),complex(-1000))).toBe(true);
 });
 it('keeps all root branches and validates the principal root convention',()=>{
  const camera={x:0,y:0,s:.1},definition=compileMappingDefinition({equations:[{id:'a',expression:'re(z)≥0'}],constraints:[]});
  const geometry=definition.geometry({},camera,size);
  const square=mappedComplexRegion(geometry.seed,compileComplex('z^2'),{},camera,size,geometry.contains);
  expect(covers(square,complex(-100,100))).toBe(true);
  const root=mappedComplexRegion(geometry.seed,compileComplex('sqrt(z)'),{},camera,size,geometry.contains);
  expect(covers(root,complex(100,20))).toBe(true);
  expect(covers(root,complex(-100,20))).toBe(false);
  expect(covers(root,complex(20,100))).toBe(false);
 });
});
