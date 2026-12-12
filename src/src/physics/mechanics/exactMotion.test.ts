import {expect, it} from 'vitest';
import {Rational} from './exactMotion';

it('rounds a rational only once at the IEEE boundary', () => {
  for (const value of [.12345678901234568, 1.0000000000000002, 39.99999999999999, -3.141592653589793, Number.MIN_VALUE, Number.MAX_VALUE]) {
    expect(Rational.from(value).toNumber()).toBe(value);
  }
});
it('converts huge finite ratios without Infinity / Infinity', () => {
  const unit = 2n ** 2000n;
  expect(new Rational(unit + 1n, 2n * unit + 3n).toNumber()).toBe(.5);
  expect(new Rational(-unit - 1n, 2n * unit + 3n).toNumber()).toBe(-.5);
  expect(new Rational(1n, 2n ** 1074n).toNumber()).toBe(Number.MIN_VALUE);
  expect(new Rational(1n, 2n ** 1075n).toNumber()).toBe(0);
  expect(new Rational(3n, 2n ** 1075n).toNumber()).toBe(2 * Number.MIN_VALUE);
});
