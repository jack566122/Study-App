import { canonicalExpression, expressionTokens, isLetter } from './expression';
import { compileExpression } from './math';
import { formatNumeric } from './numericResult';
import {approximatePowerSum} from './sequencePowerSum';
import type { PreparedSequence, SequenceProperties } from './sequenceTypes';

const unknown = '暂无法证明';
const positiveInfinity = '+∞';
const negativeInfinity = '−∞';
const label = (n: number) => Number.isFinite(n) ? formatNumeric(n, 12) : n > 0 ? positiveInfinity : negativeInfinity;
const unknownProperties: SequenceProperties = {
  limit: unknown, monotonicity: unknown, boundedness: unknown, supremum: unknown, infimum: unknown,
  convergence: unknown, series: unknown, absolute: unknown, conditional: unknown, infiniteSum: unknown,
  criterion: '当前支持常数、低次多项式、等比、p 级数、交错 p 级数与常见裂项', speed: unknown,
};

function finiteProperties(sequence: PreparedSequence, length: number): SequenceProperties {
  let min = Infinity, max = -Infinity, previous = 0, rising = false, falling = false, equal = false;
  for (let index = 0; index < length; index++) {
    const value = sequence.at(index);
    min = Math.min(min, value);
    max = Math.max(max, value);
    if (index > 0) {
      rising ||= value > previous;
      falling ||= value < previous;
      equal ||= value === previous;
    }
    previous = value;
  }
  const unavailable = '有限数列不适用';
  const monotonicity = rising && falling ? '非单调' : rising ? (equal ? '单调不减' : '严格递增') : falling ? (equal ? '单调不增' : '严格递减') : '常数数列';
  return {
    limit: unavailable, monotonicity, boundedness: '有界（有限输入）', supremum: label(max), infimum: label(min),
    convergence: unavailable, series: '有限和', absolute: unavailable, conditional: unavailable,
    infiniteSum: unavailable, criterion: '可在求和工具中计算输入范围内的有限和', speed: unavailable,
  };
}

type Operator = '+' | '-' | '*' | '/' | '^';
type Node = number | 'n' | { op: Operator | 'sin' | 'cos'; left: Node; right: Node; rationalArgument?: boolean };
const opNode = (node: Node | undefined) => typeof node === 'object' ? node : undefined;

/** Read the supported algebraic subset with the same associativity as the numeric evaluator. */
function algebra(tokens: string[]): Node | undefined {
  if (!tokens.includes('n')) {
    if (tokens.some(token => isLetter(token) && token !== 'e')) return;
    const value = compileExpression(tokens.join(''))(0);
    return Number.isFinite(value) ? value : undefined;
  }
  if (tokens.length === 1 && tokens[0] === 'n') return 'n';

  let depth = 0, additive = -1, multiplicative = -1, power = -1;
  for (const [index, token] of tokens.entries()) {
    if (token === '(') depth++;
    else if (token === ')') depth--;
    else if (depth === 0) {
      const previous = tokens[index - 1];
      if ((token === '+' || token === '-') && previous && !'+-*/^'.includes(previous)) additive = index;
      if (token === '*' || token === '/') multiplicative = index;
      if (token === '^' && power === -1) power = index;
    }
  }

  let split = additive >= 0 ? additive : multiplicative;
  if (split < 0 && (tokens[0] === '-' || tokens[0] === '+')) {
    const right = algebra(tokens.slice(1));
    return right === undefined || tokens[0] === '+' ? right : { op: '*', left: -1, right };
  }
  if (split < 0) split = power;
  if (split >= 0) {
    const left = algebra(tokens.slice(0, split)), right = algebra(tokens.slice(split + 1));
    if (left === undefined || right === undefined) return;
    return { op: tokens[split] as Operator, left, right };
  }
  if (tokens[0] === 'exp' && tokens[1] === '(' && tokens.at(-1) === ')') {
    const right = algebra(tokens.slice(2, -1));
    if (right !== undefined) return { op: '^', left: Math.E, right };
  }
  if ((tokens[0] === 'sin' || tokens[0] === 'cos') && tokens[1] === '(' && tokens.at(-1) === ')') {
    const argument = tokens.slice(2, -1);
    const left = algebra(argument);
    if (left !== undefined) return { op: tokens[0], left, right: 0,
      rationalArgument: argument.every(token => token === 'n' || /^[+\-*/^()]$/.test(token) || Number.isFinite(Number(token))) };
  }
  if (tokens[0] === '(' && tokens.at(-1) === ')') return algebra(tokens.slice(1, -1));
}

