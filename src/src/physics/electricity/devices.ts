import { compileExpression } from '../mechanics/fieldExpressions';
import type { Part } from './model';

export function parameter(part: Part, key: string, fallback: number, minimum = -Infinity, maximum = Infinity) {
  const value = part.p[key] === undefined ? fallback : Number(part.p[key]);
  if (!Number.isFinite(value) || value < minimum || value > maximum) {
    throw new Error(part.id + ' 的参数 ' + key + ' 超出有效范围');
  }
  return value;
}
export function positive(part: Part, key: string, fallback: number) {
  const value = parameter(part, key, fallback);
  if (value <= 0) throw new Error(part.id + ' 的参数 ' + key + ' 必须大于零');
  return value;
}
export const waveType = (part: Part) => String(part.p.wave ?? (part.kind === 'ac' || part.kind === 'signal' ? 'sine' : 'dc'));
const expressions = new Map<string, ReturnType<typeof compileExpression>>();
const origin = {x:0, y:0};
/** A custom expression is the absolute source voltage/current, evaluated only with t in seconds. */
export function sourceValue(part: Part, time: number, dc = false): number {
  const wave = waveType(part), amplitude = parameter(part, 'value', 1);
  if (wave === 'dc') return amplitude;
  const offset = parameter(part, 'offset', 0);
  if (dc) return offset;
  if (wave === 'custom') {
    const source = String(part.p.expression ?? 'sin(2*pi*t)');
    if (/\b[xy]\b/i.test(source)) throw new Error('自定义信号仅允许时间变量 t');
    let expression = expressions.get(source);
    if (!expression) {
      expression = compileExpression(source);
      if (expressions.size >= 32) expressions.clear();
      expressions.set(source, expression);
    }
    const value = expression.evaluate(origin, time);
    if (!Number.isFinite(value)) throw new Error(part.id + ' 的自定义信号在当前时刻无有限值');
    return value;
  }
  const cycles = parameter(part,'frequency',50,0) * time + parameter(part,'phase',0)/360;
  let fraction = cycles - Math.floor(cycles);
  const duty = parameter(part,'duty',.5,0,1);
  if(wave==='pulse'||wave==='square') {
    const roundoff=4*Number.EPSILON*Math.max(1,Math.abs(cycles));
    if(1-fraction<=roundoff) fraction=0;
    else if(Math.abs(fraction-duty)<=roundoff) fraction=duty;
  }
  switch (wave) {
    case 'sine': return offset + amplitude * Math.sin(2*Math.PI*fraction);
    case 'square': return offset + amplitude * (fraction < duty ? 1 : -1);
    case 'pulse': return offset + amplitude * (fraction < duty ? 1 : 0);
    case 'triangle': return offset + amplitude * (1 - 4*Math.abs(((fraction + .25) % 1) - .5));
    default: throw new Error('未知波形 ' + wave);
  }
}

/** Right-hand slope for differentiating a consistent initial source constraint. */
export function sourceSlope(part:Part,time:number):number {
  const wave=waveType(part);
  if(wave==='dc'||wave==='pulse'||wave==='square') return 0;
  const f=parameter(part,'frequency',50,0);
  if(wave==='custom') {
    const h=Math.max(1e-6/Math.max(1,f),32*Number.EPSILON*Math.max(1,Math.abs(time)));
    return (-3*sourceValue(part,time)+4*sourceValue(part,time+h)-sourceValue(part,time+2*h))/(2*h);
  }
  const cycles=f*time+parameter(part,'phase',0)/360, a=parameter(part,'value',1);
  if(wave==='sine') return 2*Math.PI*f*a*Math.cos(2*Math.PI*cycles);
  const phase=cycles-Math.floor(cycles);
  return (phase<.25||phase>=.75 ? 4 : -4)*f*a;
}

export const nonlinear = (part: Part) => ['diode','zener','npn','pnp','nmos','pmos'].includes(part.kind);
export const source = (part: Part) => ['voltage','current','ac','signal'].includes(part.kind);
export const thermalVoltage = .02585; // 300 K, volts

function exponential(voltage: number, vt: number, saturation: number) {
  const x = voltage/vt, clipped = Math.min(x, 70);
  const slope = saturation * Math.exp(clipped);
  // Linear continuation prevents overflow at extreme forward bias.
  return {i: saturation*Math.expm1(clipped) + slope*(x-clipped), g:slope/vt};
}
export interface TerminalLaw {
  currents: number[];
  derivatives: number[][];
}
/** Terminal currents entering the package, followed by dI_pin/dV_pin. */
export function semiconductor(part: Part, v: number[]): TerminalLaw {
  const vt = thermalVoltage * positive(part,'ideality',1);
  if (part.kind === 'diode' || part.kind === 'zener') {
    const drop = v[0]-v[1], is = part.kind === 'diode' ? positive(part,'value',1e-12) : positive(part,'is',1e-12);
    let {i,g} = exponential(drop,vt,is);
    if (part.kind === 'zener') {
      const breakdown = positive(part,'value',5.1), knee = positive(part,'kneeCurrent',.001);
      const reverse = exponential(-drop-breakdown,vt,knee);
      const baseline = exponential(-breakdown,vt,knee);
      // Use the exponent directly near the reverse knee to avoid cancellation.
      i -= vt * (reverse.g - baseline.g);
      if (-drop-breakdown > 70*vt) i -= reverse.g*(-drop-breakdown-70*vt);
      g += reverse.g;
    }
    return {currents:[i,-i],derivatives:[[g,-g],[-g,g]]};
  }
  const sign = part.kind === 'pnp' || part.kind === 'pmos' ? -1 : 1;
  const [d,b,s] = v.map(x => sign*x);
  if (part.kind === 'npn' || part.kind === 'pnp') {
    const beta = positive(part,'value',100), reverseBeta = positive(part,'betaReverse',1);
    const saturation = positive(part,'is',1e-15);
    const be = exponential(b-s,vt,saturation), bc = exponential(b-d,vt,saturation);
    const ic = be.i - (1+1/reverseBeta)*bc.i, ib = be.i/beta + bc.i/reverseBeta;
    const c = [(1+1/reverseBeta)*bc.g, be.g-(1+1/reverseBeta)*bc.g, -be.g];
    const base = [-bc.g/reverseBeta,be.g/beta+bc.g/reverseBeta,-be.g/beta];
    return {currents:[sign*ic,sign*ib,-sign*(ic+ib)],derivatives:[c,base,c.map((x,j)=>-x-base[j])]};
  }
  // Level-1 square-law MOS, source-tied bulk diode. Exchange channel ends in reverse conduction.
  const k = positive(part,'value',.001), threshold = parameter(part,'threshold',1,0);
  const lambda = parameter(part,'lambda',0,0), reverse = d<s;
  const vds = Math.abs(d-s), over = b-Math.min(s,d)-threshold;
  let ich=0, gm=0, gd=0;
  if (over>0) {
    const span = Math.min(vds,over), scale = 1+lambda*vds;
    const base = k*span*(over-span/2);
    ich = base*scale;
    gm = k*span*scale;
    gd = k*Math.max(0,over-vds)*scale + lambda*base;
  }
  const body = exponential(s-d,vt,positive(part,'is',1e-14));
  const current = sign*((reverse ? -ich : ich) - body.i);
  const row = reverse ? [gd+gm+body.g,-gm,-gd-body.g] : [gd+body.g,gm,-gd-gm-body.g];
  return {currents:[current,0,-current],derivatives:[row,[0,0,0],row.map(x=>-x)]};
}
