import { analyzePartialSums, analyzeSequence } from './sequenceAnalysis';
import { createFormulaPreparation, maxSequenceIndex, prepareSequence, sequenceParameterNames, sequenceSumDefinition } from './sequenceCore';
import { sequenceCoverage } from './sequenceCoverage';
import { scatterCoverageFull } from './sequenceMarks';
import type { PreparedSequence, SequenceRequest, SequenceResult } from './sequenceTypes';

const unmeasuredPointBudget = 256;

function finiteResult(value: number): number {
  if (!Number.isFinite(value)) throw new Error('结果超出可表示的数值范围。');
  return value;
}

function readIndex(raw: string): number {
  const text = raw.trim();
  const index = Number(text);
  if (!/^\+?\d+$/.test(text) || !Number.isSafeInteger(index)) throw new Error('请输入非负整数下标。');
  return index;
}

function makeSum() {
  let sum = 0;
  let correction = 0;
  return (value: number) => {
    const next = finiteResult(sum + value);
    correction += Math.abs(sum) >= Math.abs(value) ? (sum - next) + value : (value - next) + sum;
    sum = next;
    return finiteResult(sum + correction);
  };
}

function partialSumAccumulator(order: number) {
  if (order === 1) return makeSum();
  const levels = Array.from({ length: order }, makeSum);
  return (value: number) => {
    for (const add of levels) value = add(value);
    return value;
  };
}

function checkedTerm(sequence: PreparedSequence, index: number): number {
  if (sequence.finiteLength !== undefined && index >= sequence.finiteLength) {
    throw new Error(`下标 ${index} 超出已输入的有限数列。`);
  }
  return finiteResult(sequence.at(index));
}

function calculateProduct(sequence: PreparedSequence, last: number, start: number) {
  // Rescale by exact binary powers before multiplication can overflow or underflow.
  const scale = 2 ** 500;
  const reciprocal = 1 / scale;
  let product = 1, scaleSteps = 0, term = 0, hasZero = false;
  for (let n = start; n <= last; n++) {
    term = checkedTerm(sequence, n);
    if (term === 0) hasZero = true;
    if (hasZero) continue;
    let factor = term;
    while (Math.abs(factor) > scale) { factor *= reciprocal; scaleSteps++; }
    while (Math.abs(factor) < reciprocal) { factor *= scale; scaleSteps--; }
    product *= factor;
    if (Math.abs(product) > scale) { product *= reciprocal; scaleSteps++; }
    if (Math.abs(product) < reciprocal) { product *= scale; scaleSteps--; }
  }
  if (hasZero) return { term, product: 0 };
  for (; scaleSteps > 0; scaleSteps--) product = finiteResult(product * scale);
  for (; scaleSteps < 0; scaleSteps++) {
    product *= reciprocal;
    if (product === 0) throw new Error('连乘积小于可表示的数值范围。');
  }
  return { term, product };
}

function calculateValue(sequence: PreparedSequence, request: Extract<SequenceRequest, { action: 'value' }>): SequenceResult {
  const result: SequenceResult = {};
  const target = request.target === undefined ? undefined : readIndex(request.target);
  const start = request.sumStart ?? 0;
  if (request.product) {
    if (target === undefined) throw new Error('请输入连乘终点。');
    if (target > maxSequenceIndex) throw new Error(`连乘终点暂支持到 ${maxSequenceIndex}。`);
    if (target < start) throw new Error(`下标不能小于 ${start}。`);
    Object.assign(result, calculateProduct(sequence, target, start));
  } else if (target !== undefined) {
    result.term = checkedTerm(sequence, target);
  }
  if (request.lower !== undefined || request.upper !== undefined) {
    const first = readIndex(request.lower ?? String(start));
    const last = request.upper?.trim() === 'n' && target !== undefined ? target : readIndex(request.upper ?? '');
    if (last < first) throw new Error('求和终点须大于或等于起点。');
    if (last - first > maxSequenceIndex) throw new Error(`单次求和暂支持最多 ${maxSequenceIndex + 1} 项。`);
    const add = makeSum();
    for (let n = first; n <= last; n++) result.sum = add(checkedTerm(sequence, n));
  }
  return result;
}