type Polynomial = [number, number, number];
function polynomialProduct(a: Polynomial, b: Polynomial): Polynomial | undefined {
  if (a[2] * b[2] !== 0 || a[2] * b[1] + a[1] * b[2] !== 0) return;
  const value: Polynomial = [a[0] * b[0], a[1] * b[0] + a[0] * b[1], a[2] * b[0] + a[1] * b[1] + a[0] * b[2]];
  if (value.every(Number.isFinite)) return value;
}

function polynomial(node: Node): Polynomial | undefined {
  if (typeof node === 'number') return [node, 0, 0];
  if (node === 'n') return [0, 1, 0];
  if (node.op === 'sin' || node.op === 'cos') return;
  const a = polynomial(node.left), b = polynomial(node.right);
  if (!a || !b) return;
  if (node.op === '*') return polynomialProduct(a, b);
  if (node.op === '^') {
    if (b[1] !== 0 || b[2] !== 0) return;
    if (b[0] === 0) return [1, 0, 0];
    if (b[0] === 1) return a;
    if (b[0] === 2) return polynomialProduct(a, a);
    return;
  }
  if (node.op === '/' && (b[0] === 0 || b[1] !== 0 || b[2] !== 0)) return;
  const value = a.map((coefficient, index) => node.op === '/' ? coefficient / b[0] : coefficient + (node.op === '-' ? -b[index] : b[index])) as Polynomial;
  if (value.every(Number.isFinite)) return value;
}

function affine(node: Node) {
  const p = polynomial(node);
  if (p && p[2] === 0 && p[1] !== 0) return { constant: p[0], slope: p[1] };
}

type Pattern = {
  coefficient: number;
  offset: number;
  kind: 'geometric';
  ratio: number;
} | {
  coefficient: number;
  offset: number;
  kind: 'power';
  start: number;
  exponent: number;
  alternating?: boolean;
} | {
  coefficient: number;
  offset: number;
  kind: 'telescoping';
  start: number;
};

function inverseAffine(node: Node): { start: number; coefficient: number } | undefined {
  const part = opNode(node);
  if (part?.op !== '/' || typeof part.left !== 'number') return;
  const a = affine(part.right);
  if (a && a.constant / a.slope > 0) return { start: a.constant / a.slope, coefficient: part.left / a.slope };
}

function geometric(base: number, exponent: Node): Pattern | undefined {
  const a = affine(exponent);
  if (!a || base === 0 && (a.slope <= 0 || a.constant !== 0)) return;
  if (base < 0 && (!Number.isSafeInteger(a.constant) || !Number.isSafeInteger(a.slope))) return;
  const coefficient = base ** a.constant, ratio = base ** a.slope;
  if (Number.isFinite(coefficient) && Number.isFinite(ratio) && coefficient !== 0 && (ratio !== 0 || base === 0)) {
    return { kind: 'geometric', coefficient, ratio, offset: 0 };
  }
}

function powerFactor(node: Node, reciprocal = false): Pattern | undefined {
  const part = opNode(node);
  const withPower = part?.op === '^' && typeof part.right === 'number';
  const a = affine(withPower ? part.left : node);
  if (!a) return;
  const exponent = (withPower ? part.right as number : 1) * (reciprocal ? -1 : 1);
  if (a.slope < 0 && !Number.isSafeInteger(exponent)) return;
  const start = a.constant / a.slope, coefficient = a.slope ** exponent;
  if (Number.isFinite(coefficient) && coefficient !== 0 && Number.isFinite(start) && (start > 0 || start === 0 && exponent >= 0)) {
    return { kind: 'power', coefficient, start, exponent, offset: 0 };
  }
}

