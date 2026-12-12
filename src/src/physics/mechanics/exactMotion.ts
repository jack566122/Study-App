function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

/** Decimal authored values and fixed-step time are kept as rational
 * coefficients. Conversion to binary floating point happens at the engine
 * boundary, rather than after every increment of a trajectory. */
export class Rational {
  readonly numerator: bigint;
  readonly denominator: bigint;

  constructor(numerator: bigint, denominator = 1n) {
    if (!denominator) throw new Error('A rational denominator must be nonzero');
    const divisor = gcd(numerator, denominator);
    const sign = denominator < 0n ? -1n : 1n;
    this.numerator = numerator / divisor * sign;
    this.denominator = denominator / divisor * sign;
  }

  static from(value: number) {
    if (!Number.isFinite(value)) throw new Error('An exact coefficient must be finite');
    const [decimal, power = '0'] = String(value).toLowerCase().split('e');
    const digits = decimal.replace('.', '');
    const places = (decimal.split('.')[1]?.length ?? 0) - Number(power);
    return places > 0 ? new Rational(BigInt(digits), 10n ** BigInt(places))
      : new Rational(BigInt(digits) * 10n ** BigInt(-places));
  }

  add(other: Rational) {
    return new Rational(this.numerator * other.denominator + other.numerator * this.denominator, this.denominator * other.denominator);
  }

  subtract(other: Rational) {
    return new Rational(this.numerator * other.denominator - other.numerator * this.denominator, this.denominator * other.denominator);
  }

  multiply(other: Rational) {
    return new Rational(this.numerator * other.numerator, this.denominator * other.denominator);
  }

  divide(other: Rational) {
    return new Rational(this.numerator * other.denominator, this.denominator * other.numerator);
  }

  toNumber() {
    const sign = this.numerator < 0n ? -1 : 1;
    const n = this.numerator < 0n ? -this.numerator : this.numerator, d = this.denominator;
    if (n <= 9007199254740991n && d <= 9007199254740991n) return sign * Number(n) / Number(d);
    // Divide exactly before the single IEEE rounding. Separately converting
    // large numerator/denominator doubles the rounding and can yield Inf/Inf.
    let exponent = n.toString(2).length - d.toString(2).length;
    if (exponent >= 0 ? n < d << BigInt(exponent) : n << BigInt(-exponent) < d) exponent--;
    if (exponent > 1023) return sign * Infinity;
    if (exponent < -1075) return sign * 0;
    const shift = Math.min(1074, 52 - exponent);
    const numerator = shift >= 0 ? n << BigInt(shift) : n;
    const denominator = shift < 0 ? d << BigInt(-shift) : d;
    let quotient = numerator / denominator;
    const remainder = numerator % denominator;
    if (2n * remainder > denominator || 2n * remainder === denominator && quotient % 2n !== 0n) quotient++;
    return sign * Number(quotient) * 2 ** -shift;
  }
  toString() { return this.denominator === 1n ? String(this.numerator) : `${this.numerator}/${this.denominator}`; }
}

const half = new Rational(1n, 2n);
type Axis = {position: Rational; velocity: Rational; acceleration: Rational};
type Coefficient = number | Rational;
export type ExactVector = {x: Coefficient; y: Coefficient};
const exact = (value: Coefficient) => value instanceof Rational ? value : Rational.from(value);

function axis(position: Coefficient, velocity: Coefficient, acceleration: Coefficient): Axis {
  return {position: exact(position), velocity: exact(velocity), acceleration: exact(acceleration)};
}

function evaluate(axis: Axis, time: Rational) {
  const velocity = axis.velocity.add(axis.acceleration.multiply(time));
  const position = axis.position.add(axis.velocity.multiply(time)).add(axis.acceleration.multiply(time.multiply(time)).multiply(half));
  return {position, velocity};
}

export function simulationTime(tick: number, substep = 0, count = 1) {
  return new Rational(BigInt(tick) * BigInt(count) + BigInt(substep), 120n * BigInt(count));
}

export function motionSegment(time: Rational, position: ExactVector, velocity: ExactVector, acceleration: ExactVector, angle: Coefficient, spin: Coefficient) {
  const x = axis(position.x, velocity.x, acceleration.x);
  const y = axis(position.y, velocity.y, acceleration.y);
  const rotation = axis(angle, spin, 0);
  return {
    acceleration: {x: x.acceleration.toNumber(), y: y.acceleration.toNumber()},
    at(current: Rational) {
      const elapsed = current.subtract(time);
      const horizontal = evaluate(x, elapsed), vertical = evaluate(y, elapsed), angular = evaluate(rotation, elapsed);
      return {position: {x: horizontal.position.toNumber(), y: vertical.position.toNumber()},
        velocity: {x: horizontal.velocity.toNumber(), y: vertical.velocity.toNumber()},
        angle: angular.position.toNumber(), spin: angular.velocity.toNumber()};
    },
    exactAt(current: Rational) {
      const elapsed = current.subtract(time);
      const horizontal = evaluate(x, elapsed), vertical = evaluate(y, elapsed), angular = evaluate(rotation, elapsed);
      return {position: {x: horizontal.position, y: vertical.position}, velocity: {x: horizontal.velocity, y: vertical.velocity},
        acceleration: {x: x.acceleration, y: y.acceleration}, angle: angular.position, spin: angular.velocity};
    },
    equation() {
      const coefficients = (axis: Axis) => ({position: axis.position.toString(), velocity: axis.velocity.toString(), acceleration: axis.acceleration.toString()});
      return {start: time.toString(), x: coefficients(x), y: coefficients(y), rotation: coefficients(rotation)};
    },
  };
}
