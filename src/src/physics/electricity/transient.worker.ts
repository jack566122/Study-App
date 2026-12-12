import {prepareTransient,type Solution} from './solver';
import {isSource,type Circuit} from './model';

export type SimulationRequest = {circuit?:Circuit; previous:Solution|null; duration:number; maxStep:number; version:number; single:boolean};
export type SimulationBatch = {version:number; samples:Solution[]; error?:string};
let circuit:Circuit;
let simulation:ReturnType<typeof prepareTransient>;
self.onmessage = ({data}:{data:SimulationRequest}) => {
  if (data.circuit) circuit=data.circuit;
  const samples:Solution[]=[];
  const batch:SimulationBatch={version:data.version,samples};
  try {
    if(data.circuit) simulation=prepareTransient(circuit);
    let last=data.previous;
    if(!last) { last=simulation.initial(); samples.push(last); }
    else if(data.circuit) last=simulation.initial(last);
    const frequency=Math.max(0,...circuit.parts.filter(p=>isSource(p.kind)&&p.p.wave!=='dc').map(p=>Number(p.p.frequency)));
    const interval=Math.min(data.maxStep,frequency>0 ? 1/(40*frequency) : Infinity);
    if(!Number.isFinite(interval)||interval<=0) throw new Error('采样步长或电源频率无效');
    const target=last.time+(data.single?interval:data.duration), start=performance.now();
    // Back-pressure slows simulated time on expensive circuits; never skip physical time to catch up.
    while(last.time<target && samples.length<64 && (samples.length===0 || performance.now()-start<12)) {
      const next=simulation.step(last,Math.min(interval,target-last.time));
      if(!(next.time>last.time)) throw new Error('步长低于当前仿真时间的数值分辨率');
      samples.push(next); last=next;
    }
  } catch(e) { batch.error=e instanceof Error?e.message:String(e); }
  self.postMessage(batch);
};
