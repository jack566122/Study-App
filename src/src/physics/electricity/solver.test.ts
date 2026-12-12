import { describe, expect, it } from 'vitest';
import { initializeTransient, solveAC, solveDC, stepCircuit, type Solution } from './solver';
import { sourceValue } from './devices';
import type { Circuit, Kind, Part } from './model';

function part(id: string, kind: Kind, value: number, p: Part['p'] = {}): Part {
  return {id, kind, x: 0, y: 0, rotation: 0, p: {value, ...p}};
}
const g = part('g', 'ground', 0);
const v = (value: number) => part('v', 'voltage', value);
const r = (value: number) => part('r', 'resistor', value);
function circuit(parts: Part[], ...nets: string[]): Circuit {
  const wires = nets.flatMap(net => {
    const [a, ...rest] = net.split(' ');
    return rest.map(b => ({id: a + '-' + b, a, b, bends: []}));
  });
  return {parts, wires};
}
function series(first: Part, second: Part, third: Part): Circuit {
  return circuit([first, second, third, g], first.id + ':0 ' + second.id + ':0',
    second.id + ':1 ' + third.id + ':0', first.id + ':1 ' + third.id + ':1 g:0');
}

describe('电路工作点和仪表', () => {
  it('preserves KCL, passive source signs, exact ground and endpoint voltages', () => {
    const scene = series(v(9), r(1000), part('r2', 'resistor', 2000));
    const point = solveDC(scene);
    expect(point.nodes['r:1']).toBeCloseTo(6, 10);
    expect(point.nodes['v:1']).toBe(0);
    expect(point.parts.v.current).toBeCloseTo(-.003, 10);
    expect(point.parts.v.power).toBeCloseTo(-.027, 10);
    expect(point.parts.r.power).toBeCloseTo(.009, 10);
  });
  it('measures current in a zero-drop ammeter and zero loading from the voltmeter', () => {
    const scene = series(v(3), part('a','ammeter',0), r(100));
    scene.parts.push(part('m','voltmeter',0));
    scene.wires.push({id:'m1',a:'m:0',b:'r:0',bends:[]}, {id:'m2',a:'m:1',b:'g:0',bends:[]});
    const point = solveDC(scene);
    expect(point.parts.a.current).toBeCloseTo(.03, 10);
    expect(point.parts.a.voltage).toBe(0);
    expect(point.parts.m.voltage).toBe(3);
    expect(point.parts.m.current).toBe(0);
  });
  it('obeys SPDT and exact potentiometer end stops, with sign-correct wiper currents', () => {
    const p = part('p','pot',1000,{position:.25});
    const sw = part('s','spdt',0,{closed:0});
    const scene = circuit([v(4), p, sw, r(1000),g],'g:0 v:1 p:1 r:1','v:0 p:0 s:2','p:2 s:1','s:0 r:0');
    expect(solveDC(scene).nodes['r:0']).toBeCloseTo(3 * 1000/1187.5, 9);
    p.p.position = 0;
    expect(solveDC(scene).nodes['r:0']).toBe(4);
    p.p.position = 1;
    expect(solveDC(scene).nodes['r:0']).toBe(0);
    sw.p.closed = 1;
    expect(solveDC(scene).parts.r.current).toBeCloseTo(.004, 10);
  });
  it('separates missing reference, floating nodes, current-source cutsets and ideal-source conflicts', () => {
    expect(() => solveDC(circuit([v(5),r(4)],'v:0 r:0','v:1 r:1'))).toThrow(/参考地|接地/);
    expect(() => solveDC(circuit([v(5),r(4),g],'v:0 r:0','v:1 r:1'))).toThrow(/浮/);
    expect(() => solveDC(circuit([part('i','current',1),g],'i:1 g:0'))).toThrow(/回路|开路/);
    expect(() => solveDC(circuit([v(5),g],'v:0 v:1 g:0'))).toThrow(/短路/);
    expect(() => solveDC(circuit([v(5),part('w','voltage',6),g],'v:0 w:0','g:0 v:1 w:1'))).toThrow(/冲突|矛盾/);
    const open = solveDC(series(v(5), part('s','spst',0,{closed:0}), r(1000)));
    expect(open.parts.r.current).toBe(0);
    expect(open.warnings.length).toBeGreaterThan(0);
  });
  it('identifies an unloaded source and an electrically bypassed resistor without suppressing a valid solution', () => {
    const scene=circuit([v(5),part('m','voltmeter',0),r(1000),g],
      'v:0 m:0 r:0 r:1','g:0 v:1 m:1');
    const result=solveDC(scene);
    expect(result.parts.m.voltage).toBe(5);
    expect(result.warnings.join(' ')).toMatch(/开路|无负载/);
    expect(result.warnings.join(' ')).toMatch(/短接|旁路/);
  });
});

