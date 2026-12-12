import type * as THREE from 'three';
import type {CompiledPlot} from './plotRuntime';
import {mathematicalSurfaceView,type SurfaceAxis} from './surfaceView';
import {CHUNK_SIZE} from './spectatorChunkData';
// A no-hit look-ahead is not a mathematical intersection. In particular, a
// camera flying below a paraboloid must not stream a fictitious distant focus.
export function spectatorChunkView(camera:THREE.PerspectiveCamera,plots:CompiledPlot[],hint:number,size:{width:number;height:number},mobile:boolean,epoch:number,axes:SurfaceAxis[]=[]){
 // The established implicit extractor must retain its original focus/range.
 // Heightfield chunk coverage independently bounds its own XY footprint.
 const hasImplicit=plots.some(p=>p.kind==='implicit'||p.kind==='region');
 const previousFar=camera.far,view=mathematicalSurfaceView(camera,plots,hint,size,mobile,epoch,hasImplicit?null:axes);
 if(!hasImplicit&&!view.surfaceHits?.length){
  view.target=[camera.position.x,camera.position.y,camera.position.z];view.distance=hint;view.radius=hint*3;
  camera.near=Math.max(1e-5,hint*.02);camera.far=Math.max(previousFar,CHUNK_SIZE*16,hint*12);camera.updateProjectionMatrix();camera.updateMatrixWorld();
 }
 return view;
}
