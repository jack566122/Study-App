import type {Body, Contact} from 'planck';
import {motionSegment, Rational} from './exactMotion';
import type {ExperimentObject} from './scene';

const zero = new Rational(0n), one = new Rational(1n);
const same = (a: Rational, b: Rational) => a.numerator === b.numerator && a.denominator === b.denominator;

/** Isolated head-on circle collisions have an exact one-dimensional impulse
 * solution. Other contacts retain the full rigid-body solver. Planck remains
 * the collision detector and this handler locates the event within the step. */
export function idealLineCollision(contact: Contact, definitions: Map<Body, ExperimentObject>,
  equations: Map<Body, ReturnType<typeof motionSegment>>, start: Rational, end: Rational) {
  const fixtureA = contact.getFixtureA(), fixtureB = contact.getFixtureB();
  if (!contact.isEnabled() || !contact.isTouching() || fixtureA.getType() !== 'circle' || fixtureB.getType() !== 'circle') return null;
  const a = fixtureA.getBody(), b = fixtureB.getBody();
  const first = equations.get(a), second = equations.get(b);
  const definitionA = definitions.get(a), definitionB = definitions.get(b);
  if (!first || !second || !definitionA || !definitionB) return null;
  // No other simultaneous contact, joint, or tangential frictional impulse.
  for (const body of [a, b]) {
    if (body.getJointList()) return null;
    for (let edge = body.getContactList(); edge; edge = edge.next) {
      if (edge.contact !== contact && edge.contact.isEnabled() && edge.contact.isTouching()) return null;
    }
  }
  const stateA = first.exactAt(start), stateB = second.exactAt(start);
  if (contact.getFriction() && (!same(stateA.spin, zero) || !same(stateB.spin, zero))) return null;
  const axis = (['x', 'y'] as const).find(axis => {
    const other = axis === 'x' ? 'y' : 'x';
    return same(stateA.position[other], stateB.position[other]) && same(stateA.velocity[other], stateB.velocity[other])
      && same(stateA.acceleration[other], stateB.acceleration[other]) && same(stateA.acceleration[axis], stateB.acceleration[axis]);
  });
  if (!axis) return null;
  const sign = stateB.position[axis].toNumber() >= stateA.position[axis].toNumber() ? one : new Rational(-1n);
  const closing = stateA.velocity[axis].subtract(stateB.velocity[axis]).multiply(sign);
  if (closing.numerator <= 0n) return null;
  const separation = stateB.position[axis].subtract(stateA.position[axis]).multiply(sign)
    .subtract(Rational.from(definitionA.radius).add(Rational.from(definitionB.radius)));
  if (separation.numerator < 0n) return null;
  const elapsed = separation.divide(closing);
  if (elapsed.toNumber() > end.subtract(start).toNumber()) return null;
  const time = start.add(elapsed), impactA = first.exactAt(time), impactB = second.exactAt(time);
  const massA = Rational.from(definitionA.mass), massB = Rational.from(definitionB.mass);
  const restitution = Rational.from(Math.sqrt(definitionA.restitution * definitionB.restitution));
  const impulse = one.add(restitution).multiply(closing).divide(one.divide(massA).add(one.divide(massB)));
  const velocityA = {...impactA.velocity, [axis]: impactA.velocity[axis].subtract(impulse.divide(massA).multiply(sign))};
  const velocityB = {...impactB.velocity, [axis]: impactB.velocity[axis].add(impulse.divide(massB).multiply(sign))};
  return {contact, impulse: impulse.toNumber(), point: {...first.at(time).position,
    [axis]: impactA.position[axis].add(Rational.from(definitionA.radius).multiply(sign)).toNumber()},
    axis, sign: sign.toNumber(), a, b, time,
    first: motionSegment(time, impactA.position, velocityA, impactA.acceleration, impactA.angle, impactA.spin),
    second: motionSegment(time, impactB.position, velocityB, impactB.acceleration, impactB.angle, impactB.spin)};
}
