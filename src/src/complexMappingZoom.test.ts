import {expect,it} from 'vitest';
import {compileComplex} from './complexExpression';
import {complex} from './expansionComplex';
import {mappedComplexRegion,mappedComplexRegionGeometry} from './complexImageRegion';
import {defaultShape,shapePaths,traceComplex} from './complexMapping';
import {compileMappingDefinition} from './complexMappingDefinition';
import {intersectIntervals,type Intervals} from './complexLattice';
const size={w:390,h:422};
const covered=(mesh:{re:number;im:number}[][],p:{re:number;im:number})=>mesh.some(poly=>{
 const signs=poly.map((a,i)=>{const b=poly[(i+1)%poly.length];return (b.re-a.re)*(p.im-a.im)-(b.im-a.im)*(p.re-a.re);});
 return signs.every(v=>v>=-1e-12)||signs.every(v=>v<=1e-12);
});
it.each([1e3,1e5,1e7])('retains both visible halves of a reciprocal circle at scale %s',s=>{
 const f=compileComplex('1/z'),camera={x:1,y:0,s},shape={...defaultShape('circle'),width:2};let reads=0;
 const lines=traceComplex(shapePaths(shape,camera,size),z=>{reads++;return f.evaluate({z},true);},camera,size);
 for(const y of [-150/s,150/s]){
  const p=complex(Math.sqrt(1-y*y),y);let distance=Infinity;
  for(const line of lines)for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],dx=b.re-a.re,dy=b.im-a.im,t=Math.max(0,Math.min(1,((p.re-a.re)*dx+(p.im-a.im)*dy)/(dx*dx+dy*dy)));distance=Math.min(distance,Math.hypot(p.re-a.re-t*dx,p.im-a.im-t*dy)*s);}
  expect(distance).toBeLessThan(.6);
 }
 expect(reads).toBeLessThan(1500);
});
it.each([20,200,2000])('covers the large exponential disk image without forward-mesh holes, R=%s',r=>{
 const f=compileComplex('e^z'),shape={...defaultShape('disk'),width:r*2,height:r*2},camera={x:0,y:0,s:.001};let reads=0;
 const program={...f,evaluate:(...args:Parameters<typeof f.evaluate>)=>{reads++;return f.evaluate(...args);}};
 const mesh=mappedComplexRegion(shape,program,{},camera,size);
 for(let k=0;k<24;k++){const a=(k+.31)*Math.PI/12;expect(covered(mesh,complex(70000*Math.cos(a),70000*Math.sin(a))),`angle ${a}`).toBe(true);}
 expect(reads).toBeLessThan(1000);
});
it('respects the angular bounds of a very wide exponential strip',()=>{
 const f=compileComplex('exp(z)'),shape={...defaultShape('rectangle'),width:2000,height:1},camera={x:0,y:0,s:.001};
 const mesh=mappedComplexRegion(shape,f,{},camera,size);
 for(const angle of [-.8,-.3,.3,.8]){const p=complex(70000*Math.cos(angle),70000*Math.sin(angle));expect(covered(mesh,p)).toBe(Math.abs(angle)<.5);}
});
it('tests all exponential preimages without enumerating millions of periods',()=>{
 const camera={x:0,y:0,s:.001},definition=compileMappingDefinition({equations:[{id:'a',expression:'|z|<2000000'}],constraints:[{id:'b',expression:'1000000<im(z)<1000001'},{id:'c',expression:'re(z)>0'}]});
 const geometry=definition.geometry({},camera,size),f=compileComplex('exp(z)'),mesh=mappedComplexRegion(geometry.seed,f,{},camera,size,geometry.contains);
 const angle=(1000000.5)%(2*Math.PI);expect(geometry.contains.latticeContains!(complex(Math.log(70000),angle),complex(0,2*Math.PI))).toBe(true);
 expect(covered(mesh,complex(70000*Math.cos(angle),70000*Math.sin(angle)))).toBe(true);
 expect(covered(mesh,complex(-70000*Math.cos(angle),-70000*Math.sin(angle)))).toBe(false);
});
it.each(['exp(2*z+i)','3*exp(i*z)+2','2^z'])('preserves affine input/output transformations of %s',expression=>{
 const z=expression.includes('i*z')?complex(20,.2):complex(.2,20),shape={...defaultShape('disk'),center:z,width:1,height:1},f=compileComplex(expression),w=f.evaluate({z}).value,camera={x:w.re,y:w.im,s:85};
 expect(covered(mappedComplexRegion(shape,f,{},camera,size),w)).toBe(true);
});
it.each([85,1e-3,1e-6,1e-8])('keeps the correct half-plane when a reciprocal circle passes through its pole at scale %s',s=>{
 const shape={...defaultShape('disk'),center:complex(1),width:2,height:2},camera={x:0,y:0,s};
 const {area}=mappedComplexRegionGeometry(shape,compileComplex('1/z'),{},camera,size);
 expect(covered(area,complex(100/s,50/s))).toBe(true);expect(covered(area,complex(-100/s,50/s))).toBe(false);
});
it.each([85,1e5,1e7])('keeps the inverse region boundary on the true circle at scale %s',s=>{
 const camera={x:1,y:0,s},shape={...defaultShape('disk'),width:2},g=mappedComplexRegionGeometry(shape,compileComplex('1/z'),{},camera,size);
 expect(g.paths!.length).toBeGreaterThan(0);expect(g.paths!.length).toBeLessThan(100);
 for(const path of g.paths!)for(const p of path)expect(Math.abs(Math.hypot(p.re,p.im)-1)*s).toBeLessThan(.3);
});
it('retains a narrow constrained strip even when coarse corners all miss it',()=>{
 const camera={x:0,y:0,s:85},definition=compileMappingDefinition({equations:[{id:'a',expression:'|z|<2'}],constraints:[{id:'b',expression:'0.005<im(z)<0.035'}]}),g=definition.geometry({},camera,size);
 const image=mappedComplexRegionGeometry(g.seed,compileComplex('z'),{},camera,size,g.contains,()=>g.paths);
 expect(covered(image.area,complex(0,.02))).toBe(true);expect(covered(image.area,complex(0,.08))).toBe(false);
 expect(image.paths!.length).toBeGreaterThan(0);
});
it('includes boundary root searches in its viewport query budget',()=>{
 let calls=0;const mask=(z:{re:number;im:number})=>{calls++;return Math.sin(60*z.re)*Math.sin(60*z.im)>0;};
 mappedComplexRegionGeometry({...defaultShape('rectangle'),width:20,height:20},compileComplex('z'),{},{x:0,y:0,s:85},size,mask);
 expect(calls).toBeLessThanOrEqual(14000);
});
it('normalizes repeated tangent exterior intervals without exponential growth',()=>{
 let ranges:Intervals=[[-Infinity,Infinity]];for(let k=0;k<30;k++){ranges=intersectIntervals(ranges,[[-Infinity,0],[0,Infinity]]);expect(ranges.length).toBeLessThanOrEqual(2);}
 const definition=compileMappingDefinition({equations:[{id:'a',expression:'|z|<100'}],constraints:Array.from({length:20},(_,i)=>({id:'c'+i,expression:'|z-1|>1'}))});
 const g=definition.geometry({},{x:0,y:0,s:85},size);expect(g.contains.latticeContains!(complex(0),complex(0,2*Math.PI))).toBe(true);
});
it.each([16,32])('does not deform radially symmetric power images when budgeting %s root branches',n=>{
 const camera={x:0,y:0,s:85},shape={...defaultShape('disk'),width:2},g=mappedComplexRegionGeometry(shape,compileComplex(`z^${n}`),{},camera,size);
 expect(covered(g.area,complex(.5))).toBe(true);expect(covered(g.area,complex(1.1))).toBe(false);
 for(const path of g.paths!)for(const p of path)expect(Math.abs(Math.hypot(p.re,p.im)-1)*85).toBeLessThan(.3);
});
it('retains the Laurent inset curve as one closed, continuous path',()=>{
 const lines=traceComplex([t=>{const a=t*2*Math.PI,x=Math.cos(a)-.2,y=Math.sin(a),d=x*x+y*y;return complex(x/d,-y/d);}],value=>({value,events:[]}),{x:0,y:0,s:56},{w:180,h:196});
 expect(lines).toHaveLength(1);expect(lines[0][0].re).toBeCloseTo(lines[0].at(-1)!.re,12);expect(lines[0][0].im).toBeCloseTo(lines[0].at(-1)!.im,12);
});
it('recognizes a power centre before complex-division roundoff',()=>{
 const shape={...defaultShape('disk'),center:complex(2,-1),width:Math.sqrt(2),height:Math.sqrt(2)},camera={x:1,y:2,s:60};
 const g=mappedComplexRegionGeometry(shape,compileComplex('-2*((1+i)*(z-2+i))^32+1+2*i'),{},camera,size);
 for(const path of g.paths!)for(const p of path)expect(Math.abs(Math.hypot(p.re-1,p.im-2)-2)*60).toBeLessThan(.3);
});