describe('储能与信号', () => {
  it.each([['capacitor',.001,2,3.896361676], ['inductor',1,.002,.003896361676]] as const)(
    '%s respects an initial condition and converges to the analytic one-time-constant value', (kind, value, initial, expected) => {
      const scene = series(v(5), r(1000), part('x',kind,value,{initial}));
      const tau = kind === 'capacitor' ? 1 : .001;
      let state: Solution | null = null;
      for(let i=0;i<10;i++) state=stepCircuit(scene,state,tau/10);
      const x = state!.parts.x;
      expect(kind==='capacitor'?x.voltage:x.current).toBeCloseTo(expected,kind==='capacitor'?3:6);
      expect(x.energy).toBeCloseTo(.5*value*(kind==='capacitor'?x.voltage:x.current)**2, 12);
    });
  it('resolves the damped RLC step at one quarter ring period', () => {
    const scene = circuit([v(1),r(2),part('l','inductor',.01),part('c','capacitor',.0001),g],
      'v:0 r:0','r:1 l:0','l:1 c:0','v:1 c:1 g:0');
    const wd = Math.sqrt(990000), t=Math.PI/(2*wd);
    const end = stepCircuit(scene,null,t);
    expect(end.parts.c.voltage).toBeCloseTo(1 - Math.exp(-100*t)*100/wd, 3);
    expect(end.parts.l.current).toBeCloseTo(Math.exp(-100*t)/(.01*wd), 4);
  });
  it('divides initial charging current among parallel capacitors, rejecting inconsistent initial voltages', () => {
    const caps=[part('c','capacitor',1e-3,{initial:1}),part('d','capacitor',3e-3,{initial:1})];
    const scene=circuit([v(5),r(1000),...caps,g],'v:0 r:0','r:1 c:0 d:0','g:0 v:1 c:1 d:1');
    const x=initializeTransient(scene);
    expect(x.parts.c.voltage).toBe(1);
    expect(x.parts.c.current).toBeCloseTo(.001,10);
    expect(x.parts.d.current).toBeCloseTo(.003,10);
    caps[1].p.initial=2;
    expect(()=>initializeTransient(scene)).toThrow(/初始|冲突/);
  });
  it('sets initial current of a directly driven capacitor from the instantaneous source slope', () => {
    const scene=circuit([part('s','ac',2,{wave:'sine',frequency:3}),part('c','capacitor',.01,{initial:0}),g],
      's:0 c:0','g:0 s:1 c:1');
    expect(initializeTransient(scene).parts.c.current).toBeCloseTo(.12*Math.PI,9);
  });
  it('initializes matching series inductor currents and divides voltage according to inductance', () => {
    const scene=series(v(9),part('l','inductor',.2,{initial:.02}),part('m','inductor',.1,{initial:.02}));
    const state=initializeTransient(scene);
    expect(state.parts.l.voltage).toBeCloseTo(6,10);
    expect(state.parts.m.voltage).toBeCloseTo(3,10);
    expect(stepCircuit(scene,structuredClone(state),.001).parts.l.current).toBeCloseTo(.05,8);
    scene.parts[2].p.initial=.01;
    expect(()=>initializeTransient(scene)).toThrow(/初始|电流/);
  });
  it('preserves the capacitor state exactly across a pulse edge, updating the branch current immediately', () => {
    const scene=series(part('s','signal',2,{wave:'pulse',duty:.2,frequency:10}),r(100),part('c','capacitor',.001));
    const state=stepCircuit(scene,null,.02);
    expect(state.parts.s.voltage).toBe(0);
    expect(state.parts.c.voltage).toBeCloseTo(.3625385,4);
    expect(state.parts.c.current).toBeCloseTo(-.003625385,6);
  });
  it('reconciles live edits at the saved instant without losing stored charge', () => {
    const scene=series(v(5),r(1000),part('c','capacitor',.001,{initial:2}));
    const before=stepCircuit(scene,null,.1);
    scene.parts[0].p.value=0;
    const now=initializeTransient(scene,structuredClone(before));
    expect(now.time).toBe(before.time);
    expect(now.parts.c.voltage).toBeCloseTo(before.parts.c.voltage,12);
    expect(now.parts.c.current).toBeCloseTo(-before.parts.c.voltage/1000,10);
  });
  it('supports phased periodic sources, unipolar pulse duty and safe absolute custom expressions', () => {
    const src = part('s','signal',4,{frequency:2,offset:1,phase:90,wave:'sine'});
    expect(sourceValue(src,0)).toBeCloseTo(5,10);
    Object.assign(src.p,{wave:'triangle',phase:0});
    expect(sourceValue(src, .125)).toBeCloseTo(5,10);
    Object.assign(src.p,{wave:'square',duty:.25});
    expect(sourceValue(src,.2)).toBe(-3);
    src.p.wave = 'pulse';
    expect(sourceValue(src,.2)).toBe(1);
    Object.assign(src.p,{frequency:3,duty:.9});
    expect(sourceValue(src,.3)).toBe(1);
    Object.assign(src.p,{wave:'custom',expression:'2*sin(2*pi*t)+t^2'});
    expect(sourceValue(src,.25)).toBeCloseTo(2.0625, 10);
    src.p.expression='globalThis.alert(1)';
    expect(() => sourceValue(src,0)).toThrow();
  });
});

