import type {Vector} from './scene';

type NumericNode = {type: 'number'; value: number} | {type: 'variable'; name: 'x' | 'y' | 't'} |
  {type: 'unary'; sign: 1 | -1; value: NumericNode} |
  {type: 'binary'; operation: string; left: NumericNode; right: NumericNode} |
  {type: 'call'; name: string; args: NumericNode[]};
type Comparison = {type: 'comparison'; operation: string; left: NumericNode; right: NumericNode};
type BooleanNode = Comparison | {type: 'boolean'; operation: 'and' | 'or'; left: BooleanNode; right: BooleanNode};
type Node = NumericNode | BooleanNode;
const numeric = (node: Node): node is NumericNode => node.type !== 'comparison' && node.type !== 'boolean';
const functions: Record<string, {arity: number; run: (...values: number[]) => number}> = {
  sin: {arity: 1, run: Math.sin}, cos: {arity: 1, run: Math.cos}, tan: {arity: 1, run: Math.tan},
  asin: {arity: 1, run: Math.asin}, acos: {arity: 1, run: Math.acos}, atan: {arity: 1, run: Math.atan},
  atan2: {arity: 2, run: Math.atan2}, sinh: {arity: 1, run: Math.sinh}, cosh: {arity: 1, run: Math.cosh},
  tanh: {arity: 1, run: Math.tanh}, sqrt: {arity: 1, run: Math.sqrt}, abs: {arity: 1, run: Math.abs},
  exp: {arity: 1, run: Math.exp}, ln: {arity: 1, run: Math.log}, log: {arity: 1, run: Math.log10},
  min: {arity: -2, run: Math.min}, max: {arity: -2, run: Math.max},
};

function tokens(source: string): string[] {
  if (source.length > 4000) throw new Error('表达式过长');
  const normalized = source.replace(/π/g, 'pi').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/×/g, '*')
    .replace(/÷/g, '/').replace(/−/g, '-').replace(/∧|&&/g, ' and ').replace(/∨|\|\|/g, ' or ');
  const result: string[] = [];
  let offset = 0;
  while (offset < normalized.length) {
    const tail = normalized.slice(offset);
    const whitespace = /^\s+/.exec(tail);
    if (whitespace) { offset += whitespace[0].length; continue; }
    const token = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|^(?:[a-zA-Z][a-zA-Z0-9]*)|^(?:<=|>=|==|[+\-*/^(),<>=])/.exec(tail)?.[0];
    if (!token) throw new Error(`不支持的符号：${tail[0]}`);
    result.push(token.toLowerCase()); offset += token.length;
    if (result.length > 1000) throw new Error('表达式过长');
  }
  return result;
}

class Parser {
  private index = 0;
  private depth = 0;
  constructor(private readonly items: string[]) {}
  private peek() { return this.items[this.index]; }
  private take(value: string) { if (this.peek() === value) { this.index++; return true; } return false; }
  private number(node: Node): NumericNode { if (!numeric(node)) throw new Error('此处需要数值表达式'); return node; }
  private condition(node: Node): BooleanNode { if (numeric(node)) throw new Error('条件需要比较符号'); return node; }
  parse() {
    if (!this.items.length) throw new Error('请输入表达式');
    const result = this.or();
    if (this.index !== this.items.length) throw new Error(`意外的符号：${this.peek()}`);
    return result;
  }
  private or(): Node {
    let node = this.and();
    while (this.take('or')) node = {type: 'boolean', operation: 'or', left: this.condition(node), right: this.condition(this.and())};
    return node;
  }
  private and(): Node {
    let node = this.compare();
    while (this.take('and')) node = {type: 'boolean', operation: 'and', left: this.condition(node), right: this.condition(this.compare())};
    return node;
  }
  private compare(): Node {
    let node = this.add();
    const operation = this.peek();
    if (['<', '<=', '>', '>=', '=', '=='].includes(operation)) {
      this.index++;
      node = {type: 'comparison', operation, left: this.number(node), right: this.number(this.add())};
    }
    return node;
  }
  private add(): Node {
    let node = this.multiply();
    while (this.peek() === '+' || this.peek() === '-') {
      const operation = this.items[this.index++];
      node = {type: 'binary', operation, left: this.number(node), right: this.number(this.multiply())};
    }
    return node;
  }
  private multiply(): Node {
    let node = this.unary();
    while (true) {
      let operation = this.peek();
      if (operation === '*' || operation === '/') this.index++;
      else if (operation && (operation === '(' || /^[\d.a-z]/.test(operation)) && operation !== 'and' && operation !== 'or') operation = '*';
      else break;
      node = {type: 'binary', operation, left: this.number(node), right: this.number(this.unary())};
    }
    return node;
  }
  private unary(): Node {
    if (this.take('+')) return {type: 'unary', sign: 1, value: this.number(this.unary())};
    if (this.take('-')) return {type: 'unary', sign: -1, value: this.number(this.unary())};
    let node = this.primary();
    if (this.take('^')) node = {type: 'binary', operation: '^', left: this.number(node), right: this.number(this.unary())};
    return node;
  }
  private primary(): Node {
    if (++this.depth > 80) throw new Error('括号嵌套过深');
    try {
      if (this.take('(')) {
        const node = this.or();
        if (!this.take(')')) throw new Error('缺少右括号');
        return node;
      }
      const token = this.items[this.index++];
      if (!token) throw new Error('表达式不完整');
      if (/^[\d.]/.test(token)) {
        const value = Number(token);
        if (!Number.isFinite(value)) throw new Error('数值超出范围');
        return {type: 'number', value};
      }
      if (token === 'pi' || token === 'e') return {type: 'number', value: token === 'pi' ? Math.PI : Math.E};
      if (token === 'x' || token === 'y' || token === 't') return {type: 'variable', name: token};
      const fn = Object.hasOwn(functions, token) ? functions[token] : undefined;
      if (!fn) throw new Error(`未知名称：${token}`);
      if (!this.take('(')) throw new Error(`${token} 需要括号`);
      const args: NumericNode[] = [];
      if (!this.take(')')) {
        do { args.push(this.number(this.or())); } while (this.take(','));
        if (!this.take(')')) throw new Error('缺少右括号');
      }
      if ((fn.arity >= 0 && args.length !== fn.arity) || (fn.arity < 0 && args.length < -fn.arity)) throw new Error(`${token} 参数数量不正确`);
      return {type: 'call', name: token, args};
    } finally { this.depth--; }
  }
}

