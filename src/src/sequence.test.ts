import { describe, expect, it } from 'vitest';
import { calculateSequence, createSequenceRunner } from './sequence';
import { scatterBridgeWidth } from './sequenceMarks';
import type { SequenceSource } from './sequenceTypes';

const formula = (expression: string, parameters = {}): SequenceSource => ({ kind: 'formula', formula: expression, parameters });
const finite = (terms: string[], continuation?: string): SequenceSource => ({ kind: 'finite', terms, continuation, parameters: {} });

describe('sequence operations', () => {
  it('analyzes the integer domain starting at the first defined term', () => {
    const result=calculateSequence({action:'inspect',source:formula('1/n')});
    expect(result.properties).toMatchObject({limit:'0',monotonicity:'严格递减',boundedness:'有界',convergence:'收敛',infimum:'0',supremum:'1'});
    expect(result.domainStart).toBe(1);
    expect(calculateSequence({action:'inspect',source:formula('1/(n-2)')}).properties?.limit).toBe('暂无法证明');
  });
  it('provides an editable partial-sum definition retaining parameters and finite values', () => {
    const source=formula('A*(n+1)',{A:2});
    const editable=calculateSequence({action:'edit',source,sumStart:0}).editableSource!;
    expect(editable.parameters).toEqual({A:2});
    expect(calculateSequence({action:'value',source:editable,target:'3'}).term).toBe(20);
    expect(calculateSequence({action:'value',source:{...editable,parameters:{A:3}},target:'3'}).term).toBe(30);
    expect(calculateSequence({action:'inspect',source:editable}).properties)
      .toMatchObject({convergence:'发散',limit:'+∞',monotonicity:'严格递增'});
    const list=calculateSequence({action:'edit',source:finite(['1','-2','4']),sumStart:0}).editableSource!;
    expect(calculateSequence({action:'value',source:list,target:'2'}).term).toBe(3);
    const recurrence:SequenceSource={kind:'recurrence',formula:'a(n+2)=a(n+1)+a(n)',initial:'a(0)=0,a(1)=1',parameters:{}};
    expect(calculateSequence({action:'edit',source:recurrence,sumStart:0}).editableSumOrder).toBe(1);
  });
  it.each([.98,.999,1,1.001])('stops offscreen nonnegative geometric prefixes at ratio %s',a=>{
    const source=formula('a^n',{a});
    const request={action:'graph' as const,source,range:[0,100_000] as [number,number],trace:'sums' as const,
      viewport:{xScale:.0039,yScale:9,bottom:-24,top:24,width:390,height:432}};
    let reads=0;
    const at=(n:number)=>a**n;
    const result=calculateSequence(request,{general:`(${a})^n`,candidates:[],at:n=>{reads++;return at(n);}});
    expect(result.coverage).toEqual(calculateSequence(request,{candidates:[],at}).coverage);
    expect(reads).toBeLessThan(60);
  });
  it.each([.99,1.01])('stops offscreen p-series prefixes on either side of the threshold (%s)',a=>{
    const source=formula('1/(n+1)^a',{a});
    const request={action:'graph' as const,source,range:[0,100_000] as [number,number],trace:'sums' as const,
      viewport:{xScale:.0039,yScale:9,bottom:0,top:2,width:390,height:432}};
    let reads=0;
    const at=(n:number)=>1/(n+1)**a;
    const result=calculateSequence(request,{general:`1/(n+1)^(${a})`,candidates:[],at:n=>{reads++;return at(n);}});
    expect(result.coverage).toEqual(calculateSequence(request,{candidates:[],at}).coverage);
    expect(reads).toBeLessThan(20);
  });
  it('evaluates each shared index only once for the terms and partial-sum frame',()=>{
    const source=formula('A*sin(n)',{A:8});
    const range:[number,number]=[0,100_000];
    const viewport={xScale:.0039,yScale:9,bottom:-24,top:24,width:390,height:432};
    const request={action:'graph' as const,source,range,viewport};
    let reads=0;
    const result=calculateSequence({...request,withSum:true},{candidates:[],at:n=>{
      reads++;
      return 8*Math.sin(n);
    }});
    expect(reads).toBe(100_001);
    expect(result.coverage).toEqual(calculateSequence(request).coverage);
    expect(result.partialSumGraph?.coverage).toEqual(calculateSequence({...request,trace:'sums'}).coverage);
  });

  it('keeps gaps and stops the prefix when a term is outside the numeric range',()=>{
    const source=formula('10^n');
    const range:[number,number]=[300,320];
    const result=calculateSequence({action:'graph',source,range,withSum:true});
    expect(result.points?.at(-1)?.n).toBe(308);
    expect(result.partialSumGraph?.points?.at(-1)?.n).toBe(308);
    expect(result.graphNote).toContain('未定义或超出数值范围');
  });
  it.each(['A*sin(n)','n^a','a^n','A/n','A*sin(n)/n','sin(A*n)'])(
    'rebinds %s and returns exact terms and partial sums from the same parameter snapshot', expression=>{
      const run=createSequenceRunner();
      for(const value of [1,1.4,2.3,0.75,1]){
        const source=formula(expression,{A:value,a:value});
        const request={action:'graph' as const,source,range:[1,12] as [number,number],sumStart:1 as const};
        const frame=run({...request,withSum:true});
        expect(frame.points).toEqual(calculateSequence(request).points);
        expect(frame.partialSumGraph?.points).toEqual(calculateSequence({...request,trace:'sums'}).points);
      }
    });

  it('clears old parameters when rebinding a cached formula',()=>{
    const run=createSequenceRunner();
    run({action:'graph',source:formula('A*sin(n)',{A:3}),range:[1,3]});
    const frame=run({action:'graph',source:formula('A*sin(n)'),range:[1,3]});
    expect(frame.points?.[0].value).toBe(Math.sin(1));
  });
  it('keeps exact marks sharp at intermediate zoom and switches each trace to coverage only when dense', () => {
    const viewport = {xScale:4,yScale:25,bottom:-2,top:2,width:400,height:100};
    for (const trace of ['terms','sums'] as const) {
      const result = calculateSequence({action:'graph',source:formula('(-1)^n'),range:[0,60],trace,viewport});
      expect(result.points).toHaveLength(61);
      expect(result.coverage).toBeUndefined();
      const dense = calculateSequence({action:'graph',source:formula('(-1)^n'),range:[0,60],trace,viewport:{...viewport,xScale:2.5}});
      expect(dense.points).toEqual([]);
      expect(dense.coverage?.length).toBeGreaterThan(0);
    }
  });

  it('only bridges consecutive real points whose full screen distance is close', () => {
    expect(scatterBridgeWidth(1, 8, 0)).toBeGreaterThan(0);
    expect(scatterBridgeWidth(1, 10, 0)).toBe(0);
    expect(scatterBridgeWidth(1, 4, 20)).toBe(0);
    expect(scatterBridgeWidth(2, 1, 0)).toBe(0);
    expect(scatterBridgeWidth(1, 9, 0)).toBeLessThan(scatterBridgeWidth(1, 6, 0));
  });
  it('keeps vertically isolated marks at their exact centers when switching to dense coverage',()=>{
    const source=formula('10*n');
    const range:[number,number]=[1,3];
    const viewport={xScale:2.5,yScale:10,bottom:0,top:40,width:400,height:400};
    const result=calculateSequence({action:'graph',source,range,viewport});
    expect(result.coverage).toEqual([1,2,3].map(n=>({left:n,right:n,bottom:10*n,top:10*n})));
  });
  it('preserves both parity bands when one screen column contains many indices', () => {
    const source = formula('(-1)^n');
    const result = calculateSequence({action:'graph',source,range:[0,1_000_000],
      viewport:{xScale:0.0004,yScale:50,bottom:-2,top:2,width:400,height:200}});
    expect(result.points).toEqual([]);
    expect(result.coverage?.filter(band=>band.left<=500_000&&band.right>=500_000).map(band=>[band.bottom,band.top]).sort())
      .toEqual([[-1,-1],[1,1]]);
  });

  it('restores all exact clickable points after zooming into the same region', () => {
    const source = formula('(-1)^n');
    const result = calculateSequence({action:'graph',source,range:[500_000,500_006],
      viewport:{xScale:12,yScale:50,bottom:-2,top:2,width:400,height:200}});
    expect(result.coverage).toBeUndefined();
    expect(result.points).toEqual(Array.from({length:7},(_,i)=>({n:500_000+i,value:(-1)**i})));
  });
  it('reads a requested term, sums inclusive bounds, and computes Tₙ from index zero', () => {
    const source = formula('b*(n+1)', { b: 2 });
    expect(calculateSequence({ action: 'value', source, target: '4', lower: '2', upper: 'n', product: true }))
      .toMatchObject({ term: 10, sum: 24, product: 3840 });
  });

  it('queries the partial sums themselves as a sequence, respecting the first defined index', () => {
    const source = formula('1/n');
    expect(calculateSequence({action:'value',source,sumStart:1,target:'3',lower:'1',upper:'n',product:true}))
      .toMatchObject({term:11/6,sum:13/3,product:2.75});
    expect(() => calculateSequence({action:'value',source,sumStart:1,target:'0'})).toThrow('下标');
    expect(calculateSequence({action:'inspect',source,sumStart:1}).properties)
      .toMatchObject({limit:'+∞',convergence:'发散',monotonicity:'严格递增',boundedness:'有下界，无上界'});
  });

  it('sums an existing partial-sum sequence in the graph and its tools', () => {
    const source = formula('n+1');
    expect(calculateSequence({action:'graph',source,trace:'sums',sumStart:0,sumOrder:2,range:[0,3]}).points?.map(point=>point.value))
      .toEqual([1,4,10,20]);
    expect(calculateSequence({action:'value',source,sumStart:0,sumOrder:2,target:'3'}).term).toBe(20);
    expect(calculateSequence({action:'inspect',source,sumStart:0,sumOrder:2}).properties).toMatchObject({convergence:'发散',limit:'+∞'});
    expect(calculateSequence({action:'value',source:formula('1/n'),sumStart:1,sumOrder:2,target:'3'}).term).toBeCloseTo(13/3);
    expect(calculateSequence({action:'inspect',source:finite(['1','-2','4']),sumStart:0,sumOrder:2}).properties)
      .toMatchObject({infimum:'0',supremum:'3',monotonicity:'非单调',limit:'有限数列不适用'});
    expect(() => calculateSequence({action:'inspect',source,sumStart:0,sumOrder:0})).toThrow('正整数');
  });

  it('uses proved limits for partial sums and displays an asymptote only when established', () => {
    const source = formula('1/n^2');
    const result = calculateSequence({action:'inspect',source,sumStart:1});
    expect(result.properties).toMatchObject({limit:'π²/6',convergence:'收敛',monotonicity:'严格递增',boundedness:'有界',asymptote:'π²/6'});
    expect(result.limitValue).toBe(Math.PI**2/6);
    expect(calculateSequence({action:'inspect',source:formula('2+3(1/2)^n')}).properties?.asymptote).toBe('2');
    expect(calculateSequence({action:'inspect',source:formula('sin(n)')}).properties?.asymptote).toBeUndefined();
    expect(calculateSequence({action:'inspect',source:finite(['1','-2','4']),sumStart:0}).properties)
      .toMatchObject({infimum:'-1',supremum:'3',monotonicity:'非单调',limit:'有限数列不适用'});
    expect(calculateSequence({action:'inspect',source:formula('(-1)^n'),sumStart:0}).properties)
      .toMatchObject({infimum:'0',supremum:'1',boundedness:'有界',convergence:'发散'});
  });

  it('includes both endpoints and uses compensated summation', () => {
    const source = finite(['10^16', '1', '-10^16']);
    expect(calculateSequence({ action: 'value', source, lower: '0', upper: '2' }).sum).toBe(1);
    expect(calculateSequence({ action: 'value', source, lower: '1', upper: '1' }).sum).toBe(1);
  });

  it('retains finite products when large and small factors cancel', () => {
    const source = finite(['-1e200', '1e200', '1e-200', '1e-200']);
    expect(calculateSequence({ action: 'value', source, target: '3', product: true }).product).toBeCloseTo(-1, 12);
    expect(() => calculateSequence({ action: 'value', source, target: '1', product: true })).toThrow('数值范围');
  });

  it('rejects invalid and out-of-range indices', () => {
    const source = finite(['3', '4']);
    expect(() => calculateSequence({ action: 'value', source, target: '1.5' })).toThrow();
    expect(() => calculateSequence({ action: 'value', source, target: '2' })).toThrow();
    expect(() => calculateSequence({ action: 'value', source, lower: '1', upper: '0' })).toThrow();
  });

  it('keeps real gaps in term plots and rejects prefixes through undefined terms', () => {
    const source = formula('1/(n-2)');
    const graph = calculateSequence({ action: 'graph', source, range: [0, 4] });
    expect(graph.points?.map(point => point.n)).toEqual([0, 1, 3, 4]);
    expect(graph.graphNote).toContain('未定义');
    expect(calculateSequence({ action: 'graph', source, range: [0, 4], trace: 'sums' }).points).toHaveLength(2);
    expect(() => calculateSequence({ action: 'value', source, target: '4', product: true })).toThrow();
  });

  it('preserves the diagonal of n at a large scale without returning sparse circles', () => {
    const source = formula('n');
    const graph = calculateSequence({ action: 'graph', source, range: [1e6, 2e6],
      viewport:{xScale:.0004,yScale:.0002,bottom:1e6,top:2e6,width:400,height:200} });
    expect(graph.points).toEqual([]);
    expect(graph.coverage?.length).toBeLessThan(160);
    expect(graph.coverage?.[0]).toMatchObject({bottom:1e6});
    expect(graph.coverage?.at(-1)).toMatchObject({top:2e6});
    for (const band of graph.coverage!) {
      expect(band.left).toBe(band.bottom);
      expect(band.right).toBe(band.top);
    }
  });

  it('preserves measured sinusoidal occupancy and both branches of decreasing oscillations', () => {
    const range:[number,number] = [10, 1e6];
    const viewport = {xScale:.0004,yScale:100,bottom:-1,top:1,width:400,height:200};
    const sine = calculateSequence({action:'graph',source:formula('9sin(n)'),range,
      viewport:{...viewport,yScale:10,bottom:-10,top:10}});
    expect(sine.coverage?.length).toBeGreaterThan(0);
    expect(Math.max(...sine.coverage!.map(band=>band.top))).toBeGreaterThan(8.9);
    expect(Math.min(...sine.coverage!.map(band=>band.bottom))).toBeLessThan(-8.9);
    expect(sine.coverage!.every(band=>band.top<=9&&band.bottom>=-9)).toBe(true);
    const oscillation = calculateSequence({action:'graph',source:formula('(-1)^n/n'),range,viewport});
    const far = oscillation.coverage!.filter(band=>band.left<=500_000&&band.right>=500_000);
    expect(far).toHaveLength(2);
    expect(far.some(band=>band.top<0)).toBe(true);
    expect(far.some(band=>band.bottom>0)).toBe(true);
    expect(far.every(band=>band.top<.000003&&band.bottom>-.000003)).toBe(true);
    const reciprocal = calculateSequence({action:'graph',source:formula('1/n^2'),range,viewport});
    expect(reciprocal.coverage!.at(-1)?.bottom).toBeCloseTo(1e-12,15);
    expect(reciprocal.coverage!.every(band=>band.bottom>0)).toBe(true);
    const harmonicTerm = calculateSequence({action:'graph',source:formula('1/n'),range,viewport});
    expect(harmonicTerm.coverage!.at(-1)?.bottom).toBe(1e-6);
    const dampedSine=calculateSequence({action:'graph',source:formula('sin(n)/n'),range,viewport});
    const farSine=dampedSine.coverage!.filter(band=>band.left<=500_000&&band.right>=500_000);
    expect(farSine.some(band=>band.bottom<0&&band.top>0)).toBe(true);
    expect(farSine.every(band=>Math.max(Math.abs(band.bottom),Math.abs(band.top))<.000003)).toBe(true);
  });

  it.each(['1/n','n','9sin(n)','(-1)^n','(-1)^n/n','sin(n)/n'])(
    'keeps the real partial-sum bounds in the density cells for %s', expression => {
      const source=formula(expression);
      const range:[number,number]=[1,100];
      const exact=calculateSequence({action:'graph',source,range,trace:'sums',sumStart:1}).points!;
      const dense=calculateSequence({action:'graph',source,range,trace:'sums',sumStart:1,
        viewport:{xScale:.6,yScale:1,bottom:-20,top:5100,width:60,height:5120}}).coverage!;
      expect(dense.length).toBeGreaterThan(0);
      for(const band of dense){
        const realValues=exact.filter(point=>point.n>=band.left&&point.n<=band.right).map(point=>point.value);
        expect(realValues).toContain(band.bottom);
        expect(realValues).toContain(band.top);
      }
    });

  it('keeps disjoint measured values and real interior spikes when scanning every index', () => {
    const result = calculateSequence({action:'graph',source:formula('10*floor(1/(abs(n-17)+1))'),range:[0,80],
      viewport:{xScale:.5,yScale:20,bottom:-1,top:12,width:40,height:260}});
    expect(result.coverage?.some(band=>band.bottom===10&&band.top===10)).toBe(true);
    expect(result.coverage?.every(band=>band.bottom===band.top)).toBe(true);
  });

  it('keeps separated partial sums and bounds work on very large unclassified ranges', () => {
    const viewport = {xScale:.0004,yScale:100,bottom:-1,top:2,width:400,height:300};
    const sums = calculateSequence({action:'graph',source:formula('(-1)^n'),range:[90_000,100_000],trace:'sums',viewport});
    expect(sums.coverage?.length).toBeGreaterThan(0);
    expect(sums.coverage?.every(band=>band.bottom===band.top&&(band.top===0||band.top===1))).toBe(true);
    let reads = 0;
    const large = calculateSequence({action:'graph',source:formula('sin(n)'),range:[0,1e12],
      viewport:{...viewport,xScale:4e-10}}, {candidates:[],at:n=>{reads++;return Math.sin(n);}});
    expect(reads).toBeLessThanOrEqual(24_000);
    expect(large.graphNote).toContain('已核实');
  });

  it('displays partial sums using terms from zero, even when zero is out of view', () => {
    const source = formula('(-1)^n');
    expect(calculateSequence({ action: 'graph', source, range: [5, 7], trace: 'sums' }).points).toEqual([
      { n: 5, value: 0 }, { n: 6, value: 1 }, { n: 7, value: 0 },
    ]);
  });

  it('offers a first-index start for harmonic sums without treating the undefined zero term as zero', () => {
    const source = formula('1/n');
    expect(calculateSequence({ action: 'inspect', source }).sumStart).toBe(1);
    expect(calculateSequence({ action: 'inspect', source: formula('1/(n+1)') }).sumStart).toBe(0);
    expect(calculateSequence({ action: 'inspect', source: formula('1/(n*(n-1))') }).sumStart).toBe(0);
    const range: [number, number] = [0, 3];
    expect(calculateSequence({ action: 'graph', source, range, trace: 'sums' }).points).toEqual([]);
    expect(calculateSequence({ action: 'graph', source, range, trace: 'sums', sumStart: 1 }).points).toEqual([
      { n: 1, value: 1 }, { n: 2, value: 1.5 }, { n: 3, value: 11/6 },
    ]);
  });

  it('stops finite input at the last supplied index until a matching continuation is adopted', () => {
    const request = { action: 'graph', range: [-2, 4] } as const;
    const range: [number, number] = [...request.range];
    expect(calculateSequence({ ...request, range, source: finite(['1', '2', '4']) }).points).toHaveLength(3);
    expect(calculateSequence({ ...request, range, source: finite(['1', '2', '4'], '2^n') }).points?.at(-1))
      .toEqual({ n: 4, value: 16 });
  });
});