function pattern(node: Node): Pattern | undefined {
  if (node === 'n') return powerFactor(node);
  if (typeof node === 'number') return;
  if (node.op === 'sin' || node.op === 'cos') return;
  const { op, left, right } = node;
  const scalarRight = typeof right === 'number' ? right : undefined;
  const scalarLeft = typeof left === 'number' ? left : undefined;

  if (op === '^' && scalarLeft !== undefined) return geometric(scalarLeft, right);
  if (op === '+' || op === '-') {
    const a = inverseAffine(left), b = inverseAffine(right);
    if (op === '-' && a && b && a.coefficient === b.coefficient && Math.abs(a.start - b.start) === 1) {
      return { kind: 'telescoping', start: Math.min(a.start, b.start), coefficient: a.start < b.start ? a.coefficient : -a.coefficient, offset: 0 };
    }
    if (scalarRight !== undefined) {
      const inner = pattern(left);
      if (inner) return { ...inner, offset: inner.offset + (op === '-' ? -scalarRight : scalarRight) };
    }
    if (scalarLeft !== undefined) {
      const inner = pattern(right);
      if (inner) return { ...inner, offset: scalarLeft + (op === '-' ? -inner.offset : inner.offset), coefficient: op === '-' ? -inner.coefficient : inner.coefficient };
    }
  }
  if (op === '*' || op === '/') {
    if (op === '/') {
      const a = polynomial(left), b = affine(right);
      if (a?.[2] === 0 && b) {
        const start = b.constant / b.slope, offset = a[1] / b.slope;
        if (start > 0 && Number.isFinite(start)) {
          return { kind: 'power', start, exponent: -1, offset, coefficient: a[0] / b.slope - offset * start };
        }
      }
    }
    if (scalarRight !== undefined && (op === '*' || scalarRight !== 0)) {
      const inner = pattern(left), scale = op === '*' ? scalarRight : 1 / scalarRight;
      if (inner) return { ...inner, offset: inner.offset * scale, coefficient: inner.coefficient * scale };
      return powerFactor(node);
    }
    if (scalarLeft !== undefined && op === '*') {
      const inner = pattern(right);
      if (inner) return { ...inner, offset: inner.offset * scalarLeft, coefficient: inner.coefficient * scalarLeft };
      return powerFactor(node);
    }
    if (scalarLeft !== undefined && op === '/') {
      const product = opNode(right);
      if (product?.op === '*') {
        const a = affine(product.left), b = affine(product.right);
        if (a && b) {
          const x = a.constant / a.slope, y = b.constant / b.slope;
          if (x > 0 && y > 0 && Math.abs(x - y) === 1) {
            return { kind: 'telescoping', start: Math.min(x, y), coefficient: scalarLeft / (a.slope * b.slope), offset: 0 };
          }
        }
      }
      const factor = powerFactor(right, true);
      if (factor) return { ...factor, coefficient: factor.coefficient * scalarLeft };
      return;
    }

    const a = pattern(left), b = pattern(right);
    const alternating = (candidate: Pattern | undefined): candidate is Extract<Pattern, { kind: 'geometric' }> =>
      candidate?.kind === 'geometric' && candidate.offset === 0 && candidate.ratio === -1;
    const alternatingPower = (sign: Extract<Pattern, { kind: 'geometric' }>, factor: Pattern | undefined): Pattern | undefined =>
      factor?.kind === 'power' && !factor.alternating && factor.offset === 0 ? { ...factor, alternating: true, coefficient: factor.coefficient * sign.coefficient } : undefined;
    if (alternating(a)) return alternatingPower(a, op === '/' ? powerFactor(right, true) : powerFactor(right) ?? b);
    if (op === '*' && alternating(b)) return alternatingPower(b, powerFactor(left) ?? a);
  }
  return powerFactor(node);
}

