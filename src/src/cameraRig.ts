import * as THREE from 'three';
export type CameraMode='orbit'|'spectator';
type Pose={position:number[];quaternion:number[]};
type OrbitPose=Pose&{zoom:number;pan?:[number,number]};
export const orbitHome=[8,-10,8] as const;
export const orbitFov=38;
export function createOrbitCamera(){
 const camera=new THREE.PerspectiveCamera(orbitFov,1,.1,100);
 camera.up.set(0,0,1);camera.position.set(...orbitHome);camera.lookAt(0,0,0);
 return camera;
}
export function panOrbit(camera:THREE.PerspectiveCamera,delta:THREE.Vector3){
 const local=delta.clone().applyQuaternion(camera.quaternion.clone().invert()),height=2*camera.position.length()*Math.tan(camera.getEffectiveFOV()*Math.PI/360);
 const old=camera.view,px=(old?old.offsetX/old.fullWidth:0)+local.x/(height*camera.aspect),py=(old?old.offsetY/old.fullHeight:0)-local.y/height;
 camera.position.sub(delta);camera.setViewOffset(camera.aspect,1,px*camera.aspect,py,camera.aspect,1);
}
export type CameraRigSnapshot={orbit:OrbitPose;spectator:Pose;initialized:boolean;speedScale:number};
export class CameraRig{
 readonly orbit=createOrbitCamera();
 readonly spectator=createOrbitCamera();
 mode:CameraMode='orbit';initialized=false;speedScale=15;
 constructor(saved?:CameraRigSnapshot){
  if(saved){
   this.restorePose(this.orbit,saved.orbit);this.restorePose(this.spectator,saved.spectator);
   this.orbit.zoom=saved.orbit.zoom;
   const pan=saved.orbit.pan;if(pan)this.orbit.setViewOffset(1,1,...pan,1,1);else this.orbit.updateProjectionMatrix();
   this.initialized=saved.initialized;this.speedScale=saved.speedScale;
  }
 }
 get active(){return this.mode==='orbit'?this.orbit:this.spectator;}
 switch(mode:CameraMode){
  if(mode==='spectator'&&!this.initialized){this.spectator.position.copy(this.orbit.position);this.spectator.quaternion.copy(this.orbit.quaternion);this.speedScale=this.orbit.position.length();this.initialized=true;}
  this.mode=mode;this.active.updateMatrixWorld();return this.active;
 }
 resize(aspect:number){for(const c of [this.orbit,this.spectator]){const v=c.view;c.aspect=aspect;if(v)c.setViewOffset(aspect,1,v.offsetX/v.fullWidth*aspect,v.offsetY/v.fullHeight,aspect,1);c.updateProjectionMatrix();}}
 resetSpectator(){this.spectator.position.set(...orbitHome);this.spectator.lookAt(0,0,0);this.speedScale=this.spectator.position.length();this.initialized=true;}
 snapshot():CameraRigSnapshot{
  const pose=(c:THREE.PerspectiveCamera):Pose=>({position:c.position.toArray(),quaternion:c.quaternion.toArray()});
  const view=this.orbit.view,orbit:OrbitPose={...pose(this.orbit),zoom:this.orbit.zoom};
  if(view)orbit.pan=[view.offsetX/view.fullWidth,view.offsetY/view.fullHeight];
  return {orbit,spectator:pose(this.spectator),initialized:this.initialized,speedScale:this.speedScale};
 }
 private restorePose(c:THREE.PerspectiveCamera,p:Pose){c.position.fromArray(p.position);c.quaternion.fromArray(p.quaternion);}
}