function evaluate(node: NumericNode, point: Vector, time: number): number {
  if (node.type === 'number') return node.value;
  if (node.type === 'variable') return node.name === 't' ? time : point[node.name];
  if (node.type === 'unary') return node.sign * evaluate(node.value, point, time);
  if (node.type === 'call') return functions[node.name].run(...node.args.map(arg => evaluate(arg, point, time)));
  const left = evaluate(node.left, point, time), right = evaluate(node.right, point, time);
  switch (node.operation) {
    case '+': return left + right;
    case '-': return left - right;
    case '*': return left * right;
    case '/': return left / right;
    default: return left ** right;
  }
}

function test(node: BooleanNode, point: Vector, time: number, boundary = false): boolean {
  if (node.type === 'boolean') return node.operation === 'and' ? test(node.left, point, time, boundary) && test(node.right, point, time, boundary) : test(node.left, point, time, boundary) || test(node.right, point, time, boundary);
  const left = evaluate(node.left, point, time), right = evaluate(node.right, point, time);
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  switch (node.operation) {
    case '<': return left < right;
    case '<=': return left <= right;
    case '>': return left > right;
    case '>=': return left >= right;
    default: return left === right || (boundary && Math.abs(left - right) <= 8 * Number.EPSILON * (Math.abs(left) + Math.abs(right)));
  }
}

function constant(node: NumericNode): boolean {
  if (node.type === 'variable') return false;
  if (node.type === 'unary') return constant(node.value);
  if (node.type === 'binary') return constant(node.left) && constant(node.right);
  if (node.type === 'call') return node.args.every(constant);
  return true;
}

type Polynomial = number[];
function polyProduct(a: Polynomial, b: Polynomial): Polynomial | undefined {
  if (a.length + b.length > 4) return undefined;
  const result = Array(a.length + b.length - 1).fill(0) as number[];
  a.forEach((value, i) => b.forEach((other, j) => result[i + j] += value * other));
  return result;
}
function polynomial(node: NumericNode, from: Vector, to: Vector, time: number, endTime: number): Polynomial | undefined {
  if (node.type === 'number') return [node.value];
  if (node.type === 'variable') return node.name === 't' ? (time === endTime ? [time] : [time, endTime - time]) : [from[node.name], to[node.name] - from[node.name]];
  if (node.type === 'unary') return polynomial(node.value, from, to, time, endTime)?.map(value => value * node.sign);
  if (node.type === 'call') return constant(node) ? [evaluate(node, from, time)] : undefined;
  const left = polynomial(node.left, from, to, time, endTime), right = polynomial(node.right, from, to, time, endTime);
  if (!left || !right) return undefined;
  if (node.operation === '+' || node.operation === '-') return Array.from({length: Math.max(left.length, right.length)}, (_, i) => (left[i] ?? 0) + (node.operation === '+' ? 1 : -1) * (right[i] ?? 0));
  if (node.operation === '*') return polyProduct(left, right);
  if (node.operation === '/' && right.length === 1 && right[0] !== 0) return left.map(value => value / right[0]);
  if (node.operation === '^' && right.length === 1 && Number.isInteger(right[0]) && right[0] >= 0 && right[0] <= 2) {
    if (right[0] === 0) return [1];
    return right[0] === 1 ? left : polyProduct(left, left);
  }
  return undefined;
}

