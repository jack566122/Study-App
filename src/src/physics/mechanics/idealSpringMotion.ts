import {motionSegment, Rational} from './exactMotion';
import type {Vector} from './scene';
import type {Spring} from './springDynamics';

const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const cross = (a: Vector, b: Vector) => a.x * b.y - a.y * b.x;
const subtract = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});
const zero = {x: 0, y: 0};
const along = (value: Vector, axis: Vector) => Math.abs(cross(value, axis))
  <= 8 * Number.EPSILON * Math.hypot(value.x, value.y);
const exactVector = (value: Vector) => ({x: Rational.from(value.x), y: Rational.from(value.y)});

/** A central, undamped, isolated one-dimensional Hooke oscillator. The caller
 * must additionally prove that neither body belongs to another connection and
 * that the conservative bounds are free of potential third-body collisions.
 * No collision/constraint integration is performed by this pure evaluator. */
export function createIdealSpringMotion(spring: Spring, accelerationA: Vector, accelerationB: Vector, start: Rational) {
  const {bodyA, bodyB, definition} = spring;
  if (definition.kind !== 'spring' || definition.freeEnd || definition.damping !== 0 || definition.stiffness <= 0) return null;
  for (const [body, anchor] of [[bodyA, definition.a], [bodyB, definition.b]] as const) {
    if (body.isKinematic() || body.getJointList()) return null;
    if (body.isDynamic() && (anchor.x !== body.getLocalCenter().x || anchor.y !== body.getLocalCenter().y)) return null;
    for (let edge = body.getContactList(); edge; edge = edge.next) {
      if (edge.contact.isEnabled() && edge.contact.isTouching()) return null;
    }
  }
  const dynamicA = bodyA.isDynamic(), dynamicB = bodyB.isDynamic();
  if (!dynamicA && !dynamicB) return null;
  const anchorA = bodyA.getWorldPoint(definition.a), anchorB = bodyB.getWorldPoint(definition.b);
  const length = Math.hypot(anchorB.x - anchorA.x, anchorB.y - anchorA.y);
  if (!length) return null;
  const axis = {x: (anchorB.x - anchorA.x) / length, y: (anchorB.y - anchorA.y) / length};
  const velocityA = dynamicA ? {...bodyA.getLinearVelocity()} : zero;
  const velocityB = dynamicB ? {...bodyB.getLinearVelocity()} : zero;
  const appliedA = dynamicA ? {...accelerationA} : zero, appliedB = dynamicB ? {...accelerationB} : zero;
  const relativeVelocity = subtract(velocityB, velocityA), relativeAcceleration = subtract(appliedB, appliedA);
  if (!along(relativeVelocity, axis) || !along(relativeAcceleration, axis)) return null;
  const massA = dynamicA ? bodyA.getMass() : 0, massB = dynamicB ? bodyB.getMass() : 0;
  const inverseA = dynamicA ? 1 / massA : 0, inverseB = dynamicB ? 1 / massB : 0, inverse = inverseA + inverseB;
  const omegaSquared = definition.stiffness * inverse, omega = Math.sqrt(omegaSquared);
  const relativeApplied = dot(relativeAcceleration, axis);
  const equilibriumLength = definition.length + relativeApplied / omegaSquared;
  const displacement = length - equilibriumLength, relativeSpeed = dot(relativeVelocity, axis);
  const amplitude = Math.hypot(displacement, relativeSpeed / omega);
  // Crossing the fixed endpoint exchanges the central-force direction. That
  // event belongs to the nonlinear model, not this fixed-axis oscillator.
  if (equilibriumLength <= amplitude) return null;
  const ratioA = inverseA / inverse, ratioB = inverseB / inverse;
  const initialA = {position: {...bodyA.getPosition()}, angle: bodyA.getAngle(), spin: bodyA.getAngularVelocity()};
  const initialB = {position: {...bodyB.getPosition()}, angle: bodyB.getAngle(), spin: bodyB.getAngularVelocity()};
  const mass = Rational.from(massA).add(Rational.from(massB));
  const combine = (a: Vector, b: Vector) => {
    const first = exactVector(a), second = exactVector(b);
    return {x: first.x.multiply(Rational.from(massA)).add(second.x.multiply(Rational.from(massB))).divide(mass),
      y: first.y.multiply(Rational.from(massA)).add(second.y.multiply(Rational.from(massB))).divide(mass)};
  };
  const centre = dynamicA && dynamicB ? motionSegment(start, combine(anchorA, anchorB), combine(velocityA, velocityB), combine(appliedA, appliedB), 0, 0) : null;
  const relative = (time: Rational) => {
    const elapsed = time.subtract(start).toNumber(), phase = omega * elapsed;
    return {position: equilibriumLength + displacement * Math.cos(phase) + relativeSpeed / omega * Math.sin(phase),
      velocity: -displacement * omega * Math.sin(phase) + relativeSpeed * Math.cos(phase)};
  };
  function at(time: Rational) {
    const duration = time.subtract(start).toNumber(), state = relative(time), cm = centre?.at(time);
    const force = -definition.stiffness * (state.position - definition.length);
    const a = !dynamicA ? {...initialA, velocity: {...zero}, acceleration: {...zero}}
      : {position: cm ? {x: cm.position.x - ratioA * state.position * axis.x, y: cm.position.y - ratioA * state.position * axis.y}
        : {x: anchorB.x - state.position * axis.x, y: anchorB.y - state.position * axis.y},
      velocity: {x: (cm?.velocity.x ?? 0) - ratioA * state.velocity * axis.x, y: (cm?.velocity.y ?? 0) - ratioA * state.velocity * axis.y},
      acceleration: {x: appliedA.x - force * inverseA * axis.x, y: appliedA.y - force * inverseA * axis.y},
      angle: initialA.angle + initialA.spin * duration, spin: initialA.spin};
    const b = !dynamicB ? {...initialB, velocity: {...zero}, acceleration: {...zero}}
      : {position: cm ? {x: cm.position.x + ratioB * state.position * axis.x, y: cm.position.y + ratioB * state.position * axis.y}
        : {x: anchorA.x + state.position * axis.x, y: anchorA.y + state.position * axis.y},
      velocity: {x: (cm?.velocity.x ?? 0) + ratioB * state.velocity * axis.x, y: (cm?.velocity.y ?? 0) + ratioB * state.velocity * axis.y},
      acceleration: {x: appliedB.x + force * inverseB * axis.x, y: appliedB.y + force * inverseB * axis.y},
      angle: initialB.angle + initialB.spin * duration, spin: initialB.spin};
    return {a, b};
  }
  function bounds(from: Rational, to: Rational) {
    const first = at(from), last = at(to), range = 2 * amplitude;
    const minimum = equilibriumLength - amplitude, maximum = equilibriumLength + amplitude;
    const scalarBounds = (key: 'x' | 'y') => {
      if (!centre) return null;
      const begin = centre.at(from), finish = centre.at(to), acceleration = centre.acceleration[key];
      const values = [begin.position[key], finish.position[key]], duration = to.subtract(from).toNumber();
      const turn = acceleration ? -begin.velocity[key] / acceleration : -1;
      if (turn > 0 && turn < duration) values.push(begin.position[key] + begin.velocity[key] * turn + acceleration * turn * turn / 2);
      return [Math.min(...values), Math.max(...values)];
    };
    return ([[bodyA, dynamicA, ratioA, -1, first.a, last.a], [bodyB, dynamicB, ratioB, 1, first.b, last.b]] as const)
      .filter(([, dynamic]) => dynamic).map(([body, , ratio, sign, begin, finish]) => {
        const axisBounds = (key: 'x' | 'y') => {
          const cm = scalarBounds(key);
          if (cm) {
            const offsets = [sign * ratio * minimum * axis[key], sign * ratio * maximum * axis[key]];
            return [cm[0] + Math.min(...offsets), cm[1] + Math.max(...offsets)];
          }
          // A fixed endpoint never translates, and the complete oscillator
          // amplitude gives a conservative interval independent of phase.
          return [Math.min(begin.position[key], finish.position[key]) - range * Math.abs(axis[key]),
            Math.max(begin.position[key], finish.position[key]) + range * Math.abs(axis[key])];
        };
        const horizontal = axisBounds('x'), vertical = axisBounds('y');
        return {body, minX: horizontal[0], maxX: horizontal[1], minY: vertical[0], maxY: vertical[1]};
      });
  }
  return {bodyA, bodyB, axis, amplitude, equilibriumLength, minimumLength: equilibriumLength - amplitude, at, bounds,
    impulse(from: Rational, to: Rational): Vector {
      const change = relative(to).velocity - relative(from).velocity - relativeApplied * to.subtract(from).toNumber();
      return {x: axis.x ? axis.x * change / inverse : 0, y: axis.y ? axis.y * change / inverse : 0};
    },
    equation() {return {start: start.toString(), omegaSquared, equilibriumLength, displacement, relativeSpeed, centre: centre?.equation()};},
  };
}
