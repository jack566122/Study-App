import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import 'nerdamer/Solve';
import {parseDisplayExpression, type DisplayNode} from './expressionDisplay';

const x = 'msodeX', y = 'msodeY0', dy = 'msodeY1', c = 'msodeC1', ratio = 'msodeRatio';
const cast = (source: string) => nerdamer(source).text('fractions');
const expand = (source: string) => nerdamer(source).expand().text('fractions');
const derivative = (source: string, variable: string) => nerdamer.diff(source, variable).text('fractions');
const substitute = (source: string, name: string, value: string) => nerdamer(source).sub(name, value).text('fractions');
const mul = (a: string, b: string) => `(${a})*(${b})`;
const div = (a: string, b: string) => `(${a})/(${b})`;
const sub = (a: string, b: string) => `(${a})-(${b})`;
const pow = (a: string, b: string | number) => `(${a})^(${b})`;
const has = (source: string, name: string) => nerdamer(source).variables().includes(name);

export type FirstOrderRestriction = {expression:string; kind:'nonzero'|'positive'};
export type FirstOrderBranch = {
  expression?: string;
  potential?: string;
  constants: number;
  restrictions?: FirstOrderRestriction[];
  note?: string;
};
export type FirstOrderSolution = {type:string; branches:FirstOrderBranch[]; note?:string; requiresPositiveX?:boolean};

function notation(source: string) {
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*|[()+\-*/^,!]/gu) ?? [];
  if (tokens.length > 700 || tokens.join('') !== source) throw Error();
  return parseDisplayExpression(tokens, true);
}

function write(node: DisplayNode): string {
  switch (node.kind) {
    case 'atom': return node.text;
    case 'call': return `${node.text}(${node.args.map(write).join(',')})`;
    case 'negative': return `-(${write(node.child)})`;
    case 'factorial': return `(${write(node.child)})!`;
    case 'binary': return `(${write(node.left)}${node.text}${write(node.right)})`;
  }
}

function sumTerms(node: DisplayNode, sign = 1): string[] {
  if (node.kind === 'negative') return sumTerms(node.child, -sign);
  if (node.kind === 'binary' && ['+', '-'].includes(node.text)) {
    return [...sumTerms(node.left, sign), ...sumTerms(node.right, node.text === '-' ? -sign : sign)];
  }
  return [`${sign === -1 ? '-' : ''}(${write(node)})`];
}

function factorPowers(node: DisplayNode, factors = new Map<string, number>()) {
  const add = (key:string, power:number) => factors.set(key, (factors.get(key) ?? 0) + power);
  if (node.kind === 'negative') {
    add('-1', 1);
    factorPowers(node.child, factors);
  } else if (node.kind === 'binary' && node.text === '*') {
    factorPowers(node.left, factors);
    factorPowers(node.right, factors);
  } else {
    const power = node.kind === 'binary' && node.text === '^' ? Number(cast(write(node.right))) : NaN;
    if (node.kind === 'binary' && Number.isInteger(power) && Math.abs(power) <= 12) add(cast(write(node.left)), power);
    else add(cast(write(node)), 1);
  }
  return factors;
}

const renderFactors = (factors: Map<string, number>) => [...factors].flatMap(([base, power]) => power ? [pow(base,power)] : []).join('*') || '1';

export function firstOrderZero(source: string) {
  if (source.length > 1400) return false;
  try { return rationalParts(source).numerator === '0'; } catch { return false; }
}

export function rationalParts(source: string) {
  const expanded = expand(source);
  if (expanded === '0') return {numerator:'0', denominator:'1'};
  try {
    // Clear common rational denominators before expanding. CAS simplification
    // alone leaves terms such as a/b and ac/b² unsummed even when b=c.
    const parsed = notation(expanded), terms = sumTerms(parsed).map(term => factorPowers(notation(cast(term))));
    const factors = new Map<string, number>();
    for (const term of terms) for (const [base, power] of term) {
      if (power < 0) factors.set(base, Math.max(factors.get(base) ?? 0, -power));
    }
    if (factors.size && factors.size <= 5 && terms.length <= 32) {
      for (const term of terms) for (const [base, power] of factors) term.set(base, (term.get(base) ?? 0) + power);
      return {numerator:expand(terms.map(renderFactors).join('+')), denominator:renderFactors(factors)};
    }
  } catch { /* The original expansion remains available for verification. */ }
  return {numerator:expanded, denominator:'1'};
}

