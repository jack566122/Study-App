import type {Body} from 'planck';
import type {ExperimentConnection} from './connections';
import type {Vector} from './scene';

export type Spring = {definition: ExperimentConnection; bodyA: Body; bodyB: Body; direction: Vector;
  onImpulse?: (kind: 'spring' | 'damping', a: Vector, b: Vector, impulseOnB: Vector) => void};

function inverseInertia(body: Body) {
  if (!body.isDynamic() || body.isFixedRotation()) return 0;
  const local = body.getLocalCenter();
  const inertia = body.getInertia() - body.getMass() * (local.x ** 2 + local.y ** 2);
  return inertia > 0 ? 1 / inertia : 0;
}

function inverseMass(body: Body, point: Vector, direction?: Vector) {
  if (!body.isDynamic()) return 0;
  const centre = body.getWorldCenter(), dx = point.x - centre.x, dy = point.y - centre.y;
  const lever = direction ? (dx * direction.y - dy * direction.x) ** 2 : dx ** 2 + dy ** 2;
  return 1 / body.getMass() + lever * inverseInertia(body);
}

function state(spring: Spring) {
  const a = spring.bodyA.getWorldPoint(spring.definition.a);
  const b = spring.bodyB.getWorldPoint(spring.definition.b);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  // At exact coincidence the central-force direction is undefined. Retain the
  // last defined axis, including at initialization, rather than disabling force.
  if (length > 0) spring.direction = {x: (b.x - a.x) / length, y: (b.y - a.y) / length};
  return {a, b, length, direction: spring.direction};
}

function impulse(spring: Spring, a: Vector, b: Vector, direction: Vector, amount: number, kind: 'spring' | 'damping') {
  if (!amount) return;
  const p = {x: direction.x * amount, y: direction.y * amount};
  spring.bodyA.applyLinearImpulse({x: -p.x, y: -p.y}, a, true);
  spring.bodyB.applyLinearImpulse(p, b, true);
  spring.onImpulse?.(kind, a, b, p);
}

/** Integrate the actual Hooke force at the two world anchors, including torque.
 * Two half kicks around Planck's position/contact step form velocity Verlet.
 * No soft distance joint, length projection, force cap or implicit damping.
 * Reference: github.com/schteppe/p2.js/blob/master/src/objects/LinearSpring.js
 */
export function kickSpring(spring: Spring, dt: number) {
  const {a, b, length, direction} = state(spring);
  const force = -spring.definition.stiffness * (length - spring.definition.length);
  impulse(spring, a, b, direction, force * dt, 'spring');
}

/** Optional axial damper Fd=-c*vrel, integrated exactly for frozen geometry.
 * This removes kinetic energy even for very large c; it never reverses relative
 * velocity by overshooting an explicit damping step. c=0 is an exact no-op.
 */
export function dampSpring(spring: Spring, dt: number) {
  if (!spring.definition.damping) return;
  const {a, b, direction} = state(spring);
  const inv = inverseMass(spring.bodyA, a, direction) + inverseMass(spring.bodyB, b, direction);
  if (!inv) return;
  const va = spring.bodyA.getLinearVelocityFromWorldPoint(a), vb = spring.bodyB.getLinearVelocityFromWorldPoint(b);
  const relative = (vb.x - va.x) * direction.x + (vb.y - va.y) * direction.y;
  impulse(spring, a, b, direction, relative * Math.expm1(-spring.definition.damping * inv * dt) / inv, 'damping');
}

/** Conservative frequency bound includes all springs sharing each rigid body
 * and worst-case rotational leverage. Re-evaluated each fixed 1/120-s tick.
 * h*omega <= .08 keeps undamped Verlet energy error below about 0.2% for a
 * linear mode. Travel/rotation bounds also resolve fast changing spring axes.
 */
export function springSubsteps(springs: Spring[], dt: number) {
  const rates = new Map<Body, number>();
  let travel = 1;
  for (const spring of springs) {
    const {a, b} = state(spring);
    for (const [body, point] of [[spring.bodyA, a], [spring.bodyB, b]] as const) {
      if (!body.isDynamic()) continue;
      rates.set(body, (rates.get(body) ?? 0) + spring.definition.stiffness * inverseMass(body, point));
      const velocity = body.getLinearVelocityFromWorldPoint(point);
      // The travel floor matches Planck's contact resolution, not a force cutoff.
      travel = Math.max(travel, dt * Math.hypot(velocity.x, velocity.y) / (Math.max(.01, spring.definition.length) * .1),
        dt * Math.abs(body.getAngularVelocity()) / .08);
    }
  }
  return Math.ceil(Math.max(travel, dt * Math.sqrt(2 * Math.max(0, ...rates.values())) / .08));
}
