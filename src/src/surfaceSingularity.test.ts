import {expect,it} from 'vitest';
import {Triangle,Vector3} from 'three';
import {compilePlot} from './plotRuntime';
import {generateSurface,planSurface,sampleSurfaceTile,type SurfacePlan} from './surfaceLod';
import {chunkSpec,sampleChunk} from './spectatorChunkData';
import {adaptiveHeightPatch} from './adaptiveHeightfield';

const obj=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
const plan:SurfacePlan={key:'cliffs',origin:[0,0,0],unit:1,distance:12,pixelSize:.015,segments:6,zMin:-12,zMax:12};
const distance=(positions:Float32Array,p:[number,number,number])=>{
 const point=new Vector3(...p),triangle=new Triangle(),closest=new Vector3();
 let result=Infinity;
 for(let i=0;i<positions.length;i+=9){
  triangle.a.fromArray(positions,i);triangle.b.fromArray(positions,i+3);triangle.c.fromArray(positions,i+6);
  result=Math.min(result,triangle.closestPointToPoint(point,closest).distanceTo(point));
 }
 return result;
};
it.each(['tan(x)','tan(x+y)','cot(x-y)','sec(x)^2'])('retains the visible steep branches of %s',expression=>{
 const plot=compilePlot(obj(expression),'3d'),mesh=sampleSurfaceTile(plot,{x:[-2,2],y:[-1,1]},plan);
 for(const x of [-1.45,-1.2,-.7,.7,1.2,1.45]){
  const y=.13,z=plot.value(x,y);
  if(Math.abs(z)<11)expect(distance(mesh.positions,[x,y,z]),'sample '+x).toBeLessThan(.035);
 }
 expect(mesh.positions.length/9).toBeLessThan(5000);
 expect(mesh.normals.every(Number.isFinite)).toBe(true);
});
it.each(['tan(x)','tan(x+y)'])('never bridges a singular phase of %s and reaches both visible clipping heights',expression=>{
 const mesh=sampleSurfaceTile(compilePlot(obj(expression),'3d'),{x:[-2,2],y:[-1,1]},plan);
 const branch=(x:number,y:number)=>Math.floor(((expression.includes('x+y')?x+y:x)+Math.PI/2)/Math.PI);
 let bottom=0,top=0;
 for(let i=0;i<mesh.positions.length;i+=9){
  const branches=new Set<number>();
  for(let k=0;k<9;k+=3){
   const [x,y,z]=mesh.positions.slice(i+k,i+k+3);branches.add(branch(x,y));
   if(Math.abs(z-plan.zMin)<1e-5)bottom++;
   if(Math.abs(z-plan.zMax)<1e-5)top++;
  }
  expect(branches.size).toBe(1);
 }
 expect(bottom).toBeGreaterThan(4);expect(top).toBeGreaterThan(4);
});
it('uses identical periodic level cuts at spectator chunk edges',()=>{
 const plot=compilePlot(obj('tan(x+y)'),'3d');
 const edge=(cx:number)=>{
  const c=sampleChunk(plot,chunkSpec('f',cx,0)),out=new Set<string>();
  for(const i of c.indices)if(c.origin[0]+c.positions[i*3]===8)out.add(c.positions[i*3+1].toFixed(6)+'/'+c.heights[i].toFixed(5));
  return out;
 };
 expect(edge(0).size).toBeGreaterThan(20);
 expect(edge(0)).toEqual(edge(1));
});
it('does not spend all refinement on the last visited corner of a regular heightfield',()=>{
 const patch=adaptiveHeightPatch((x,y)=>x**3+y**3,[-2,2],[-2,2],{nx:6,ny:6,tolerance:.01,maxLeaves:72});
 const count=(sign:number)=>patch.positions.filter(p=>p[0]*sign>0&&p[1]*sign>0).length;
 expect(Math.abs(count(1)-count(-1))).toBeLessThan(25);
});
it.each(['tan(x+y)','1/x','1/(x^2+y^2)','e^x','x^3+y^3'])('keeps finite, bounded meshes for %s under zoom',expression=>{
 const counts:number[]=[];
 for(const distance of [2,16,160,1600]){
  const p=planSurface({target:[0,0,0],distance,radius:distance*4,aspect:1,height:800,mobile:true,objects:1})!;
  const work=generateSurface(obj(expression),p);let result=work.next();
  while(!result.done)result=work.next();
  const mesh=result.value;
  expect(mesh.positions.length).toBeGreaterThan(0);
  expect(mesh.positions.every(Number.isFinite)).toBe(true);
  expect(mesh.normals.every(Number.isFinite)).toBe(true);
  counts.push(mesh.positions.length/9);
 }
 expect(Math.max(...counts)).toBeLessThan(80000);
});
it('keeps actual function coordinates and analytic normals during parameter changes',()=>{
 for(const a of [-2,-.01,.01,2]){
  const object={...obj('a*tan(x+y)+b'),parameters:{a,b:3}};
  const mesh=sampleSurfaceTile(compilePlot(object,'3d'),{x:[-.9,.9],y:[-.4,.4]},plan);
  expect(mesh.positions.length).toBeGreaterThan(0);
  for(let i=0;i<mesh.positions.length;i+=3){
   const [x,y,z]=mesh.positions.slice(i,i+3),value=a*Math.tan(x+y)+3;
   expect(z).toBeCloseTo(value,4);
   const gradient=a*(1+Math.tan(x+y)**2),length=Math.hypot(gradient,gradient,1);
   expect(mesh.normals[i]).toBeCloseTo(-gradient/length,4);
   expect(mesh.normals[i+2]).toBeCloseTo(1/length,4);
  }
 }
});
it('recognizes reciprocal trigonometric powers through their expression structure',()=>{
 const a=sampleSurfaceTile(compilePlot(obj('sec(x+y)^2'),'3d'),{x:[-1,1],y:[-.5,.5]},plan);
 const b=sampleSurfaceTile(compilePlot(obj('1/cos(x+y)^2'),'3d'),{x:[-1,1],y:[-.5,.5]},plan);
 expect(a.positions.length).toBeGreaterThan(0);
 expect(b.positions).toEqual(a.positions);
});
it.each([['e^x','exp'],['exp(x+y)','exp'],['1/x^2','pole'],['ln(x+y)','log']])('preserves the existing inverse-height sampler for %s',(expression,kind)=>{
 expect(compilePlot(obj(expression),'3d').surfaceProfile?.kind).toBe(kind);
});
it('reports unresolved periodic detail before overflowing a mobile chunk index buffer',()=>{
 const mesh=sampleChunk(compilePlot(obj('sec(1000*x)^2'),'3d'),chunkSpec('f',0,0));
 expect(mesh.limited).toBeGreaterThan(0);
 expect(mesh.heights.length).toBeLessThan(65536);
 expect(mesh.bytes).toBeLessThan(2*1024*1024);
 for(const index of mesh.indices)expect(index).toBeLessThan(mesh.heights.length);
});
