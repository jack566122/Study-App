import { expressionTokens, functionNames, isLetter } from './expression';

export type DisplayNode = { kind: 'atom'; text: string } | { kind: 'call'; text: string; args: DisplayNode[] } | { kind: 'negative'; text: string; child: DisplayNode } | { kind: 'factorial'; text: string; child: DisplayNode } | { kind: 'binary'; text: string; left: DisplayNode; right: DisplayNode };
const numeric = (text: string) => /^(?:\d|\.)/.test(text);
export const displayPrecedence = (node: DisplayNode): number => node.kind === 'binary' ? ['+', '-'].includes(node.text) ? 1 : ['*', '/'].includes(node.text) ? 2 : 4 : node.kind === 'negative' ? 3 : 5;
const precedence = displayPrecedence;

// Read-only notation formatting. No evaluation, term collection, or stored-input mutation.
export function formatExpressionDisplay(source: string): string {
  try {
    return source.split('=').map(side => render(parseDisplayExpression(expressionTokens(side)))).join(' = ');
  } catch {
    return source;
  }
}

export function parseDisplayExpression(tokens: string[], result = false, extraFunctions: readonly string[] = []): DisplayNode {
  const isFunction = (text:string) => functionNames.includes(text) || extraFunctions.includes(text);
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++];
  const identifier = (s: string) => result ? /^\p{L}[\p{L}\p{N}_]*$/u.test(s) : isLetter(s) || s === 'pi';
  const binary = (text: string, left: DisplayNode, right: DisplayNode): DisplayNode => ({ kind: 'binary', text, left, right });
  function atom(): DisplayNode {
    const text = take();
    if (text === '(') {
      const node = add();
      if (take() !== ')') throw Error('Incomplete group');
      return node;
    }
    if ((isFunction(text) && (!isLetter(text) || peek() === '(')) || text === 'sum' || (result && identifier(text) && peek() === '(')) {
      if (take() !== '(') throw Error('Incomplete call');
      const args = [add()];
      while (peek() === ',') { take(); args.push(add()); }
      if (take() !== ')') throw Error('Incomplete call');
      return { kind: 'call', text, args };
    }
    if (text && (identifier(text) || numeric(text) || text === '□')) return { kind: 'atom', text };
    throw Error('Unsupported notation');
  }
  function power(): DisplayNode {
    let left = atom();
    while (peek() === '!' || peek() === '%') left = {kind:'factorial',text:take(),child:left};
    if (peek() !== '^') return left;
    take();
    return binary('^', left, unary());
  }
  function unary(): DisplayNode {
    if (peek() === '+') { take(); return unary(); }
    if (peek() === '-') { take(); return { kind: 'negative', text: '-', child: unary() }; }
    return power();
  }
  function multiply(): DisplayNode {
    let left = unary();
    while (peek() && (['*', '/', '(', 'sum'].includes(peek()) || identifier(peek()) || isFunction(peek()) || numeric(peek()))) {
      const operator = ['*', '/'].includes(peek()) ? take() : '*';
      left = binary(operator, left, unary());
    }
    return left;
  }
  function add(): DisplayNode {
    let left = multiply();
    while (['+', '-'].includes(peek())) left = binary(take(), left, multiply());
    return left;
  }
  const node = add();
  if (at !== tokens.length) throw Error('Unsupported notation');
  return node;
}

function render(node: DisplayNode): string {
  if (node.kind === 'atom') return node.text === 'pi' ? 'π' : node.text;
  if (node.kind === 'call') return `${node.text}(${node.args.map(render).join(', ')})`;
  if (node.kind === 'negative') return `−${precedence(node.child) < 3 ? `(${render(node.child)})` : render(node.child)}`;
  if (node.kind === 'factorial') return `${precedence(node.child)<5?`(${render(node.child)})`:render(node.child)}${node.text}`;
  const level = precedence(node);
  const left = precedence(node.left) < level || (node.text === '^' && precedence(node.left) === level) ? `(${render(node.left)})` : render(node.left);
  const rightNeedsGroup = precedence(node.right) < level || (precedence(node.right) === level && (['-', '/'].includes(node.text) || (node.text === '*' && node.right.kind === 'binary' && node.right.text === '/')));
  const right = rightNeedsGroup ? `(${render(node.right)})` : render(node.right);
  if (node.text === '^') {
    if (node.right.kind === 'atom' && /^\d+$/.test(node.right.text)) return left + [...node.right.text].map(d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('');
    return `${left}^(${render(node.right)})`;
  }
  if (node.text === '*') {
    const coefficient = node.left.kind === 'atom' && numeric(node.left.text);
    const letter = node.right.kind === 'atom' && (isLetter(node.right.text) || node.right.text === 'pi');
    const letterPower = node.right.kind === 'binary' && node.right.text === '^' && node.right.left.kind === 'atom' && isLetter(node.right.left.text);
    const omit = coefficient && (letter || letterPower || node.right.kind === 'call');
    return `${left}${omit ? '' : '·'}${right}`;
  }
  return node.text === '+' ? `${left} + ${right}` : node.text === '-' ? `${left} − ${right}` : `${left}/${right}`;
}

