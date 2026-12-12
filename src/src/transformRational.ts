import nerdamer from 'nerdamer';
import {factorial} from './math';
import {casNumber, expArgument, exact, factors, parse, polynomial, splitTerms, stringify} from './transformExpression';

export type ExactResult = {expression?: string; condition?: string; terms?: string[]; recurrence?: {numerator: string[]; denominator: string[]}; zRegion?: {inner:number;outer:number}};
const publicCondition = (text:string) => text.replace(/\bpi\b/g,'π');
// Multiply with the expression first to preserve a leading minus on reciprocal powers.
const scales = (coefficient: string, term: string) => '(' + nerdamer(term).multiply(nerdamer(coefficient)).text('fractions') + ')';
const degree = (s: string) => polynomial(s).length - 1;
type Fraction = {numerator: () => {text: (format: 'fractions') => string}; denominator: () => {text: (format: 'fractions') => string}};
function rational(s: string) {
 const terms = splitTerms(parse(exact(s)));
 let num = '0', den = '1';
 for (const term of terms) {
  const expression = nerdamer(stringify(term.node)) as unknown as Fraction;
  const top = expression.numerator().text('fractions');
  const bottom = expression.denominator().text('fractions');
  polynomial(top);
  polynomial(bottom);
  const signed = scales(String(term.sign), top);
  if (den === bottom) num = exact(num + '+' + signed);
  else {
   num = exact(scales(num, bottom) + '+' + scales(signed, den));
   den = exact(scales(den, bottom));
  }
 }
 return {num, den};
}

function exponentialTerm(text: string, discrete = false) {
 const remaining: string[] = [];
 let rate = discrete ? '1' : '0';
 let frequency = '0', phase = '0', trig = '';
 for (const factor of factors(parse(text))) {
  const arg = expArgument(factor);
  if (arg !== undefined) {
   const [constant, slope = '0'] = polynomial(arg, 'x', 1);
   remaining.push('exp(' + constant + ')');
   rate = exact(discrete ? '(' + rate + ')*exp(' + slope + ')' : '(' + rate + ')+(' + slope + ')');
  } else if (discrete && factor.kind === 'binary' && factor.text === '^' &&
   !nerdamer(stringify(factor.left)).variables().length && nerdamer(stringify(factor.right)).variables().includes('x')) {
   const base = stringify(factor.left), value = casNumber(base);
   const [offset, slope = '0'] = polynomial(stringify(factor.right), 'x', 1);
   if (value < 0 && ![offset,slope].every(c=>Number.isInteger(casNumber(c)))) throw Error();
   if (value === 0 && (offset !== '0' || casNumber(slope)<=0)) throw Error();
   remaining.push(value === 0 ? '1' : exact(base + '^('+offset+')'));
   rate = exact(scales(rate, base + '^('+slope+')'));
  } else if (factor.kind === 'call' && (discrete ? ['sin','cos'] : ['sin','cos','sinh','cosh']).includes(factor.text) && !trig) {
   const [offset, slope = '0'] = polynomial(stringify(factor.args[0]), 'x', 1);
   phase = offset;
   frequency = slope;
   trig = factor.text;
  } else remaining.push(stringify(factor));
 }
 return {rate, frequency, phase, trig, coefficients: polynomial(remaining.join('*') || '1', 'x', 10)};
}

function phased(trig: string, phase: string, sine: string, cosine: string) {
 if (trig === 'sin') return scales('cos('+phase+')', sine) + '+' + scales('sin('+phase+')', cosine);
 if (trig === 'cos') return scales('cos('+phase+')', cosine) + '-' + scales('sin('+phase+')', sine);
 if (trig === 'sinh') return scales('cosh('+phase+')', sine) + '+' + scales('sinh('+phase+')', cosine);
 return scales('cosh('+phase+')', cosine) + '+' + scales('sinh('+phase+')', sine);
}

