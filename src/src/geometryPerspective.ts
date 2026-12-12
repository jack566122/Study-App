import * as THREE from 'three';
import {createOrbitCamera, orbitHome} from './cameraRig';
import {geometryUnit, worldOnPlane, type DrawingPlane, type PlanePoint} from './geometryDrawing';
import type {Point3} from './plotRuntime';
import {perspectiveClip, type ViewportCamera} from './viewport';

const homeDistance = Math.hypot(...orbitHome);
export const geometryOrbitHome = {
 azimuth: Math.atan2(orbitHome[1], orbitHome[0]),
 elevation: Math.asin(orbitHome[2] / homeDistance),
};
export type GeometryOrbit = typeof geometryOrbitHome & {stretch?: Point3};

export function createGeometryPerspective(view: GeometryOrbit, viewport: ViewportCamera, width: number, height: number) {
 const camera = createOrbitCamera();
 const distance = homeDistance * geometryUnit / viewport.s;
 const {azimuth, elevation, stretch = [1,1,1]} = view;
 const radius = distance * Math.cos(elevation);
 camera.position.set(radius * Math.cos(azimuth), radius * Math.sin(azimuth), distance * Math.sin(elevation));
 camera.lookAt(0,0,0);
 const {near, far} = perspectiveClip(distance);
 camera.near = near;
 camera.far = far;
 camera.setViewOffset(width,height,viewport.x * viewport.s,-viewport.y * viewport.s,width,height);
 camera.updateMatrixWorld();

 const warped = ([x,y,z]: Point3) => new THREE.Vector3(x*stretch[0],y*stretch[1],z*stretch[2]);
 const screen = new THREE.Vector3();
 const projectVector = (vector: THREE.Vector3): PlanePoint => {
  const p = screen.copy(vector).project(camera);
  return [p.x*width/2,-p.y*height/2];
 };
 const matrix = camera.matrixWorldInverse.elements;
 const depth = ({x,y,z}: THREE.Vector3) => -(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14]);
 function project(point: Point3): PlanePoint {
  const vector = warped(point);
  const z = depth(vector);
  return z >= near && z <= far ? projectVector(vector) : [NaN,NaN];
 }
 function unproject([x,y]: PlanePoint, plane: DrawingPlane): PlanePoint | null {
  const origin = warped(plane.origin);
  const u = warped(plane.u),v = warped(plane.v);
  const normal = new THREE.Vector3().crossVectors(u,v);
  const ray = new THREE.Vector3(x*2/width,-y*2/height,.5).unproject(camera).sub(camera.position).normalize();
  const denominator = normal.dot(ray);
  if(Math.abs(denominator) <= normal.length()*1e-7)return null;
  const length = normal.dot(origin.clone().sub(camera.position)) / denominator;
  const intersection = camera.position.clone().addScaledVector(ray,length);
  const z = depth(intersection);
  if(z < near || z > far || !Number.isFinite(z))return null;
  const local = intersection.sub(origin).divide(new THREE.Vector3(...stretch));
  return [local.dot(new THREE.Vector3(...plane.u)),local.dot(new THREE.Vector3(...plane.v))];
 }
 function canIntersect(plane: DrawingPlane) {
  const normal=warped(plane.u).cross(warped(plane.v));
  return Math.abs(normal.dot(camera.position.clone().sub(warped(plane.origin))))>normal.length()*near*1e-7;
 }
 function projectPath(points: Point3[], closed = false, infinite?: 'line'|'ray') {
  const vectors = points.map(warped), depths = vectors.map(depth);
  if(infinite){
   const [a,b]=vectors,[za,zb]=depths;
   const slope=zb-za;
   if(slope===0){
    if(za<near||za>far)return [];
    const [p,q]=vectors.map(projectVector);
    const span=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(!span)return [];
    const t=(Math.hypot(...p)+Math.hypot(width,height))/span;
    return [{points:[projectVector(a.clone().lerp(b,infinite==='line'?-t:0)),projectVector(a.clone().lerp(b,t))],closed:false}];
   }
   const first=(near-za)/slope,last=(far-za)/slope;
   const lower=Math.max(infinite==='ray'?0:-Infinity,Math.min(first,last)),upper=Math.max(first,last);
   if(lower>upper)return [];
   return [{points:[projectVector(a.clone().lerp(b,lower)),projectVector(a.clone().lerp(b,upper))],closed:false}];
  }
  if(depths.every(z => z >= near && z <= far))return [{points:vectors.map(projectVector),closed}];
  const paths: {points: PlanePoint[]; closed: boolean}[] = [];
  let run: PlanePoint[] = [];
  for(let i=1;i<vectors.length+Number(closed);i++){
   const j=i%vectors.length, a=vectors[i-1], b=vectors[j], za=depths[i-1], zb=depths[j];
   if((za<near&&zb<near)||(za>far&&zb>far)){run=[];continue;}
   const clipped = (p: THREE.Vector3,z: number) => z>=near&&z<=far?p:a.clone().lerp(b,((z<near?near:far)-za)/(zb-za));
   if(!run.length){run=[projectVector(clipped(a,za))];paths.push({points:run,closed:false});}
   run.push(projectVector(clipped(b,zb)));
   if(zb<near||zb>far)run=[];
  }
  return paths;
 }
 return {camera,distance,stretch,project,projectPath,unproject,canIntersect,
  planePath:(points:PlanePoint[],plane:DrawingPlane,closed:boolean)=>projectPath(points.map(point=>worldOnPlane(point,plane)),closed)};
}
