import { canonicalExpression, expressionTokens, freeVariables, functionNames } from './expression';
import { compileExpression } from './math';
import type { PreparedSequence, SequenceCandidate, SequenceSource } from './sequenceTypes';

export const maxSequenceIndex = 100_000;

const subscripts = '₀₁₂₃₄₅₆₇₈₉ₙ₊₋';
const normalIndices = '0123456789n+-';
const subscriptIndex = /([a-z0-9])([₀₁₂₃₄₅₆₇₈₉ₙ₊₋]+)/g;
const indexPattern = String.raw`(?:\(([^()]*)\)|\[([^\[\]]*)\]|_\{([^{}]*)\}|_(n|\d+))`;
const termPattern = new RegExp(`^([a-z][a-z0-9]*)${indexPattern}$`);

function normalize(source: string) {
  return source.replace(/[！-～]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    .replace(/、/g, ',').replace(/[−–]/g, '-').replace(/√(?=\s*\()/g, 'sqrt')
    .replace(subscriptIndex, (_, name: string, index: string) => `${name}_{${Array.from(index, char => normalIndices[subscripts.indexOf(char)]).join('')}}`);
}

function assignment(source: string) {
  const [left, right, extra] = source.split('=');
  if (extra !== undefined || (right !== undefined && (!left || !right))) throw Error('请填写完整的数列等式');
  return right === undefined ? { right: left } : { left, right };
}

function readTerm(source: string) {
  const match = termPattern.exec(source);
  if (match) return { label: match[1], index: match[2] ?? match[3] ?? match[4] ?? match[5] };
}

function replaceReferences(source: string, label: string, replace: (index: string | undefined) => string) {
  const pattern = new RegExp(`${label}${indexPattern}|${label}(?=[([_])`, 'g');
  return source.replace(pattern, (match, paren, square, brace, plain, offset: number) => {
    // A sequence named n, for example, must not capture the n in ln(n).
    if (source[offset + label.length] === '(') {
      const token = source.slice(0, offset + label.length).match(/[a-z]+$/i)?.[0].toLowerCase();
      if (token && [...functionNames, 'sum'].some(name => token.endsWith(name))) return match;
    }
    return replace(paren ?? square ?? brace ?? plain);
  });
}

function formulaExpression(source: string) {
  const { left, right } = assignment(normalize(source).replace(/\s/g, ''));
  if (left !== undefined && readTerm(left)?.index !== 'n') throw Error('通项公式请写成 a(n)=表达式，或直接输入表达式');
  return right;
}

function relativeIndex(source: string | undefined) {
  if (source === 'n') return 0;
  if (source && /^n[+-]\d+$/.test(source)) {
    const offset = Number(source.slice(1));
    if (Math.abs(offset) <= maxSequenceIndex) return offset;
  }
  throw Error('递推下标请使用 n 或 n 加减整数');
}

function recurrenceParts(formula: string) {
  const { left, right } = assignment(normalize(formula).replace(/\s/g, ''));
  const term = left === undefined ? undefined : readTerm(left);
  if (!term) throw Error('递推等式左边请使用 a(n) 或 a(n+k)，其中 k 为正整数');
  const start = relativeIndex(term.index);
  if (start < 0) throw Error(`递推等式左边请使用 ${term.label}(n) 或 ${term.label}(n+k)，其中 k 为正整数`);
  return { start, right, label: term.label };
}

function splitInitial(source: string) {
  const normalized = normalize(source).trim().replace(/([,;])\s*\n\s*/g, '$1');
  if (!normalized) return [];
  const values: ReturnType<typeof assignment>[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i];
    if (char === '(' || char === '[' || char === '{') depth++;
    if (char === ')' || char === ']' || char === '}') depth--;
    if (depth === 0 && /[,;\n]/.test(char)) {
      values.push(assignment(normalized.slice(start, i).replace(/\s/g, '')));
      start = i + 1;
    }
  }
  values.push(assignment(normalized.slice(start).replace(/\s/g, '')));
  return values;
}

function checkIndex(index: number) {
  if (!Number.isSafeInteger(index) || index < 0) throw Error('下标必须是可精确表示的非负整数');
}

function numericParameters(source: SequenceSource) {
  const parameters = { ...source.parameters };
  for (const [key, value] of Object.entries(parameters)) {
    if (!Number.isFinite(value)) throw Error(`参数 ${key} 必须是有限实数`);
  }
  parameters.y ??= 1;
  parameters.z ??= 1;
  return parameters;
}

function numberOrGap(value: number) {
  return Number.isFinite(value) ? value : NaN;
}

function closeTerm(left: number, right: number) {
  return Number.isFinite(left) && Number.isFinite(right)
    && Math.abs(left - right) <= 16 * Number.EPSILON * Math.max(Math.abs(left), Math.abs(right));
}

const maxSummands = 10_000;
const sumStart = /(?:sum|∑)\(/i;
type SumParts = [lower: string, upper: string, body: string];

function replaceSums(source: string, replace: (parts: SumParts) => string) {
  let text = source.replace(/\s/g, ''), expression = '';
  let match = sumStart.exec(text);
  if (match && text.length > 1200) throw Error('求和表达式过长，请简化');
  while (match) {
    expression += text.slice(0, match.index);
    const parts: string[] = [];
    let start = match.index + match[0].length, end = start, depth = 1;
    for (; end < text.length; end++) {
      const char = text[end];
      if (char === '(') depth++;
      if (char === ')' && --depth === 0) break;
      if (char === ',' && depth === 1) {
        parts.push(text.slice(start, end));
        start = end + 1;
      }
    }
    parts.push(text.slice(start, end));
    if (depth !== 0 || parts.length !== 3 || parts.some(part => !part)) throw Error('请填写求和的下限、上限和通项');
    expression += replace(parts as SumParts);
    text = text.slice(end + 1);
    match = sumStart.exec(text);
  }
  return expression + text;
}

export function sequenceSumDefinition(source: Extract<SequenceSource,{kind:'formula'}>) {
  let match: { source: SequenceSource; start: 0 | 1 } | undefined;
  const outside = replaceSums(formulaExpression(source.formula), ([lower, upper, body]) => {
    if ((lower === '0' || lower === '1') && upper === 'n') {
      match = { source: {kind:'formula',formula:body,parameters:source.parameters}, start:Number(lower) as 0|1 };
    }
    return '#sum#';
  });
  return /^\(*#sum#\)*$/.test(outside) ? match : undefined;
}

function expressionParameters(source: string, exclude: string[]): string[] {
  const nested: string[] = [];
  const outside = replaceSums(source, ([lower, upper, body]) => {
    nested.push(...expressionParameters(lower, exclude), ...expressionParameters(upper, exclude), ...expressionParameters(body, [...exclude, 'n']));
    return '(0)';
  });
  return [...freeVariables(outside, exclude), ...nested];
}

function compileIndexedExpression(source: string, context: Record<string, number>) {
  if (!sumStart.test(source.replace(/\s/g, ''))) return compileExpression(source, context);
  const used = new Set([...source, ...Object.keys(context)]);
  let nextMarker = 0x4e00;
  let remaining = 0;
  function compile(text: string): (x: number) => number {
    const sums: { marker: string; evaluate: (x: number) => number }[] = [];
    const outside = replaceSums(text, ([lower, upper, body]) => {
      let marker: string;
      do { marker = String.fromCharCode(nextMarker++); } while (used.has(marker));
      const firstIndex = compile(lower), lastIndex = compile(upper), summand = compile(body);
      sums.push({ marker, evaluate(x) {
        const first = firstIndex(x), last = lastIndex(x);
        if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) throw Error('求和上下限必须是整数');
        if (first > last) return 0;
        if (last - first >= remaining) throw Error(`每项最多计算 ${maxSummands} 个求和项`);
        const oldIndex = context.n;
        let sum = 0;
        try {
          for (let n = first; n <= last; n++) {
            if (--remaining < 0) throw Error(`每项最多计算 ${maxSummands} 个求和项`);
            context.n = n;
            sum += summand(x);
          }
          return sum;
        } finally {
          if (oldIndex === undefined) delete context.n;
          else context.n = oldIndex;
        }
      } });
      return `(${marker})`;
    });
    const evaluate = compileExpression(outside, context);
    return x => {
      for (const sum of sums) context[sum.marker] = sum.evaluate(x);
      return evaluate(x);
    };
  }
  const evaluate = compile(source);
  return (x: number) => { remaining = maxSummands; return evaluate(x); };
}

function bindFormula(expression: string) {
  let tokens: string[] | undefined;
  let names: Set<string> | undefined;
  if (!sumStart.test(expression)) {
    const canonical = canonicalExpression(expression);
    names = new Set(freeVariables(canonical, ['n']));
    tokens = expressionTokens(canonical);
  }
  const context: Record<string, number> = {};
  const evaluate = compileIndexedExpression(expression, context);
  function at(index: number) {
    checkIndex(index);
    context.n = index;
    return numberOrGap(evaluate(context.x ?? 1));
  }
  return (parameters: Record<string, number>) => {
    for (const name of Object.keys(context)) delete context[name];
    Object.assign(context, parameters);
    return { general: tokens?.map(token => names?.has(token) ? `(${parameters[token] ?? 1})` : token).join(''), at };
  };
}

function compileFormula(expression: string, parameters: Record<string, number>) {
  return bindFormula(expression)(parameters);
}

export function createFormulaPreparation(formula: string) {
  const bind = bindFormula(formulaExpression(formula));
  // Rebind only between synchronous worker requests; no frame shares a mutable evaluation in progress.
  return (source: Extract<SequenceSource,{kind:'formula'}>): PreparedSequence => ({...bind(numericParameters(source)),candidates:[]});
}

function constantTerm(expression: string, parameters: Record<string, number>, label = 'a') {
  if (expressionParameters(expression, []).includes('n')) throw Error('初始项和有限项不能依赖下标 n');
  replaceReferences(expression.replace(/\s/g, ''), label, () => { throw Error('初始项和有限项不能引用其他数列项'); });
  const value = compileIndexedExpression(expression, { ...parameters })(parameters.x ?? 1);
  if (!Number.isFinite(value)) throw Error('请输入有限实数');
  return value;
}

export function sequenceParameterNames(source: SequenceSource): string[] {
  let expressions: string[];
  if (source.kind === 'formula') expressions = [formulaExpression(source.formula)];
  else if (source.kind === 'finite') expressions = [
    ...source.terms.map(normalize), ...(source.continuation ? [formulaExpression(source.continuation)] : []),
  ];
  else {
    const { right, label } = recurrenceParts(source.formula);
    expressions = [replaceReferences(right, label, () => '(0)'), ...splitInitial(source.initial).map(item => item.right)];
  }
  return [...new Set(expressions.flatMap(expression => expressionParameters(expression, ['n'])))].sort();
}

function finiteCandidates(values: number[]) {
  const candidates: SequenceCandidate[] = [];
  if (values.length < 3) return candidates;
  const [first, second] = values;
  const difference = second - first;
  if (Number.isFinite(difference) && values.every((value, n) => closeTerm(value, first + difference * n))) {
    candidates.push({ label: '等差候选', formula: difference === 0 ? String(first) : `(${first})+(${difference})*n` });
  }
  const ratio = second / first;
  if (Number.isFinite(ratio) && ratio !== 1 && values.every((value, n) => closeTerm(value, first * ratio ** n))) {
    candidates.push({ label: '等比候选', formula: `(${first})*(${ratio})^n` });
  }
  return candidates;
}

type Affine = { scale: number; offset: number };

// Decompose only expressions built from constants, addition and linear products/quotients.
// This establishes linearity structurally before deriving a closed form.
function affineTerm(tokens: string[], symbol: string, parameters: Record<string, number>): Affine | undefined {
  if (!tokens.includes(symbol)) {
    const offset = compileExpression(tokens.join(''), parameters)(parameters.x ?? 1);
    return Number.isFinite(offset) ? { scale: 0, offset } : undefined;
  }
  if (tokens.length === 1) return { scale: 1, offset: 0 };
  let depth = 0;
  let additive = -1;
  let multiplicative = -1;
  let outerClose = -1;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === '(') depth++;
    else if (token === ')' && --depth === 0 && outerClose < 0) outerClose = i;
    else if (depth === 0) {
      if (token === '*' || token === '/') multiplicative = i;
      if ((token === '+' || token === '-') && i > 0 && !['+', '-', '*', '/', '^'].includes(tokens[i - 1])) additive = i;
    }
  }
  if (tokens[0] === '(' && outerClose === tokens.length - 1) return affineTerm(tokens.slice(1, -1), symbol, parameters);
  const split = additive >= 0 ? additive : multiplicative;
  if (split >= 0) {
    const lhs = tokens.slice(0, split), rhs = tokens.slice(split + 1);
    const operation = tokens[split];
    if ((operation === '/' && rhs.includes(symbol)) || (operation === '*' && lhs.includes(symbol) && rhs.includes(symbol))) return undefined;
    const left = affineTerm(lhs, symbol, parameters), right = affineTerm(rhs, symbol, parameters);
    if (!left || !right) return undefined;
    if (operation === '+') return { scale: left.scale + right.scale, offset: left.offset + right.offset };
    if (operation === '-') return { scale: left.scale - right.scale, offset: left.offset - right.offset };
    if (operation === '*') return { scale: left.scale * right.offset + right.scale * left.offset, offset: left.offset * right.offset };
    if (right.offset !== 0) return { scale: left.scale / right.offset, offset: left.offset / right.offset };
    return undefined;
  }
  if (tokens[0] === '+' || tokens[0] === '-') {
    const term = affineTerm(tokens.slice(1), symbol, parameters);
    if (term && tokens[0] === '-') return { scale: -term.scale, offset: -term.offset };
    return term;
  }
  return undefined;
}