export function laplaceForward(source: string) {
 let boundary: string|undefined;
 const transformed: string[] = [];
 const expanded = nerdamer(source).expand().text('fractions');
 for (const term of splitTerms(parse(expanded))) {
  const {rate, frequency, phase, trig, coefficients} = exponentialTerm(stringify(term.node));
  const s = '(x-(' + rate + '))';
  const hyperbolic = trig.startsWith('cosh') || trig.startsWith('sinh');
  const den = '(' + s + '^2' + (hyperbolic ? '-' : '+') + '(' + frequency + ')^2)';
  const base = trig ? phased(trig, phase, '('+frequency+')/'+den, s+'/'+den) : '1/' + s;
  if (coefficients.every(c => c === '0')) continue;
  const candidate = hyperbolic ? exact(rate + '+abs(' + frequency + ')') : rate;
  if (boundary === undefined || casNumber(candidate) > casNumber(boundary)) boundary = candidate;
  coefficients.forEach((coefficient, k) => {
   if (coefficient === '0') return;
   const part = k ? nerdamer.diff(base, 'x', k).text('fractions') : base;
   const multiplier = exact(term.sign * (-1) ** k + '*(' + coefficient + ')');
   transformed.push(scales(multiplier, part));
  });
 }
 return {expression: exact(transformed.join('+') || '0'), boundary};
}

function inverseTerm(text: string) {
 const {num, den} = rational(text);
 const [b = '0', a = '0'] = polynomial(num);
 const factored = parse(nerdamer('factor(' + den + ')').text('fractions'));
 let factor = factored, order = 1, scale = '1';
 if (factored.kind === 'binary' && factored.text === '^') {
  factor = factored.left;
  order = casNumber(stringify(factored.right));
 }
 const [c = '0', d = '0', e] = polynomial(stringify(factor), 'x', 2);
 const orderNum = degree(num);
 if (e === undefined && d !== '0' && order >= 1 && orderNum === 0) {
  const shift = exact('-(' + c + ')/(' + d + ')');
  scale = exact('(' + b + ')/((' + d + ')^' + order + '*' + factorial(order - 1) + ')');
  return scales(scale, 'x^' + (order - 1) + '*exp((' + shift + ')*x)');
 }
 if (e === undefined || order !== 1 || orderNum > 1) throw Error();
 const shift = exact('-(' + d + ')/(2*(' + e + '))');
 const omega2 = exact('(' + c + ')/(' + e + ')-(' + shift + ')^2');
 const amplitude = exact('(' + a + ')/(' + e + ')');
 const remainder = exact('(('+b+')+('+a+')*('+shift+'))/('+e+')');
 const sign = casNumber(omega2);
 let wave = amplitude + '+(' + remainder + ')*x';
 if (sign !== 0) {
  const omega = exact('sqrt(' + (sign > 0 ? omega2 : '-(' + omega2 + ')') + ')');
  const phase = '(' + omega + ')*x';
  wave = scales(amplitude, (sign > 0 ? 'cos(' : 'cosh(') + phase + ')') + '+' +
   scales(remainder, (sign > 0 ? 'sin(' : 'sinh(') + phase + ')/(' + omega + ')');
 }
 return 'exp((' + shift + ')*x)*(' + wave + ')';
}

export function laplace(source: string, inverse: boolean, input: string, target: string): ExactResult {
 if (!inverse) {
  try {
   const {expression, boundary} = laplaceForward(source);
   return {expression, condition: boundary !== undefined && expression !== '0' ? '充分收敛条件 Re(' + target + ') > ' + publicCondition(boundary) : undefined};
  } catch { throw Error('拉普拉斯正变换目前支持多项式、指数、三角和双曲函数，以及这些函数的常见乘积。'); }
 }
 try {
  if (exact(source) === '0') return {expression: '0', condition: target + ' ≥ 0'};
  const {num, den} = rational(source);
  if (degree(num) >= degree(den)) throw Error('该结果含冲激项，当前仅计算严格真分式的普通因果函数。');
  const parts = parse(exact('partfrac((' + num + ')/(' + den + '),x)'));
  const expression = exact(splitTerms(parts).map(part => scales(String(part.sign), inverseTerm(stringify(part.node)))).join('+'));
  const check = laplaceForward(expression).expression;
  const left = rational(check), right = rational(source);
  const difference = nerdamer(scales(left.num, right.den) + '-' + scales(right.num, left.den)).expand().text('fractions');
  if (difference !== '0') throw Error();
  return {expression, condition: target + ' ≥ 0'};
 } catch (error) {
  if (error instanceof Error && error.message.includes('冲激')) throw error;
  throw Error('未能验证此拉普拉斯逆变换。当前支持可拆成一阶极点、重复实极点和简单二阶项的严格真分式 ' + input + ' 表达式。');
 }
}

