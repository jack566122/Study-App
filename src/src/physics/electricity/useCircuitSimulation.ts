import {useEffect,useRef,useState} from 'react';
import type {Circuit} from './model';
import type {Solution} from './solver';
import type {SimulationBatch, SimulationRequest} from './transient.worker';

export type Mode='edit'|'running'|'paused';
export function useCircuitSimulation(circuit:Circuit,active:boolean,maxStep:number) {
  const [mode,setMode]=useState<Mode>('edit');
  const [history,setHistory]=useState<Solution[]>([]);
  const [error,setError]=useState('');
  const [single,setSingle]=useState(false);
  const latest=useRef<Solution|null>(null);
  const inputs=useRef({circuit,maxStep}); inputs.current={circuit,maxStep};
  function reset() {
    latest.current=null;setHistory([]);setError('');setSingle(false);setMode('edit');
  }
  function play(step=false) {
    setError(''); setSingle(step); setMode('running');
  }
  function pause() {
    if ((latest.current?.time ?? 0) > 0) setMode('paused');
    else reset();
  }
  useEffect(()=>{
    if(!active && mode==='running') pause();
    if(mode!=='running'||!active) return;
    const worker=new Worker(new URL('./transient.worker.ts',import.meta.url),{type:'module'});
    let frame=0, version=0, sent:Circuit|undefined, lastFrame=performance.now();
    function fail(message:string) {
      // A rejected start has no running state to preserve. Keep the circuit editable.
      pause();
      setError(message);
    }
    function request() {
      const {circuit:scene,maxStep:step}=inputs.current;
      const now=performance.now(), duration=single?step:Math.min(0.04,Math.max(step,(now-lastFrame)/1000));
      const msg:SimulationRequest={previous:latest.current,duration,maxStep:step,version:++version,single};
      if(scene!==sent) {msg.circuit=scene;sent=scene;}
      lastFrame=now; worker.postMessage(msg);
    }
    worker.onmessage=({data}:{data:SimulationBatch})=>{
      if(data.version!==version) return;
      if(sent===inputs.current.circuit) {
        if(data.samples.length) {
          latest.current=data.samples.at(-1)!;
          const limit=Math.max(64,Math.min(8192,Math.floor(36000/Math.max(1,sent!.parts.length))));
          setHistory(old=>[...old,...data.samples].slice(-limit));
        }
        if(data.error) {fail(data.error);return;}
        if(single && latest.current && latest.current.time>0) {setMode('paused');return;}
      }
      frame=requestAnimationFrame(request);
    };
    worker.onerror=()=>fail('仿真线程未能完成计算，请检查电路后再试');
    const visibility=()=>{if(document.hidden)pause();};
    document.addEventListener('visibilitychange',visibility);
    request();
    return ()=>{
      document.removeEventListener('visibilitychange',visibility);
      cancelAnimationFrame(frame);worker.terminate();
    };
  },[mode,single,active]);
  return {mode,history,error,play,reset,pause,dismiss:()=>setError('')};
}