describe('半导体与小信号', () => {
  it('adds independent AC excitations as phasors and isolates the selected sweep source', () => {
    const a=part('a','ac',1,{acAmplitude:3}),b=part('b','ac',1,{acAmplitude:4,phase:90});
    const scene=circuit([a,b,r(1000),g],'a:1 g:0 r:1','a:0 b:1','b:0 r:0');
    const combined=solveAC(scene,50).parts.r.voltage;
    expect(combined.re).toBeCloseTo(3,12);expect(combined.im).toBeCloseTo(4,12);
    expect(Math.hypot(combined.re,combined.im)).toBeCloseTo(5,12);
    expect(solveAC(scene,50,'a').parts.r.voltage).toEqual({re:3,im:0});
  });
  it('solves forward diode loading and reversed Zener avalanche', () => {
    const diode = solveDC(series(v(5),r(1000),part('d','diode',1e-12)));
    expect(diode.parts.d.voltage).toBeGreaterThan(.55);
    expect(diode.parts.d.voltage).toBeLessThan(.61);
    expect(diode.parts.d.current).toBeCloseTo(diode.parts.r.current,10);
    const z = solveDC(series(v(-10),r(470),part('z','zener',5.1))).parts.z;
    expect(z.voltage).toBeGreaterThan(-5.3);
    expect(z.voltage).toBeLessThan(-5);
    expect(z.current).toBeLessThan(-.009);
  });
  it.each([['npn',1],['pnp',-1]] as const)('%s has finite input current, forward gain and KCL', (kind,s) => {
    const scene = circuit([v(s*5),part('bias','current',1e-5*s),r(1000),part('q',kind,100),g],
      'g:0 v:1 bias:0 q:2','bias:1 q:1','v:0 r:0','r:1 q:0');
    const point = solveDC(scene), pins=point.parts.q.pinCurrents!;
    expect(pins[0]).toBeCloseTo(.001*s, 8);
    expect(pins[1]).toBeCloseTo(.00001*s, 10);
    expect(pins.reduce((a,b)=>a+b)).toBeCloseTo(0,10);
    const ac=solveAC(scene,100,'bias');
    expect(ac.nodes['q:0'].re).toBeCloseTo(-100000,2);
  });
  it.each([['nmos',1],['pmos',-1]] as const)('%s square-law channel and linearization invert a gate signal', (kind,s) => {
    const scene=circuit([v(5*s),part('gate','voltage',1.5*s),r(1000),part('m',kind,.002,{threshold:1,lambda:0}),g],
      'g:0 v:1 gate:1 m:2','gate:0 m:1','v:0 r:0','r:1 m:0');
    const q=solveDC(scene).parts.m;
    expect(q.current).toBeCloseTo(.00025*s,10);
    expect(q.pinCurrents![1]).toBe(0);
    expect(solveAC(scene,100,'gate').nodes['m:0'].re).toBeCloseTo(-1,8);
  });
  it('resolves RC cutoff gain, negative phase and finite branch current at zero AC bias', () => {
    const scene = series(v(0),r(1000),part('c','capacitor',1e-6));
    const ac=solveAC(scene,1/(2*Math.PI*.001),'v');
    expect(ac.nodes['c:0'].re).toBeCloseTo(.5,10);
    expect(ac.nodes['c:0'].im).toBeCloseTo(-.5,10);
    expect(ac.parts.c.current.re).toBeCloseTo(.0005,10);
    expect(ac.parts.c.current.im).toBeCloseTo(.0005,10);
    expect(ac.nodes['g:0']).toEqual({re:0,im:0});
  });
  it('resolves a series RLC resonance with inductive/capacitive voltages in opposite quadrature', () => {
    const scene=circuit([part('ac','ac',2,{phase:90}),r(10),part('l','inductor',.001),part('c','capacitor',.00001),g],
      'ac:0 r:0','r:1 l:0','l:1 c:0','c:1 ac:1 g:0');
    const state=solveAC(scene,1e4/(2*Math.PI));
    expect(state.parts.r.current.im).toBeCloseTo(.2,10);
    expect(state.parts.l.voltage.re).toBeCloseTo(-2,10);
    expect(state.parts.c.voltage.re).toBeCloseTo(2,10);
    expect(state.parts.ac.current.im).toBeCloseTo(-.2,10);
  });
});