const finiteLimit = (value: number) => ({ limit: label(value), convergence: '收敛' });
const divergent = (criterion: string, infiniteSum = '发散') => ({ series: '发散', absolute: '否', conditional: '否', criterion, infiniteSum, speed: '不适用' });
function convergent(criterion: string, sum: string | number, speed: string, absolute = true, reference?: number, absoluteError?:number) {
  const value = typeof sum === 'number' ? sum : reference;
  const shown=typeof sum==='string'&&sum.startsWith('≈')?Number(sum.slice(1)):undefined;
  // The visible decimal is rounded; its reported uncertainty also covers that
  // final formatting step. The stored reference retains full working precision.
  const displayError=absoluteError!==undefined&&value!==undefined&&shown!==undefined&&Number.isFinite(shown)?absoluteError+Math.abs(value-shown):absoluteError;
  return {
    series: '收敛', absolute: absolute ? '是' : '否', conditional: absolute ? '否' : '是', criterion, speed,
    infiniteSum: typeof sum === 'string' ? sum : Number.isFinite(sum) ? label(sum) : '收敛和超出可表示的数值范围',
    infiniteSumValue: value !== undefined && Number.isFinite(value) ? value : undefined,
    infiniteSumError:displayError,
  };
}
const bounded = (a: number, b: number) => ({ boundedness: '有界', supremum: label(Math.max(a, b)), infimum: label(Math.min(a, b)) });
const unbounded = (positive: boolean, end?: number) => ({ boundedness: end === undefined ? '无界' : positive ? '有下界，无上界' : '有上界，无下界', supremum: positive || end === undefined ? positiveInfinity : label(end), infimum: !positive || end === undefined ? negativeInfinity : label(end) });
const nonzeroTerm = '级数收敛必要条件（通项不趋于 0）';

function scaled(scale: number, expression: string) {
  if (scale === 1) return expression;
  if (scale === -1) return `−${expression}`;
  return `${scale} × ${expression}`;
}

function sumPieces(pieces: [number, string][]) {
  return pieces.filter(([scale]) => scale !== 0).map(([scale, expression], index) => {
    if (index === 0) return scaled(scale, expression);
    return `${scale < 0 ? ' − ' : ' + '}${scaled(Math.abs(scale), expression)}`;
  }).join('') || '0';
}

function polynomialProperties([c, b, a]: Polynomial): SequenceProperties {
  const sumFormula = sumPieces([[c, '(n + 1)'], [b, 'n(n + 1)/2'], [a, 'n(n + 1)(2n + 1)/6']]);
  if (a === 0 && b === 0) {
    const series = c === 0 ? convergent('零级数', 0, '部分和恒为 0') : divergent(nonzeroTerm, c > 0 ? positiveInfinity : negativeInfinity);
    return { ...finiteLimit(c), ...bounded(c, c), monotonicity: '常数数列', sumFormula, ...series };
  }

  const growing = (a || b) > 0;
  let extremum: number | undefined = c;
  let monotonicity = growing ? '严格递增' : '严格递减';
  if (a !== 0) {
    const direction = Math.sign(a + b);
    if (direction === 0) monotonicity = growing ? '单调不减' : '单调不增';
    else if ((direction > 0) !== growing) {
      monotonicity = '非单调';
      const vertex = -b / a / 2;
      const valueAt = (n: number) => c + n * (b + n * a);
      const low = valueAt(Math.floor(vertex)), high = valueAt(Math.ceil(vertex));
      extremum = growing ? Math.min(low, high) : Math.max(low, high);
      if (!Number.isFinite(extremum) || !Number.isSafeInteger(Math.ceil(vertex))) extremum = undefined;
    }
  }
  const limit = growing ? positiveInfinity : negativeInfinity;
  const bounds = extremum === undefined
    ? { boundedness: growing ? '有下界，无上界' : '有上界，无下界', supremum: growing ? positiveInfinity : unknown, infimum: growing ? unknown : negativeInfinity }
    : unbounded(growing, extremum);
  return { limit, convergence: '发散', ...bounds, monotonicity, sumFormula, ...divergent(nonzeroTerm, limit) };
}

