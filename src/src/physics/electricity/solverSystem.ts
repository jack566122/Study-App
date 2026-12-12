import { nonlinear, parameter, positive, semiconductor, source, sourceValue, type TerminalLaw } from './devices';
import type { Part } from './model';
import { solveMatrix } from './matrix';
import { capacitorLoops, inductorCutset, type Equation } from './solverInitial';
import { Union, type Device, type Network } from './solverTopology';

export interface Complex { re:number; im:number }
export interface Reading { voltage:number; current:number; power:number; energy?:number; pinCurrents:number[] }
export interface Solution { time:number; nodes:Record<string,number>; parts:Record<string,Reading>; warnings:string[] }
export interface ACReading { voltage:Complex; current:Complex; pinCurrents:Complex[] }
export interface ACSolution { frequency:number; nodes:Record<string,Complex>; parts:Record<string,ACReading>; warnings:string[] }
const ph = (re=0,im=0):Complex => ({re,im});
const minus = (a:Complex,b:Complex) => ph(a.re-b.re,a.im-b.im);
const linear = (a:Complex,x:Complex,b:Complex) => ph(a.re*x.re-a.im*x.im+b.re,a.re*x.im+a.im*x.re+b.im);
const finite = (q:Complex) => Number.isFinite(q.re) && Number.isFinite(q.im);
export type Analysis = {mode:'dc';time:0} | {mode:'initial';time:number;state?:Solution} |
  {mode:'time';time:number; step:number; previous:Solution} |
  {mode:'ac';time:0;frequency:number;inputId?:string;bias?:Solution};
// For a branch with an unknown current: V = gain*I + offset.
// All other branches use I = gain*V + offset, positive from first pin to second.
export interface Branch { device:Device; a:number; b:number; gain:Complex; offset:Complex; index:number }
interface System {net:Network; branches:Branch[]; semis:Device[]; size:number; ctx:Analysis; initialEquations:Equation[]}
function excitation(part:Part,ctx:Analysis):Complex {
  if(ctx.mode!=='ac') return ph(sourceValue(part,ctx.time,ctx.mode==='dc'));
  if(ctx.inputId && ctx.inputId!==part.id) return ph();
  const defaultAmplitude=part.kind==='ac'||part.kind==='signal' ? parameter(part,'value',1) : ctx.inputId ? 1 : 0;
  const amplitude=parameter(part,'acAmplitude',defaultAmplitude);
  const phase=parameter(part,'phase',0)*Math.PI/180;
  return ph(amplitude*Math.cos(phase),amplitude*Math.sin(phase));
}
function makeSystem(net:Network,ctx:Analysis):System {
  const branches:Branch[]=[], semis:Device[]=[];
  let size=net.count;
  for (const device of net.devices) {
    const p=device.part, kind=p.kind;
    const add=(impedance:boolean,a:number,b:number,gain=ph(),offset=ph())=>{
      branches.push({device,a,b,gain,offset,index:impedance ? size++ : -1});
    };
    const resistance=(a:number,b:number,ohms:number)=>{
      if (ohms===0) add(true,a,b);
      else add(false,a,b,ph(1/ohms));
    };
    if(source(p)) add(kind!=='current',0,1,ph(),excitation(p,ctx));
    else if(nonlinear(p)) semis.push(device);
    else if(kind==='resistor'||kind==='lamp') resistance(0,1,parameter(p,'value',1000,0));
    else if(kind==='pot') {
      const r=positive(p,'value',1000), fraction=parameter(p,'position',.5,0,1);
      resistance(0,2,r*fraction); resistance(2,1,r*(1-fraction));
    } else if(kind==='capacitor' || kind==='inductor') {
      const c=kind==='capacitor', value=positive(p,'value',c?1e-6:.01);
      if(ctx.mode==='dc') { if(!c) add(true,0,1); }
      else if(ctx.mode==='ac') add(!c,0,1,ph(0,2*Math.PI*ctx.frequency*value));
      else if(ctx.mode==='initial') {
        const saved=ctx.state?.parts[p.id];
        add(c,0,1,ph(),ph(saved ? (c?saved.voltage:saved.current) : parameter(p,'initial',0)));
      }
      else {
        const last=ctx.previous.parts[p.id];
        if(!last) throw new Error('储能元件已变更，请重新初始化电路');
        const coefficient=2*value/ctx.step;
        const memory=c ? -coefficient*last.voltage-last.current : -coefficient*last.current-last.voltage;
        add(!c,0,1,ph(coefficient),ph(memory));
      }
    } else if(kind==='ammeter') add(true,0,1);
    else if(kind==='spdt') add(true,0,Number(p.p.closed)?2:1);
    else if((kind==='spst'||kind==='button') && Number(p.p.closed)) add(true,0,1);
  }
  return {net,ctx,branches,semis,size,initialEquations:[]};
}

