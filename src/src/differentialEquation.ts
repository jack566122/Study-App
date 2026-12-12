import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import 'nerdamer/Solve';
import {numberText} from './calculusInput';
import type {EquationRequest, EquationResult} from './equationSolveTypes';
import {canonicalExpression, expressionTokens, functionNames, isLetter, normalizeExpression, restoreInverseFunctionNames} from './expression';
import {compileExpression} from './math';
import {casSource} from './plotAnalysis';
import {eulerForcing,eulerOperator,higherOrderBasis,higherOrderParticular} from './odeLinearExtensions';
import {integrateInitialValue,solveDerivativeSystem} from './odeNumerical';
import {firstOrderZero,rationalParts,solveFirstOrder,type FirstOrderBranch} from './odeFirstOrder';
import {complexEvaluator} from './transformExpression';
import {complex,magnitude} from './expansionComplex';

type Settings = NonNullable<EquationRequest['differential']>;
type Point = {x: number; y: number};
type Condition = {name:string; order: number; at: string; value: string; x: number; y: number};
type Context = {
  independent: string;
  unknown: string;
  aliases: Record<string, string>;
  constants: Record<string, number>;
  functions: string[];
  complex: boolean;
};

const independentAlias = 'Ա';
const stateAliases = ['Բ', 'Գ', 'Դ', 'Ե', 'Զ', 'Է', 'Ը'];
const systemAliases = [...stateAliases, ...'ԹԺԻԼԽԾԿՀՁՂՃՄՅՆՇՈՉՊՋՌՍ'];
const independentCAS = 'msodeX';
const stateCAS = systemAliases.map((_, i) => `msodeY${i}`);
const argument = '[\\p{L}][\\p{L}\\p{N}_]*';
class UnsupportedODE extends Error {}
const cast = (source: string) => nerdamer(source).text('fractions');
const expand = (source: string) => nerdamer(source).expand().text('fractions');
function derivative(source: string, variable: string, order = 1) {
  if (!order) return source;
  // The CAS differentiator can round constant radicals inside trig arguments.
  // Keep them symbolic through differentiation, then restore their exact values.
  const radicals: string[] = [];
  const symbolic = source.replace(/\bsqrt\(-?\d+(?:\/\d+)?\)|\b\d+\^\(-?\d+\/\d+\)/g, radical => {
    let index = radicals.indexOf(radical);
    if (index < 0) index = radicals.push(radical) - 1;
    return `msodeRad${index}`;
  });
  const result = nerdamer.diff(symbolic, variable, order).text('fractions');
  return radicals.length ? cast(result.replace(/\bmsodeRad(\d+)\b/g, (_, i) => `(${radicals[+i]})`)) : result;
}
const fraction = (numerator: string, denominator: string) => `(${numerator})/(${denominator})`;
const difference = (left: string, right: string) => `(${left})-(${right})`;
const product = (left: string, right: string) => `(${left})*(${right})`;

function inferSymbols(equations:string[],settings:Settings,constants:Record<string,number>){
  const notation=equations.map(equation=>equation.split(/[=＝]/).map(strip).join('=')).join(';');
  const explicit=settings.unknown.trim().split(/[,，]/).filter(Boolean).map(value=>{
    const match=value.trim().match(new RegExp(`^(${argument})(?:\\s*[(（]\\s*(${argument})\\s*[)）])?$`,'u'));
    if(!match)throw Error('未知函数应写为 y 或 y(x)，多个函数用逗号分隔。');
    return [match[1],match[2]];
  });
  const variables=new Set<string>();
  const functions=new Set<string>();
  const add=(name:string,variable?:string)=>{
    functions.add(name);
    if(variable)variables.add(variable);
  };
  for(const [name,variable] of explicit)add(name,variable);
  const derivatives=new RegExp(`d(?:\\^\\d+)?/d(${argument})(?:\\^\\d+)?\\((${argument})(?:\\(${argument}\\))?\\)|(?<![\\p{L}_])d(?:\\^\\d+)?(${argument})(?:\\(${argument}\\))?/d(${argument})(?:\\^\\d+)?|diff\\((${argument})(?:\\(${argument}\\))?,(${argument})(?:,\\d+)?\\)|(${argument})(?:'+|\\^\\(\\d+\\))(?:\\((${argument})\\))?`,'gu');
  const leftovers=notation.replace(derivatives,(_,v1,f1,f2,v2,f3,v3,f4,v4)=>{
    const variable=v1??v2??v3??v4;
    const name=f1??f2??f3??(v4||explicit.some(([known])=>known===f4)?f4:Array.from(f4).at(-1));
    if(!explicit.length||explicit.some(([known])=>known===name))add(name,variable);
    return '0';
  });
  if(!functions.size)throw Error('未能识别未知函数，请输入含导数的方程，或填写未知函数。');
  if(settings.independent.trim())variables.add(settings.independent.trim());
  if(variables.size>1)throw Error('检测到多个自变量，请检查导数和未知函数的写法。');
  let independent=[...variables][0];
  if(!independent){
    const candidates=new Set<string>();
    const dependencies=new Set<string>();
    for(let side of leftovers.split(/[=;]/)){
      for(const name of functions){
        for(const match of side.matchAll(new RegExp(`(?<![\\p{L}_])${name}\\((${argument})\\)`,'gu')))dependencies.add(match[1]);
        side=side.replace(new RegExp(`(?<![\\p{L}_])${name}\\(${argument}\\)`,'gu'),'0');
      }
      for(const token of expressionTokens(side))if(isLetter(token)&&!['e','i'].includes(token)&&!functions.has(token)&&!Object.hasOwn(constants,token))candidates.add(token);
    }
    const typical=['x','t'].filter(name=>candidates.has(name));
    if(dependencies.size>1||(!dependencies.size&&typical.length>1))throw Error('无法唯一识别自变量，请在自变量中指定，并为其他参数填写数值。');
    independent=[...dependencies][0]??typical[0]??(functions.has('x')?'t':'x');
  }
  return {independent,functions:[...functions]};
}