function geometricProperties({ coefficient: c, offset, ratio }: Extract<Pattern, { kind: 'geometric' }>): SequenceProperties {
  if (ratio === 1 || c === 0) return polynomialProperties([offset + c, 0, 0]);
  const starts = offset + c;
  if (!Number.isFinite(starts) || !Number.isFinite(offset + c * ratio) && Math.abs(ratio) <= 1) return { ...unknownProperties };
  const sumFormula = sumPieces([[offset, '(n + 1)'], [c, `(1 − (${ratio})^(n + 1))/(1 − (${ratio}))`]]);
  const grows = Math.abs(ratio) > 1;
  const limit = grows ? (ratio > 0 ? (c > 0 ? positiveInfinity : negativeInfinity) : '不存在（振荡）') : ratio === -1 ? '不存在（振荡）' : label(offset);
  const bounds = grows ? unbounded(c > 0, ratio > 0 ? starts : undefined) : bounded(starts, ratio < 0 ? offset + c * ratio : offset);
  const increases = grows === (c > 0);
  const monotonicity = ratio < 0 ? '非单调' : ratio === 0 ? (increases ? '单调不减' : '单调不增') : increases ? '严格递增' : '严格递减';
  const series = !grows && ratio !== -1 && offset === 0
    ? convergent('等比级数', c / (1 - ratio), ratio === 0 ? '首项后余项为 0' : `余项按 ${Math.abs(ratio)}^(n + 1) 衰减`)
    : divergent(nonzeroTerm, !grows && ratio !== -1 ? (offset > 0 ? positiveInfinity : negativeInfinity) : grows && ratio > 0 ? limit : undefined);
  return { limit, convergence: grows || ratio === -1 ? '发散' : '收敛', ...bounds, monotonicity, sumFormula,
    asymptote: Math.abs(ratio) < 1 ? label(offset) : undefined, ...series };
}

function powerProperties({ coefficient: c, offset, start, exponent, alternating }: Extract<Pattern, { kind: 'power' }>): SequenceProperties {
  if (c === 0) return polynomialProperties([offset, 0, 0]);
  if (exponent === 0) return geometricProperties({ kind: 'geometric', coefficient: c, offset, ratio: alternating ? -1 : 1 });
  const first = offset + c * start ** exponent;
  if (!Number.isFinite(first)) return { ...unknownProperties };
  const grows = exponent > 0;
  const monotonicity = alternating ? '非单调' : grows === (c > 0) ? '严格递增' : '严格递减';
  if (grows) {
    const limit = alternating ? '不存在（振荡）' : c > 0 ? positiveInfinity : negativeInfinity;
    return { limit, convergence: '发散', monotonicity, ...unbounded(c > 0, alternating ? undefined : first), ...divergent(nonzeroTerm, alternating ? undefined : limit) };
  }
  const p = -exponent;
  const range = bounded(first, alternating ? offset - c * (start + 1) ** exponent : offset);
  const common = { ...finiteLimit(offset), monotonicity, asymptote: label(offset), ...range };
  if (offset !== 0) return { ...common, ...divergent(nonzeroTerm, offset > 0 ? positiveInfinity : negativeInfinity) };
  if (alternating) {
    const harmonic = start === 1 && p === 1, squared = start === 1 && p === 2;
    const estimate=harmonic||squared?undefined:approximatePowerSum(c,start,p,true);
    const sum = harmonic ? scaled(c, 'ln(2)') : squared ? scaled(c, 'π²/12') : estimate?'≈'+label(estimate.value):'已收敛，暂未获得可靠数值';
    const reference = harmonic ? c * Math.LN2 : squared ? c * (Math.PI ** 2 / 12) : estimate?.value;
    return { ...common, ...convergent('交错级数判别法', sum, `余项至多为下一项的绝对值，按 n^(${label(-p)}) 衰减`, p > 1, reference,estimate?.absoluteError) };
  }
  if (p <= 1) return { ...common, ...divergent('p 级数判别法', c > 0 ? positiveInfinity : negativeInfinity) };
  const squared = start === 1 && p === 2;
  const estimate=squared?undefined:approximatePowerSum(c,start,p);
  const sum = squared ? scaled(c, 'π²/6') : estimate?'≈'+label(estimate.value):'已收敛，暂未获得可靠数值';
  return { ...common, ...convergent('p 级数判别法', sum, `余项按 n^(${label(1 - p)}) 衰减`, true, squared ? c * (Math.PI ** 2 / 6) : estimate?.value,estimate?.absoluteError) };
}