/** Check connectivity without numerical leaks. Voltage constraints retain their exact drop. */
function inspect(sys:System) {
  const {net,branches,semis,ctx}=sys, ground=net.count, u=new Union(ground+1);
  const at=(node:number)=>node===-1?ground:node;
  const ideal:{to:number; drop:Complex}[][]=Array.from({length:ground+1},()=>[]);
  for(const b of branches) {
    const a=at(b.device.nodes[b.a]), k=at(b.device.nodes[b.b]);
    if (b.index>=0 || b.gain.re!==0 || b.gain.im!==0) u.join(a,k);
    if (b.index<0 || b.gain.re!==0 || b.gain.im!==0) continue;
    if(a===k && (b.offset.re || b.offset.im)) throw new Error(b.device.part.id+' 两端短路，与指定电压冲突');
    ideal[a].push({to:k,drop:b.offset});
    ideal[k].push({to:a,drop:ph(-b.offset.re,-b.offset.im)});
  }
  for(const {part,nodes} of semis) {
    if(part.kind==='nmos'||part.kind==='pmos') u.join(at(nodes[0]),at(nodes[2]));
    else for(let i=1;i<nodes.length;i++) u.join(at(nodes[0]),at(nodes[i]));
  }
  const visited:(Complex|undefined)[]=Array(ground+1);
  for(let start=0;start<=ground;start++) {
    if(visited[start]) continue;
    const queue=[start]; visited[start]=ph();
    let edges=0;
    for(let i=0;i<queue.length;i++) {
      const id=queue[i];
      edges+=ideal[id].length;
      for(const {to,drop} of ideal[id]) {
        const proposed=minus(visited[id]!,drop), old=visited[to];
        if(!old) {visited[to]=proposed;queue.push(to);continue;}
        const tolerance=1e-12*(1+Math.hypot(proposed.re,proposed.im,old.re,old.im));
        if(Math.hypot(proposed.re-old.re,proposed.im-old.im)>tolerance)
          throw new Error((ctx.mode==='initial'?'初始条件或':'')+'理想电压约束冲突，请检查电源、短路及参数');
      }
    }
    if(edges/2>=queue.length && ctx.mode!=='initial') throw new Error('理想电压支路构成闭环，支路电流无法唯一确定');
  }
  if(ctx.mode==='initial') sys.initialEquations=capacitorLoops(branches,ground,ctx.time);
  const injection=Array.from({length:ground+1},()=>ph());
  const injectionScale=new Float64Array(ground+1);
  for(const b of branches) {
    if(b.index>=0 || b.gain.re || b.gain.im) continue;
    const a=u.root(at(b.device.nodes[b.a])), k=u.root(at(b.device.nodes[b.b]));
    if(a===k) continue;
    injection[a].re+=b.offset.re; injection[a].im+=b.offset.im;
    injection[k].re-=b.offset.re; injection[k].im-=b.offset.im;
    const magnitude=Math.hypot(b.offset.re,b.offset.im);
    injectionScale[a]+=magnitude; injectionScale[k]+=magnitude;
  }
  const checked=new Set<number>();
  for(let i=0;i<ground;i++) {
    const root=u.root(i);
    if(root===u.root(ground)||checked.has(root)) continue;
    checked.add(root);
    if(Math.hypot(injection[root].re,injection[root].im)>16*Number.EPSILON*injectionScale[root]) {
      throw new Error(net.names[i]+' 的电流没有返回路径，请检查开路或电感初始电流');
    }
    if(ctx.mode==='initial') {
      const equation=inductorCutset(branches,u,ground,i,ctx.time);
      if(equation) {sys.initialEquations.push(equation);continue;}
    }
    throw new Error(net.names[i]+' 所在节点浮空，请补全到参考地的电气通路');
  }
}

