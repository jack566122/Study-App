import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import {expressionTokens, isLetter, normalizeExpression, restoreInverseFunctionNames} from './expression';
import {parseDisplayExpression, type DisplayNode} from './expressionDisplay';
import {compileExpression} from './math';
import {casSource} from './plotAnalysis';
import {add, complex, divide, magnitude, multiply, polar, subtract} from './expansionComplex';
import type {ComplexValue} from './expansionModel';
import {transformNumber as numberOf} from './transformModel';
import {diracNames} from './transformDistributionInput';

export const exact = (s: string) => nerdamer(s).text('fractions');
export const signalFunctions:Readonly<Record<string,(x:number)=>number>>={
 ...Object.fromEntries([...diracNames,'pv'].map(name=>[name,()=>{throw Error('连续分布不能作为普通数值函数求值。');}])),
 step:x=>x>=0?1:0,
 rect:x=>Math.abs(x)<.5?1:Math.abs(x)===.5?.5:0,
 ramp:x=>Math.max(0,x),
 sinc:x=>x===0?1:Math.sin(x)/x,
 impulse:x=>x===0?1:0,
};
const signalNames=Object.keys(signalFunctions);
export const isSignal=(name:string)=>Object.hasOwn(signalFunctions,name);
export function polynomial(s: string, name = 'x', maxDegree = 12): string[] {
 const normalized = nerdamer(s).expand().text('fractions');
 const coefficients = ['0'];
 for (const term of splitTerms(parse(normalized))) {
  let degree = 0;
  let coefficient = nerdamer(String(term.sign));
  for (const factor of factors(term.node)) {
   if (factor.kind === 'atom' && factor.text === name) degree++;
   else if (factor.kind === 'binary' && factor.text === '^' && factor.left.kind === 'atom' && factor.left.text === name) {
    const exponent = casNumber(stringify(factor.right));
    if (!Number.isInteger(exponent) || exponent < 0) throw Error();
    degree += exponent;
   } else {
    const part = nerdamer(stringify(factor));
    if (part.variables().length) throw Error();
    coefficient = coefficient.multiply(part);
   }
  }
  if (degree > maxDegree) throw Error();
  while (coefficients.length <= degree) coefficients.push('0');
  coefficients[degree] = nerdamer(coefficients[degree]).add(coefficient).text('fractions');
 }
 while (coefficients.length > 1 && coefficients.at(-1) === '0') coefficients.pop();
 return coefficients;
}