function firstOrderFormula(rule: Affine, initial: number) {
  const { scale, offset } = rule;
  if (![scale, offset].every(Number.isFinite)) return undefined;
  if (scale === 1) return offset === 0 ? String(initial) : `(${initial})+(${offset})*n`;
  if (offset === 0) return initial === 0 ? '0' : `(${initial})*(${scale})^n`;
  const fixed = offset / (1 - scale);
  const delta = initial - fixed;
  if (!Number.isFinite(delta) || !closeTerm(fixed + delta, initial) || fixed === 0) return undefined;
  return delta === 0 ? String(fixed) : `(${fixed})+(${delta})*(${scale})^n`;
}

function prepareRecurrence(source: Extract<SequenceSource, { kind: 'recurrence' }>, parameters: Record<string, number>): PreparedSequence {
  const { start, right, label } = recurrenceParts(source.formula);
  // The recurrence's predecessor references are resolved at the outer n.
  function checkSummands(expression: string) {
    replaceSums(expression, ([lower, upper, body]) => {
      replaceReferences(body, label, () => { throw Error('求和通项暂不支持引用递推数列项'); });
      checkSummands(lower);
      checkSummands(upper);
      return '(0)';
    });
  }
  checkSummands(right);
  const placeholders = new Map<number, string>();
  const used = new Set([...right, ...Object.keys(parameters)]);
  let nextPlaceholder = 0x4e00;
  const substituted = replaceReferences(right, label, index => {
    const distance = start - relativeIndex(index);
    if (distance <= 0) throw Error('递推公式只能引用较早的数列项');
    const existing = placeholders.get(distance);
    if (existing) return `(${existing})`;
    let symbol: string;
    do { symbol = String.fromCharCode(nextPlaceholder++); } while (used.has(symbol));
    placeholders.set(distance, symbol);
    return `(${symbol})`;
  });
  const initial = splitInitial(source.initial);
  const required = Math.max(start, ...placeholders.keys());
  if (required > maxSequenceIndex) throw Error('递推公式的下标跨度过大');
  if (initial.length < required) throw Error(`请提供从 ${label}(0) 到 ${label}(${required - 1}) 的初始项`);
  const values: number[] = [];
  const explicit = initial.some(item => item.left !== undefined);
  initial.forEach(({ left, right }, i) => {
    const term = left === undefined ? undefined : readTerm(left);
    if (term && term.label !== label) throw Error(`初始项须使用数列 ${label} 的名称`);
    const index = term?.index;
    const position = explicit && index && /^\d+$/.test(index) ? Number(index) : !explicit ? i : NaN;
    if (!Number.isSafeInteger(position) || position >= initial.length || values[position] !== undefined) {
      throw Error('初始项下标必须从 0 连续编号，且不能重复');
    }
    try { values[position] = constantTerm(right, parameters, label); }
    catch { throw Error(`初始项 ${label}(${position}) 必须是有效的有限实数表达式`); }
  });
  const context = { ...parameters };
  const evaluate = compileIndexedExpression(substituted, context);
  function next(index: number) {
    context.n = index - start;
    for (const [distance, symbol] of placeholders) {
      const previous = values[index - distance];
      if (!Number.isFinite(previous)) return NaN;
      context[symbol] = previous;
    }
    return numberOrGap(evaluate(context.x ?? 1));
  }
  for (let index = required; index < values.length; index++) {
    if (!closeTerm(values[index], next(index))) throw Error(`初始项 ${label}(${index}) 与递推关系不一致`);
  }
  let general: string | undefined;
  if (required === 1 && placeholders.size === 1 && !sumStart.test(substituted)) {
    const tokens = expressionTokens(canonicalExpression(substituted));
    if (!tokens.includes('n')) {
      const rule = affineTerm(tokens, placeholders.get(1)!, parameters);
      if (rule) general = firstOrderFormula(rule, values[0]);
    }
  }
  return {
    general, recurrence: source.formula, initial: source.initial, candidates: [],
    at(index) {
      checkIndex(index);
      if (index > maxSequenceIndex) throw Error(`递推计算支持的最大下标为 ${maxSequenceIndex}`);
      while (values.length <= index) values.push(next(values.length));
      return values[index];
    },
  };
}

export function prepareSequence(source: SequenceSource): PreparedSequence {
  const parameters = numericParameters(source);
  if (source.kind === 'formula') return { ...compileFormula(formulaExpression(source.formula), parameters), candidates: [] };
  if (source.kind === 'recurrence') return prepareRecurrence(source, parameters);
  if (source.terms.length === 0) throw Error('请至少输入一个数列项');
  const values = source.terms.map((term, index) => {
    try { return constantTerm(normalize(term), parameters); }
    catch { throw Error(`数列项 a(${index}) 必须是有效的有限实数表达式`); }
  });
  const candidates = finiteCandidates(values);
  if (source.continuation) {
    const continued = compileFormula(formulaExpression(source.continuation), parameters);
    values.forEach((value, index) => {
      if (!closeTerm(value, continued.at(index))) throw Error(`延拓假设与已输入的 a(${index}) 不一致`);
    });
    return { ...continued, candidates };
  }
  return {
    finiteLength: values.length, candidates,
    at(index) {
      checkIndex(index);
      if (index >= values.length) throw Error(`未输入数列项 a(${index})`);
      return values[index];
    },
  };
}