function createContext(settings: Settings, constants: Record<string, number>, equations:string[],complex:boolean): Context {
  const {independent,functions}=inferSymbols(equations,settings,constants);
  if (!new RegExp(`^${argument}$`, 'u').test(independent)) throw Error('偏微分方程暂不支持，请只填写一个常微分方程自变量。');
  if(functions.length>systemAliases.length/stateAliases.length)throw Error('当前最多支持四个未知函数。');
  const names = [independent, ...functions, ...Object.keys(constants)];
  if (new Set(names).size !== names.length || names.some(name =>
    !new RegExp(`^${argument}$`, 'u').test(name) || /^(?:e|pi|i)$/i.test(name) || functionNames.includes(name.toLowerCase()))) {
    throw Error('自变量、未知函数与参数须使用不同名称，并避开常数 e、π、i。');
  }
  if (Object.values(constants).some(value => !Number.isFinite(value))) throw Error('参数必须为有限数值。');
  return {
    independent, unknown: functions[0], functions, constants,complex,
    aliases: Object.fromEntries([[independent,independentAlias],...functions.map((name,index)=>[name,stateAlias(0,index)])]),
  };
}

function strip(input: string) {
  if (input.length > 700) throw Error('输入过长，请简化到 700 个字符以内。');
  return normalizeExpression(input.trim().replace(/[＝]/g, '=').replace(/[′’]/g, "'").replace(/″/g, "''").replace(/‴/g, "'''"));
}

function separateEquation(source: string) {
  // Normalize each side separately to preserve the leading y in a differential equation.
  const parts = source.split(/[=＝]/);
  if (parts.length !== 2 || parts.some(part => !part.trim())) throw Error('请填写完整的微分等式，例如 y\'+2y=0。');
  return parts.map(strip) as [string, string];
}

function stateAlias(order: number,index=0) {
  if (!Number.isInteger(order) || order < 0 || order >= stateAliases.length) {
    throw Error(`支持的最高导数阶数为 ${stateAliases.length - 1}。`);
  }
  return systemAliases[index*stateAliases.length+order];
}