function telescopingProperties({ coefficient: c, offset, start }: Extract<Pattern, { kind: 'telescoping' }>): SequenceProperties {
  if (c === 0) return polynomialProperties([offset, 0, 0]);
  const first = offset + c / (start * (start + 1));
  if (!Number.isFinite(first)) return { ...unknownProperties };
  const sumFormula = sumPieces([[offset, '(n + 1)'], [c, `(1/${start} − 1/(n + ${start + 1}))`]]);
  const series = offset === 0 ? convergent('裂项相消', c / start, '余项按 1/n 衰减') : divergent(nonzeroTerm, offset > 0 ? positiveInfinity : negativeInfinity);
  return { ...finiteLimit(offset), ...bounded(first, offset), monotonicity: c > 0 ? '严格递减' : '严格递增',
    asymptote: label(offset), sumFormula, ...series };
}

function sequenceAlgebra(general: string|undefined) {
  if (!general) return;
  try { return algebra(expressionTokens(canonicalExpression(general))); }
  catch { return; }
}

type Oscillation = { coefficient: number; offset: number; decay?: { start: number; exponent: number } };
function oscillation(node: Node): Oscillation | undefined {
  if (typeof node !== 'object') return;
  if (node.op === 'sin' || node.op === 'cos') {
    // A nonzero rational step is incommensurate with 2π, so the samples are dense in [-1,1].
    if (node.rationalArgument && affine(node.left)) return { coefficient: 1, offset: 0 };
    return;
  }
  const left = oscillation(node.left), right = oscillation(node.right);
  const a = typeof node.left === 'number' ? node.left : undefined;
  const b = typeof node.right === 'number' ? node.right : undefined;
  if (left && b !== undefined) {
    if (node.op === '+' || node.op === '-') return { ...left, offset: left.offset + (node.op === '+' ? b : -b) };
    if (node.op === '*' || node.op === '/' && b !== 0) {
      const scale = node.op === '*' ? b : 1/b;
      return { ...left, coefficient: left.coefficient*scale, offset: left.offset*scale };
    }
  }
  if (right && a !== undefined) {
    if (node.op === '*') return { ...right, coefficient: right.coefficient*a, offset: right.offset*a };
    if (node.op === '+' || node.op === '-') {
      const sign = node.op === '+' ? 1 : -1;
      return { ...right, coefficient: right.coefficient*sign, offset: a+right.offset*sign };
    }
  }
  if (left && left.offset === 0 && !left.decay && node.op === '/') {
    const envelope = powerFactor(node.right, true);
    if (envelope?.kind === 'power' && envelope.exponent < 0 && envelope.start > 0) {
      return { ...left, coefficient: left.coefficient*envelope.coefficient, decay: { start: envelope.start, exponent: envelope.exponent } };
    }
  }
}

function oscillationProperties(shape: Oscillation): SequenceProperties {
  const { coefficient, offset, decay } = shape;
  if (![coefficient,offset].every(Number.isFinite)) return { ...unknownProperties };
  if (coefficient === 0) return polynomialProperties([offset,0,0]);
  if (decay) return {
    ...unknownProperties, ...finiteLimit(offset), monotonicity:'非单调', boundedness:'有界', asymptote:label(offset),
    ...(offset !== 0 ? divergent(nonzeroTerm, offset > 0 ? positiveInfinity : negativeInfinity) : {}),
  };
  return { ...unknownProperties, limit:'不存在（振荡）', convergence:'发散', monotonicity:'非单调',
    ...bounded(offset-Math.abs(coefficient),offset+Math.abs(coefficient)), ...divergent(nonzeroTerm) };
}

