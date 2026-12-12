import * as THREE from 'three';
import type {CompiledPlot,Point3} from './plotRuntime';
import type {SurfaceView} from './surfaceLod';
// Recovered orbit coverage from the pre-spectator 16:14 build. Rotation does
// not invalidate world-space samples while the snapped coverage stays valid.
export function orbitSurfaceView(camera:THREE.PerspectiveCamera,size:{width:number;height:number},mobile:boolean,objects:number,epoch:number):SurfaceView{
 const distance=camera.position.length(),near=distance*.02,far=distance*6;
 camera.near=near;camera.far=far;camera.updateProjectionMatrix();camera.updateMatrixWorld();
 const ray=new THREE.Vector3(),point=new THREE.Vector3();let radius=distance*2.5*Math.max(1,camera.aspect);
 for(const x of [-1,0,1])for(const y of [-1,0,1]){
  ray.set(x,y,.5).unproject(camera).sub(camera.position).normalize();const t=-camera.position.z/ray.z;
  point.copy(ray).multiplyScalar(t>0&&t<far?t:far).add(camera.position);radius=Math.max(radius,Math.abs(point.x),Math.abs(point.y));
 }
 radius=Math.min(radius,distance*3.5*Math.max(1,camera.aspect));
 return {target:[0,0,0],distance,radius,aspect:camera.aspect,height:size.height,mobile,objects,epoch};
}
export type SurfaceAxis={vertex:Point3;direction:1|-1};
function raySurfaceHit(eye:THREE.Vector3,forward:THREE.Vector3,plots:CompiledPlot[],base:number,limit:number,referenceZ:number,through?:number){
 let closest:Point3|null=null,depth=Infinity;
 for(const plot of plots){
  const residual=(t:number)=>plot.residual(eye.x+forward.x*t,eye.y+forward.y*t,eye.z+forward.z*t);
  const probes=[0,base];
  if(through!==undefined)probes.push(through);
  for(const z of [0,referenceZ]){const t=(z-eye.z)/forward.z;if(Number.isFinite(t)&&t>0&&t<limit)probes.push(t,t*.995,t*1.005);}
  const horizontal=forward.x**2+forward.y**2,t0=-(eye.x*forward.x+eye.y*forward.y)/horizontal;if(Number.isFinite(t0)&&t0>0&&t0<limit)probes.push(t0);
  for(let i=0;i<=30;i++)probes.push(base/128*(limit/(base/128))**(i/30));
  probes.sort((a,b)=>a-b);let a=probes[0],fa=residual(a);
  for(const b of probes.slice(1)){
   const fb=residual(b);if(b<=base*1e-6){a=b;fa=fb;continue;}
   if(Number.isFinite(fa)&&Number.isFinite(fb)&&(fb===0||fa!==0&&(fa<0)!==(fb<0))){
    let lo=a,hi=b,fl=fa;for(let k=0;k<20;k++){const mid=lo/2+hi/2,fm=residual(mid);if(!Number.isFinite(fm)){hi=mid;continue;}if((fm<0)===(fl<0)){lo=mid;fl=fm;}else hi=mid;}
    const t=fb===0?b:lo/2+hi/2,error=Math.abs(residual(t));
    if(t<depth&&Number.isFinite(error)&&error<Math.max(.05,Math.abs(fa)+Math.abs(fb))*.02){depth=t;closest=eye.clone().addScaledVector(forward,t).toArray();}break;
   }a=b;fa=fb;
  }
 }
 return {point:closest,depth};
}
function visibleAxisPoint(frustum:THREE.Frustum,{vertex,direction}:SurfaceAxis,eye:THREE.Vector3){
 const point=new THREE.Vector3(...vertex);let min=0,max=Infinity;
 // Clip the open axis against the view cone, excluding the current far plane.
 for(const [i,plane] of frustum.planes.entries()){
  if(i===4)continue;
  const offset=plane.distanceToPoint(point),slope=plane.normal.z*direction;
  if(slope>0)min=Math.max(min,-offset/slope);
  else if(slope<0)max=Math.min(max,-offset/slope);
  else if(offset<0)return null;
 }
 if(min>max||!Number.isFinite(min))return null;
 point.z+=direction*Math.max(min,Math.min(max,(eye.z-point.z)*direction));
 return Number.isFinite(point.z)?point:null;
}
// Render state only: never translate/rotate a camera or alter its controls.
export function mathematicalSurfaceView(camera:THREE.PerspectiveCamera,plots:CompiledPlot[],hint:number,size:{width:number;height:number},mobile:boolean,epoch=0,axes:SurfaceAxis[]|null=null):SurfaceView{
 camera.updateMatrixWorld();
 const eye=camera.position.clone(),forward=camera.getWorldDirection(new THREE.Vector3()),base=Math.max(Number.MIN_VALUE,hint),fov=camera.getEffectiveFOV();
 let referenceZ=0,verticalGap=Infinity;
 for(const plot of plots)if(plot.kind==='explicit'){
  const z=plot.value(eye.x,eye.y),gap=Math.abs(z-eye.z);if(Number.isFinite(z)&&gap<verticalGap){verticalGap=gap;referenceZ=z;}
 }
 const limit=Math.max(base*64,Math.abs(eye.z)*2,Math.min(Number.isFinite(verticalGap)?verticalGap*2:base,base*4096),axes?eye.length()*2:0);
 const center=raySurfaceHit(eye,forward,plots,base,limit,referenceZ),surfaceHits:Point3[]=[];
 let closest=center.point,focusDepth=center.depth,farthestHit=0;
 if(axes&&closest)surfaceHits.push(closest);
 if(axes&&(!closest||focusDepth>base*2||camera.zoom<.8)){
  const ray=new THREE.Vector3();
  const addHit=(through?:number)=>{
   const hit=raySurfaceHit(eye,ray,plots,base,Math.max(limit,(through??0)*2),referenceZ,through);if(!hit.point)return;
   const depth=hit.depth*ray.dot(forward);surfaceHits.push(hit.point);farthestHit=Math.max(farthestHit,depth);
   if(!center.point&&depth<focusDepth){closest=hit.point;focusDepth=depth;}
  };
  for(const x of [-.85,0,.85])for(const y of [-.85,0,.85]){
   if(x===0&&y===0)continue;
   ray.set(x,y,.5).unproject(camera).sub(eye).normalize();addHit();
  }
  if(!center.point&&axes.length){
   const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
   for(const axis of axes){
    const point=visibleAxisPoint(frustum,axis,eye);if(!point)continue;
    ray.copy(point).sub(eye);const depth=ray.length();
    if(depth>base*1e-6&&Number.isFinite(depth)){ray.divideScalar(depth);addHit(depth);}
   }
  }
 }
 if(!closest){focusDepth=Math.max(base,Math.min(Number.isFinite(verticalGap)?verticalGap:Math.abs(eye.z),base*512));const p=eye.clone().addScaledVector(forward,focusDepth);closest=[p.x,p.y,referenceZ];}
 focusDepth=Math.max(base*.001,focusDepth);
 const reach=Math.max(base,focusDepth,farthestHit),near=Math.max(Number.MIN_VALUE,Math.min(base,focusDepth)*.02),far=Math.min(Number.MAX_VALUE,reach*12);
 if(camera.near!==near||camera.far!==far){camera.near=near;camera.far=far;camera.updateProjectionMatrix();}camera.updateMatrixWorld();
 const ray=new THREE.Vector3(),sample=new THREE.Vector3(),target=new THREE.Vector3(...closest);let radius=focusDepth*Math.tan(fov*Math.PI/360)*Math.max(1,camera.aspect)*1.2;
 for(const x of [-1,0,1])for(const y of [-1,0,1]){
  ray.set(x,y,.5).unproject(camera).sub(eye).normalize();const t=(target.z-eye.z)/ray.z,farT=far/Math.max(.01,ray.dot(forward));
  sample.copy(eye).addScaledVector(ray,t>0&&t<farT?t:farT*.95);radius=Math.max(radius,Math.abs(sample.x-target.x),Math.abs(sample.y-target.y));
 }
 const corners:THREE.Vector3[]=[];for(const z of [-1,1])for(const x of [-1,1])for(const y of [-1,1])corners.push(new THREE.Vector3(x,y,z).unproject(camera));
 return {target:closest,distance:focusDepth,radius:Math.max(radius*1.15,base*1e-5),height:size.height,aspect:camera.aspect,mobile,objects:plots.length,fov,epoch,surfaceHits:axes?surfaceHits:undefined,projection:{matrix:new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray(),eye:eye.toArray(),forward:forward.toArray(),width:size.width,height:size.height},heightRange:[Math.min(...corners.map(p=>p.z))-reach*.01,Math.max(...corners.map(p=>p.z))+reach*.01]};
}