function collectRational(source: string) {
  const {numerator,denominator} = rationalParts(source);
  return cast(div(numerator,denominator));
}

function realLogarithms(integral: string, integrand: string) {
  // For real logarithmic primitives, log |g| has the same derivative wherever
  // g is nonzero. Retain logarithms that were already part of the input.
  const original = new Set<string>();
  const visit = (node: DisplayNode, collect: boolean): DisplayNode => {
    if (node.kind === 'call') {
      if (node.text === 'log' && node.args.length === 1) {
        const key = cast(write(node.args[0]));
        if (collect) original.add(key);
        else if (!original.has(key) && !(node.args[0].kind === 'call' && node.args[0].text === 'abs')) {
          return {...node, args: [{kind:'call', text:'abs', args:node.args}]};
        }
      }
      return {...node, args:node.args.map(arg => visit(arg, collect))};
    }
    if (node.kind === 'binary') return {...node, left:visit(node.left, collect), right:visit(node.right, collect)};
    if (node.kind === 'negative' || node.kind === 'factorial') return {...node, child:visit(node.child, collect)};
    return node;
  };
  visit(notation(integrand), true);
  return cast(write(visit(notation(integral), false)));
}

function primitive(source: string, variable: string) {
  source = collectRational(source);
  if (source === '0') return '0';
  if (source.length > 250) throw Error();
  const acceptable = (value: string) => value.length < 450 && !/\b(?:integrate|defint|diff|i|Infinity)\b/.test(value) &&
    firstOrderZero(sub(derivative(value, variable), source));
  let value = nerdamer.integrate(source, variable).text('fractions');
  if (!acceptable(value)) {
    const decomposed = cast(`partfrac((${source}),${variable})`);
    if (decomposed === source || !firstOrderZero(sub(decomposed, source))) throw Error();
    value = nerdamer.integrate(decomposed, variable).text('fractions');
    if (!acceptable(value)) throw Error();
  }
  return value;
}

function isolatedResidual(residual: string) {
  const leading = derivative(residual, dy);
  if (leading === '0' || has(leading, dy)) return;
  const rest = expand(sub(residual, mul(leading, dy)));
  if (has(rest, dy)) return;
  return {leading, rest, rhs:cast(div(`-(${rest})`, leading))};
}

function equilibriumRoots(profile: string, variable: string) {
  const roots = new Set<string>(['0', '1', '-1']);
  try {
    const rational = nerdamer(profile) as unknown as {numerator():ReturnType<typeof nerdamer>};
    const numerator = rational.numerator().text('fractions');
    // Limit exact root enumeration to small polynomials. The CAS root routine
    // otherwise turns transcendental roots into some approximate fractions.
    if (numerator.length < 120 && new RegExp(`^(?:[()*/^+\\-\\d]|${variable})+$`).test(numerator)) {
      const solved = nerdamer(numerator).solveFor(variable) as unknown as ReturnType<typeof nerdamer>[];
      for (const root of solved.slice(0, 8)) roots.add(root.text('fractions'));
    }
  } catch { /* Preserve individually verified equilibria even if other roots cannot be enumerated. */ }
  return [...roots].filter(root => {
    if (/\bi\b/.test(root) || nerdamer(root).variables().length) return false;
    try { return firstOrderZero(substitute(profile, variable, root)); } catch { return false; }
  });
}

const nonzero = (expression: string): FirstOrderRestriction => ({expression, kind:'nonzero'});
const positive = (expression: string): FirstOrderRestriction => ({expression, kind:'positive'});