export function bilateralLaplaceInverse(source:string, real:number, variable:string):ExactResult{
 if(exact(source)==='0')return {expression:'0'};
 const {num,den}=rational(source);
 if(degree(num)>=degree(den))throw Error('该双边拉普拉斯逆变换含冲激项。');
 const parts=splitTerms(parse(exact(`partfrac((${num})/(${den}),x)`)));
 let lower=-Infinity,upper=Infinity;
 const rightTerms:string[]=[];
 const terms=parts.map(({node,sign})=>{
  const fraction=rational(stringify(node));
  const factor=parse(exact(`factor(${fraction.den})`));
  const [c,b,a]=polynomial(stringify(factor.kind==='binary'&&factor.text==='^'?factor.left:factor),'x',2);
  if(!b)throw Error();
  const center=a===undefined?-casNumber(c)/casNumber(b):-casNumber(b)/(2*casNumber(a));
  const spread=a===undefined?0:Math.sqrt(Math.max(0,center**2-casNumber(c)/casNumber(a)));
  if(real>=center-spread&&real<=center+spread)throw Error('参考实部位于极点线上，或所跨越的实极点目前无法分解。');
  const wave=scales(String(sign),inverseTerm(stringify(node)));
  rightTerms.push(wave);
  const right=real>center+spread;
  if(right)lower=Math.max(lower,center+spread);else upper=Math.min(upper,center-spread);
  return `(${right?wave:`-(${wave})`})*step(${right?'x':'-x'})`;
 });
 const check=rational(laplaceForward(rightTerms.join('+')).expression);
 if(nerdamer(`(${check.num})*(${den})-(${num})*(${check.den})`).expand().text('fractions')!=='0')throw Error();
 const axis=`Re(${variable})`;
 return {expression:terms.join('+'),condition:[Number.isFinite(lower)?`${axis} > ${lower}`:'',Number.isFinite(upper)?`${axis} < ${upper}`:''].filter(Boolean).join('，')};
}

export function discreteForward(source: string, target: string): ExactResult & {radius:string} {
 const expressions: string[] = [];
 let radius = '0';
 for (const term of splitTerms(parse(nerdamer(source).expand().text('fractions')))) {
  const {rate, coefficients, trig, phase, frequency} = exponentialTerm(stringify(term.node), true);
  if (coefficients.every(c => c === '0')) continue;
  if (Math.abs(casNumber(rate)) > casNumber(radius)) radius = exact('abs(' + rate + ')');
  const ratio = '(' + rate + ')/x';
  const den = '(1-2*('+ratio+')*cos('+frequency+')+('+ratio+')^2)';
  let current = exact(trig ? phased(trig, phase,
   '('+ratio+')*sin('+frequency+')/'+den, '(1-('+ratio+')*cos('+frequency+'))/'+den) : 'x/(x-(' + rate + '))');
  coefficients.forEach((c, k) => {
   if (k && rate !== '0') current = exact('-x*(' + nerdamer.diff(current,'x').text('fractions') + ')');
   else if (k) current = '0';
   if (c !== '0') expressions.push(scales(term.sign + '*(' + c + ')', current));
  });
 }
 const expression = exact(expressions.join('+') || '0');
 return {expression, radius, condition: expression === '0' ? undefined : '|' + target + '| > ' + publicCondition(radius)};
}