function pinValue(x:ArrayLike<number>,node:number) { return node<0 ? 0 : x[node]; }
function matrixSolve(sys:System, laws:TerminalLaw[], guess:Float64Array, gmin:number) {
  const {size,branches,semis,ctx}=sys, ac=ctx.mode==='ac';
  const n=ac?size*2:size, rhs=new Float64Array(n);
  const matrix=Array.from({length:n},()=>new Float64Array(n));
  const add=(row:number,col:number,re:number,im=0)=>{
    if(row<0||col<0) return;
    matrix[row][col]+=re;
    if(ac) {
      matrix[row+size][col+size]+=re;
      matrix[row+size][col]+=im; matrix[row][col+size]-=im;
    }
  };
  const load=(row:number,re:number,im=0)=>{
    if(row<0) return;
    rhs[row]+=re; if(ac) rhs[row+size]+=im;
  };
  for(const branch of branches) {
    const {device,gain,offset,index}=branch;
    const a=device.nodes[branch.a], b=device.nodes[branch.b];
    if(index>=0) {
      add(a,index,1); add(b,index,-1); add(index,a,1); add(index,b,-1);
      add(index,index,-gain.re,-gain.im); load(index,offset.re,offset.im);
    } else {
      add(a,a,gain.re,gain.im); add(a,b,-gain.re,-gain.im);
      add(b,a,-gain.re,-gain.im); add(b,b,gain.re,gain.im);
      load(a,-offset.re,-offset.im);load(b,offset.re,offset.im);
    }
  }
  semis.forEach((d,i)=>{
    const law=laws[i];
    law.derivatives.forEach((row,k)=>{
      let intercept=law.currents[k];
      row.forEach((g,j)=>{
        add(d.nodes[k],d.nodes[j],g);
        if(!ac) intercept-=g*pinValue(guess,d.nodes[j]);
      });
      if(!ac) load(d.nodes[k],-intercept);
    });
  });
  if(gmin>0) for(let i=0;i<sys.net.count;i++) add(i,i,gmin);
  for(const eq of sys.initialEquations) {
    matrix[eq.row].fill(0);
    for(const [column,factor] of eq.terms) matrix[eq.row][column]+=factor;
    rhs[eq.row]=eq.rhs;
  }
  return solveMatrix(matrix,rhs);
}
const lawsAt=(sys:System,x:Float64Array) => sys.semis.map(d=>semiconductor(d.part,d.nodes.map(n=>pinValue(x,n))));

/** Limit forward junction voltage increases, allowing large reverse-bias/supply moves. */
function damping(sys:System,old:Float64Array,x:Float64Array) {
  let scale=1;
  for(const {nodes,part} of sys.semis) {
    const direction=(part.kind==='pnp'||part.kind==='pmos')?-1:1;
    const limit=(a:number,b:number,sign=direction,knee=0)=>{
      const before=sign*(pinValue(old,nodes[a])-pinValue(old,nodes[b]))-knee;
      const after=sign*(pinValue(x,nodes[a])-pinValue(x,nodes[b]))-knee;
      const allowance=.15 + Math.max(0,-before);
      if(after-before>allowance) scale=Math.min(scale,allowance/(after-before));
    };
    if(part.kind==='npn'||part.kind==='pnp') {limit(1,2);limit(1,0);}
    else if(part.kind==='nmos'||part.kind==='pmos') limit(2,0);
    else {limit(0,1);if(part.kind==='zener') limit(1,0,1,Number(part.p.value));}
  }
  return scale;
}
function initialGuess(sys:System):Float64Array {
  const {ctx}=sys, previous=ctx.mode==='time'?ctx.previous:ctx.mode==='ac'?ctx.bias:undefined;
  const guess=new Float64Array(sys.size);
  if(previous) sys.net.names.forEach((name,i)=>{guess[i]=previous.nodes[name]||0;});
  return guess;
}
function solveSystem(sys:System) {
  let x=initialGuess(sys);
  if(sys.ctx.mode==='ac' || !sys.semis.length) return matrixSolve(sys,lawsAt(sys,x),x,0);
  const newton=(gmin:number)=>{
    for(let iteration=0;iteration<100;iteration++) {
      const next=matrixSolve(sys,lawsAt(sys,x),x,gmin);
      const scale=damping(sys,x,next);
      let converged=true;
      for(let i=0;i<next.length;i++) {
        const delta=next[i]-x[i];
        if(Math.abs(delta)>1e-11+1e-9*Math.max(Math.abs(x[i]),Math.abs(next[i]))) converged=false;
        x[i]+=scale*delta;
      }
      if(converged) return;
    }
    throw new Error('非线性迭代未收敛，请检查偏置、元件参数或减小时间步长');
  };
  try {newton(0);}
  catch {
    // A temporarily off channel can make the very first Jacobian singular.
    // Continuation only supplies a starting guess; the final circuit has no added shunt.
    x=initialGuess(sys);
    for(const gmin of [1e-6,1e-9,0]) newton(gmin);
  }
  return x;
}

