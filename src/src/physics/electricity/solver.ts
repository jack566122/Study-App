import { type Circuit } from './model';
import { nonlinear, parameter, source, waveType } from './devices';
import { calculate, type ACSolution, type Solution } from './solverSystem';
import { compileNetwork, type Network } from './solverTopology';
export type { Complex, ACReading, ACSolution, Reading, Solution } from './solverSystem';

export function solveDC(scene:Circuit):Solution {
  return calculate(compileNetwork(scene),{mode:'dc',time:0}) as Solution;
}
function initial(net:Network,time=0,state?:Solution):Solution {
  return calculate(net,{mode:'initial',time,state}) as Solution;
}
export function initializeTransient(scene:Circuit,previous?:Solution):Solution {
  return initial(compileNetwork(scene),previous?.time??0,previous);
}
/** A reusable bias point for sweeps over the same, unedited circuit. */
export function prepareAC(scene:Circuit,inputId?:string) {
  const net=compileNetwork(scene);
  if(inputId && !scene.parts.some(p=>p.id===inputId && source(p))) throw new Error('请选择独立电源作为扫频输入');
  const bias=scene.parts.some(nonlinear)?calculate(net,{mode:'dc',time:0}) as Solution:undefined;
  return (frequency:number):ACSolution=>{
    if(!Number.isFinite(frequency) || frequency<=0) throw new Error('交流分析频率必须为有限正数');
    return calculate(net,{mode:'ac',time:0,frequency,inputId,bias}) as ACSolution;
  };
}
export function solveAC(scene:Circuit,frequency:number,inputId?:string):ACSolution {
  return prepareAC(scene,inputId)(frequency);
}
const timeEpsilon=(a:number,b:number)=>8*Number.EPSILON*Math.max(Number.MIN_VALUE,Math.abs(a),Math.abs(b));

function nextWaveBoundary(scene:Circuit,from:number,to:number) {
  let event=Infinity;
  for(const p of scene.parts) {
    const wave=waveType(p);
    if(!source(p)||(wave!=='pulse'&&wave!=='square')) continue;
    const f=parameter(p,'frequency',50,0), phase=parameter(p,'phase',0)/360;
    const duty=parameter(p,'duty',.5,0,1);
    if(f===0 || duty===0 || duty===1) continue;
    for(const fraction of [0,duty]) {
      let cycle=Math.floor(from*f+phase-fraction);
      let edge=(cycle+fraction-phase)/f;
      if(edge<=from+timeEpsilon(from,1/f)) edge=(++cycle+fraction-phase)/f;
      if(edge<=from+timeEpsilon(from,1/f)) edge=(cycle+1+fraction-phase)/f;
      if(edge<=to+timeEpsilon(to,1/f)) event=Math.min(event,Math.min(edge,to));
    }
  }
  return event;
}
export function stepCircuit(scene:Circuit,previous:Solution|null,dt:number):Solution {
  return advanceTransient(scene,compileNetwork(scene),previous,dt);
}
/** A worker keeps the same netlist until an edit or a switch changes the circuit. */
export function prepareTransient(scene:Circuit) {
  const net=compileNetwork(scene);
  return {
    initial:(previous?:Solution)=>initial(net,previous?.time??0,previous),
    step:(previous:Solution,dt:number)=>advanceTransient(scene,net,previous,dt),
  };
}
function advanceTransient(scene:Circuit,net:Network,previous:Solution|null,dt:number):Solution {
  if(!Number.isFinite(dt)||dt<=0) throw new Error('时间步长必须为有限正数');
  let state=previous ?? initial(net);
  const end=state.time+dt, storage=scene.parts.filter(p=>p.kind==='capacitor'||p.kind==='inductor');
  if(!Number.isFinite(end) || end===state.time) throw new Error('时间步长超出数值分辨率');
  if(!storage.length) return calculate(net,{mode:'time',time:end,step:dt,previous:state}) as Solution;
  // Bound smooth-source phase advance as well as the storage truncation error:
  // endpoint-only estimates otherwise alias a whole number of signal periods.
  let maxStep=dt;
  for(const p of scene.parts) if(source(p) && waveType(p)!=='dc') {
    const f=parameter(p,'frequency',50,0);
    if(f>0) maxStep=Math.min(maxStep,1/(16*f));
  }
  let h=maxStep;
  for(let attempts=0;state.time<end;attempts++) {
    if(attempts>4096) throw new Error('时间区间内变化过快，请减小采样步长');
    const edge=nextWaveBoundary(scene,state.time,end), stop=Math.min(edge,end);
    h=Math.min(h,maxStep,stop-state.time);
    if(!(h>0) || state.time+h===state.time) throw new Error('瞬态步长过小，无法在当前时间分辨');
    const t=state.time+h;
    const hitsEdge=Number.isFinite(edge) && Math.abs(t-edge)<=timeEpsilon(t,edge);
    // Integrate up to the left-hand limit, then enforce the changed algebraic
    // conditions at the edge with continuous capacitor voltages/inductor currents.
    const sampleTime=hitsEdge ? t-Math.min(h/4,Math.max(h*1e-10,timeEpsilon(t,t))) : t;
    const advance=(from:Solution,step:number,time:number) => calculate(net,{mode:'time',time,step,previous:from}) as Solution;
    const whole=advance(state,h,sampleTime);
    const half=advance(state,h/2,state.time+h/2);
    const fine=advance(half,h/2,sampleTime);
    let error=0;
    for(const p of storage) {
      const key=p.kind==='capacitor'?'voltage':'current';
      const coarse=whole.parts[p.id][key], refined=fine.parts[p.id][key];
      const scale=(p.kind==='capacitor'?1e-7:1e-10)+1e-5*Math.max(Math.abs(state.parts[p.id][key]),Math.abs(refined));
      error=Math.max(error,Math.abs(refined-coarse)/(3*scale));
    }
    if(error<=1) {
      fine.time=Math.abs(t-stop)<=timeEpsilon(t,stop)?stop:t;
      state=hitsEdge?initial(net,fine.time,fine):fine;
    }
    h*=error===0?3:Math.max(.15,Math.min(3,.9/Math.cbrt(error)));
  }
  return state;
}
