import {describe, expect, it} from 'vitest';
import {engineering, frequencyScale, scopeFrame, scopeVoltage, simplifyTrace, transfer, unwrapPhase} from './traces';
import {createPart, exampleCircuit} from './model';
import {prepareAC, solveDC} from './solver';

function samples(values: number[]) {
  return values.map((value, time) => ({
    time, nodes: {'s:0': value + 5, 's:1': 5 - value, 's:2': 5},
  }));
}

describe('instrument acquisition', () => {
  it('measures the two physical probes relative to their shared reference', () => {
    const [sample] = samples([3]);
    expect(scopeVoltage(sample.nodes, 's', 0)).toBe(3);
    expect(scopeVoltage(sample.nodes, 's', 1)).toBe(-3);
    expect(scopeVoltage({'s:0': 5}, 's', 0)).toBeNaN();
  });

  it('locks on the latest complete rising edge, interpolating the crossing time', () => {
    const history = samples([-1,-1,1,1,-1,-1,1,1,-1,-1,1]);
    const frame = scopeFrame(history, 's', 5, 0, 'rising', 0);
    expect(frame.triggerTime).toBe(5.5);
    expect(frame.start).toBe(4.5);
    expect(frame.end).toBe(9.5);
    expect(frame.samples.map(s => s.time)).toEqual([4,5,6,7,8,9,10]);
    expect(scopeFrame(history, 's', 5, 1, 'falling', 0).triggerTime).toBe(5.5);
  });

  it('rolls without claiming a trigger when the level is never reached', () => {
    const history = samples([0,0,0,0,0,0,0,0,0]);
    expect(scopeFrame(history, 's', 5, 0, 'rising', 3)).toMatchObject({triggerTime:null,start:3,end:8});
    expect(scopeFrame([], 's', 5, 0, 'auto', 0).samples).toEqual([]);
  });

  it('preserves narrow signed peaks and discontinuities when compressing dense traces', () => {
    const points = Array.from({length:1000}, (_,x) => ({x, y: x===103 ? 3 : x===104 ? -7 : x===488 ? NaN : 0}));
    const reduced = simplifyTrace(points, 80);
    expect(reduced.length).toBeLessThan(100);
    expect(reduced.map(point => point.y)).toEqual(expect.arrayContaining([3,-7,NaN]));
    expect(reduced[0]).toEqual(points[0]);
    expect(reduced.at(-1)).toEqual(points.at(-1));
  });
});

describe('complex transfer and axes', () => {
  it('normalizes both gain and phase to the chosen complex excitation', () => {
    const h = transfer({re:1,im:1}, {re:0,im:2});
    expect(h!.gainDb).toBeCloseTo(-3.010299957);
    expect(h!.phase).toBeCloseTo(-45);
    expect(transfer({re:0,im:0}, {re:1,im:0})).toEqual({gainDb:-Infinity, phase:null});
    expect(transfer({re:1,im:1}, {re:0,im:0})).toBeNull();
  });
  it('uses logarithmic frequency spacing and unwraps adjacent phase samples', () => {
    expect(frequencyScale(1,100,3)).toEqual([1,10,100]);
    expect(() => frequencyScale(10,0,3)).toThrow();
    expect(unwrapPhase([-179,179,178,null,110,120])).toEqual([-179,-181,-182,null,110,120]);
  });
  it('formats scales spanning pico to giga and does not fabricate absent samples', () => {
    expect(engineering(0.00025,'s')).toBe('250 µs');
    expect(engineering(1e-9,'A')).toBe('1 nA');
    expect(engineering(NaN,'A')).toBe('—');
  });
});

describe('instrument values from the circuit solver', () => {
  it('reads divider power and terminal voltages through a scope with a non-ground REF', () => {
    const circuit = exampleCircuit('divider');
    circuit.parts.push(createPart('scope',0,0,'OSC1'));
    for (const [i, node] of ['V1:0','GND1:0','R2:0'].entries())
      circuit.wires.push({id:'lead'+i, a:'OSC1:'+i, b:node, bends:[]});
    const dc = solveDC(circuit);
    expect(scopeVoltage(dc.nodes,'OSC1',0)).toBeCloseTo(2);
    expect(scopeVoltage(dc.nodes,'OSC1',1)).toBeCloseTo(-4);
    expect(dc.parts.R2.current).toBeCloseTo(.002);
    expect(dc.parts.R2.power).toBeCloseTo(.008);
    expect(dc.parts.V1.power).toBeCloseTo(-.012);
  });
  it('sweeps an RC filter through cutoff with the amplitude and phase of its chosen source', () => {
    const circuit = exampleCircuit('filter'), source = circuit.parts.find(p => p.id === 'V1')!;
    source.p.acAmplitude = 2; source.p.phase = 47;
    const cutoff = 1/(2*Math.PI*1000*.0001), solve = prepareAC(circuit, source.id);
    const results = frequencyScale(cutoff / 10, cutoff * 10, 3).map(hz => {
      const point = solve(hz);
      return transfer(point.parts.C1.voltage, point.parts.V1.voltage)!;
    });
    expect(results[0].gainDb).toBeGreaterThan(-.05);
    expect(results[1].gainDb).toBeCloseTo(-3.010299957);
    expect(results[1].phase).toBeCloseTo(-45);
    expect(results[2].gainDb).toBeCloseTo(-20.04321374);
    expect(results[2].phase).toBeCloseTo(-84.28940686);
  });
});
