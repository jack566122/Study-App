import type {CompiledPlot,Point3} from './plotRuntime';
import {compileExpression} from './math';
import {canonicalExpression,type ParameterValues} from './expression';
import {adaptiveHeightPatch,heightNormal} from './adaptiveHeightfield';
import {sampleSurfaceProfile} from './surfaceProfile';

export const CHUNK_SIZE=8,CHUNK_SEGMENTS=32;
export type ChunkSpec={key:string;objectId:string;cx:number;cy:number};
export type ChunkData=ChunkSpec&{origin:Point3;heights:Float64Array;positions:Float32Array;normals:Float32Array;indices:Uint16Array;coarseIndices:Uint16Array;coarseError:number;error:number;limited:number;minZ:number;maxZ:number;bytes:number};
export const chunkSpec=(objectId:string,cx:number,cy:number):ChunkSpec=>({key:`${objectId}/${cx}/${cy}`,objectId,cx,cy});
// A common render-height origin guarantees identical edge encoding even when
// neighboring tiles have very different mathematical height ranges. Re-encoding
// uses saved double samples, never evaluates f at GPU-rounded coordinates.
export function chunkPositions(data:ChunkData,renderZ:number,target:Float32Array=new Float32Array(data.positions)){
 for(let i=0;i<data.heights.length;i++){const z=Math.fround(data.heights[i]-renderZ);target[i*3+2]=Number.isFinite(z)?z:0;}return target;
}

