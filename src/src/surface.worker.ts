import {generateSurface,type SurfacePlan} from './surfaceLod';
import type {MathObject} from './model';
self.onmessage=(event:MessageEvent<{id:number;objects:MathObject[];plan:SurfacePlan}>)=>{
 const {id,objects,plan}=event.data;
 try{
  const frames=objects.map(object=>{const work=generateSurface(object,plan);let result=work.next();while(!result.done)result=work.next();return result.value;});
  self.postMessage({id,frames}, {transfer:frames.flatMap(f=>[f.positions.buffer,f.normals.buffer,f.shade.buffer,f.points.buffer])});
 }catch(e){self.postMessage({id,error:(e as Error).message});}
};
