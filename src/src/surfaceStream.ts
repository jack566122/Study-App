import type {MathObject} from './model';
import {generateSurface,type SurfaceFrame,type SurfacePlan} from './surfaceLod';
export type SurfaceJob={id:number;plan:SurfacePlan};
// Do not cancel every camera event: an in-flight frame must get a chance to
// publish. Only one latest successor is retained, preventing starvation.
export class SurfaceQueue{
 running:SurfaceJob|null=null;pending:SurfaceJob|null=null;published='';private sequence=0;
 request(plan:SurfacePlan):SurfaceJob|null{
  if(this.running){this.pending=this.running.plan.key===plan.key?null:{id:++this.sequence,plan};return null;}
  if(this.published===plan.key)return null;
  return this.running={id:++this.sequence,plan};
 }
 finish(id:number):SurfaceJob|null{
  if(!this.running||id!==this.running.id)return null;
  this.published=this.running.plan.key;this.running=null;
  const next=this.pending;this.pending=null;
  return next&&next.plan.key!==this.published?(this.running=next):null;
 }
}
export function createSurfaceStream(objects:MathObject[],publish:(frames:SurfaceFrame[],plan:SurfacePlan)=>void,fail:(message:string,plan?:SurfacePlan)=>void){
 if(!objects.length)return {request:(_plan:SurfacePlan)=>{},updateObjects:(_objects:MathObject[])=>{},dispose:()=>{}};
 let alive=true,worker:Worker|null=null,timer:ReturnType<typeof setTimeout>|undefined;
 const queue=new SurfaceQueue();let latest:SurfacePlan|null=null,version=0,runningVersion=0;
 function fallback(job:SurfaceJob){
  const work=objects.map(o=>generateSurface(o,job.plan)),frames:SurfaceFrame[]=[];let index=0;
  function tick(){
   if(!alive)return;
   const start=performance.now();
   try{
    while(index<work.length){const next=work[index].next();if(next.done){frames.push(next.value);index++;}if(performance.now()-start>4)break;}
    if(index<work.length){timer=setTimeout(tick,0);return;}
    complete(job.id,frames);
   }catch(e){complete(job.id,undefined,(e as Error).message);}
  }timer=setTimeout(tick,0);
 }
 function send(job:SurfaceJob){runningVersion=version;if(worker)worker.postMessage({...job,objects});else fallback(job);}
 function complete(id:number,frames?:SurfaceFrame[],error?:string){
  if(!alive||queue.running?.id!==id)return;
  if(runningVersion===version&&latest&&(queue.running.plan.epoch??0)===(latest.epoch??0)){
   if(frames)publish(frames,queue.running.plan);else if(error)fail(error,queue.running.plan);
  }
  const next=queue.finish(id);if(next)send(next);
 }
 try{
  worker=new Worker(new URL('./surface.worker.ts',import.meta.url),{type:'module'});
  worker.onmessage=e=>complete(e.data.id,e.data.frames,e.data.error);
  worker.onerror=e=>{e.preventDefault();worker?.terminate();worker=null;const job=queue.running;if(alive&&job)fallback(job);};
 }catch{worker=null;}
 return {request:(plan:SurfacePlan)=>{if(!alive)return;latest=plan;const next=queue.request(plan);if(next)send(next);},
  updateObjects:(next:MathObject[])=>{objects=next;version++;latest=null;queue.pending=null;queue.published='';},
  dispose:()=>{alive=false;worker?.terminate();clearTimeout(timer);}};
}
