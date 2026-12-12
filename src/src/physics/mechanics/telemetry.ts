export type BodyMeasurement = {
  id: string; number?: number; x: number; y: number; vx: number; vy: number;
  ax: number | null; ay: number | null;
};
type Quantity = {value: number; length: number; time: number};
type Node = {kind: 'number'; value: number} | {kind: 'reading'; name: string; number: number}
  | {kind: 'unary'; sign: number; child: Node} | {kind: 'binary'; operator: string; left: Node; right: Node};
export type CompiledReadout = {expression: string; tree: Node};

export function compileReadout(expression: string): CompiledReadout {
  const source = expression.replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-');
  if (source.length > 160) throw new Error('公式最多 160 个字符');
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z]+|[^\s]/g) ?? [];
  let index = 0;
  function primary(depth: number): Node {
    if (depth > 24) throw new Error('括号嵌套过多');
    const token = tokens[index++];
    if (token === '+' || token === '-') return {kind: 'unary', sign: token === '-' ? -1 : 1, child: primary(depth + 1)};
    if (token === '(') {
      const child = sum(depth + 1);
      if (tokens[index++] !== ')') throw new Error('请补全括号');
      return child;
    }
    if (['v', 'a', 'x', 'y'].includes(token)) {
      if (tokens[index++] !== '(') throw new Error('物理量后需要括号和物体编号');
      const number = tokens[index++];
      if (!/^\d+$/.test(number ?? '') || Number(number) <= 0 || !Number.isSafeInteger(Number(number)) || tokens[index++] !== ')') throw new Error('括号内请填写物体编号');
      return {kind: 'reading', name: token, number: Number(number)};
    }
    if (token && /^(?:\d|\.)/.test(token) && Number.isFinite(Number(token))) return {kind: 'number', value: Number(token)};
    throw new Error('请输入数字、v()、a()、x()、y() 和加减乘除');
  }
  function product(depth: number): Node {
    let left = primary(depth);
    while (tokens[index] === '*' || tokens[index] === '/') left = {kind: 'binary', operator: tokens[index++], left, right: primary(depth)};
    return left;
  }
  function sum(depth: number): Node {
    let left = product(depth);
    while (tokens[index] === '+' || tokens[index] === '-') left = {kind: 'binary', operator: tokens[index++], left, right: product(depth)};
    return left;
  }
  const tree = sum(0);
  if (index !== tokens.length) throw new Error('请检查运算符和括号');
  return {expression, tree};
}

export function evaluateReadout(compiled: CompiledReadout, measurements: Map<number, BodyMeasurement>) {
  function checkReferences(node: Node) {
    if (node.kind === 'reading' && !measurements.has(node.number)) throw new Error(`物体 #${node.number} 不存在或为连接件`);
    if (node.kind === 'unary') checkReferences(node.child);
    if (node.kind === 'binary') { checkReferences(node.left); checkReferences(node.right); }
  }
  checkReferences(compiled.tree);
  function evaluate(node: Node): Quantity {
    if (node.kind === 'number') return {value: node.value, length: 0, time: 0};
    if (node.kind === 'reading') {
      const body = measurements.get(node.number);
      if (!body) throw new Error(`物体 #${node.number} 不存在或为连接件`);
      if (node.name === 'x' || node.name === 'y') return {value: body[node.name], length: 1, time: 0};
      if (node.name === 'v') return {value: Math.hypot(body.vx, body.vy), length: 1, time: -1};
      if (body.ax === null || body.ay === null) throw new Error('等待下一物理步');
      return {value: Math.hypot(body.ax, body.ay), length: 1, time: -2};
    }
    if (node.kind === 'unary') { const value = evaluate(node.child); return {...value, value: value.value * node.sign}; }
    const a = evaluate(node.left), b = evaluate(node.right);
    if (node.operator === '+' || node.operator === '-') {
      if (a.length !== b.length || a.time !== b.time) throw new Error('相加减的物理量单位须一致');
      return {...a, value: node.operator === '+' ? a.value + b.value : a.value - b.value};
    }
    if (node.operator === '/' && b.value === 0) throw new Error('除数为 0');
    const sign = node.operator === '*' ? 1 : -1;
    return {value: sign === 1 ? a.value * b.value : a.value / b.value, length: a.length + sign * b.length, time: a.time + sign * b.time};
  }
  const value = evaluate(compiled.tree);
  if (!Number.isFinite(value.value)) throw new Error('结果超出数值范围');
  const power = (name: string, exponent: number) => exponent === 0 ? '' : exponent === 1 ? name : exponent === 2 ? `${name}²` : `${name}^${exponent}`;
  const numerator = [power('m', Math.max(0, value.length)), power('s', Math.max(0, value.time))].filter(Boolean).join('·');
  const denominator = [power('m', Math.max(0, -value.length)), power('s', Math.max(0, -value.time))].filter(Boolean).join('·');
  return {value: value.value, unit: denominator ? `${numerator || '1'}/${denominator}` : numerator};
}