function calculateGraph(sequence: PreparedSequence, request: Extract<SequenceRequest, { action: 'graph' }>): SequenceResult {
  const [left, right] = request.range;
  if (!Number.isFinite(left) || !Number.isFinite(right) || left > right) return { points: [] };
  const sums = request.trace === 'sums';
  const sumStart = sums ? request.sumStart ?? 0 : 0;
  const lastSupported = sums || request.source.kind === 'recurrence' ? maxSequenceIndex : Number.MAX_SAFE_INTEGER;
  const first = Math.max(sumStart, Math.ceil(left));
  const last = Math.min(Math.floor(right), lastSupported, (sequence.finiteLength ?? Infinity) - 1);
  const notes: string[] = [];
  if (right > lastSupported && (sequence.finiteLength ?? Infinity) > lastSupported + 1) {
    notes.push(`当前图像暂支持到下标 ${lastSupported}`);
  }
  if (first > last) return { points: [], graphNote: notes.join(' · ') || '当前范围内没有数列项' };

  const viewport = request.viewport;
  const order = request.sumOrder ?? 1;
  const add = sums ? partialSumAccumulator(order) : undefined;
  let next = sumStart;
  let prefix = 0;
  function read(n: number) {
    if (!add) return sequence.at(n);
    for (; next <= n; next++) prefix = add(checkedTerm(sequence, next));
    return prefix;
  }
  // Use one representation per trace. Wide coverage behind exact marks creates a halo.
  if (viewport && viewport.xScale <= scatterCoverageFull && last - first >= 2) {
    const formula = request.source.kind === 'finite' ? request.source.continuation ?? '' : request.source.formula;
    const budget = /sum\s*\(|∑/i.test(formula) ? 768 : 24_000;
    const density = sequenceCoverage({
      first, last, viewport, read, general: sums && order > 1 ? undefined : sequence.general, sequential: sums, budget,
    });
    if (density.limited) notes.push('范围较大，显示已核实的点覆盖');
    if (density.unavailable) notes.push(sums ? '部分和在遇到未定义或超出数值范围的项后停止' : '部分项未定义或超出数值范围');
    return { points: [], coverage: density.bands, graphNote: notes.join(' · ') || undefined };
  }

  const points: NonNullable<SequenceResult['points']> = [];
  let unavailable = false;
  const stop = viewport ? last : Math.min(last, first + unmeasuredPointBudget - 1);
  if (stop < last) notes.push('等待绘图区尺寸以显示更多数列项');
  for (let n = first; n <= stop; n++) {
    try {
      const value=read(n);
      if(Number.isFinite(value))points.push({ n, value });
      else unavailable=true;
    } catch {
      unavailable = true;
      if (sums) break;
    }
  }
  if (unavailable) notes.push(sums ? '部分和在遇到未定义或超出数值范围的项后停止' : '部分项未定义或超出数值范围');
  return { points, graphNote: notes.join(' · ') || undefined };
}

function calculateGraphPair(sequence:PreparedSequence,request:Extract<SequenceRequest,{action:'graph'}>):SequenceResult{
  const first=Math.max(request.sumStart??0,Math.ceil(request.range[0]));
  const last=Math.min(maxSequenceIndex,Math.floor(request.range[1]));
  const samples:number[]=[];
  let recording=true;
  const shared:PreparedSequence={...sequence,at(index){
    if(!(index>=first&&index<=last))return sequence.at(index);
    const offset=index-first;
    const cached=samples[offset];
    if(cached!==undefined)return cached;
    const value=sequence.at(index);
    if(recording)samples[offset]=value;
    return value;
  }};
  const result=calculateGraph(shared,request);
  recording=false;
  return {...result,partialSumGraph:calculateGraph(shared,{...request,trace:'sums'})};
}

function partialSumSequence(sequence: PreparedSequence, start: 0 | 1, order = 1): PreparedSequence {
  const values: number[] = [];
  const add = partialSumAccumulator(order);
  return {
    candidates: [],
    finiteLength: sequence.finiteLength,
    at(n) {
      if (n < start || n > maxSequenceIndex) throw new Error(`部分和下标须在 ${start} 至 ${maxSequenceIndex} 之间。`);
      while (values.length <= n - start) values.push(add(checkedTerm(sequence, start + values.length)));
      return values[n - start];
    },
  };
}

function inspectPartialSums(sequence: PreparedSequence, start: 0 | 1, order: number): SequenceResult {
  if (sequence.finiteLength !== undefined && sequence.finiteLength <= start) throw new Error('起始下标超出已输入的有限数列。');
  let parent = sequence;
  for (let level = 1; level <= order; level++) {
    const sums = partialSumSequence(parent, start, parent.finiteLength === undefined ? 1 : order);
    const analysis = analyzePartialSums(parent, { ...sums, at: n => sums.at(n + start) }, start);
    if (parent.finiteLength !== undefined || level === order) return { finiteLength: sums.finiteLength, ...analysis };
    if (!analysis.general) return { properties: analyzeSequence(sums) };
    parent = { ...sums, general: analysis.general };
  }
  throw new Error('部分和次数须为正整数。');
}

export function calculateSequence(request: SequenceRequest, sequence = prepareSequence(request.source)): SequenceResult {
  if (request.sumOrder !== undefined && (!Number.isSafeInteger(request.sumOrder) || request.sumOrder < 1)) {
    throw new Error('部分和次数须为正整数。');
  }
  if (request.action === 'edit') {
    const start = request.sumStart ?? 0, order = request.sumOrder ?? 1;
    if (request.source.kind === 'finite' && !request.source.continuation) {
      const values = partialSumSequence(sequence, start, order);
      return { editableSource: { kind: 'finite', parameters: {}, terms: request.source.terms.map((_,n) => {
        if (n < start) throw new Error('编辑有限部分和时起始下标必须为 0。');
        return String(checkedTerm(values,n));
      }) } };
    }
    if (request.source.kind === 'recurrence' && (!sequence.general || sequenceParameterNames(request.source).length > 0)) {
      return { editableSource: request.source, editableSumOrder: order };
    }
    let formula = request.source.kind === 'formula'
      ? sequenceParameterNames(request.source).length ? request.source.formula.replace(/^.*?=/, '') : sequence.general ?? request.source.formula
      : sequence.general!;
    // Preserve parameters and the original summation definition when no closed form is available.
    if (sequenceParameterNames(request.source).length === 0) {
      const closed = inspectPartialSums(sequence,start,order).general;
      if (closed) return { editableSource: {kind:'formula', formula:closed, parameters:{}} };
    }
    for (let level = 0; level < order; level++) formula = `sum(${start},n,${formula})`;
    return { editableSource: {kind:'formula', formula, parameters:request.source.parameters} };
  }
  if (request.action === 'graph') return request.withSum?calculateGraphPair(sequence,request):calculateGraph(sequence,request);
  const sumStart = request.sumStart;
  if (sumStart !== undefined) {
    const order = request.sumOrder ?? 1;
    if (request.action === 'value') return calculateValue(partialSumSequence(sequence, sumStart, order), request);
    return inspectPartialSums(sequence, sumStart, order);
  }
  if (request.action === 'value') return calculateValue(sequence, request);
  if (request.source.kind === 'formula') {
    let inner = sequenceSumDefinition(request.source);
    if (inner) {
      let source = inner.source, order = 1;
      const start = inner.start;
      while (source.kind === 'formula') {
        inner = sequenceSumDefinition(source);
        if (!inner || inner.start !== start) break;
        source = inner.source;
        order++;
      }
      const analysis=inspectPartialSums(prepareSequence(source),start,order);
      if(start===1&&analysis.properties){
        // An explicitly entered sum(1,n,...) also defines the empty prefix
        // at n=0. Derived sums starting at n=1 keep their original domain.
        const properties=analysis.properties;
        const numeric=(text:string)=>Number(text.replace(/^≈\s*/,'').replace(/−/g,'-'));
        const lower=numeric(properties.infimum),upper=numeric(properties.supremum);
        if(Number.isFinite(lower)&&lower>0)properties.infimum='0';
        if(Number.isFinite(upper)&&upper<0)properties.supremum='0';
        const first=sequence.at(1),increasing=/递增|不减/.test(properties.monotonicity),decreasing=/递减|不增/.test(properties.monotonicity);
        if(increasing&&first<0||decreasing&&first>0)properties.monotonicity='非单调';
        else if(first===0){if(increasing)properties.monotonicity='单调不减';else if(decreasing)properties.monotonicity='单调不增';}
      }
      return { ...analysis, domainStart:0, sumStart:0,
        parameterNames:sequenceParameterNames(request.source) };
    }
  }
  const domainStart = request.source.kind === 'formula' ? suggestedSumStart(sequence) : 0;
  const properties = analyzeSequence(domainStart ? { ...sequence, general: sequence.general?.replace(/\bn\b/g, '(n+1)') } : sequence);
  if (domainStart && properties.sumFormula) properties.sumFormula = properties.sumFormula.replace(/\bn\b/g, '(n-1)');
  return {
    finiteLength: sequence.finiteLength,
    general: sequence.general,
    recurrence: sequence.recurrence,
    initial: sequence.initial,
    candidates: sequence.candidates,
    parameterNames: sequenceParameterNames(request.source),
    properties,
    domainStart,
    sumStart: domainStart,
  };
}

function suggestedSumStart(sequence: PreparedSequence): 0 | 1 {
  try {
    return !Number.isFinite(sequence.at(0)) && Number.isFinite(sequence.at(1)) ? 1 : 0;
  } catch {
    return 0;
  }
}

export function createSequenceRunner() {
  let cached: { key: string; sequence: PreparedSequence } | undefined;
  const formulas = new Map<string, ReturnType<typeof createFormulaPreparation>>();
  return (request: SequenceRequest) => {
    if(request.action==='graph'&&request.source.kind==='formula'){
      const {formula}=request.source;
      let prepare=formulas.get(formula);
      if(!prepare){
        if(formulas.size>=8)formulas.delete(formulas.keys().next().value!);
        prepare=createFormulaPreparation(formula);
        formulas.set(formula,prepare);
      }
      return calculateSequence(request,prepare(request.source));
    }
    const key = JSON.stringify(request.source);
    if (cached?.key !== key) cached = { key, sequence: prepareSequence(request.source) };
    return calculateSequence(request, cached.sequence);
  };
}
