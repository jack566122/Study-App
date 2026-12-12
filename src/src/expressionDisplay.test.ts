import { describe, expect, it } from 'vitest';
import { formatExpressionDisplay } from './expressionDisplay';

describe('expression presentation', () => {
  it.each([
    ['(2*x)', '2x'],
    ['((2·x))', '2x'],
    ['(x)^(2)', 'x²'],
    ['2*x+3*x^2', '2x + 3x²'],
    ['sin((2*x))', 'sin(2x)'],
    ['x/(2*x)', 'x/(2x)'],
    ['(x+1)*2', '(x + 1)·2'],
    ['x-(y+1)', 'x − (y + 1)'],
    ['(x^2)^3', '(x²)³'],
    ['x^20', 'x²⁰'],
    ['x^(a+1)', 'x^(a + 1)'],
    ['x^2+y^2=4', 'x² + y² = 4'],
    ['1/(x/y)', '1/(x/y)'],
    ['x*(y/z)', 'x·(y/z)'],
  ])('formats %s without changing grouping', (source, display) => {
    expect(formatExpressionDisplay(source)).toBe(display);
  });
  it('keeps unsupported or unfinished input intact', () => {
    expect(formatExpressionDisplay('sin(')).toBe('sin(');
    expect(formatExpressionDisplay('integral(0,1,x)')).toBe('integral(0,1,x)');
  });
});