export function sourceFor(source: string, variable: string, complexAllowed: boolean, parameters:Record<string,string>={}) {
 const text = source.trim().replace(/^\s*\p{L}\s*\(\s*\p{L}\s*\)\s*[=＝]\s*/u, '');
 if (!text) throw Error('请输入要计算的表达式。');
 if (text.length > 320) throw Error('表达式过长，请先简化。');
 const input=normalizeExpression(text).replace(/(?<!\p{L})u(?=\()/gu,'step');
 const tokens=expressionTokens(input,signalNames);
 const parameterNames = [...new Set(tokens.filter(name=>isLetter(name)&&name!=='e'&&name!==variable&&!(complexAllowed&&name==='i')))];
 const names=parameterNames.filter(name=>!Object.hasOwn(parameters,name)||!parameters[name].trim());
 if (names.length) throw Error('请检查输入变量，或给符号 ' + names.join('、') + ' 代入数值。');
 compileExpression(input,1,signalFunctions);
 const substitutions=new Map(parameterNames.map(name=>{numberOf(parameters[name]);return [name,`(${parameters[name]})`];}));
 return casSource(tokens.map(token => token === variable ? ' x ' : substitutions.get(token)??token).join(' '),signalNames);
}

export function publicExpression(text: string, variable: string) {
 return restoreInverseFunctionNames(text).replace(/\blog\(/g, 'ln(').replace(/\bx\b/g, variable);
}

export const casNumber = (text:string) => numberOf(publicExpression(text,'x'));

export const parse = (text: string) => parseDisplayExpression(expressionTokens(text,signalNames),false,signalNames);

export function stringify(node: DisplayNode): string {
 switch (node.kind) {
  case 'atom': return node.text;
  case 'negative': return '(-' + stringify(node.child) + ')';
  case 'factorial': return '(' + stringify(node.child) + ')!';
  case 'binary': return '(' + stringify(node.left) + node.text + stringify(node.right) + ')';
  case 'call': return node.text + '(' + node.args.map(stringify).join(',') + ')';
 }
}

export function splitTerms(node: DisplayNode, sign = 1): {node: DisplayNode; sign: number}[] {
 if (node.kind === 'negative') return splitTerms(node.child, -sign);
 if (node.kind === 'binary' && (node.text === '+' || node.text === '-')) {
  return [...splitTerms(node.left, sign), ...splitTerms(node.right, node.text === '+' ? sign : -sign)];
 }
 return [{node, sign}];
}

export function factors(node: DisplayNode): DisplayNode[] {
 if (node.kind === 'binary' && node.text === '*') return [...factors(node.left), ...factors(node.right)];
 return [node];
}

export function expArgument(node: DisplayNode) {
 if (node.kind === 'call' && node.text === 'exp') return stringify(node.args[0]);
 if (node.kind === 'binary' && node.text === '^' && node.left.kind === 'atom' && node.left.text === 'e') return stringify(node.right);
}

type Evaluator = (x: ComplexValue) => ComplexValue;
const imaginary = complex(0, 1);
const exponential = (z: ComplexValue) => polar(Math.exp(z.re), z.im);
const sine = (z: ComplexValue) => complex(Math.sin(z.re)*Math.cosh(z.im), Math.cos(z.re)*Math.sinh(z.im));
const cosine = (z: ComplexValue) => complex(Math.cos(z.re)*Math.cosh(z.im), -Math.sin(z.re)*Math.sinh(z.im));
const power = (base: ComplexValue, exponent: ComplexValue) => {
 if (exponent.im === 0 && exponent.re === 0) return complex(1);
 if (base.im === 0 && exponent.im === 0 && (base.re >= 0 || Number.isInteger(exponent.re))) return complex(base.re ** exponent.re);
 return exponential(multiply(exponent, complex(Math.log(magnitude(base)), Math.atan2(base.im, base.re))));
};

export function evaluator(cas: string):(x:number)=>ComplexValue {
 const source = publicExpression(cas, 'x');
 if (!expressionTokens(source,signalNames).includes('i')) {
  const evaluate = compileExpression(source,1,signalFunctions);
  return x => complex(evaluate(x));
 }
 const evaluate=complexEvaluator(source);
 return x=>evaluate(complex(x));
}

export function complexEvaluator(source:string):Evaluator {
 function build(node: DisplayNode): Evaluator {
  if (node.kind === 'atom') {
   if (node.text === 'x') return x => x;
   const value = node.text === 'i' ? imaginary : complex(numberOf(node.text));
   return () => value;
  }
  if (node.kind === 'negative') {
   const child = build(node.child);
   return x => multiply(complex(-1), child(x));
  }
  if (node.kind === 'binary') {
   const left = build(node.left), right = build(node.right);
   const op = {'+': add, '-': subtract, '*': multiply, '/': divide, '^': power}[node.text];
   if (op) return x => op(left(x), right(x));
  }
  if (node.kind === 'call' && node.args.length === 1) {
   const child = build(node.args[0]);
   if (isSignal(node.text)) return x=>{const arg=child(x);return arg.im===0?complex(signalFunctions[node.text](arg.re)):complex(NaN,NaN);};
   const op = {exp: exponential, sin: sine, cos: cosine, tan: (z: ComplexValue) => divide(sine(z), cosine(z)),
    abs: (z: ComplexValue) => complex(magnitude(z)), sqrt: (z: ComplexValue) => power(z, complex(.5)),
    ln: (z: ComplexValue) => complex(Math.log(magnitude(z)), Math.atan2(z.im, z.re))}[node.text];
   if (op) return x => op(child(x));
  }
  throw Error('复数表达式暂支持四则、幂、指数、对数、三角函数、绝对值和平方根。');
 }
 return build(parse(source));
}