function tokenizeSide(source: string, context: Context) {
  if ([independentAlias, ...systemAliases].some(alias => source.includes(alias))) throw Error('输入包含保留字符。');
  const {independent, functions, aliases, constants} = context;
  const pattern = (text: string) => new RegExp(text, 'gu');
  const callBoundary = '(?<![\\p{L}_])';
  let mapped=source;
  for(const unknown of [...functions].sort((a,b)=>b.length-a.length)){
    const index=functions.indexOf(unknown);
    const base = `${unknown}(?:\\(${independent}\\))?`;
    const dependency = `(?:\\(${independent}\\)|(?!\\())`;
    const boundary = unknown.length === 1 ? '' : callBoundary;
    const leibniz = (_: string, top?: string, bottom?: string) => {
      if (Number(top ?? 1) !== Number(bottom ?? 1)) throw Error('分子与分母的求导阶数须一致。');
      return stateAlias(Number(top ?? 1),index);
    };
    mapped = mapped
      .replace(pattern(`d(?:\\^(\\d+))?/d${independent}(?:\\^(\\d+))?\\(${base}\\)`), leibniz)
      .replace(pattern(`${callBoundary}d(?:\\^(\\d+))?${base}/d${independent}(?:\\^(\\d+))?(?![\\p{L}\\p{N}_^])`), leibniz)
      .replace(pattern(`diff\\(${base},${independent}(?:,(\\d+))?\\)`), (_, order) => stateAlias(Number(order ?? 1),index))
      .replace(pattern(`${boundary}${unknown}('+)${dependency}`), (_, primes: string) => stateAlias(primes.length,index))
      .replace(pattern(`${boundary}${unknown}\\^\\((\\d+)\\)${dependency}`), (_, order) => stateAlias(Number(order),index))
      .replace(pattern(`${callBoundary}${unknown}\\(${independent}\\)`), stateAlias(0,index));
    if (new RegExp(`${callBoundary}${unknown}\\(`, 'u').test(mapped)) {
      throw Error(`请以 ${independent} 为自变量，使用 ${unknown}' 或 d/d${independent}(${unknown}) 表示导数。`);
    }
  }
  if (/['∂]/u.test(mapped)||/\bd(?:\^\d+)?\/d/u.test(mapped))throw Error('无法识别导数，请检查未知函数和自变量。');
  const replacements: Record<string, string> = {...aliases, ...Object.fromEntries(Object.entries(constants).map(([name, value]) => [name, `(${value})`]))};
  for (const name of Object.keys(replacements).filter(name => name.length > 1).sort((a, b) => b.length - a.length)) {
    mapped = mapped.replace(pattern(`(?<![\\p{L}_])${name}(?![\\p{L}\\p{N}_])`), () => replacements[name]);
  }
  const tokens = expressionTokens(canonicalExpression(mapped)).map(token => Object.hasOwn(replacements, token) ? replacements[token] : token);
  const undeclared = tokens.find(token => isLetter(token) && !['e', independentAlias, ...systemAliases].includes(token)&&!(context.complex&&token==='i'));
  if (undeclared) throw Error(`无法求解含未指定参数或符号 ${undeclared} 的微分方程，请先代入数值。`);
  const normalized = tokens.join('');
  compileExpression(normalized, {});
  return normalized;
}

function toCAS(source: string) {
  return casSource(source).replaceAll(independentAlias, independentCAS)
    .replace(new RegExp(`[${systemAliases.join('')}]`,'gu'), alias => stateCAS[systemAliases.indexOf(alias)]);
}

function fromCAS(source: string, independent: string) {
  return restoreInverseFunctionNames(source.replace(/\blog\(/g, 'ln(').replaceAll(independentCAS, independent));
}

function realEvaluator(source: string, parameters: Record<string, number> = {}) {
  const normalized = fromCAS(source, 'x')
    .replace(/\bmsodeY(\d+)\b/g, (_, index) => systemAliases[Number(index)]);
  if (expressionTokens(normalized).some(token => isLetter(token) && !['e', 'x', ...systemAliases].includes(token))) {
    throw Error('条件或结果必须可表示为实数或实函数。');
  }
  return compileExpression(normalized, parameters);
}

function numericConstant(source: string) {
  const value = realEvaluator(source)(0);
  if (!Number.isFinite(value)) throw Error('条件或系数必须为有限实数。');
  return value;
}

function finiteConstant(source:string,allowComplex:boolean){
  if(!allowComplex)return complex(numericConstant(source));
  const value=complexEvaluator(fromCAS(source,'x'))(complex(0));
  if(!Number.isFinite(magnitude(value)))throw Error('条件或系数必须为有限复数。');
  return value;
}

function conditionList(raw: string, context: Context): Condition[] {
  if (raw.length > 1000) throw Error('条件列表过长，请简化后重试。');
  const parts = raw.split(/[;；\n]/).map(s => s.trim()).filter(Boolean);
  if (parts.length > 12) throw Error('一次最多可指定 12 个条件。');
  const pattern = new RegExp(`^(${context.functions.join('|')})(?:('+)|\\^\\((\\d+)\\))?\\((.+)\\)$`, 'u');
  const scalar = (source: string,allowComplex=false) => {
    const normalized = tokenizeSide(source, context);
    if ([independentAlias, ...systemAliases].some(alias => normalized.includes(alias))) throw Error('条件需给定具体坐标和数值。');
    if(!allowComplex&&!Number.isFinite(compileExpression(normalized, {})(0)))throw Error('条件坐标与数值必须为有限实数。');
    const text=cast(toCAS(normalized));
    finiteConstant(text,allowComplex);
    return text;
  };
  return parts.map(part => {
    const [left, right] = separateEquation(part);
    const match = left.match(pattern);
    if (!match) throw Error(`条件格式应为 ${context.unknown}(0)=1 或 ${context.unknown}'(0)=0。`);
    const order = Number(match[3] ?? match[2]?.length ?? 0);
    stateAlias(order);
    const at = scalar(match[4]), value = scalar(right,context.complex);
    return {name:match[1],order, at, value, x: numericConstant(at), y: finiteConstant(value,context.complex).re};
  });
}

function linearIn(source: string, variables: string[]) {
  const coefficients = variables.map(variable => derivative(source, variable));
  if (coefficients.some(coefficient => nerdamer(coefficient).variables().some(name => variables.includes(name)))) return;
  const remainder = variables.reduce((term, variable, i) => difference(term, product(variable, coefficients[i])), source);
  const constant = expand(remainder);
  if (nerdamer(constant).variables().some(name => variables.includes(name))) return;
  return {coefficients, constant};
}

function antiderivative(source: string) {
  if (source === '0') return '0';
  const value = nerdamer.integrate(source, independentCAS).text('fractions');
  if (/\b(?:integrate|defint|diff)\(/.test(value) || expand(difference(derivative(value, independentCAS), source)) !== '0') {
    throw Error('当前方程未能验证闭式积分，实数初值问题可尝试数值求解。');
  }
  return value;
}

function applyOperator(source: string, operator: string[]) {
  return expand(operator.map((coefficient, order) => product(coefficient, derivative(source, independentCAS, order))).join('+'));
}

function verifiedZero(source: string) {
  const residual = expand(source);
  if (residual === '0') return true;
  // A coefficient from the condition solver can leave 1/√q uncombined with √q.
  const rationalized = residual.replace(/\bsqrt\(([1-9]\d*(?:\/[1-9]\d*)?)\)\^(?:\((-?\d+)\)|(\d+))/g, (_,q,parenthesized,bare)=>{
    const power=Number(parenthesized??bare),quotient=Math.floor(power/2);
    return `(${power%2===0?'1':`sqrt(${q})`}*(${q})^(${quotient}))`;
  });
  return rationalized !== residual && expand(rationalized) === '0';
}

function polynomialParticular(right: string, operator: string[]) {
  let coefficients: string[];
  try {
    const vector = cast(`coeffs((${right}),${independentCAS})`);
    if (!vector.startsWith('[') || !vector.endsWith(']')) return;
    coefficients = vector.slice(1, -1).split(',');
    if (coefficients.length > 17 || coefficients.some(c => !c || nerdamer(c).variables().length)) return;
  } catch { return; }
  const monomial = (coefficient: string, k: number) => product(coefficient, `${independentCAS}^${k}`);
  if (expand(difference(right, coefficients.map(monomial).join('+'))) !== '0') return;

  // A zero characteristic root of multiplicity m shifts the trial polynomial by x^m.
  const m = operator.findIndex(c => c !== '0');
  const terms: string[] = [];
  let remainder = right;
  for (let k = coefficients.length - 1; k >= 0; k--) {
    const kth = nerdamer(derivative(remainder, independentCAS, k)).sub(independentCAS, '0').text('fractions');
    const divisor = Array.from({length: k + m}, (_, i) => i + 1).reduce((a, b) => a * b, 1);
    const term = cast(monomial(fraction(kth, product(operator[m], String(divisor))), k + m));
    terms.push(term);
    remainder = expand(difference(remainder, applyOperator(term, operator)));
  }
  if (remainder === '0') return cast(terms.join('+'));
}

function constantRatio(numerator: string, denominator: string) {
  try {
    const ratio = cast(fraction(numerator, denominator));
    if (!nerdamer(ratio).variables().length && verifiedZero(difference(numerator, product(ratio, denominator)))) return ratio;
  } catch { /* An inconclusive ratio can still be handled by the integral fallback. */ }
}

function elementaryParticular(right: string, operator: string[]) {
  const first = derivative(right, independentCAS);
  const rate = constantRatio(first, right);
  if (rate !== undefined) {
    // P(D)(x^m e^(λx)) = P^(m)(λ)e^(λx) at a root of multiplicity m.
    const characteristic = operator.map((c, k) => product(c, `msodeR^${k}`)).join('+');
    for (let m = 0; m < operator.length; m++) {
      const value = nerdamer(derivative(characteristic, 'msodeR', m)).sub('msodeR', rate).text('fractions');
      if (value !== '0') return cast(fraction(product(`${independentCAS}^${m}`, right), value));
    }
  }
  const frequencySquared = constantRatio(`-(${derivative(first, independentCAS)})`, right);
  if (frequencySquared === undefined || !(numericConstant(frequencySquared) > 0)) return;
  const a = cast(difference(operator[0], product(operator[2] ?? '0', frequencySquared)));
  const b = operator[1];
  const divisor = cast(`(${a})^2+(${b})^2*(${frequencySquared})`);
  if (divisor === '0') return cast(fraction(product(`-${independentCAS}`, first), product('2', frequencySquared)));
  return cast(fraction(difference(product(a, right), product(b, first)), divisor));
}

function analyticalBasis(coefficients: string[], right: string, complexExponential: boolean) {
  const constant = coefficients.every(coefficient => !nerdamer(coefficient).variables().length);
  const operator = [...coefficients, '1'];
  const particular = right === '0' ? '0' : constant ? polynomialParticular(right, operator) ??
    (coefficients.length<=2?elementaryParticular(right,operator):higherOrderParticular(right,operator,independentCAS)) : undefined;
  if (coefficients.length === 1) {
    const integral = antiderivative(coefficients[0]);
    const factor = cast(`exp(${integral})`);
    return {basis: [cast(`exp(-(${integral}))`)], particular: particular ?? cast(fraction(antiderivative(cast(product(factor, right))), factor))};
  }
  const [a0, a1] = coefficients;
  if (!constant) {
    throw Error('高阶解析求解目前支持常系数方程和可识别的欧拉方程。');
  }
  if(coefficients.length>2){
    const basis=higherOrderBasis(operator,independentCAS,complexExponential);
    if(!basis||particular===undefined)throw Error('当前符号算法未能求得并验证完整的高阶解析解。');
    return {basis,particular};
  }
  const discriminant = cast(`(${a1})^2-4*(${a0})`);
  const center = cast(`-(${a1})/2`);
  const sign = Math.sign(numericConstant(discriminant));
  const spread = cast(`sqrt(${sign < 0 ? `-(${discriminant})` : discriminant})/2`);
  const x = independentCAS;
  const exp = (s: string) => cast(`exp((${s})*${x})`);
  let basis: string[], wronskianAtZero: string;
  if (sign === 0) {
    basis = [exp(center), cast(product(x, exp(center)))];
    wronskianAtZero = '1';
  } else if (sign < 0 && !complexExponential) {
    basis = ['cos', 'sin'].map(fn => cast(product(exp(center), `${fn}((${spread})*${x})`)));
    wronskianAtZero = spread;
  } else {
    const separation = sign < 0 ? `i*(${spread})` : spread;
    basis = [exp(`(${center})+(${separation})`), exp(difference(center, separation))];
    wronskianAtZero = cast(`-2*(${separation})`);
  }
  if (particular !== undefined) return {basis, particular};
  const wronskian = cast(product(wronskianAtZero, exp(`-(${a1})`)));
  const first = antiderivative(cast(fraction(product(basis[1], right), wronskian)));
  const second = antiderivative(cast(fraction(product(basis[0], right), wronskian)));
  return {basis, particular: cast(difference(product(basis[1], second), product(basis[0], first)))};
}

function imposeConditions(basis: string[], particular: string, conditions: Condition[],complex:boolean) {
  const at = (expression: string, condition: Condition) =>
    nerdamer(derivative(expression, independentCAS, condition.order)).sub(independentCAS, condition.at).text('fractions');
  const columns = basis.length;
  const rows = conditions.map(condition => [
    ...basis.map(expression => at(expression, condition)),
    expand(difference(condition.value, at(particular, condition))),
  ]);
  for (const row of rows) row.forEach(value=>finiteConstant(value,complex));
  const pivots: number[] = [];
  for (let col = 0; col < columns; col++) {
    const pivot = rows.findIndex((row, i) => i >= pivots.length && row[col] !== '0');
    if (pivot < 0) continue;
    const index = pivots.length;
    [rows[index], rows[pivot]] = [rows[pivot], rows[index]];
    const divisor = rows[index][col];
    rows[index] = rows[index].map(value => cast(fraction(value, divisor)));
    rows.forEach((row, i) => {
      if (i === index || row[col] === '0') return;
      rows[i] = row.map((value, j) => expand(difference(value, product(row[col], rows[index][j]))));
    });
    pivots.push(col);
  }
  for (const row of rows.slice(pivots.length)) {
    const residual = row[columns];
    if (verifiedZero(residual)) continue;
    if (!/^-?\d+(?:\/\d+)?$/.test(residual) && magnitude(finiteConstant(residual,complex)) <= 1e-10) {
      throw Error('当前算法未能验证给定条件是否相容。');
    }
    return;
  }
  const factors = basis.map((_, col) => `msodeC${col + 1}`);
  pivots.forEach((col, index) => {
    factors[col] = cast(rows[index].slice(0, columns).reduce((value, coefficient, free) =>
      pivots.includes(free) ? value : difference(value, product(coefficient, factors[free])), rows[index][columns]));
  });
  return {factors, free: columns - pivots.length};
}

function solvedGraph(source: string, order: number, raw: string[], context: Context, conditions: Condition[],leading?:string,side=0,
  restrictions:NonNullable<FirstOrderBranch['restrictions']>=[]) {
  const parameters: Record<string, number> = {};
  const derivatives = Array.from({length: order + 1}, (_, i) => realEvaluator(derivative(source, independentCAS, i)));
  const original = raw.map(side => compileExpression(side.replaceAll(independentAlias, 'x'), parameters));
  const coefficient=leading?realEvaluator(leading,parameters):undefined;
  const denominator=nerdamer(source) as unknown as {denominator:()=>unknown};
  const divisor=String(denominator.denominator()),divisorAt=realEvaluator(divisor);
  const limits=restrictions.map(({expression,kind})=>({kind,evaluate:realEvaluator(expression,parameters)}));
  const cuts=[...realCuts(divisor),...(leading?realCuts(leading):[]),
    ...restrictions.flatMap(({expression})=>realCuts(expression)),...(side?[0]:[])];
  const valueAt = (x: number) => {
    if(side*x<0||side&&x===0||cuts.includes(x))return NaN;
    derivatives.forEach((fn, index) => { parameters[stateAliases[index]] = fn(x); });
    if(limits.some(({kind,evaluate})=>{
      const value=evaluate(x);
      return !Number.isFinite(value)||(kind==='positive'?value<=0:value===0);
    }))return NaN;
    const [left,right]=original.map(fn=>fn(x));
    const lead=coefficient?.(x)??1;
    return [left,right,lead].every(Number.isFinite)&&lead!==0&&Math.abs(left-right)<=1e-7*Math.max(1,Math.abs(left),Math.abs(right))?parameters[stateAliases[0]]:NaN;
  };
  const locations = conditions.map(condition => condition.x);
  if (locations.some(x => !Number.isFinite(valueAt(x)))) throw Error('有条件位于方程或解式的定义域之外。');
  const [min, max] = [Math.min(...locations), Math.max(...locations)];
  const margin = Math.max(1, Math.min(5, (max - min) / 4));
  const left = min - margin, right = max + margin;
  const samples = [...new Set([...locations,...cuts.filter(x=>x>left&&x<right), ...Array.from({length: 301}, (_, i) => left + (right - left) * i / 300)])].sort((a, b) => a - b);
  const paths: Point[][] = [];
  let path: Point[] = [];
  for (const x of samples) {
    const y = valueAt(x);
    const previous=path.at(-1);
    if(!Number.isFinite(y)||previous&&(Math.sign(divisorAt(previous.x))!==Math.sign(divisorAt(x))||
      !Number.isFinite(valueAt(previous.x/2+x/2)))){
      if (path.length > 1) paths.push(path);
      path = [];
    }
    if(Number.isFinite(y))path.push({x,y});
  }
  if (path.length > 1) paths.push(path);
  const applicable = paths.find(segment => segment[0].x <= min && segment.at(-1)!.x >= max);
  if (!applicable && min !== max) throw Error('条件位置跨越解式或原方程定义域的间断处。');
  const points = conditions.filter(condition => condition.order === 0).map(({x, y}) => ({x, y}));
  return {paths: applicable ? [applicable] : [], points, xLabel: context.independent, yLabel: context.unknown};
}

function substitute(source:string,variable:string,value:string){
  return nerdamer(source).sub(variable,value).text('fractions');
}

function solutionText(source:string,context:Context,request:EquationRequest){
  const exponential=request.domain==='complex'&&request.representation==='exponential';
  return fromCAS(source.replace(/\bmsodeC(\d+)\b/g,(_,index)=>{
    const i=Number(index);
    return request.domain==='complex'&&!exponential?`(C${2*i-1}+i*C${2*i})`:`C${i}`;
  }).replace(/\bmsodeY0\b/g,context.unknown),context.independent);
}

function solveAnalytical(request:EquationRequest, context:Context, residual:string, order:number, raw:string[], conditions:Condition[]):EquationResult{
  const linear=linearIn(residual,stateCAS.slice(0,order+1));
  if(!linear||linear.coefficients[order]==='0'){
    if(order===1&&request.domain==='real')return solveNonlinear(request,context,residual,raw,conditions);
    throw Error('当前符号算法未能求解此微分方程。');
  }
  const leading=linear.coefficients[order];
  if(conditions.some(c=>{
    try{return magnitude(finiteConstant(substitute(leading,independentCAS,c.at),context.complex))===0;}
    catch{return true;}
  }))throw Error('有条件位于最高阶导数系数为零或无定义的位置，请在常规区间内求解。');
  const right=cast(`-(${linear.constant})`);
  const complexExponential=request.domain==='complex'&&request.representation==='exponential';
  const normalize=(coefficients:string[], forcing:string)=>analyticalBasis(
    coefficients.slice(0,order).map(c=>cast(fraction(c,coefficients[order]))),
    cast(fraction(forcing,coefficients[order])),complexExponential);
  const euler=order>1&&nerdamer(leading).variables().length?eulerOperator(linear.coefficients,independentCAS):undefined;
  if(euler&&request.domain==='complex')throw Error('欧拉方程的复值对数分支目前不支持。');
  if(euler&&conditions.some(c=>c.x===0))throw Error('欧拉方程的条件不能位于奇点 0。');
  if(euler&&conditions.some(c=>Math.sign(c.x)!==Math.sign(conditions[0].x)))throw Error('条件跨越欧拉方程的奇点 0；请在同一连续区间求解。');

  const sides:Array<0|1|-1>=euler?(conditions.length?[conditions[0].x<0?-1:1]:[1,-1]):[0];
  const solutions:string[]=[],generalSolutions:string[]=[],conditionSteps:string[]=[];
  let free=false,graph:EquationResult['graph'];
  for(const side of sides){
    let basis:string[],particular:string;
    if(euler&&side){
      const transformedRight=eulerForcing(right,linear.coefficients,independentCAS,side);
      const transformed=normalize(euler,transformedRight);
      if(!transformed.basis.every(expression=>verifiedZero(applyOperator(expression,euler)))||
        !verifiedZero(difference(applyOperator(transformed.particular,euler),transformedRight))){
        throw Error('欧拉方程的对数代换解未通过代入验证。');
      }
      const map=(term:string)=>substitute(term,independentCAS,`log(${side<0?'-':''}${independentCAS})`);
      basis=transformed.basis.map(map);particular=map(transformed.particular);
    }else ({basis,particular}=normalize(linear.coefficients,right));
    const assemble=(factors:string[])=>cast(basis.reduce((sum,item,index)=>`(${sum})+${product(item,factors[index])}`,particular));
    const arbitrary=basis.map((_,i)=>`msodeC${i+1}`);
    const general=assemble(arbitrary);
    if(!euler&&!verifiedZero(difference(applyOperator(general,linear.coefficients),right))){
      throw Error('当前算法未能通过解析解的代入验证。');
    }
    const imposed=imposeConditions(basis,particular,conditions,context.complex);
    if(!imposed)return {status:request.differential?.method?'empty':'conflict',solutions:[],note:'给定条件相互不相容。'};
    const expression=assemble(imposed.factors);
    const show=(term:string)=>`${context.unknown}(${context.independent}) = ${solutionText(term,context,request)}${side?`, ${context.independent}${side<0?'<':'>'}0`:''}`;
    solutions.push(show(expression));
    free ||= imposed.free>0;
    if(conditions.length){
      generalSolutions.push(show(general));
      imposed.factors.forEach((value,index)=>{
        if(value===arbitrary[index])return;
        const label=solutionText(arbitrary[index],context,request);
        conditionSteps.push(`${label} = ${solutionText(value,context,request)}`);
      });
    }
    for(const condition of conditions){
      const value=substitute(derivative(expression,independentCAS,condition.order),independentCAS,condition.at);
      if(!verifiedZero(difference(value,condition.value)))throw Error('当前算法未能验证解析解满足给定条件。');
    }
    if(!imposed.free&&conditions.length&&!context.complex)graph=solvedGraph(expression,order,raw,context,conditions,leading,side);
  }
  const domainNote=euler?'欧拉方程，两侧的解分别定义，积分常数相互独立。':'解适用于原方程和解式均有定义的连续区间。';
  return {status:free?'family':'solved',solutions,graph,
    note:[euler?'':`${order} 阶${order===1?'':'常系数'}线性微分方程。`,conditions.length?(free?'给定条件仍留下自由常数。':'已代入并核对给定条件。'):'C 为积分常数。',domainNote].join(''),
    ...(conditions.length?{generalSolutions,conditionSteps}:{})};
}

function applyAt(source:string,condition:Condition){
  return substitute(substitute(source,stateCAS[0],condition.value),independentCAS,condition.at);
}

function branchConditionValid(branch:FirstOrderBranch,condition:Condition,expression?:string,constant?:string){
  // An implicit relation can only be tested at a position with a given function value.
  const value=expression?substitute(expression,independentCAS,condition.at):condition.order===0?condition.value:undefined;
  if(value===undefined)return true;
  if(value.includes('msodeC1'))return true;
  try{
    numericConstant(value);
    return (branch.restrictions??[]).every(restriction=>{
      const conditionValue=substitute(substitute(restriction.expression,stateCAS[0],value),independentCAS,condition.at);
      if(conditionValue.includes('msodeC1')&&(!constant||constant==='msodeC1'))return true;
      const actual=numericConstant(constant?substitute(conditionValue,'msodeC1',constant):conditionValue);
      return restriction.kind==='positive'?actual>0:actual!==0;
    });
  }catch{return false;}
}

function solveNonlinear(request:EquationRequest,context:Context,residual:string,raw:string[],conditions:Condition[]):EquationResult{
  const result=solveFirstOrder(residual);
  if(!result?.branches.length)throw Error('当前符号算法未能求得并验证此一阶方程的解析解。');
  if(result.requiresPositiveX&&conditions.some(c=>!(c.x>0)))throw Error(`原方程含实对数 ${context.independent}，条件必须位于 ${context.independent}>0。`);
  const constant='msodeC1';
  const show=(branch:FirstOrderBranch,value=constant)=>{
    if(branch.expression!==undefined){
      const expression=value===constant?branch.expression:substitute(branch.expression,constant,value);
      return `${context.unknown}(${context.independent}) = ${solutionText(expression,context,request)}`;
    }
    return `${solutionText(branch.potential!,context,request)} = ${solutionText(value,context,request)}`;
  };
  const generalSolutions=result.branches.map(branch=>show(branch));
  const restrictionNote=result.requiresPositiveX?`实数域 ${context.independent}>0；分母不能为零。`:'解不得跨越原方程、代换或解式的奇点。';
  const notes=[result.type+'。',result.note,restrictionNote].filter(Boolean);
  if(!conditions.length)return {status:'family',solutions:generalSolutions,note:notes.join('')};

  const solutions:string[]=[],conditionSteps:string[]=[],paths:Point[][]=[];
  let free=false,unknown=false;
  for(const branch of result.branches){
    const fixed=branch.constants===0;
    const anchor=conditions.find(c=>c.order===0);
    if(branch.potential&&conditions.some(c=>c.order===0&&!branchConditionValid(branch,c)))continue;
    let candidates:string[]|undefined;
    try{
      if(fixed)candidates=[constant];
      else if(branch.potential&&anchor)candidates=[applyAt(branch.potential,anchor)];
      else if(branch.expression){
        const equations=conditions.map(c=>difference(substitute(derivative(branch.expression!,independentCAS,c.order),independentCAS,c.at),c.value));
        const constraint=equations.find(eq=>nerdamer(eq).variables().includes(constant)&&!firstOrderZero(eq));
        if(constraint){
          const linear=linearIn(constraint,[constant]);
          if(linear?.coefficients[0]&&linear.coefficients[0]!=='0')candidates=[cast(fraction(`-(${linear.constant})`,linear.coefficients[0]))];
          else candidates=polynomialRoots(rationalParts(constraint).numerator,constant);
        }else{
          if(equations.some(eq=>!firstOrderZero(eq)))continue;
          candidates=[constant];
        }
      }
    }catch{unknown=true;continue;}
    if(!candidates){unknown=true;continue;}
    for(const candidate of candidates){
      try{
        if(candidate!==constant&&finiteConstant(candidate,true).im!==0)continue;
        if(branch.expression!==undefined){
          const expression=candidate===constant?branch.expression:substitute(branch.expression,constant,candidate);
          if(conditions.some(c=>!branchConditionValid(branch,c,expression,candidate)||
            !firstOrderZero(difference(substitute(derivative(expression,independentCAS,c.order),independentCAS,c.at),c.value))))continue;
          if(candidate===constant&&!fixed)free=true;
          else {
            const restrictions=(branch.restrictions??[]).map(restriction=>({...restriction,expression:substitute(restriction.expression,constant,candidate)}));
            paths.push(...(solvedGraph(expression,1,raw,context,conditions,undefined,result.requiresPositiveX?1:0,restrictions).paths??[]));
          }
        }else{
          if(!anchor) {unknown=true;continue;}
          if(conditions.some(c=>c.order===0&&(!branchConditionValid(branch,c,undefined,candidate)||!firstOrderZero(difference(applyAt(branch.potential!,c),candidate)))))continue;
          const gradient=derivative(branch.potential!,stateCAS[0]);
          const dx=fraction(`-(${derivative(branch.potential!,independentCAS)})`,gradient);
          let compatible=true;
          for(const check of conditions.filter(c=>c.order>0)){
            const point=conditions.find(c=>c.x===check.x&&c.order===0);
            if(!point){compatible=false;unknown=true;break;}
            let slope=dx;
            for(let order=1;order<check.order;order++)slope=cast(`${derivative(slope,independentCAS)}+${product(derivative(slope,stateCAS[0]),dx)}`);
            if(!firstOrderZero(difference(applyAt(slope,point),check.value))){compatible=false;break;}
          }
          if(!compatible)continue;
          free ||= conditions.some(c=>c.x!==anchor.x);
        }
        solutions.push(show(branch,candidate));
        if(candidate!==constant)conditionSteps.push(`C1 = ${solutionText(candidate,context,request)}`);
      }catch{unknown=true;}
    }
  }
  const unique=[...new Set(solutions)];
  return {status:!unique.length?(unknown?'unsupported':'conflict'):free?'family':'solved',solutions:unique,
    generalSolutions,conditionSteps:[...new Set(conditionSteps)],
    note:[...notes,!unique.length?(unknown?'当前算法未能验证条件下的解。':'已识别的解族中没有满足全部条件的分支。'):
      free?'给定点满足隐式关系，仍需在同一连通分支内选解。':undefined].filter(Boolean).join(''),
    ...(paths.length?{graph:{paths,xLabel:context.independent,yLabel:context.unknown}}:{})};
}

function polynomialRoots(source:string,variable:string){
  try{
    if(!nerdamer(source).variables().includes(variable))return [] as string[];
    const coefficients=cast(`coeffs((${source}),${variable})`);
    if(!coefficients.startsWith('[')||coefficients.split(',').length>5)return;
    const roots=cast(`solve((${source}),${variable})`);
    if(!roots.startsWith('[')||!roots.endsWith(']'))return;
    return roots.slice(1,-1).split(',').filter(Boolean);
  }catch{return;}
}

function realCuts(source:string){
  return (polynomialRoots(source,independentCAS)??[]).flatMap(root=>{
    try{return [numericConstant(root)];}catch{return [];}
  });
}

function numericField(raw:string[][],residuals:string[],orders:number[],context:Context){
  const stateIndexes=orders.flatMap((order,index)=>Array.from({length:order},(_,k)=>stateAlias(k,index)));
  const highest=orders.map((order,index)=>stateAlias(order,index));
  const names=highest.map(alias=>stateCAS[systemAliases.indexOf(alias)]);
  const dynamic:Record<string,number>={};
  const original=raw.map(row=>row.map(side=>compileExpression(side.replaceAll(independentAlias,'x'),dynamic)));
  const forms=residuals.map(residual=>linearIn(residual,names));
  if(forms.some(form=>!form))throw new UnsupportedODE('当前数值算法要求方程能线性解出最高阶导数。');
  const matrix=forms.map(form=>form!.coefficients.map(coefficient=>realEvaluator(coefficient,dynamic)));
  const constants=forms.map(form=>realEvaluator(form!.constant,dynamic));
  const cuts:number[]=[];
  if(forms.length===1){
    const [form]=forms;
    cuts.push(...realCuts(form!.coefficients[0]));
    const rhs=nerdamer(fraction(form!.constant,form!.coefficients[0])) as unknown as {denominator:()=>unknown};
    cuts.push(...realCuts(String(rhs.denominator())));
  }
  const rates=(x:number,state:number[])=>{
    if(!state.every(Number.isFinite))throw Error('数值积分发散，请检查方程或缩短区间。');
    stateIndexes.forEach((alias,i)=>{dynamic[alias]=state[i];});
    const coefficients=matrix.map(row=>row.map(fn=>fn(x)));
    const right=constants.map(fn=>-fn(x));
    if(![...coefficients.flat(),...right].every(Number.isFinite)){
      throw Error(`在 ${context.independent}=${numberText(x)} 处超出方程定义域，或导数不为有限值。`);
    }
    const derived=solveDerivativeSystem(coefficients,right);
    highest.forEach((alias,i)=>{dynamic[alias]=derived[i];});
    for(const [left,right] of original.map(row=>row.map(fn=>fn(x)))){
      if(![left,right].every(Number.isFinite))throw Error(`在 ${context.independent}=${numberText(x)} 处超出原方程定义域。`);
      if(Math.abs(left-right)>1e-7*Math.max(1,Math.abs(left),Math.abs(right)))throw Error('最高阶导数未通过原方程校验。');
    }
    return derived;
  };
  return {cuts,rates,field:(x:number,state:number[])=>{
    const derived=rates(x,state);
    let offset=0;
    return orders.flatMap((order,index)=>{
      const rates=[...state.slice(offset+1,offset+order),derived[index]];
      offset+=order;
      return rates;
    });
  }};
}

function solveNumeric(settings:Settings,context:Context,raw:string[][],residuals:string[],orders:number[],conditions:Condition[]):EquationResult{
  const values=orders.flatMap((order,i)=>Array.from({length:order},(_,k)=>({name:context.functions[i],order:k})));
  const locations=[...new Set(conditions.map(condition=>condition.x))];
  const seeds=locations.map(x=>({x,data:values.map(key=>conditions.find(c=>c.x===x&&c.order===key.order&&c.name===key.name))}));
  const seed=seeds.find(entry=>entry.data.every(Boolean));
  if(!seed){
    return {status:'insufficient',solutions:[],note:`数值初值求解需要在同一位置给出 ${values.length} 个独立初值（各未知函数及低于方程阶数的导数）。`};
  }
  const option=(text:string|undefined)=>text?.trim()?numericConstant(toCAS(tokenizeSide(strip(text),context))):undefined;
  const givenStart=option(settings.start),givenEnd=option(settings.end);
  const {cuts,field,rates}=numericField(raw,residuals,orders,context);
  const start=givenStart??Math.min(seed.x,givenEnd??seed.x);
  const nearestPole=Math.min(Infinity,...cuts.filter(x=>x>seed.x));
  const safeEnd=Number.isFinite(nearestPole)?seed.x+.8*(nearestPole-seed.x):Infinity;
  const end=givenEnd??Math.min(Math.max(seed.x+1,start+1),safeEnd);
  const step=option(settings.step)??(end-start)/80;
  if(!(end>start)||!Number.isFinite(end-start)||!(step>0)||!Number.isFinite(step)||seed.x<start||seed.x>end){
    throw Error('请填写包含初值点的有效数值区间和正步长。');
  }
  const left=Math.min(start,...locations),right=Math.max(end,...locations);
  if(cuts.some(x=>x>=left&&x<=right))throw Error('数值区间或附加条件跨越导数系数零点或极点，超出连续初值解的定义域。');
  const initial=seed.data.map(condition=>condition!.y);
  const highest=rates(seed.x,initial);
  for(const condition of conditions){
    const index=context.functions.indexOf(condition.name);
    if(condition.order>orders[index]){
      return {status:'insufficient',solutions:[],note:'数值求解目前无法验证高于原方程阶数的附加条件。'};
    }
    if(condition.x===seed.x&&condition.order===orders[index]&&Math.abs(highest[index]-condition.y)>1e-7*Math.max(1,Math.abs(condition.y))){
      return {status:'conflict',solutions:[],note:'给定导数条件与方程从初值推出的导数冲突。'};
    }
  }
  const {samples,steps}=integrateInitialValue(field,{x:seed.x,state:initial},left,right,step,[...locations,start,end]);
  for(const condition of conditions.filter(c=>c.x!==seed.x)){
    const sample=samples.find(point=>point.x===condition.x)!;
    const index=context.functions.indexOf(condition.name),offset=orders.slice(0,index).reduce((a,b)=>a+b,0);
    const value=condition.order===orders[index]?rates(sample.x,sample.state)[index]:sample.state[offset+condition.order];
    if(Math.abs(value-condition.y)>1e-6*Math.max(1,Math.abs(value),Math.abs(condition.y))){
      return {status:'numerical-failure',solutions:[],note:'按给定初值积分的近似解未能在容限内满足附加边界条件。'};
    }
  }
  let index=0;
  const visible=samples.filter(point=>point.x>=start&&point.x<=end);
  const paths=orders.map(order=>{
    const offset=index;index+=order;
    return visible.map(({x,state})=>({x,y:state[offset]}));
  });
  return {
    status:'approximate',
    solutions:paths.map((path,i)=>`${context.functions[i]}(${numberText(end)}) ≈ ${numberText(path.at(-1)!.y)}`),
    note:`自适应四阶 Runge–Kutta 法，共接受 ${steps} 步。局部误差容限为 10⁻¹⁰ + 10⁻⁸·|状态值|。`,
    graph:{paths,xLabel:context.independent,yLabel:context.functions.join(', '),...(paths.length>1?{pathLabels:context.functions}:{})},
  };
}

export function solveDifferential(request: EquationRequest): EquationResult {
  const settings = request.differential;
  if (!settings) throw Error('缺少微分方程求解设置。');
  if (request.equations.some(equation => equation.includes('∂'))) throw Error('偏微分方程暂不支持。');
  if(!request.equations.length||request.equations.length>4)throw Error('请填写一至四条常微分方程。');
  const context=createContext(settings,request.constants,request.equations,request.domain==='complex');
  const raw=request.equations.map(equation=>separateEquation(equation).map(side=>tokenizeSide(side,context)));
  const residuals=raw.map(([left,right])=>cast(difference(toCAS(left),toCAS(right))));
  const symbols=new Set(residuals.flatMap(residual=>nerdamer(residual).variables()));
  const orders=context.functions.map((_,index)=>{
    const group=stateCAS.slice(index*stateAliases.length,(index+1)*stateAliases.length);
    return group.reduce((highest,name,order)=>symbols.has(name)?order:highest,-1);
  });
  if(orders.some(order=>order<1))throw Error('每个未知函数至少需要一个导数。');
  const conditions=(settings.conditions??[settings.initial??'',settings.boundary??'']).flatMap(value=>conditionList(value,context));
  if(conditions.length>12)throw Error('一次最多可指定 12 个条件。');
  for(const [index,condition] of conditions.entries()){
    if(conditions.slice(0,index).some(other=>other.name===condition.name&&other.order===condition.order&&
      verifiedZero(difference(other.at,condition.at))&&!verifiedZero(difference(other.value,condition.value)))){
      return {status:settings.method?'empty':'conflict',solutions:[],note:'同一位置、同一阶导数给定了不同数值。'};
    }
  }
  const numeric=():EquationResult=>{
    if(request.domain==='complex')return {status:'unsupported',solutions:[],note:'复值数值初值求解目前不支持。'};
    if(raw.length!==orders.length)return {status:'unsupported',solutions:[],note:'数值联立求解要求方程数与未知函数数相等。'};
    return solveNumeric(settings,context,raw,residuals,orders,conditions);
  };
  if(settings.method==='数值求解'){
    if(settings.boundary?.trim())throw Error('数值初值求解需要同一位置的各阶初值。');
    const calculated=numeric();
    if(calculated.status!=='approximate')throw Error(calculated.note);
    return calculated;
  }
  let analytical:EquationResult|undefined;
  let analyticNote='目前可对满足初值要求的联立常微分方程进行数值求解。';
  if(raw.length===1&&orders.length===1){
    try{analytical=solveAnalytical(request,context,residuals[0],orders[0],raw[0],conditions);}
    catch(error){
      if(settings.method)throw error;
      if(error instanceof Error)analyticNote=error.message;
    }
  }
  if(settings.method&&analytical)return analytical;
  if(analytical?.status==='conflict'||(!conditions.length&&analytical))return analytical;
  if(!conditions.length)return {status:'unsupported',solutions:[],note:analyticNote};
  let calculated:EquationResult;
  try{calculated=numeric();}
  catch(error){calculated={status:error instanceof UnsupportedODE?'unsupported':'numerical-failure',solutions:[],note:error instanceof Error?error.message:'数值积分失败。'};}
  if(analytical?.solutions.length){
    if(calculated.status==='approximate')return {...analytical,graph:calculated.graph,numericalSolutions:calculated.solutions,numericalNote:calculated.note};
    if(calculated.status==='numerical-failure'||calculated.status==='unsupported')return {...analytical,numericalNote:calculated.note};
    return analytical;
  }
  return {...analytical,...calculated,note:[analytical?.note??analyticNote,calculated.note].filter(Boolean).join(' ')};
}
