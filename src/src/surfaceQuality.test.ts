import {expect,it} from 'vitest';
import {compilePlot} from './plotRuntime';
import {generateSurface,planSurface,sampleSurfaceTile,type SurfacePlan} from './surfaceLod';
import {sampleChunk,chunkSpec} from './spectatorChunkData';
import {heightNormal} from './adaptiveHeightfield';
const object=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
const plan:SurfacePlan={key:'quality',origin:[0,0,0],unit:1,distance:12,pixelSize:.015,segments:6,zMin:-12,zMax:12};
it.each(['ln(x)','ln(x+y)','z=2*ln(2*x-y-.25)+1'])('follows the real log boundary down to the visible height for %s',expression=>{
 const plot=compilePlot(object(expression),'3d');
 const mesh=sampleSurfaceTile(plot,{x:[-1,1],y:[-1,1]},plan);
 const argument=(x:number,y:number)=>expression.includes('2*x')?2*x-y-.25:expression.includes('x+y')?x+y:x;
 let lowest=Infinity,rim=0;
 for(let i=0;i<mesh.positions.length;i+=3){
  const [x,y,z]=mesh.positions.slice(i,i+3),arg=argument(x,y);
  expect(arg).toBeGreaterThanOrEqual(-1e-7);
  expect(z).toBeGreaterThanOrEqual(plan.zMin-1e-5);
  lowest=Math.min(lowest,z);
  if(Math.abs(z-plan.zMin)<1e-5){rim++;expect(Math.abs(arg-Math.exp(expression.includes('2*x')?(z-1)/2:z))).toBeLessThan(2e-7);}
 }
 expect(rim).toBeGreaterThanOrEqual(2);
 expect(lowest).toBeCloseTo(plan.zMin,4);
 expect(mesh.positions.length/9).toBeLessThan(2000);
});
it.each([1,2])('keeps both sides of an off-grid affine pole of order %s separate up to the clipping heights',order=>{
 const mesh=sampleSurfaceTile(compilePlot(object(`1/(x+y-.17)^${order}`),'3d'),{x:[-1,1],y:[-1,1]},plan);
 const peaks=new Map<number,number>();
 for(let i=0;i<mesh.positions.length;i+=9){
  const signs=new Set<number>();
  for(let k=i;k<i+9;k+=3){
   const [x,y,z]=mesh.positions.slice(k,k+3),argument=x+y-.17,sign=Math.sign(argument);
   signs.add(sign);peaks.set(sign,Math.max(peaks.get(sign)??0,Math.abs(z)));
   expect(z*argument**order).toBeCloseTo(1,4);
  }
  expect(signs.size).toBe(1);
 }
 expect(peaks.get(-1)).toBeCloseTo(12,5);expect(peaks.get(1)).toBeCloseTo(12,5);
});
it('retains the visible exponential ramp even when the grid endpoints overflow',()=>{
 const mesh=sampleSurfaceTile(compilePlot(object('exp(x+y)'),'3d'),{x:[-2000,2000],y:[-2000,2000]},plan);
 const heights=Array.from(mesh.positions).filter((_,i)=>i%3===2);
 expect(heights.length).toBeGreaterThan(30);
 expect(Math.max(...heights)).toBeCloseTo(plan.zMax,5);
 expect(Math.min(...heights)).toBeGreaterThanOrEqual(0);
});
it('builds matching logarithm edges in neighbouring spectator chunks',()=>{
 const plot=compilePlot(object('ln(x+y-8.4)'),'3d');
 const edge=(cx:number)=>{
  const chunk=sampleChunk(plot,chunkSpec('f',cx,0)),points=new Set<string>();
  for(const id of chunk.indices)if(chunk.origin[0]+chunk.positions[id*3]===8)points.add(`${chunk.positions[id*3+1].toFixed(6)}/${chunk.heights[id].toFixed(6)}`);
  return points;
 };
 const left=edge(0),right=edge(1);
 expect(left).toEqual(right);
 expect([...left].some(s=>Number(s.split('/')[1])<-10)).toBe(true);
});
it.each([2,16,1600])('streams a continuous log cliff at camera distance %s',distance=>{
 const p=planSurface({distance,radius:distance*4,target:[0,0,0],height:800,aspect:1,mobile:true,objects:1})!;
 const next=generateSurface(object('ln(x+y)'),p).next();
 expect(next.done).toBe(true);
 if(!next.done)throw Error('Expected one bounded profile mesh');
 const mesh=next.value,heights=Array.from(mesh.positions).filter((_,i)=>i%3===2);
 expect(Math.min(...heights)).toBeCloseTo(p.zMin,5);
 expect(mesh.normals.every(Number.isFinite)).toBe(true);
 expect(mesh.positions.length/9).toBeLessThan(1200);
});
it('keeps peak normals accurate when its footprint is smaller than the global grid',()=>{
 const value=(x:number,y:number)=>1/(x*x+y*y),p:[number,number,number]=[1e-6,2e-6,value(1e-6,2e-6)],n=heightNormal(value,p,.1);
 expect(n[0]).toBeCloseTo(1/Math.sqrt(5),3);expect(n[1]).toBeCloseTo(2/Math.sqrt(5),3);
});
it('clips curved heightfields on their actual function, including the visible pole rim',()=>{
 const plot=compilePlot(object('1/(x^2+y^2)'),'3d');
 const f=sampleSurfaceTile(plot,{x:[0,1],y:[0,1]},plan);
 let rim=0,worst=0;
 for(let i=0;i<f.positions.length;i+=3){const [x,y,z]=f.positions.slice(i,i+3);worst=Math.max(worst,Math.abs(z-plot.value(x,y))/Math.max(1,z));if(Math.abs(z-12)<1e-5)rim++;}
 expect(rim).toBeGreaterThan(6);
 expect(worst).toBeLessThan(2e-4);
});
it('refines a reciprocal peak without turning it into long planar spikes',()=>{
 const plot=compilePlot(object('1/(x^2+y^2)'),'3d');
 const f=sampleSurfaceTile(plot,{x:[0,1],y:[0,1]},plan);
 let worst=0;
 for(let i=0;i<f.positions.length;i+=9){const v=Array.from(f.positions.slice(i,i+9)),x=(v[0]+v[3]+v[6])/3,y=(v[1]+v[4]+v[7])/3,z=(v[2]+v[5]+v[8])/3;
  const h=1e-5,dx=(plot.value(x+h,y)-plot.value(x-h,y))/(2*h),dy=(plot.value(x,y+h)-plot.value(x,y-h))/(2*h);
  worst=Math.max(worst,Math.abs(z-plot.value(x,y))/Math.hypot(dx,dy,1));
 }
 expect(worst).toBeLessThan(.04);
 expect(f.positions.length/9).toBeLessThan(3500);
});
it('spectator chunks resolve the visible cap above a reciprocal singularity',()=>{
 const f=sampleChunk(compilePlot(object('1/(x^2+y^2)'),'3d'),chunkSpec('f',0,0));
 let peak=0;
 for(const i of f.indices)if(f.positions[i*3]<.3&&f.positions[i*3+1]<.3)peak=Math.max(peak,f.heights[i]);
 expect(peak).toBeGreaterThan(100);
 expect(f.positions.every(Number.isFinite)).toBe(true);
});
it.each([.1,.094,.031])('never joins the same-sign sides of an even-order pole at %s',pole=>{
 const f=sampleChunk(compilePlot(object(`1/(x-${pole})^2`),'3d'),chunkSpec('f',0,0));
 expect(f.indices.length).toBeGreaterThan(0);
 for(let i=0;i<f.indices.length;i+=3){const xs=Array.from(f.indices.slice(i,i+3),id=>f.positions[id*3]);expect(Math.min(...xs)<pole&&Math.max(...xs)>pole).toBe(false);}
});
it.each([-100,-1000,-1000000])('pole detection is independent of an additive height shift %s',shift=>{
 const f=sampleChunk(compilePlot(object(`1/(x-.1)^2+(${shift})`),'3d'),chunkSpec('f',0,0));
 for(let i=0;i<f.indices.length;i+=3){const xs=Array.from(f.indices.slice(i,i+3),id=>f.positions[id*3]);expect(Math.min(...xs)<.1&&Math.max(...xs)>.1).toBe(false);}
});
it('does not discard the top of a finite smooth peak as a same-sign pole',()=>{
 const f=sampleChunk(compilePlot(object('10/(1+100*(x-.1)^2)'),'3d'),chunkSpec('f',0,0));
 let top=0;for(const id of f.indices)top=Math.max(top,f.heights[id]);expect(top).toBeGreaterThan(9.5);
});
it('declines a lattice below world-coordinate double precision instead of emitting collapsed faces',()=>{
 const f=sampleChunk(compilePlot(object('x+y'),'3d'),chunkSpec('f',2**55,0));
 expect(f.indices.length).toBe(0);expect(f.limited).toBeGreaterThan(0);
});
it.each([16,1600])('keeps a reciprocal peak in the visible height range after zooming to %s',distance=>{
 const p=planSurface({distance,radius:distance*4,target:[0,0,0],height:800,aspect:1,mobile:true,objects:1})!;
 const g=generateSurface(object('1/(x^2+y^2)'),p);let r=g.next();while(!r.done)r=g.next();
 let peak=0;for(let i=2;i<r.value.positions.length;i+=3)peak=Math.max(peak,r.value.positions[i]);
 expect(peak).toBeGreaterThan(distance);expect(r.value.positions.length/9).toBeLessThan(80000);
});
it('lights a smooth implicit ellipsoid with world-space gradient normals',()=>{
 const g=generateSurface(object('x^2+2*y^2+3*z^2=1'),plan);let r=g.next();while(!r.done)r=g.next();const f=r.value;
 expect(f.normals.length).toBe(f.positions.length);expect(f.normals.length).toBeGreaterThan(100);
 for(let i=0;i<f.positions.length;i+=99){const [x,y,z]=f.positions.slice(i,i+3),length=Math.hypot(x,2*y,3*z);expect(f.normals[i]).toBeCloseTo(x/length,3);expect(f.normals[i+1]).toBeCloseTo(2*y/length,3);expect(f.normals[i+2]).toBeCloseTo(3*z/length,3);}
 for(let i=0;i<f.positions.length;i+=9){const a=Array.from(f.positions.slice(i,i+3)),b=Array.from(f.positions.slice(i+3,i+6), (v,k)=>v-a[k]),c=Array.from(f.positions.slice(i+6,i+9),(v,k)=>v-a[k]);
  const cross=[b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0]];expect(cross.reduce((s,v,k)=>s+v*f.normals[i+k],0)).toBeGreaterThanOrEqual(-1e-9);
 }
});
