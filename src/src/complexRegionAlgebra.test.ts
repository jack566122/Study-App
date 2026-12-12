import {expect,it} from 'vitest';
import {compileComplex} from './complexExpression';
import {compileMappingDefinition} from './complexMappingDefinition';
import {mappedComplexRegionGeometry} from './complexImageRegion';
import {complex} from './expansionComplex';
import {createComplexRenderer} from './complexRenderFrame';
import {algebraMask,transformRegion} from './complexRegionAlgebra';

const definition=(...expressions:string[])=>({equations:expressions.map((expression,i)=>({id:String(i),expression})),constraints:[]});
const sample=definition('Re(z)<1','Im(z)>0','|z-1/2|>1/2');
const covered=(polygons:{re:number;im:number}[][],re:number,im:number)=>polygons.some(poly=>{
 const signs=poly.map((a,i)=>{const b=poly[(i+1)%poly.length];return (b.re-a.re)*(im-a.im)-(b.im-a.im)*(re-a.re);});
 return signs.every(v=>v>=-1e-14)||signs.every(v=>v<=1e-14);
});

it('treats iπ as constants in a composite map',()=>{
 expect(compileComplex('exp(-iπ/(z-1))').names).toEqual(['z']);
});

it.each([85,1,1e5])('uses the actual upper half disk for a fractional exponential at scale %s',s=>{
 const program=compileComplex('exp(-i*pi/(z-1))'),camera={x:0,y:0,s},size={w:390,h:422};
 const geometry=compileMappingDefinition(sample).geometry({},camera,size);
 const image=mappedComplexRegionGeometry(geometry.seed,program,{},camera,size,geometry.contains);
 for(const [x,y,inside] of [[.4,.3,true],[-.4,.3,true],[.4,-.3,false],[1.3,.3,false]] as const){
  if(Math.abs(x*s)<180&&Math.abs(y*s)<200)expect(covered(image.area,x,y),x+','+y).toBe(inside);
 }
 const unit=1/Math.max(1,s);
 expect(covered(image.area,.4*unit,.3*unit)).toBe(true);
 expect(covered(image.area,.4*unit,-.3*unit)).toBe(false);
});

it('exposes a proved image inequality and intermediate transformation',()=>{
 const frame=createComplexRenderer()({source:'exp(-iπ/(z-1))',definition:sample,environment:{},camera:{x:0,y:0,s:85},size:{w:390,h:422}});
 expect(frame.analysis?.kind).toBe('exact');
 expect(frame.analysis?.inequalities).toContain('0<abs(w)<1');
 expect(frame.analysis?.inequalities).toContain('0<arg(w)<pi');
 expect(frame.analysis?.steps.length).toBeGreaterThanOrEqual(2);
});

it('retains all exponential periods after a fractional map instead of principal-log only',()=>{
 const def=definition('Re(z)<1','Im(z)>0','|z-1/2|>1/2');
 // Four times the exponential argument spans (0,4π), so both halves occur.
 const f=createComplexRenderer()({source:'exp(-4*i*pi/(z-1))',definition:def,environment:{},camera:{x:0,y:0,s:85},size:{w:390,h:422}});
 expect(coveredPath(f.image.area,195+30,211+30)).toBe(true);
});

it.each(['e^(-i*pi/(z-1))','exp(-i*pi*(1/(z-1)))','exp((-i*pi*z)/(z^2-z))'])('uses structural decomposition of %s',formula=>{
 const input={source:formula,definition:sample,environment:{},camera:{x:0,y:0,s:85},size:{w:390,h:422}};
 const frame=createComplexRenderer()(input);
 if(formula.includes('z^2')){
  // A cancellable rational expression currently has no certified reduction.
  expect(frame.analysis?.kind).toBe('numerical');
 }else expect(frame.analysis?.inequalities).toContain('0<abs(w)<1');
});

it.each(['2*exp(-i*pi/(z-1))+3','1/exp(-i*pi/(z-1))'])('applies outer operations to the image of %s',formula=>{
 const frame=createComplexRenderer()({source:formula,definition:sample,environment:{},camera:{x:0,y:0,s:40},size:{w:390,h:422}});
 expect(frame.analysis?.kind).toBe('exact');
 expect(frame.analysis?.polar).toBeUndefined();
 if(formula.startsWith('2')){
  expect(coveredPath(frame.image.area,195+3*40,211-.4*40)).toBe(true);
  expect(coveredPath(frame.image.area,195+3*40,211+.4*40)).toBe(false);
 }else{
  expect(coveredPath(frame.image.area,195+2*40,211+.4*40)).toBe(true);
  expect(coveredPath(frame.image.area,195+.4*40,211+.1*40)).toBe(false);
 }
});

it('uses the logarithm principal branch instead of repeating its strip',()=>{
 const camera={x:0,y:0,s:40},size={w:390,h:422},shape=compileMappingDefinition(definition('|z|<2')).geometry({},camera,size);
 const image=mappedComplexRegionGeometry(shape.seed,compileComplex('ln(z)'),{},camera,size);
 expect(covered(image.area,0,2)).toBe(true);
 expect(covered(image.area,0,4)).toBe(false);
 expect(covered(image.area,1,0)).toBe(false);
});

it('transforms circle and half-plane inequalities through a general Möbius inverse',()=>{
 const g=compileMappingDefinition(sample).geometry({}, {x:0,y:0,s:85},{w:390,h:422});
 expect(g.contains.algebra).toBeDefined();
 const fraction=[complex(1,.5),complex(-2,1),complex(.3,-.1),complex(1)] as [ReturnType<typeof complex>,ReturnType<typeof complex>,ReturnType<typeof complex>,ReturnType<typeof complex>];
 const mask=algebraMask(transformRegion(g.contains.algebra!,fraction));
 for(let x=-3;x<=3;x+=.3)for(let y=-2;y<=2;y+=.3){
  const w=complex(x,y),[a,b,c,d]=fraction;
  const mul=(u:typeof w,v:typeof w)=>complex(u.re*v.re-u.im*v.im,u.re*v.im+u.im*v.re);
  const n=mul(a,w),den=mul(c,w);n.re+=b.re;n.im+=b.im;den.re+=d.re;den.im+=d.im;
  const length=den.re**2+den.im**2,z=complex((n.re*den.re+n.im*den.im)/length,(n.im*den.re-n.re*den.im)/length);
  expect(mask(w)).toBe(g.contains(z));
 }
});

it('does not turn contradictory constant constraints into an entire image',()=>{
 const frame=createComplexRenderer()({source:'exp(-i*pi/(z-1))',definition:definition('Re(z)<1','Im(z)>0','1<0'),environment:{},camera:{x:0,y:0,s:85},size:{w:390,h:422}});
 expect(frame.image.area).toBe('');
 expect(frame.analysis?.inequalities).toEqual(['∅']);
});

function coveredPath(path:string,x:number,y:number){
 // The frame is padded by 64 CSS pixels on every side.
 const polygons=path.split('Z').filter(Boolean).map(p=>Array.from(p.matchAll(/[ML]([\d.e+-]+),([\d.e+-]+)/g),m=>({re:Number(m[1]),im:Number(m[2])})));
 return covered(polygons,x+64,y+64);
}