export function analyzeSequence(sequence: PreparedSequence): SequenceProperties {
  if (sequence.finiteLength) return finiteProperties(sequence, sequence.finiteLength);
  const node = sequenceAlgebra(sequence.general);
  if (node !== undefined) {
    const poly = polynomial(node);
    if (poly) return polynomialProperties(poly);
    const wave = oscillation(node);
    if (wave) return oscillationProperties(wave);
    const match = pattern(node);
    if (match && Number.isFinite(match.coefficient) && Number.isFinite(match.offset)) {
      if (match.kind === 'geometric') return geometricProperties(match);
      if (match.kind === 'power') return powerProperties(match);
      return telescopingProperties(match);
    }
  }
  return { ...unknownProperties };
}

export function analyzePartialSums(original: PreparedSequence, sums: PreparedSequence, start: 0 | 1) {
  if (original.finiteLength !== undefined) {
    return { properties: finiteProperties(sums, original.finiteLength - start) };
  }

  const shifted = (by: number) => by ? original.general?.replace(/\bn\b/g, `(n+${by})`) : original.general;
  const general = shifted(start);
  const terms = analyzeSequence({ ...original, general });
  const tail = analyzeSequence({ ...original, general: shifted(start + 1) });
  const properties = { ...unknownProperties };
  const asNumber = (bound: string) => Number(bound.replace('+∞','Infinity').replace('−∞','-Infinity'));
  const lower = asNumber(tail.infimum), upper = asNumber(tail.supremum);
  if (lower === 0 && upper === 0) properties.monotonicity = '常数数列';
  else if (lower >= 0) properties.monotonicity = lower > 0 || tail.monotonicity === '严格递减' ? '严格递增' : '单调不减';
  else if (upper <= 0) properties.monotonicity = upper < 0 || tail.monotonicity === '严格递增' ? '严格递减' : '单调不增';
  else if (lower < 0 && upper > 0) properties.monotonicity = '非单调';

  if (terms.series === '收敛') {
    properties.convergence = '收敛';
    properties.limit = terms.infiniteSum === '已收敛，暂未求得闭式' ? '存在，暂未求得闭式' : terms.infiniteSum==='已收敛，暂未获得可靠数值'?'存在，暂未获得可靠数值':terms.infiniteSum;
    properties.limitError=terms.infiniteSumError;
    properties.boundedness = '有界';
    if (terms.infiniteSumValue !== undefined) properties.asymptote = terms.infiniteSum;
  } else if (terms.series === '发散') {
    properties.convergence = '发散';
    properties.limit = terms.infiniteSum === '发散' ? '不存在' : terms.infiniteSum;
    if (properties.limit === positiveInfinity || properties.limit === negativeInfinity) {
      properties.boundedness = properties.limit === positiveInfinity ? '有下界，无上界' : '有上界，无下界';
      if (properties.limit === positiveInfinity) properties.supremum = positiveInfinity;
      else properties.infimum = negativeInfinity;
    }
  }

  const node = sequenceAlgebra(general);
  const matched = node === undefined ? undefined : pattern(node);
  if (matched&&matched.offset===0&&(matched.kind==='geometric'&&matched.ratio===-1||matched.kind==='power'&&matched.alternating&&matched.exponent<0)&&Number.isFinite(matched.coefficient)) {
    // Constant alternating terms have two prefixes. For decreasing alternating
    // powers, the even/odd prefixes enclose the limit; the first pair are extrema.
    Object.assign(properties, bounded(sums.at(0), sums.at(1)));
  } else if (lower >= 0) {
    properties.infimum = label(sums.at(0));
    if (terms.series === '收敛' && terms.infiniteSumValue !== undefined) properties.supremum = terms.infiniteSum;
  } else if (upper <= 0) {
    properties.supremum = label(sums.at(0));
    if (terms.series === '收敛' && terms.infiniteSumValue !== undefined) properties.infimum = terms.infiniteSum;
  }
  const formula = terms.sumFormula;
  return { properties, limitValue: terms.infiniteSumValue, general: start ? formula?.replace(/\bn\b/g, '(n − 1)') : formula };
}
