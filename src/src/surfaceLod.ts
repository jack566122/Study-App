import {compileExpression} from './math';
import {expressionTokens} from './expression';
import {adaptiveHeightPatch,heightNormal} from './adaptiveHeightfield';
import {sampleSurfaceProfile} from './surfaceProfile';
import {triangleHasArea} from './surfaceStrip';
import type {MathObject} from './model';
import {compilePlot,surfaceTriangles,type CompiledPlot,type Point3} from './plotRuntime';

export type SurfaceProjection={matrix:number[];eye:Point3;forward:Point3;width:number;height:number};
export type SurfaceView={target:Point3;distance:number;aspect:number;height:number;radius:number;mobile:boolean;objects:number;fov?:number;epoch?:number;projection?:SurfaceProjection;heightRange?:[number,number];surfaceHits?:Point3[]};
export type SurfacePlan={key:string;origin:Point3;unit:number;distance:number;pixelSize:number;segments:number;zMin:number;zMax:number;epoch?:number;projection?:SurfaceProjection};
export type SurfaceTile={x:[number,number];y:[number,number]};
// Shared axis partitions: adjacent tiles have identical edge vertices even where
// cell widths change. Unlike independent quadtrees, there are no T junctions.
const bins=[-32,-16,-8,-4,-2,-1,0,1,2,4,8,16,32];
export function planSurface(view:SurfaceView):SurfacePlan|null{
 const {distance,radius,target}=view;
 if(![distance,radius,...target].every(Number.isFinite)||distance<=0||radius<=0)return null;
 const unit=2**Math.ceil(Math.log2(radius/28));
 if(!Number.isFinite(unit)||unit<=0||!Number.isFinite(unit*64))return null;
 const origin=target.map(v=>Math.round(v/unit)*unit) as Point3;
 if(!origin.every(Number.isFinite))return null;
 // Bounded scene-wide triangle count even for many overlaid functions.
 const segments=Math.max(2,Math.floor((view.mobile?6:10)/Math.sqrt(Math.max(1,view.objects))));
 const scale=2**(Math.round(Math.log2(distance)*4)/4);
 const zRadius=unit*64;
 const key=`${origin.join(',')}/${unit}/${segments}/${Math.round(view.height/128)}/${view.epoch??0}`;
 return {key,origin,unit,distance:scale,pixelSize:Math.max(Number.EPSILON,distance*2*Math.tan((view.fov??38)*Math.PI/360)/Math.max(1,view.height)),segments,zMin:origin[2]-zRadius,zMax:origin[2]+zRadius,epoch:view.epoch,projection:view.projection};
}
export function surfaceTiles(plan:SurfacePlan,axes=[bins.map(v=>plan.origin[0]+v*plan.unit),bins.map(v=>plan.origin[1]+v*plan.unit)]):SurfaceTile[]{
 const result:SurfaceTile[]=[];
 for(let j=0;j<bins.length-1;j++)for(let i=0;i<bins.length-1;i++)result.push({x:[axes[0][i],axes[0][i+1]],y:[axes[1][j],axes[1][j+1]]});
 return result.sort((a,b)=>Math.hypot(a.x[0]+a.x[1]-2*plan.origin[0],a.y[0]+a.y[1]-2*plan.origin[1])-Math.hypot(b.x[0]+b.x[1]-2*plan.origin[0],b.y[0]+b.y[1]-2*plan.origin[1]));
}
export type SurfaceChunk={points:Float32Array;limitedCells:number;limitedArea:number;positions:Float32Array;normals:Float32Array;shade:Float32Array;origin:Point3};
function profileTile(plot:CompiledPlot,tile:SurfaceTile,plan:SurfacePlan):SurfaceChunk|undefined{
 if(!plot.surfaceProfile)return;
 const tolerance=plan.pixelSize*.75,patch=sampleSurfaceProfile(plot.surfaceProfile,tile.x,tile.y,[plan.zMin,plan.zMax],tolerance);
 if(!patch)return;
 const positions:number[]=[],normals:number[]=[],shade:number[]=[];
 for(let i=0;i<patch.triangles.length;i+=3){
  const triangle=patch.triangles.slice(i,i+3),local=triangle.map(({point})=>point.map((v,axis)=>Math.fround(v-plan.origin[axis])));
  if(!local.every(point=>point.every(Number.isFinite))||!triangleHasArea(local))continue;
  triangle.forEach(({normal},j)=>{positions.push(...local[j]);normals.push(...normal);shade.push(local[j][2]);});
 }
 return {points:new Float32Array(),limitedCells:Number(patch.error>tolerance*2),limitedArea:0,positions:new Float32Array(positions),normals:new Float32Array(normals),shade:new Float32Array(shade),origin:plan.origin};
}
export function sampleSurfaceTile(plot:CompiledPlot,tile:SurfaceTile,plan:SurfacePlan,resolution=[plan.segments,plan.segments],phases:((x:number,y?:number)=>number)[]=[]):SurfaceChunk{
 const profile=profileTile(plot,tile,plan);
 if(profile)return profile;
 let limitedCells=0,limitedArea=0;
 const [nx,ny]=resolution,positions:number[]=[],samples:number[]=[],normals:number[]=[],shade:number[]=[],[ox,oy,oz]=plan.origin;
 const normal=(p:Point3)=>heightNormal(plot.value,p,plan.unit);
 // Cache identical vertex normals (also gives identical shading on shared edges).
 const normalCache=new Map<Point3,{normal:Point3;shade:number}>();
 function filtered(y:Point3){const T=normal(y);let P=y[2];if(phases.length&&plan.pixelSize>.2){const L=Math.max(plan.pixelSize*.01,plan.unit*1e-6);let S=0,M=0;for(const B of phases)S=Math.max(S,Math.abs(B(y[0]+L,y[1])-B(y[0]-L,y[1]))/(2*L)),M=Math.max(M,Math.abs(B(y[0],y[1]+L)-B(y[0],y[1]-L))/(2*L));const C=Math.hypot(S,M)*plan.pixelSize,U=Math.max(0,Math.min(1,(C-Math.PI*.75)/(Math.PI*1.25)));if(U>0&&Number.isFinite(C)){const B=S>0?2*Math.PI/S:0,G=M>0?2*Math.PI/M:0,Y=Array.from({length:16},(k,Z)=>{const V=(Z+.5)/16-.5;return plot.value(y[0]+B*V,y[1]+G*V)});Y.every(Number.isFinite)&&Math.max(...Y)-Math.min(...Y)<plan.pixelSize*2&&(P=P*(1-U)+Y.reduce((k,Z)=>k+Z,0)/16*U,T[0]*=1-U,T[1]*=1-U,T[2]=T[2]*(1-U)+U)}}return{normal:T,shade:P}}
 let potentialJump=true,stepFunction=true;
 try{const tokens=expressionTokens(plot.source);stepFunction=tokens.some(t=>['floor','ceil','round','trunc','sign'].includes(t));potentialJump=/\^\s*\(?\s*-/.test(plot.source)||tokens.some(t=>['/','tan','sec','csc','cot','floor','ceil','round','trunc','sign'].includes(t));}catch{/* Piecewise labels keep conservative checks. */}
 const away=Math.hypot((tile.x[0]+tile.x[1])/2-ox,(tile.y[0]+tile.y[1])/2-oy);
 const patch=adaptiveHeightPatch(plot.value,tile.x,tile.y,{nx,ny,tolerance:plan.pixelSize*.75*(1+away/plan.distance),maxDepth:phases.length?1:3,maxLeaves:nx*ny*(phases.length?1.3:2),heightRange:[plan.zMin,plan.zMax],jump:potentialJump,step:stepFunction});
 limitedCells=patch.limited;
 for(let i=0;i<patch.positions.length;i+=3){
  const triangle=patch.positions.slice(i,i+3),local=triangle.map(p=>[p[0]-ox,p[1]-oy,p[2]-oz]);
  if(!local.every(p=>p.every(v=>Number.isFinite(Math.fround(v)))))continue;
  triangle.forEach((p,k)=>{positions.push(...local[k]);let v=normalCache.get(p);if(!v){v=filtered(p);normalCache.set(p,v);}normals.push(...v.normal);shade.push(v.shade-oz);});
 }
 return {points:new Float32Array(samples),limitedCells,limitedArea,positions:new Float32Array(positions),normals:new Float32Array(normals),shade:new Float32Array(shade),origin:plan.origin};
}
// Rapidly growing graphs occupy a much smaller XY footprint than a flat
// surface at the same camera distance. Preserve detail there without shrinking
// the outer coverage: warp the shared axis partitions, not the function values.
function surfaceCoordinates(plot:CompiledPlot,plan:SurfacePlan):number[][]{
 const [x,y]=plan.origin,z=plot.value(x,y),extent=plan.unit*32;
 return [0,1].map(axis=>{
  const a=plot.value(x+(axis===0?plan.unit:0),y+(axis===1?plan.unit:0)),b=plot.value(x-(axis===0?plan.unit:0),y-(axis===1?plan.unit:0));
  const curvature=Math.abs(a/2+b/2-z);let ratio=[a,b,z].every(Number.isFinite)?Math.min(1,Math.sqrt(Math.max(plan.pixelSize*4,plan.distance*.12)/Math.max(curvature,Number.MIN_VALUE))):1;
  if(!Number.isFinite(z)){
   // Locate the visible footprint of an unbounded graph. A pole exactly at the
   // target must not disable refinement merely because its centre is infinite.
   for(const sign of [-1,1])for(let level=0;level<30;level++){
    const offset=plan.unit*2**-level,value=plot.value(x+(axis===0?sign*offset:0),y+(axis===1?sign*offset:0));
    if(Number.isFinite(value)&&Math.abs(value-plan.origin[2])>plan.distance*2){ratio=Math.min(ratio,offset/plan.unit);break;}
   }
  }
  const core=plan.unit*Math.max(2**-30,ratio),power=Math.log(extent/core)/Math.log(32);
  return bins.map(v=>plan.origin[axis]+(v===0?0:Math.sign(v)*core*Math.abs(v)**power));
 });
}
function surfacePhases(object:MathObject,plot:CompiledPlot){
 const phases:((x:number,y?:number)=>number)[]=[];
 const source=plot.source;
 for(const match of source.matchAll(/\b(?:sin|cos|tan|sec|csc|cot)\s*\(/g)){
  const start=match.index!+match[0].length;let end=start,depth=1;
  for(;end<source.length&&depth;end++){if(source[end]==='(')depth++;if(source[end]===')')depth--;}
  if(!depth)try{phases.push(compileExpression(source.slice(start,end-1),object.parameters));}catch{/* Unknown phase: retain geometric LOD. */}
 }
 return phases;
}
// Redistribute a fixed vertex budget toward actual phase variation, instead of
// increasing sampling without bound. Axis counts are shared by every tile row.
function surfaceAxisResolution(object:MathObject,plot:CompiledPlot,plan:SurfacePlan,axes:number[][]):number[][]{
 const phases=surfacePhases(object,plot);
 if(!phases.length)return [bins.slice(1).map(()=>plan.segments),bins.slice(1).map(()=>plan.segments)];
 return [0,1].map(axis=>{
  const base=Math.max(2,plan.segments),budget=plan.segments*16;
  const needs=bins.slice(1).map((_,i)=>{
   const a=axes[axis][i],b=axes[axis][i+1],center=(a+b)/2;
   let variation=0;
   for(const phase of phases)for(const offset of [-plan.distance,0,plan.distance]){
    const cross=plan.origin[1-axis]+offset,values=[a,(a+b)/2,b].map(v=>axis===0?phase(v,cross):phase(cross,v));
    if(values.every(Number.isFinite))variation=Math.max(variation,Math.min(1e12,Math.abs(values[1]-values[0])+Math.abs(values[2]-values[1])));
   }
   const falloff=(plan.distance/(plan.distance+Math.abs(center-plan.origin[axis])))**1.5;
   return Math.max(0,variation*falloff/(Math.PI/2)-base);
  });
  const sum=needs.reduce((a,b)=>a+b,0),extra=budget-base*12;
  const counts=needs.map(v=>base+Math.floor(v*(sum>extra?extra/sum:1)));
  return counts;
 });
}
export type SurfaceFrame={id:string;points:Float32Array;limitedCells:number;positions:Float32Array;normals:Float32Array;shade:Float32Array;origin:Point3;tiles:number};
export function* generateSurface(object:MathObject,plan:SurfacePlan):Generator<void,SurfaceFrame>{
 const plot=compilePlot(object,'3d'),parts:SurfaceChunk[]=[];
 if(plot.surfaceProfile){
  const [x,y]=plan.origin,extent=plan.unit*32;
  const profile=profileTile(plot,{x:[x-extent,x+extent],y:[y-extent,y+extent]},plan);
  if(profile)return {...profile,id:object.id,tiles:1};
 }
 if(plot.kind==='implicit'||plot.kind==='region'){
  // Keep marching tetrahedra unchanged; translate the residual's coordinate frame.
  const [x,y,z]=plan.origin,extent=plan.unit*32;
  // A monotone coordinate warp keeps the existing tetrahedra lattice dense
  // near the camera target instead of losing small implicit objects in a huge cube.
  const near=Math.max(plan.distance/32,plan.unit/64),k=Math.asinh(extent/near),warp=(v:number)=>near*Math.sinh(k*v);
  const local={...plot,residual:(a:number,b:number,c=0)=>plot.residual(warp(a)+x,warp(b)+y,warp(c)+z)};
  const raw=surfaceTriangles(local,1,Math.min(48,Math.max(24,plan.segments*4)));
  const positions=new Float32Array(raw.map(warp));
  // Normals belong to the mathematical surface in world space, not the warped
  // extraction lattice. Shared analytic gradient normals remove faceted light
  // bands on ellipsoids and other smooth implicit surfaces.
  const normals=new Float32Array(positions.length),h=Math.max(plan.pixelSize*.001,plan.unit*1e-6);
  for(let i=0;i<positions.length;i+=3){
   const px=positions[i]+x,py=positions[i+1]+y,pz=positions[i+2]+z;
   const gradient=[plot.residual(px+h,py,pz)-plot.residual(px-h,py,pz),plot.residual(px,py+h,pz)-plot.residual(px,py-h,pz),plot.residual(px,py,pz+h)-plot.residual(px,py,pz-h)],length=Math.hypot(...gradient);
   normals.set(Number.isFinite(length)&&length>0?gradient.map(v=>v/length):[0,0,1],i);
  }
  // Marching tetrahedra discovers edges in different orders. With smooth
  // gradient normals, every face must use the same orientation; otherwise
  // DoubleSide lighting flips alternating triangles and creates dark patches.
  for(let i=0;i<positions.length;i+=9){
   const b=[0,1,2].map(k=>positions[i+3+k]-positions[i+k]),c=[0,1,2].map(k=>positions[i+6+k]-positions[i+k]);
   const cross=[b[1]*c[2]-b[2]*c[1],b[2]*c[0]-b[0]*c[2],b[0]*c[1]-b[1]*c[0]];
   if(cross.reduce((s,v,k)=>s+v*normals[i+k],0)<0)for(let k=0;k<3;k++){
    [positions[i+3+k],positions[i+6+k]]=[positions[i+6+k],positions[i+3+k]];
    [normals[i+3+k],normals[i+6+k]]=[normals[i+6+k],normals[i+3+k]];
   }
  }
  return {id:object.id,points:new Float32Array(),limitedCells:0,positions,normals,shade:new Float32Array(),origin:plan.origin,tiles:1};
 }
 const coordinates=surfaceCoordinates(plot,plan),counts=surfaceAxisResolution(object,plot,plan,coordinates),phases=/\b(?:tan|sec|csc|cot)\s*\(/.test(plot.source)?[]:surfacePhases(object,plot);
 // Spectator-only guard: do not turn unresolved local oscillations into false
 // planes or quantized point clouds. The stable orbit sampler is unaffected.
 if(plan.projection&&phases.some(phase=>{
  const x=plan.origin[0],y=plan.origin[1],dx=(coordinates[0][7]-coordinates[0][6])/counts[0][6],dy=(coordinates[1][7]-coordinates[1][6])/counts[1][6];
  const values=[phase(x,y),phase(x+dx,y),phase(x,y+dy)];
  return !values.every(Number.isFinite)||Math.max(...values)-Math.min(...values)>Math.PI/2;
 }))return {id:object.id,points:new Float32Array(),limitedCells:1,positions:new Float32Array(),normals:new Float32Array(),shade:new Float32Array(),origin:plan.origin,tiles:0};
 for(const tile of surfaceTiles(plan,coordinates)){
  const ix=coordinates[0].indexOf(tile.x[0]),iy=coordinates[1].indexOf(tile.y[0]);
  parts.push(sampleSurfaceTile(plot,tile,plan,[counts[0][ix],counts[1][iy]],phases));yield;
 }
 const length=parts.reduce((sum,p)=>sum+p.positions.length,0),positions=new Float32Array(length),normals=new Float32Array(length),shade=new Float32Array(length/3);let at=0;
 for(const part of parts){positions.set(part.positions,at);normals.set(part.normals,at);shade.set(part.shade,at/3);at+=part.positions.length;}
 const sampleLength=parts.reduce((s,p)=>s+p.points.length,0),points=new Float32Array(sampleLength);let atPoint=0;for(const part of parts){points.set(part.points,atPoint);atPoint+=part.points.length;}
 return {id:object.id,points,limitedCells:parts.reduce((s,p)=>s+p.limitedCells,0),positions,normals,shade,origin:plan.origin,tiles:parts.length};
}