export function inverseZAtRadius(source:string,radius:number,target:string):ExactResult{
 if(exact(source)==='0')return {expression:'0'};
 const {num,den}=rational(`(${source})/x`);
 const parts=splitTerms(parse(exact(`partfrac((${num})/(${den}),x)`)));
 const check=rational(parts.map(({node,sign})=>scales(String(sign),stringify(node))).join('+'));
 if(nerdamer(`(${check.num})*(${den})-(${num})*(${check.den})`).expand().text('fractions')!=='0')throw Error();
 let lower=0,upper=Infinity,zeroExcluded=false;
 const terms=parts.flatMap(({node,sign})=>{
  const {num,den}=rational(stringify(node));
  if(degree(den)===0)return polynomial(`(${sign})*(${num})/(${den})`).flatMap((c,k)=>c==='0'?[]:[`(${c})*impulse(x+${k+1})`]);
  const factored=parse(exact(`factor(${den})`));
  const power=factored.kind==='binary'&&factored.text==='^'?factored:undefined;
  const factor=power?.left??factored;
  const order=power?casNumber(stringify(power.right)):1;
  const [a,b]=polynomial(stringify(factor),'x',1);
  const [weight]=polynomial(num,'x',0);
  if(!b||order<1||order>8||!Number.isInteger(order))throw Error();
  const pole=exact(`-(${a})/(${b})`),modulus=Math.abs(casNumber(pole));
  if(modulus&&Math.abs(radius-modulus)<=1e-12*modulus)throw Error('指定半径位于极点圆上，请输入 ROC 内的半径。');
  const coefficient=exact(`(${sign})*(${weight})/(${b})^${order}`);
  const k=order-1;
  if(!modulus){zeroExcluded ||= k>0;return [`(${coefficient})*impulse(x-${k})`];}
  const right=radius>modulus;
  if(right)lower=Math.max(lower,modulus);else upper=Math.min(upper,modulus);
  const choose=Array.from({length:k},(_,j)=>right?`(x-${j})`:`(${j}-x)`);
  const weightText= k ? `*${choose.join('*')}/${factorial(k)}`:'';
  return [`(${right||order%2===0?coefficient:exact(`-(${coefficient})`)})*(${pole})^(x-${k})${weightText}*step(${right?`x-${k}`:'-x-1'})`];
 });
 const axis=`|${target}|`;
 return {expression:terms.length?terms.join('+'):'0',condition:[lower||zeroExcluded?`${axis} > ${lower}`:'',Number.isFinite(upper)?`${axis} < ${upper}`:''].filter(Boolean).join('，')||undefined};
}

export function finiteZ(values: string[], target: string): ExactResult {
 return {expression: exact(values.map((value,k) => scales(value, 'x^(-' + k + ')')).join('+')),
  condition: values.slice(1).some(v => v !== '0') ? '|' + target + '| > 0' : undefined};
}

export function unilateralZInverse(source: string, target: string): ExactResult {
 try {
  // A unilateral sequence has a power series at q=0, where q=1/z.
  const {num, den} = rational(nerdamer(source).sub('x','1/x').text('fractions'));
  const numerator = polynomial(num), denominator = polynomial(den);
  const [d0, d1] = denominator;
  if (d0 === '0') throw Error('表达式包含正次幂先行项，不能对应从 n=0 开始的单边序列。');
  const terms: string[] = [];
  for (let n = 0; n < 12; n++) {
   const previous = denominator.slice(1, n + 1).map((d,k) => scales(d,terms[n-k-1]));
   terms.push(exact('((' + (numerator[n] ?? '0') + ')-(' + (previous.join('+') || '0') + '))/(' + d0 + ')'));
  }
  const condition = target + ' ∈ {0, 1, 2, …}';
  if (denominator.length === 2 && numerator.length === 1) {
   const rate = exact('-(' + d1 + ')/(' + d0 + ')');
   return {expression: exact('(' + terms[0] + ')*(' + rate + ')^x'), condition, terms};
  }
  return {condition, terms, recurrence: {numerator, denominator}};
 } catch (error) {
  if (error instanceof Error && error.message.includes('单边序列')) throw error;
  throw Error('Z 逆变换目前支持可写成低阶有理式且能在无穷远处展开的输入。');
 }
}
