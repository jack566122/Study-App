import { expressionTokens, type ParameterValues } from './expression';
import { parseDisplayExpression, type DisplayNode } from './expressionDisplay';
import { compileExpression } from './math';
import { periodicForm, periodicRanges, type PeriodicForm } from './periodicForm';

type Variable = 'x' | 'y';
type Layer = { inner: DisplayNode; inverse: string };
const parse = (source: string) => parseDisplayExpression(expressionTokens(source));

function sourceOf(node: DisplayNode): string {
  if (node.kind === 'atom') return node.text;
  if (node.kind === 'call') return `${node.text}(${node.args.map(sourceOf).join(',')})`;
  if (node.kind === 'binary') return `(${sourceOf(node.left)}${node.text}${sourceOf(node.right)})`;
  if (node.kind === 'negative') return `(-${sourceOf(node.child)})`;
  return `(${sourceOf(node.child)})${node.text}`;
}

function constantValue(node: DisplayNode, parameters: ParameterValues) {
  const source = sourceOf(node);
  if (expressionTokens(source).some(token => ['x', 'y', 'z'].includes(token))) return NaN;
  return compileExpression(source, parameters)(0);
}

// Each accepted operation is one-to-one on its real domain. The inverse's
// own domain also enforces the forward range (e.g. exp → ln requires > 0).
function peel(node: DisplayNode, variable: Variable, parameters: ParameterValues): Layer | undefined {
  if (node.kind === 'negative') return { inner: node.child, inverse: '-(@)' };
  if (node.kind === 'binary') {
    const [left, right] = [node.left, node.right];
    const a = constantValue(left, parameters), b = constantValue(right, parameters);
    if (node.text === '^' && a > 0 && a !== 1 && Number.isFinite(a)) {
      return { inner: right, inverse: `ln(@)/(${Math.log(a)})` };
    }
    if (Number.isFinite(b) && expressionTokens(sourceOf(left)).includes(variable)) {
      if (node.text === '+') return { inner: left, inverse: `(@)-(${b})` };
      if (node.text === '-') return { inner: left, inverse: `(@)+(${b})` };
      if (node.text === '*' && b !== 0) return { inner: left, inverse: `(@)/(${b})` };
      if (node.text === '/' && b !== 0) return { inner: left, inverse: `(@)*(${b})` };
    }
    if (Number.isFinite(a) && expressionTokens(sourceOf(right)).includes(variable)) {
      if (node.text === '+') return { inner: right, inverse: `(@)-(${a})` };
      if (node.text === '-') return { inner: right, inverse: `(${a})-(@)` };
      if (node.text === '*' && a !== 0) return { inner: right, inverse: `(@)/(${a})` };
    }
    return;
  }
  if (node.kind !== 'call' || node.args.length !== 1) return;
  const inverse: Record<string, string> = {
    ln: 'exp(@)', log: '10^(@)', log10: '10^(@)', log2: '2^(@)',
    exp: 'ln(@)', sinh: 'arcsinh(@)', arcsinh: 'sinh(@)', cbrt: '(@)^3',
  };
  return inverse[node.text] ? { inner: node.args[0], inverse: inverse[node.text] } : undefined;
}

/** Recover y=f(x) when y occurs on a single reversible side. Only the
 * renderer uses the result; analysis and stored input keep the original equation. */
export function isolatePlotY(left: string, right: string, parameters: ParameterValues = {}): string | undefined {
  try {
    const lhs = expressionTokens(left), rhs = expressionTokens(right);
    if (lhs.includes('y') === rhs.includes('y')) return;
    const [dependent, independent] = lhs.includes('y') ? [lhs, rhs] : [rhs, lhs];
    if (dependent.includes('x') || dependent.includes('z') || independent.includes('z')) return;
    let node = parseDisplayExpression(dependent), value = sourceOf(parseDisplayExpression(independent));
    for (let depth = 0; depth < 12; depth++) {
      if (node.kind === 'atom' && node.text === 'y') return value;
      const layer = peel(node, 'y', parameters);
      if (!layer) return;
      value = layer.inverse.replace('@', `(${value})`);
      node = layer.inner;
    }
  } catch { /* Unsupported expressions keep their implicit contour. */ }
}

/** Lift a bounded periodic profile through monotone outer operations. The
 * real endpoints and inverse phase let zoomed-out pixels keep honest coverage. */
export function composedPeriodicForm(source: string, parameters: ParameterValues = {}): PeriodicForm | undefined {
  try {
    let node = parse(source);
    const transforms: { forward: (y: number) => number; inverse: (y: number) => number }[] = [];
    for (let depth = 0; depth < 12; depth++) {
      const profile = periodicForm(sourceOf(node), parameters);
      if (profile) {
        if (!transforms.length || (profile.kind !== 'sin' && profile.kind !== 'sin2')) return;
        const forward = (y: number) => transforms.reduceRight((value, map) => map.forward(value), y);
        const inverse = (y: number) => transforms.reduce((value, map) => map.inverse(value), y);
        const [[lo, hi]] = periodicRanges(profile);
        const low = forward(lo), high = forward(hi);
        if (![low, high, inverse(low), inverse(high)].every(Number.isFinite) || low === high) return;
        // Reject near-overflow/underflow compositions whose inverse cannot
        // resolve the original range at the precision used for drawing.
        const tolerance = 1e-8 * (hi - lo);
        if (Math.abs(inverse(low) - lo) > tolerance || Math.abs(inverse(high) - hi) > tolerance) return;
        return { ...profile, vertical: { forward, inverse } };
      }
      const layer = peel(node, 'x', parameters);
      if (!layer) return;
      // Replace the inner subtree structurally, so repeated textual fragments
      // and implicit multiplication cannot capture a different occurrence.
      const outer = node.kind === 'negative' ? '-x' : node.kind === 'binary'
        ? `(${node.left === layer.inner ? 'x' : sourceOf(node.left)})${node.text}(${node.right === layer.inner ? 'x' : sourceOf(node.right)})`
        : `${node.text}(x)`;
      transforms.push({ forward: compileExpression(outer, parameters), inverse: compileExpression(layer.inverse.replace('@', 'x'), parameters) });
      node = layer.inner;
    }
  } catch { /* General bounded sampling remains available. */ }
}