function sourceHasReturn(sys:System,device:Device):boolean {
  const ground=sys.net.count, graph=new Union(ground+1);
  const index=(n:number)=>n<0?ground:n;
  for(const branch of sys.branches) {
    if(branch.device===device) continue;
    if(branch.index<0 && !(branch.gain.re||branch.gain.im||branch.offset.re||branch.offset.im)) continue;
    graph.join(index(branch.device.nodes[branch.a]),index(branch.device.nodes[branch.b]));
  }
  for(const d of sys.semis) {
    graph.join(index(d.nodes[0]),index(d.nodes.at(-1)!));
    if(d.part.kind==='npn'||d.part.kind==='pnp') graph.join(index(d.nodes[0]),index(d.nodes[1]));
  }
  return graph.root(index(device.nodes[0]))===graph.root(index(device.nodes[1]));
}

export function calculate(net:Network,ctx:Analysis):Solution|ACSolution {
  const sys=makeSystem(net,ctx);
  inspect(sys);
  const x=solveSystem(sys), ac=ctx.mode==='ac';
  const value=(i:number):Complex=>i===-2?ph(NaN,NaN):i<0?ph():ph(x[i],ac?x[i+sys.size]:0);
  const currents=new Map<Device,Complex[]>();
  net.devices.forEach(d=>currents.set(d,d.nodes.map(()=>ph())));
  for(const b of sys.branches) {
    const pins=currents.get(b.device)!;
    const voltage=minus(value(b.device.nodes[b.a]),value(b.device.nodes[b.b]));
    const i=b.index>=0?value(b.index):linear(b.gain,voltage,b.offset);
    pins[b.a].re+=i.re; pins[b.a].im+=i.im; pins[b.b].re-=i.re; pins[b.b].im-=i.im;
  }
  const bias=ac?initialGuess(sys):x;
  lawsAt(sys,bias).forEach((law,i)=>{
    const d=sys.semis[i];
    const pins=ac ? law.derivatives.map(row=>row.reduce((sum,g,j)=>linear(ph(g),value(d.nodes[j]),sum),ph())) :
      law.currents.map(i=>ph(i));
    currents.set(d,pins);
  });
  const nodes:Record<string,number>={}, parts:Record<string,Reading>={}, warnings=[...net.warnings];
  const phasors:Record<string,Complex>={}, acParts:Record<string,ACReading>={};
  for(const d of net.devices) {
    const {part,nodes:terminals}=d, pins=currents.get(d)!, v=terminals.map(value);
    terminals.forEach((_,k)=>{const name=part.id+':'+k;if(ac) phasors[name]=v[k];else nodes[name]=v[k].re;});
    const ref=part.kind==='scope'||['npn','pnp','nmos','pmos'].includes(part.kind)?2:
      part.kind==='spdt' && Number(part.p.closed)?2:1;
    const voltage=v.length===1?v[0]:minus(v[0],v[ref]), current=pins[0];
    if(source(part) && part.kind!=='current' && current.re===0 && current.im===0 && !sourceHasReturn(sys,d))
      warnings.push(part.id+' 没有形成负载回路，电源开路');
    if(ac) acParts[part.id]={voltage,current,pinCurrents:pins};
    else {
      const reference=v.find(q=>Number.isFinite(q.re))?.re??0;
      const power=pins.reduce((sum,i,k)=>i.re===0?sum:sum+i.re*(v[k].re-reference),0);
      const reading:Reading={voltage:voltage.re,current:current.re,power,pinCurrents:pins.map(q=>q.re)};
      if(part.kind==='capacitor'||part.kind==='inductor')
        reading.energy=.5*Number(part.p.value)*(part.kind==='capacitor'?voltage.re:current.re)**2;
      if(!Number.isFinite(power)||!Number.isFinite(reading.energy??0)) throw new Error(part.id+' 的功率或储能超出有效数值范围');
      parts[part.id]=reading;
    }
    if(!pins.every(finite)) throw new Error(part.id+' 支路电流超出有效数值范围');
  }
  return ctx.mode==='ac'?{frequency:ctx.frequency,nodes:phasors,parts:acParts,warnings}:
    {time:ctx.time,nodes,parts,warnings};
}
