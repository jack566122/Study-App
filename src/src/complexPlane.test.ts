import {describe,expect,it} from 'vitest';
import {compileComplex,complexText} from './complexExpression';
import {compileMappingObject,meshComplexRegion,traceComplex,shapePaths} from './complexMapping';
import {complex} from './expansionComplex';
import {compileMappingDefinition} from './complexMappingDefinition';

describe('complex expressions',()=>{
 it('keeps exact rational complex arithmetic and parameters',()=>{
  const f=compileComplex('(a+i)/(1-i)');
  expect(f.names).toEqual(['a']);
  const result=f.exact({a:'1/3'})!;
  expect(complexText(result)).toBe('-1/3+2/3*i');
  expect(f.evaluate({a:complex(1/3)}).value.re).toBeCloseTo(-1/3);
  expect(complexText(compileComplex('(1+i)^4+conj(2+i)').exact()!)).toBe('-2-i');
 });
 it('evaluates principal roots, logarithms and complex exponential/trigonometry',()=>{
  expect(complexText(compileComplex('sqrt(-4)').exact()!)).toBe('2*i');
  expect(compileComplex('ln(-1)').evaluate().value).toEqual(complex(0,Math.PI));
  expect(compileComplex('exp(i*pi)').evaluate().value.re).toBeCloseTo(-1);
  expect(compileComplex('sin(i)').evaluate().value.im).toBeCloseTo(Math.sinh(1));
  expect(compileComplex('abs(3+4i)+re(2+i)').evaluate().value.re).toBe(7);
  expect(compileComplex('root(8,3)').evaluate().value.re).toBeCloseTo(2);
  for(const text of ['ln(0)','1/(i-i)','0^-1','arg(0)','root(8,1+i)','root(8,-2)'])expect(Number.isFinite(compileComplex(text).evaluate().value.re)).toBe(false);
 });
 it.each([
  ['z²',0,2],['z³',-2,2],['1/z',.5,-.5],['e^z',Math.E*Math.cos(1),Math.E*Math.sin(1)],
  ['sin(z)',Math.sin(1)*Math.cosh(1),Math.cos(1)*Math.sinh(1)],['(z-1)/(z+1)',.2,.4],['az²+b',1,4],
 ] as const)('maps %s using a complex variable',(source,re,im)=>{
  const result=compileComplex(source).evaluate({z:complex(1,1),a:complex(2),b:complex(1)}).value;
  expect(result.re).toBeCloseTo(re,12);
  expect(result.im).toBeCloseTo(im,12);
 });
});
describe('complex mapping curves',()=>{
 const camera={x:0,y:0,s:85},size={w:480,h:320};
 const vertical=(t:number)=>complex(-1,2*t-1);
 it('keeps the visible interior covered while zooming a mapped disk',()=>{
  const disk=compileMappingObject('|z|≤2').evaluate();
  const inside=(point:{re:number;im:number},triangle:{re:number;im:number}[])=>{
   const cross=triangle.map((a,i)=>{const b=triangle[(i+1)%3];return (b.re-a.re)*(point.im-a.im)-(b.im-a.im)*(point.re-a.re);});
   return cross.every(value=>value>=-1e-10)||cross.every(value=>value<=1e-10);
  };
  for(const expression of ['z^2','1/z']){
   const f=compileComplex(expression);
   for(const s of [20,85,300,1000]){
    const view={x:expression==='1/z'?1:0,y:0,s};
    let reads=0;
    const triangles=meshComplexRegion(disk,z=>{reads++;return f.evaluate({z},true);},view,size);
    expect(reads).toBeLessThanOrEqual(14000);
    const radius=expression==='1/z'?Math.min(.15,.4*size.h/(2*s)):Math.min(2,.6*size.h/(2*s));
    const probes=Array.from({length:24},(_,i)=>complex(view.x+radius*Math.cos((i+.31)*Math.PI/12),radius*Math.sin((i+.31)*Math.PI/12)));
    const missing=probes.filter(point=>!triangles.some(triangle=>inside(point,triangle)));
    expect(missing,`${expression} at scale ${s}, ${triangles.length} triangles`).toEqual([]);
   }
  }
 });
 it('retains a bounded image when the original constrained region is outside the shared viewport',()=>{
  const program=compileMappingDefinition({
   equations:[{id:'a',expression:'|z-10|≤1'}],constraints:[{id:'b',expression:'re(z)≥9'}],
  });
  const view={x:0,y:0,s:85},geometry=program.geometry({},view,size);
  expect(geometry.area).toEqual([]);
  expect(geometry.region).toBe(true);
  const f=compileComplex('z-10');
  const image=meshComplexRegion(geometry.seed,z=>f.evaluate({z},true),view,size,geometry.contains);
  expect(image.length).toBeGreaterThan(100);
 });
 it.each(['exp(z)','sin(z)','1/(z-.13)'])('covers an interior image neighborhood of %s at different zoom levels',expression=>{
  const rectangle={kind:'rectangle' as const,center:complex(0),width:6,height:6,angle:0};
  const f=compileComplex(expression),center=complex(.3,.4),image=f.evaluate({z:center}).value;
  for(const s of [30,150,700]){
   const mesh=meshComplexRegion(rectangle,z=>f.evaluate({z},true),{x:image.re,y:image.im,s},size);
   for(let i=0;i<12;i++){
    const angle=(i+.23)*Math.PI/6,offset=.003;
    const point=f.evaluate({z:complex(center.re+offset*Math.cos(angle),center.im+offset*Math.sin(angle))}).value;
    expect(mesh.some(triangle=>{
     const signs=triangle.map((a,j)=>{const b=triangle[(j+1)%3];return (b.re-a.re)*(point.im-a.im)-(b.im-a.im)*(point.re-a.re);});
     return signs.every(value=>value>=-1e-10)||signs.every(value=>value<=1e-10);
    }),`${expression} at scale ${s}, sample ${i}`).toBe(true);
   }
  }
 });
 it('keeps adjacent refinement cells joined across an injective nonlinear image',()=>{
  const f=compileComplex('exp(z)'),rectangle={kind:'rectangle' as const,center:complex(0),width:4,height:4,angle:0};
  const camera={x:1,y:0,s:85};
  const mesh=meshComplexRegion(rectangle,z=>f.evaluate({z},true),camera,size);
  let missing=0;
  for(let x=0;x<24;x++)for(let y=0;y<24;y++){
   const point=f.evaluate({z:complex(-1.8+x*3.6/23,-1.8+y*3.6/23)}).value;
   if(Math.abs(point.re-camera.x)*camera.s>size.w*.45||Math.abs(point.im)*camera.s>size.h*.45)continue;
   if(!mesh.some(triangle=>{
    const signs=triangle.map((a,i)=>{const b=triangle[(i+1)%3];return (b.re-a.re)*(point.im-a.im)-(b.im-a.im)*(point.re-a.re);});
    return signs.every(value=>value>=-1e-10)||signs.every(value=>value<=1e-10);
   }))missing++;
  }
  expect(missing).toBe(0);
 });
 it('keeps equations and constraints separate and intersects their regions',()=>{
  const program=compileMappingDefinition({
   equations:[{id:'a',expression:'|z|≤2'},{id:'b',expression:'|z|≥1'}],
   constraints:[{id:'c',expression:'re(z)≥0'},{id:'d',expression:'0≤im(z)≤h'}],
  });
  expect(program.names).toEqual(['h']);
  const geometry=program.geometry({h:complex(1)},camera,size);
  expect(geometry.contains(complex(1.2,.3))).toBe(true);
  expect(geometry.contains(complex(.2,.3))).toBe(false);
  expect(geometry.contains(complex(-1.2,.3))).toBe(false);
  expect(geometry.contains(complex(1.2,1.2))).toBe(false);
  expect(geometry.area.length).toBeGreaterThan(0);
  for(const triangle of geometry.area)for(const point of triangle)expect(geometry.contains(point)).toBe(true);
  const narrow=compileMappingDefinition({equations:[{id:'a',expression:'|z|<2'}],constraints:[{id:'b',expression:'|z|>1.9'}]}).geometry({},camera,size);
  expect(narrow.area.length).toBeGreaterThan(0);
  const exterior=compileMappingDefinition({equations:[{id:'a',expression:'|z|>1'}],constraints:[{id:'b',expression:'re(z)≥0'}]}).geometry({},camera,size);
  expect(exterior.area.length).toBeGreaterThan(0);
  expect(exterior.area.flat().every(point=>point.re>=0&&Math.hypot(point.re,point.im)>1)).toBe(true);
 });
 it('clips an implicit equation by compound conditions and reports invalid rows',()=>{
  const definition={equations:[{id:'a',expression:'x^2+y^2=1'}],constraints:[{id:'b',expression:'0≤x≤1'},{id:'c',expression:'y≥0'}]};
  const geometry=compileMappingDefinition(definition).geometry({},camera,size);
  expect(geometry.paths.length).toBeGreaterThan(0);
  expect(geometry.paths.flat().every(point=>point.re>=-1e-8&&point.im>=-1e-8)).toBe(true);
  const invalid=compileMappingDefinition({...definition,constraints:[{id:'bad',expression:'re(z)>'}]});
  expect(invalid.errors.bad).toBeTruthy();
  expect(()=>invalid.geometry({},camera,size)).toThrow();
 });
 it('maps the common points of two circles and leaves contradictory constraints empty',()=>{
  const geometry=compileMappingDefinition({
   equations:[{id:'a',expression:'|z|=1'},{id:'b',expression:'|z-1|=1'}],constraints:[],
  }).geometry({},camera,size);
  expect(geometry.points).toHaveLength(2);
  for(const point of geometry.points){expect(point.re).toBeCloseTo(.5);expect(Math.abs(point.im)).toBeCloseTo(Math.sqrt(3)/2);}
  const empty=compileMappingDefinition({
   equations:[{id:'a',expression:'|z|≤1'}],
   constraints:[{id:'b',expression:'re(z)>2'},{id:'c',expression:'re(z)<-2'}],
  }).geometry({},camera,size);
  expect(empty.paths).toEqual([]);
  expect(empty.area).toEqual([]);
 });
 it('does not connect opposite sides of a principal branch cut, even after rescaling the output',()=>{
  const f=compileComplex('ln(z)/100');
  const paths=traceComplex([vertical],z=>f.evaluate({z},true),camera,size);
  expect(paths.length).toBe(2);
  expect(paths.every(path=>path.every(p=>p.im>=0)||path.every(p=>p.im<0))).toBe(true);
 });
 it('does not join branches across an off-grid pole',()=>{
  const f=compileComplex('1/(z-.131)');
  const paths=traceComplex([t=>complex(-1+2*t)],z=>f.evaluate({z},true),camera,size);
  expect(paths.length).toBeGreaterThanOrEqual(2);
  expect(paths.every(path=>path.every(p=>p.re<0)||path.every(p=>p.re>0))).toBe(true);
 });
 it('does not connect across a logarithmic singularity when the phase change alone is inconclusive',()=>{
  const f=compileComplex('ln(i*(z-.131))/10000');
  const paths=traceComplex([t=>complex(-1+2*t)],z=>f.evaluate({z},true),camera,size);
  expect(paths).toHaveLength(2);
  expect(paths.every(path=>path.every(p=>p.im<0)||path.every(p=>p.im>0))).toBe(true);
 });
 it('detects oscillation when endpoints and midpoints alias to a constant',()=>{
  const f=compileComplex('exp(96*pi*i*z)');
  const values=traceComplex([t=>complex(t)],z=>f.evaluate({z},true),camera,size).flat();
  expect(values.some(value=>value.im>.95)).toBe(true);
  expect(values.some(value=>value.im<-.95)).toBe(true);
 });
 it('maps a continuous segment without introducing breaks, and samples the interior of both region types',()=>{
  const f=compileComplex('z^2');
  const paths=traceComplex([vertical],z=>f.evaluate({z},true),camera,size);
  expect(paths).toHaveLength(1);
  expect(paths[0].at(0)).toEqual(complex(0,2));
  for(const kind of ['disk','rectangle'] as const){
   const paths=shapePaths({kind,center:complex(1),width:2,height:1,angle:0},camera,size);
   expect(paths.length).toBeGreaterThan(4);
  }
 });
 it('accepts point expressions, shifted circles and disks',()=>{
  const point=compileMappingObject('z=x+yi');
  expect(point.names).toEqual(['x','y']);
  expect(point.evaluate({x:complex(2),y:complex(3)})).toMatchObject({kind:'point',center:complex(2,3)});
  expect(compileMappingObject('|z−(1+i)|=2').evaluate()).toMatchObject({kind:'circle',center:complex(1,1),width:4});
  expect(compileMappingObject('abs(z+i)<=1').evaluate()).toMatchObject({kind:'disk',center:complex(0,-1),width:2});
  expect(()=>compileMappingObject('|z|≤0').evaluate()).toThrow(/半径/);
  expect(()=>compileMappingObject('|2z|=1')).toThrow(/复数或圆/);
  expect(()=>compileMappingObject('|z|=a=z')).toThrow(/复数或圆/);
 });
 it('distinguishes an adjustable exterior and a closed exterior from an interior',()=>{
  const exterior=compileMappingObject('|z-(a+i)|>r',true);
  expect(exterior.names).toEqual(['a','r']);
  expect(exterior.relation).toBe('>');
  expect(exterior.evaluate({a:complex(2),r:complex(3)})).toMatchObject({center:complex(2,1),width:6});
  expect(compileMappingObject('abs(z)>=2',true).relation).toBe('≥');
  expect(compileMappingObject('|z|<=2',true).relation).toBe('≤');
  expect(()=>compileMappingObject('|z|>1')).toThrow();
 });
 it('fills a mapped disk, keeping double coverage from canceling',()=>{
  const disk=compileMappingObject('|z|<=1').evaluate(),f=compileComplex('z^2');
  const mesh=meshComplexRegion(disk,z=>f.evaluate({z},true),camera,size);
  expect(mesh.length).toBeGreaterThan(200);
  expect(mesh.flat().every(p=>Math.hypot(p.re,p.im)<=1+1e-12)).toBe(true);
  expect(mesh.some(triangle=>triangle.some(p=>p.re===0&&p.im===0))).toBe(true);
  expect(mesh.every(([a,b,c])=>(b.re-a.re)*(c.im-a.im)>(b.im-a.im)*(c.re-a.re))).toBe(true);
 });
 it('skips triangles that bridge the logarithm branch cut',()=>{
  const disk=compileMappingObject('|z+2|<=1').evaluate(),f=compileComplex('ln(z)');
  const mesh=meshComplexRegion(disk,z=>f.evaluate({z},true),{x:0,y:0,s:40},size);
  expect(mesh.some(triangle=>triangle[0].im>2)).toBe(true);
  expect(mesh.some(triangle=>triangle[0].im< -2)).toBe(true);
  expect(mesh.every(triangle=>triangle.every(p=>p.im>=0)||triangle.every(p=>p.im<0))).toBe(true);
 });
});