function verifiedExplicit(residual: string, candidate: string) {
  try {
    const value = substitute(substitute(residual, dy, derivative(candidate, x)), y, candidate);
    return firstOrderZero(value);
  } catch { return false; }
}

function bernoulli(residual: string, rhs: string, leading: string) {
  const second = derivative(derivative(rhs, y), y);
  if (second === '0') return;
  const power = cast(`2+${div(mul(y, derivative(second, y)), second)}`);
  const match = power.match(/^(-?\d+)(?:\/(\d+))?$/);
  if (!match) return;
  const numerator = Number(match[1]), denominator = Number(match[2] ?? 1);
  if (!numerator || numerator === denominator || Math.abs(numerator) > 12 || denominator > 8) return;
  const exponent = numerator / denominator, exponentText = cast(sub('1', power));
  const nonlinear = expand(div(mul(second, pow(y, sub('2', power))), mul(power, sub(power, '1'))));
  const linear = expand(div(sub(rhs, mul(nonlinear, pow(y, power))), y));
  if (has(nonlinear, y) || has(linear, y) || !firstOrderZero(sub(rhs, `(${mul(linear,y)})+(${mul(nonlinear,pow(y,power))})`))) return;

  const slope = cast(mul(exponentText, linear)), forcing = cast(mul(exponentText, nonlinear));
  const factor = cast(`exp(${primitive(cast(`-(${slope})`), x)})`);
  const transformedForcing = cast(mul(factor, forcing));
  const integral = primitive(transformedForcing, x);
  const transformed = expand(div(`(${integral})+${c}`, factor));
  if (!firstOrderZero(sub(derivative(transformed, x), `(${mul(slope, transformed)})+(${forcing})`))) return;

  const invariant = cast(sub(mul(factor, pow(y, exponentText)), integral));
  const simplified = cast(`factor(${transformed})`);
  const inversePower = cast(div('1', exponentText));
  const magnitude = cast(pow(simplified, inversePower));
  const restrictions = [nonzero(leading), nonzero(y)];
  const evenInverse = (denominator - numerator) % 2 === 0;
  if (denominator % 2 === 0) restrictions.push(positive(y));
  const explicitRestrictions = [...restrictions, evenInverse || denominator % 2 === 0 ? positive(transformed) : nonzero(transformed)];
  const branches: FirstOrderBranch[] = [];
  // Integer exponents have a real algebraic inverse. For rational substitutions
  // leave the invariant intact if the CAS cannot verify the inverse branch.
  const candidates = evenInverse ? [magnitude, cast(`-(${magnitude})`)] : [magnitude];
  for (const expression of candidates) {
    if (verifiedExplicit(residual, expression)) {
      branches.push({expression, potential: invariant, constants:1, restrictions:explicitRestrictions});
    }
  }
  if (branches.length !== candidates.length) {
    // An implicit invariant includes any valid sign branch whose explicit radical
    // the CAS did not certify, so do not claim that only one sign is possible.
    branches.splice(0, branches.length, {potential: invariant, constants:1, restrictions});
  }
  if (exponent > 0 && verifiedExplicit(residual, '0')) branches.push({expression:'0', constants:0});
  const note = exponent > 0 && exponent < 1 ? '零解处可能存在分段拼接解，初值不一定唯一。' : undefined;
  return {type:'伯努利方程', branches, note};
}

function separate(rhs: string, dependent: string) {
  if (!has(rhs, dependent)) return {space:rhs, state:'1'};
  if (!has(rhs, x)) return {space:'1', state:rhs};
  for (const probe of ['1', '-1', '2', '1/2', '3']) {
    try {
      const state = substitute(rhs, x, probe);
      if (state === '0' || /\bi\b/.test(state)) continue;
      const space = cast(div(rhs, state));
      if (!has(space, dependent) || firstOrderZero(derivative(space, dependent))) {
        const onlySpace = has(space, dependent) ? substitute(space, dependent, ['1', '2', '-1'].find(value => {
          try { return !firstOrderZero(substitute(state, dependent, value)); } catch { return false; }
        }) ?? '1') : space;
        if (firstOrderZero(sub(rhs, mul(onlySpace, state)))) return {space:onlySpace, state};
      }
    } catch { /* Another regular slice may still reveal the product. */ }
  }
}