// Independent of camera, clipping planes, theme and render origin. Function
// values are always evaluated in double world coordinates, before conversion.
export function chunkPhases(plot:CompiledPlot,parameters:ParameterValues={}){
 const phases:((x:number,y?:number)=>number)[]=[];let source=plot.source;
 try{source=canonicalExpression(source);}catch{return phases;}
 for(const match of source.matchAll(/\b(?:sin|cos|tan|sec|csc|cot)\(/g)){
  const start=match.index!+match[0].length;let end=start,depth=1;
  for(;end<source.length&&depth;end++){if(source[end]==='(')depth++;if(source[end]===')')depth--;}
  if(!depth)try{phases.push(compileExpression(source.slice(start,end-1),parameters));}catch{/* geometric checks still apply */}
 }return phases;
}
export function sampleChunk(plot:CompiledPlot,spec:ChunkSpec,phases:((x:number,y?:number)=>number)[]=[]):ChunkData{
 const n=CHUNK_SEGMENTS,step=CHUNK_SIZE/n,x0=spec.cx*CHUNK_SIZE,y0=spec.cy*CHUNK_SIZE;
 if(plot.surfaceProfile){
  // Common finite buffer bounds keep the chunks independent of camera state.
  // Very steep profiles are clipped by the scene camera after upload.
  const limit=2**100,patch=sampleSurfaceProfile(plot.surfaceProfile,[x0,x0+CHUNK_SIZE],[y0,y0+CHUNK_SIZE],[-limit,limit],undefined,CHUNK_SIZE*2**-23);
  if(patch){
   const vertices:number[]=[],ns:number[]=[],zs:number[]=[],ids:number[]=[],lookup=new Map<string,number>();
   let minZ=Infinity,maxZ=-Infinity;
   for(const {point:[x,y,z],normal} of patch.triangles){
    const key=`${x}/${y}/${z}`;
    let id=lookup.get(key);
    if(id===undefined){
     id=zs.length;lookup.set(key,id);vertices.push(x-x0,y-y0,z);ns.push(...normal);zs.push(z);
     minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
    }
    ids.push(id);
   }
   const positions=new Float32Array(vertices),normals=new Float32Array(ns),heights=new Float64Array(zs),indices=new Uint16Array(ids);
   return {...spec,origin:[x0,y0,0],heights,positions,normals,indices,coarseIndices:new Uint16Array(),coarseError:Infinity,error:patch.error,limited:Number(!Number.isFinite(patch.error)),minZ,maxZ,bytes:positions.byteLength+normals.byteLength+heights.byteLength+indices.byteLength};
  }
 }
 const height=(i:number,j:number)=>plot.value(x0+i*step,y0+j*step);
 const center=height(n/2,n/2),oz=Number.isFinite(center)?Math.round(center/CHUNK_SIZE)*CHUNK_SIZE:0,origin:Point3=[x0,y0,oz];
 const positions=new Float32Array((n+1)**2*3),normals=new Float32Array(positions.length),zs=new Float64Array((n+1)**2),indices:number[]=[];
 let minZ=Infinity,maxZ=-Infinity,error=0,limited=0;
 for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
  const id=j*(n+1)+i,x=x0+i*step,y=y0+j*step,z=height(i,j);zs[id]=z;
  // Invalid vertices have harmless buffer values and are never indexed.
  positions.set([i*step,j*step,Number.isFinite(z)&&Number.isFinite(Math.fround(z-oz))?z-oz:0],id*3);
  if(!Number.isFinite(z))continue;minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
  const h=Math.max(1e-4,Math.abs(x)*Number.EPSILON*16,Math.abs(y)*Number.EPSILON*16),dx=(plot.value(x+h,y)-plot.value(x-h,y))/(2*h),dy=(plot.value(x,y+h)-plot.value(x,y-h))/(2*h),length=Math.hypot(dx,dy,1);
  normals.set(Number.isFinite(length)?[-dx/length,-dy/length,1/length]:[0,0,1],id*3);
 }
 // Keep the phase-aware path for oscillations. For other heightfields use the
 // same bounded conforming refinement as orbit rendering; a singular corner
 // only removes its smallest undefined cell, not an entire base-grid square.
 if(!phases.length&&!chunkPhases(plot).length){
  const stepFunction=/floor|ceil|round|trunc|sign|分段/.test(plot.source),potentialJump=stepFunction||/\/|\^\s*\(?\s*-|\b(?:tan|sec|csc|cot)\b/.test(plot.source);
  const patch=adaptiveHeightPatch(plot.value,[x0,x0+CHUNK_SIZE],[y0,y0+CHUNK_SIZE],{nx:n,ny:n,tolerance:.015,maxLeaves:n*n*2,jump:potentialJump,step:stepFunction});
  const vertices=Array.from(positions),ns=Array.from(normals),heights=Array.from(zs),lookup=new Map<string,number>();
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)lookup.set(`${x0+i*step}/${y0+j*step}`,j*(n+1)+i);
  for(let i=0;i<patch.positions.length;i+=3){
   const triangle=patch.positions.slice(i,i+3);if(!triangle.every(p=>[p[0]-x0,p[1]-y0,p[2]-oz].every(v=>Number.isFinite(Math.fround(v)))))continue;
   for(const p of triangle){
   const key=`${p[0]}/${p[1]}`;let id=lookup.get(key);
   if(id===undefined){id=heights.length;lookup.set(key,id);vertices.push(p[0]-x0,p[1]-y0,p[2]-oz);heights.push(p[2]);ns.push(...heightNormal(plot.value,p,10));minZ=Math.min(minZ,p[2]);maxZ=Math.max(maxZ,p[2]);}
   indices.push(id);
   }
  }
  const ps=new Float32Array(vertices),normalArray=new Float32Array(ns),hs=new Float64Array(heights),is=new Uint16Array(indices),coarse=new Uint16Array();
  return {...spec,origin,heights:hs,positions:ps,normals:normalArray,indices:is,coarseIndices:coarse,coarseError:Infinity,error:patch.error,limited:patch.limited,minZ,maxZ,bytes:hs.byteLength+ps.byteLength+normalArray.byteLength+is.byteLength};
 }
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const a=j*(n+1)+i,b=a+1,d=a+n+1,c=d+1,values=[zs[a],zs[b],zs[c],zs[d]],m=height(i+.5,j+.5),edges=[height(i+.5,j),height(i+1,j+.5),height(i+.5,j+1),height(i,j+.5)];
  if(![...values,m,...edges].every(Number.isFinite)||values.some(z=>!Number.isFinite(Math.fround(z-oz))))continue;
  if(x0+step===x0||y0+step===y0||phases.some(f=>{const v=[f(x0+i*step,y0+j*step),f(x0+(i+1)*step,y0+j*step),f(x0+(i+1)*step,y0+(j+1)*step),f(x0+i*step,y0+(j+1)*step),f(x0+(i+.5)*step,y0+(j+.5)*step)];return !v.every(Number.isFinite)||Math.max(...v)-Math.min(...v)>Math.PI/2;})){limited++;continue;}
  // Never draw a guessed wall across a pole or finite jump. Continuous steep
  // planes pass because their interpolation residual is zero.
  const edgeError=Math.max(...edges.map((z,k)=>Math.abs(z-(values[k]+values[(k+1)%4])/2))),span=Math.max(...values)-Math.min(...values);
  if(edgeError>Math.max(.05,span*.7)){limited++;continue;}
  let pole=false;
  if(/floor|ceil|round|trunc|sign|分段/.test(plot.source)){
   const xy=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]];
   for(let k=0;k<4;k++){const p=xy[k],q=xy[(k+1)%4],v=[values[k],height((p[0]*3+q[0])/4,(p[1]*3+q[1])/4),edges[k],height((p[0]+q[0]*3)/4,(p[1]+q[1]*3)/4),values[(k+1)%4]],ds=v.slice(1).map((z,i)=>Math.abs(z-v[i])),big=Math.max(...ds);if(big>(ds.reduce((a,b)=>a+b,0)-big)*8+1e-7)pole=true;}
  }
  for(let k=0;k<4;k++)if(values[k]*values[(k+1)%4]<0){
   const xy=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]],p=xy[k],q=xy[(k+1)%4];let lo=0,hi=1,fl=values[k],fh=values[(k+1)%4];const initial=Math.min(Math.abs(fl),Math.abs(fh));
   for(let depth=0;depth<10;depth++){const t=(lo+hi)/2,z=height(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t);if(!Number.isFinite(z)){pole=true;break;}if((z<0)===(fl<0)){lo=t;fl=z;}else{hi=t;fh=z;}}
   if(Math.min(Math.abs(fl),Math.abs(fh))>initial*4)pole=true;
  }
  if(pole){limited++;continue;}
  const e=Math.max(edgeError,Math.abs(m-(values[1]+values[3])/2),Math.abs(height(i+1/3,j+1/3)-(values[0]+values[1]+values[3])/3),Math.abs(height(i+2/3,j+2/3)-(values[1]+values[2]+values[3])/3));error=Math.max(error,e);
  indices.push(a,b,d,b,c,d);
 }
 const indexArray=new Uint16Array(indices);
 const coarse:number[]=[];let coarseError=0;
 // Coarse interiors keep every fine boundary vertex. Transition fans change
 // topology only: all vertices remain actual samples, with no skirt or morph.
 if(limited===0&&indexArray.length===n*n*6)for(let j=0;j<n;j+=2)for(let i=0;i<n;i+=2){
  const id=(x:number,y:number)=>y*(n+1)+x,ring:number[]=[];
  for(let x=i;x<i+2;x+=j===0?1:2)ring.push(id(x,j));
  for(let y=j;y<j+2;y+=i+2===n?1:2)ring.push(id(i+2,y));
  for(let x=i+2;x>i;x-=j+2===n?1:2)ring.push(id(x,j+2));
  for(let y=j+2;y>j;y-=i===0?1:2)ring.push(id(i,y));
  const centerId=id(i+1,j+1),xy=(v:number)=>[v%(n+1),Math.floor(v/(n+1))];
  if(phases.some(f=>{const v=ring.map(k=>{const [x,y]=xy(k);return f(x0+x*step,y0+y*step);});return Math.max(...v)-Math.min(...v)>Math.PI/2;}))coarseError=Infinity;
  for(let k=0;k<ring.length;k++){
   const tri=[ring[k],ring[(k+1)%ring.length],centerId],coords=tri.map(xy),probes=[[1/3,1/3,1/3],[.5,.5,0],[0,.5,.5],[.5,0,.5]];
   for(const weights of probes){const x=coords.reduce((s,p,i)=>s+p[0]*weights[i],0),y=coords.reduce((s,p,i)=>s+p[1]*weights[i],0),linear=tri.reduce((s,v,i)=>s+zs[v]*weights[i],0),z=height(x,y);coarseError=Number.isFinite(z)?Math.max(coarseError,Math.abs(z-linear)*1.5+1e-6):Infinity;}
   coarse.push(...tri);
  }
 }else coarseError=Infinity;
 const coarseIndices=new Uint16Array(coarse);
 return {...spec,origin,heights:zs,positions,normals,indices:indexArray,coarseIndices,coarseError,error,limited,minZ,maxZ,bytes:zs.byteLength+positions.byteLength+normals.byteLength+indexArray.byteLength+coarseIndices.byteLength};
}