/** Fractions stay distinct down to floating-point resolution, including extremely narrow fields. */
export function uniqueFieldFractions(values: number[]): number[] {
  const sorted = values.filter(value => Number.isFinite(value) && value >= 0 && value <= 1).sort((a, b) => a - b);
  return sorted.filter((value, index) => index === 0 || Math.abs(value - sorted[index - 1]) > Number.EPSILON * 2 * Math.max(1, Math.abs(value)));
}

function roots(node: Comparison, from: Vector, to: Vector, time: number, endTime: number): number[] {
  const difference: NumericNode = {type: 'binary', operation: '-', left: node.left, right: node.right};
  const coefficients = polynomial(difference, from, to, time, endTime);
  if (coefficients && coefficients.every(Number.isFinite)) {
    const [c = 0, b = 0, a = 0] = coefficients;
    if (a === 0) return b === 0 ? [] : [-c / b];
    // Evaluate at the vertex instead of b²-4ac: preserves small roots when the
    // original expression can evaluate its vertex accurately (e.g. x²<=ε).
    const center = -b / (2 * a);
    const point = {x: from.x + (to.x - from.x) * center, y: from.y + (to.y - from.y) * center};
    const distanceSquared = -evaluate(difference, point, time + (endTime - time) * center) / a;
    if (distanceSquared < 0) return [];
    const radius = Math.sqrt(distanceSquared);
    return [center - radius, center + radius];
  }
  // General transcendental/discontinuous predicates have no finite guaranteed
  // root enumeration. This numerical fallback brackets continuous sign changes
  // on 256 subintervals; analytic linear/quadratic predicates above are exact.
  const value = (fraction: number) => evaluate(difference, {x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction}, time + (endTime - time) * fraction);
  const result: number[] = [];
  let previous = value(0);
  if (previous === 0) result.push(0);
  for (let index = 1; index <= 256; index++) {
    const fraction = index / 256, current = value(fraction);
    if (current === 0) result.push(fraction);
    if (Number.isFinite(previous) && Number.isFinite(current) && Math.sign(previous) !== Math.sign(current) && previous !== 0 && current !== 0) {
      let low = (index - 1) / 256, high = fraction, lowValue = previous;
      for (let iteration = 0; iteration < 60; iteration++) {
        const middle = (low + high) / 2, middleValue = value(middle);
        if (!Number.isFinite(middleValue)) break;
        if (middleValue === 0) { low = high = middle; break; }
        if (Math.sign(middleValue) === Math.sign(lowValue)) { low = middle; lowValue = middleValue; } else high = middle;
      }
      result.push((low + high) / 2);
    }
    previous = current;
  }
  return result;
}

export function compileExpression(source: string) {
  const node = new Parser(tokens(source)).parse();
  if (!numeric(node)) throw new Error('场强需要数值表达式');
  return {evaluate: (point: Vector, time = 0) => evaluate(node, point, time), uniform: constant(node)};
}

export function compileCondition(source: string) {
  const node = new Parser(tokens(source)).parse();
  if (numeric(node)) throw new Error('条件需要比较符号');
  const comparisons: Comparison[] = [];
  const collect = (value: BooleanNode) => { if (value.type === 'comparison') comparisons.push(value); else { collect(value.left); collect(value.right); } };
  collect(node);
  return {evaluate: (point: Vector, time = 0) => test(node, point, time),
    // Only root classification uses a roundoff allowance. Ordinary per-point
    // equality stays exact, without turning a zero-width locus into a strip.
    evaluateBoundary: (point: Vector, time = 0) => test(node, point, time, true),
    boundaryFractions: (from: Vector, to: Vector, time = 0, endTime = time) => uniqueFieldFractions(comparisons.flatMap(comparison => roots(comparison, from, to, time, endTime)))};
}

export function validateExpression(source: string, condition = false): string | undefined {
  try { if (condition) compileCondition(source); else compileExpression(source); return undefined; }
  catch (error) { return error instanceof Error ? error.message : '表达式无效'; }
}
