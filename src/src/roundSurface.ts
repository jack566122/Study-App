import {CylinderGeometry,Frustum,Matrix4,PerspectiveCamera,SphereGeometry,Vector3} from 'three';
import {roundSurfaceEquation} from './equationGeometry';
import type {MathObject} from './model';
import type {CompiledPlot} from './plotRuntime';

export function roundSurface(object:MathObject,plot:CompiledPlot){
 if(plot.kind!=='implicit'||object.restrictions?.length)return null;
 const definition=roundSurfaceEquation(plot.source,object.parameters);
 if(!definition)return null;
 const {kind,radius}=definition;
 const geometry=kind==='sphere'?new SphereGeometry(radius,96,48):new CylinderGeometry(radius,radius,1,96,1,true);
 geometry.rotateX(Math.PI/2); // Three.js primitives use Y as the vertical axis.
 return {...definition,geometry};
}

type RoundSurface=NonNullable<ReturnType<typeof roundSurface>>;

/** Keep visible round surfaces inside the far plane without changing the camera pose. */
export function updateRoundSurfaceClipping(camera:PerspectiveCamera,surfaces:RoundSurface[]){
 if(!surfaces.length)return;
 const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
 const direction=camera.getWorldDirection(new Vector3()),point=new Vector3();
 let far=camera.far;
 for(const {kind,center,radius} of surfaces){
  point.fromArray(center);
  // Three.js stores the far plane at index 4. It is the plane we may extend.
  const planes=frustum.planes.filter((_,i)=>i!==4);
  if(kind==='sphere'){
   if(planes.some(plane=>plane.distanceToPoint(point)<-radius))continue;
  }else{
   // Intersect the cylinder axis with the view cone expanded by the radius
   // in XY. Pick the admissible height closest to the camera.
   let min=-Infinity,max=Infinity;
   for(const plane of planes){
    const {x,y,z}=plane.normal,d=plane.distanceToPoint(point)+radius*Math.hypot(x,y);
    if(z>0)min=Math.max(min,-d/z);else if(z<0)max=Math.min(max,-d/z);else if(d<0){min=Infinity;break;}
   }
   if(min>max)continue;
   point.z=Math.max(min,Math.min(max,camera.position.z));
  }
  const depth=point.sub(camera.position).dot(direction)+radius;
  if(Number.isFinite(depth))far=Math.max(far,depth*1.01);
 }
 if(far!==camera.far){camera.far=far;camera.updateProjectionMatrix();}
}

/** World z range of the current frustum, used to stretch an open unit cylinder. */
export function visibleHeightRange(camera:PerspectiveCamera):[number,number]{
 const corner=new Vector3();let min=Infinity,max=-Infinity;
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
  const height=corner.set(x,y,z).unproject(camera).z;
  min=Math.min(min,height);max=Math.max(max,height);
 }
 return [min,max];
}
