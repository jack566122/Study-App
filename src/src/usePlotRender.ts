import {useEffect,useMemo,useRef,useState} from 'react';
import {createPlotRenderer,plotSignature,reprojectFrame,type PlotFrame,type PlotFrameInput} from './plotRenderer';
import {plotDefinition,compatiblePlotFrame,acceptPlotFrame,settledPlotFrame,type PlotEpoch,type PlotFrameStamp,type PlotSnapshot} from './plotFrameState';

type Job={input:PlotFrameInput;stamp:PlotFrameStamp};
export function usePlotRender(input:PlotFrameInput){
 const signature=useMemo(()=>plotSignature(input.objects,input.view,input.anchors),[input.objects,input.view,input.anchors]);
 const definition=useMemo(()=>plotDefinition(input),[input.objects,input.view,input.anchors]);
 const epoch=useRef<PlotEpoch>({definition,epoch:0});
 if(epoch.current.definition!==definition)epoch.current={definition,epoch:epoch.current.epoch+1};
 const latest=useRef(input);latest.current=input;
 const [snapshot,setSnapshot]=useState<PlotSnapshot|null>(null),[error,setError]=useState('');
 const request=useRef<(value:PlotFrameInput)=>void>(()=>{}),sequence=useRef(0),animation=useRef(0);
 const enabled=(input.view==='2d'||input.view==='polar')&&input.objects.some(o=>o.visible);
 useEffect(()=>{
  if(!enabled){request.current=()=>{};return;}
  let active=true,inFlight:Job|null=null,queued:Job|null=null,worker:Worker|null=null,fallback=false;
  let fallbackRender:ReturnType<typeof createPlotRenderer>|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const owns=(job:Job)=>active&&job.stamp.epoch===epoch.current.epoch&&job.stamp.definition===epoch.current.definition;
  function publish(job:Job,frame:PlotFrame){
   if(!owns(job))return;
   const next={stamp:job.stamp,frame};
   setSnapshot(previous=>acceptPlotFrame(next,epoch.current,previous)?next:previous);setError('');
  }
  function finish(){inFlight=null;const next=queued;queued=null;if(next)send(next);}
  function send(job:Job){
   if(!owns(job))return;
   if(inFlight){queued=job;return;}inFlight=job;
   if(worker&&!fallback){worker.postMessage({id:job.stamp.id,input:job.input});return;}
   // Keep the same compatibility renderer for WebViews without module Workers.
   timer=setTimeout(()=>{
    if(!active)return;
    try{fallbackRender??=createPlotRenderer();publish(job,fallbackRender(job.input));}
    catch(e){if(owns(job))setError((e as Error).message);}finally{finish();}
   },0);
  }
  function enqueue(value:PlotFrameInput){
   send({input:value,stamp:{...epoch.current,id:++sequence.current,signature:plotSignature(value.objects,value.view,value.anchors)}});
  }
  try{
   worker=new Worker(new URL('./plot.worker.ts',import.meta.url),{type:'module'});
   worker.onmessage=event=>{
    const job=inFlight;if(!active||!job||event.data.id!==job.stamp.id)return;
    if(event.data.frame)publish(job,event.data.frame);else if(owns(job))setError(event.data.error??'绘图未完成');finish();
   };
   worker.onerror=event=>{event.preventDefault();if(!active)return;worker?.terminate();worker=null;fallback=true;inFlight=null;queued=null;enqueue(latest.current);};
  }catch{fallback=true;}
  request.current=enqueue;
  return()=>{active=false;request.current=()=>{};worker?.terminate();clearTimeout(timer);cancelAnimationFrame(animation.current);animation.current=0;};
 },[enabled]);
 // Frame scheduling, not a quiet-period debounce: rapid slider events coalesce to
 // the latest value once per animation frame while one render stays in flight.
 useEffect(()=>{
  if(enabled&&!animation.current)animation.current=requestAnimationFrame(()=>{animation.current=0;request.current(latest.current);});
 },[enabled,signature,input.camera,input.size,input.selected]);
 const valid=enabled&&compatiblePlotFrame(snapshot,epoch.current),frame=valid?snapshot!.frame:null;
 const transform=frame?reprojectFrame(frame,input):{scale:1,scaleY:1,x:0,y:0};
 return {coverages:frame?.coverages??{},densities:frame?.densities??{},periods:frame?.periods??{},paths:frame?.paths??{},regions:frame?.regions??{},errors:error?[error]:frame?.errors??[],transform,ready:!enabled||settledPlotFrame(snapshot,input,epoch.current),baseCamera:frame?.camera??null};
}