function separatedBranches(residual: string, rhs: string, homogeneous: boolean, leading: string) {
  const dependent = homogeneous ? ratio : y;
  const separated = separate(rhs, dependent);
  if (!separated || separated.state === '0') return;
  const {space, state} = separated;
  const fromRatio = (source:string) => homogeneous ? substitute(source, ratio, div(y, x)) : source;
  const stateIntegral = primitive(div('1', state), dependent), spaceIntegral = primitive(space, x);
  const proof = cast(sub(stateIntegral, spaceIntegral));
  if (!firstOrderZero(`(${derivative(proof, x)})+(${mul(derivative(proof, dependent), rhs)})`)) return;
  const potential = fromRatio(cast(sub(realLogarithms(stateIntegral, div('1', state)), realLogarithms(spaceIntegral, space))));
  const restrictions = [nonzero(leading), nonzero(fromRatio(state)), ...(homogeneous ? [nonzero(x)] : [])];
  const branches: FirstOrderBranch[] = [{potential, constants:1, restrictions}];
  for (const root of equilibriumRoots(state, dependent)) {
    const expression = homogeneous ? cast(mul(x, root)) : root;
    if (verifiedExplicit(residual, expression)) branches.push({expression, constants:0});
  }
  return {type:homogeneous?'一阶齐次方程':'可分离变量方程', branches};
}

function homogeneous(residual: string, rhs: string, leading: string) {
  const scaled = cast(`factor(${substitute(rhs,y,mul(x,ratio))})`);
  if (has(scaled, x)) return;
  return separatedBranches(residual, cast(div(collectRational(sub(scaled, ratio)), x)), true, leading);
}

function exactForm(rest: string, leading: string) {
  const mismatch = expand(sub(derivative(rest, y), derivative(leading, x)));
  const integrate = (m:string, n:string, type:string, restrictions:FirstOrderRestriction[]) => {
    const base = primitive(m, x), remaining = expand(sub(n, derivative(base, y)));
    if (has(remaining, x)) return;
    const correction = primitive(remaining, y);
    const proof = cast(`(${base})+(${correction})`);
    if (!firstOrderZero(sub(derivative(proof,x), m)) || !firstOrderZero(sub(derivative(proof,y), n))) return;
    const potential = cast(`(${realLogarithms(base,m)})+(${realLogarithms(correction,remaining)})`);
    return {type, branches:[{potential, constants:1, restrictions}]};
  };
  if (mismatch === '0') return integrate(rest, leading, '恰当微分方程', [nonzero(leading)]);
  for (const [variable, integral] of [[x, div(mismatch, leading)], [y, div(`-(${mismatch})`,rest)]]) {
    try {
      const slope = cast(integral);
      if (has(slope, variable === x ? y : x)) continue;
      const factor = cast(`exp(${primitive(slope,variable)})`);
      const weighted = integrate(cast(mul(rest,factor)),cast(mul(leading,factor)), '积分因子法', [nonzero(leading), nonzero(factor)]);
      if (weighted) return weighted;
    } catch { /* Try the other one-variable integrating factor. */ }
  }
}

export function solveFirstOrder(residual: string): FirstOrderSolution | undefined {
  if (residual.length > 380) return;
  let equation: ReturnType<typeof isolatedResidual>;
  try { equation = isolatedResidual(residual); } catch { return; }
  if (!equation) return;
  const {rest, leading, rhs} = equation;
  const attempts = [() => bernoulli(residual,rhs,leading), () => separatedBranches(residual,rhs,false,leading),
    () => homogeneous(residual,rhs,leading), () => exactForm(rest,leading)];
  for (const attempt of attempts) {
    try {
      const result = attempt();
      if (result) return {...result, requiresPositiveX:residual.includes(`log(${x})`)};
    } catch { /* Unsupported symbolic structure or unverified CAS result. */ }
  }
}
