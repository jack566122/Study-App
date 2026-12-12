import {useEffect,useRef,useState} from 'react';
import {complexDefinitionKey,createComplexRenderer,reuseComplexFrame,type ComplexFrame,type ComplexFrameInput} from './complexRenderFrame';

type Job={id:number;input:ComplexFrameInput;revision:number};
type Snapshot={frame:ComplexFrame;revision:number};

export function useComplexRender(input:ComplexFrameInput|undefined){
 const key=input?complexDefinitionKey(input):'';
 const revision=useRef({key,number:0});
 if(revision.current.key!==key)revision.current={key,number:revision.current.number+1};
 const latest=useRef(input);latest.current=input;
 const [snapshot,setSnapshot]=useState<Snapshot>();
 const [failure,setFailure]=useState<{revision:number;message:string}>();
 const frameRef=useRef<Snapshot>(undefined);
 const schedule=useRef<()=>void>(()=>{});
 const enabled=!!input;
 useEffect(()=>{
  if(!enabled)return;
  let id=0,worker:Worker|undefined,running:Job|undefined,animation=0,closed=false;
  let timeout:ReturnType<typeof setTimeout>|undefined,fallback:ReturnType<typeof createComplexRenderer>|undefined;
  const current=(job:Job)=>!closed&&job.revision===revision.current.number;
  function finish(job:Job,frame?:ComplexFrame,error?:string){
   running=undefined;
   if(current(job)){
    if(frame){
     const next={frame,revision:job.revision};
     frameRef.current=next;setSnapshot(next);setFailure(undefined);
    }else setFailure({revision:job.revision,message:error??'映射绘图未完成。'});
   }
   if(latest.current!==job.input)request();
  }
  function submit(){
   const value=latest.current,previous=frameRef.current,rev=revision.current.number;
   if(closed||running||!value||previous?.revision===rev&&reuseComplexFrame(previous.frame,value))return;
   const job={input:value,id:++id,revision:rev};
   running=job;
   if(worker){worker.postMessage({id:job.id,input:job.input});return;}
   timeout=setTimeout(()=>{
    if(closed)return;
    if(!current(job)){finish(job);return;}
    try{fallback??=createComplexRenderer();finish(job,fallback(job.input));}
    catch(error){finish(job,undefined,(error as Error).message);}
   },0);
  }
  function request(){
   if(!closed&&!running&&!animation)animation=requestAnimationFrame(()=>{animation=0;submit();});
  }
  try{
   worker=new Worker(new URL('./complexRender.worker.ts',import.meta.url),{type:'module'});
   worker.onmessage=({data}:{data:{id:number;frame?:ComplexFrame;error?:string}})=>{
    const job=running;
    if(!closed&&job?.id===data.id)finish(job,data.frame,data.error);
   };
   worker.onerror=event=>{
    event.preventDefault();
    worker?.terminate();worker=undefined;running=undefined;request();
   };
  }catch{/* Older WebViews retain the same renderer without a Worker. */}
  schedule.current=request;
  request();
  return ()=>{
   closed=true;schedule.current=()=>{};worker?.terminate();
   clearTimeout(timeout);cancelAnimationFrame(animation);
  };
 },[enabled]);
 useEffect(()=>schedule.current(),[input]);
 const frame=snapshot?.revision===revision.current.number?snapshot.frame:undefined;
 const error=failure?.revision===revision.current.number?failure.message:undefined;
 return {frame,error,ready:!!input&&!!frame&&reuseComplexFrame(frame,input)};
}
