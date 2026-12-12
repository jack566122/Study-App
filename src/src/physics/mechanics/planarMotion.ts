import type {Body, Contact} from 'planck';
import {motionSegment, Rational} from './exactMotion';
import {contactPlane, type ContactPlane} from './staticEquilibrium';
import type {ExperimentObject, Vector} from './scene';

const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
type Segment = ReturnType<typeof motionSegment>;
export type PlanarSegment = {motion: Segment; normal: Vector; level: number; friction?: number; load?: Vector; stop?: Rational};
export type GeometricSupport = {planes: Omit<ContactPlane, 'contact'>[]; contacts: Contact[]};

/** Exact constant-load sliding on a fixed plane. The contact is a unilateral
 * normal constraint with Coulomb friction; a zero-speed event changes the
 * polynomial, rather than stepping through and overshooting it. Rotating
 * frictional spheres, tipping blocks and multi-plane contacts remain numeric. */
export function planarMotion(body: Body, definition: ExperimentObject, startMotion: Segment, previous: PlanarSegment | undefined,
  start: Rational, end: Rational, proposed?: GeometricSupport) {
  const initial = startMotion.at(start);
  if (definition.kind === 'box' && initial.spin !== 0 || body.getJointList()) return null;
  const contacts: Contact[] = proposed ? [...proposed.contacts] : [];
  for (let edge = body.getContactList(); edge; edge = edge.next) {
    if (!proposed && edge.contact.isEnabled() && edge.contact.isTouching()) contacts.push(edge.contact);
  }
  if (!proposed && !contacts.length) return null;
  const poses = new Map([[body, {position: initial.position, angle: initial.angle, velocity: initial.velocity, spin: initial.spin}]]);
  const planes = proposed?.planes ?? contacts.map(contact => contactPlane(body, contact, poses));
  const plane = planes[0];
  if (!plane || planes.some(p => !p || !proposed && !p.support.isStatic() || p.friction !== plane.friction
    || dot(p.normal, plane.normal) < 1 - 1e-12 || Math.abs(p.level - plane.level) > 1e-12)) return null;
  const axis = Math.abs(plane.normal.x) === 1 ? 'x' : Math.abs(plane.normal.y) === 1 ? 'y' : null;
  if (plane.friction && definition.kind === 'circle' && !body.isFixedRotation()) return null;
  if (definition.kind === 'box' && (plane.alignedAngle === undefined
    || Math.abs(plane.alignedAngle - initial.angle) > 64 * Number.EPSILON * Math.max(1, Math.abs(initial.angle)))) return null;
  const tangent = {x: -plane.normal.y, y: plane.normal.x};
  const reuse = previous && dot(previous.normal, plane.normal) > 1 - 1e-14 && previous.level === plane.level
    && previous.friction === plane.friction && previous.load?.x === startMotion.acceleration.x && previous.load?.y === startMotion.acceleration.y;
  const normalSpeed = dot(initial.velocity, plane.normal);
  const velocityPrecision = 16 * Number.EPSILON * Math.hypot(initial.velocity.x, initial.velocity.y);
  if (!reuse && (axis ? initial.velocity[axis] !== 0 : Math.abs(normalSpeed) > velocityPrecision)) return null;
  const normalAcceleration = dot(startMotion.acceleration, plane.normal);
  if (normalAcceleration > 0) return null;
  const gap = dot(initial.position, plane.normal) + plane.lowerOffset - plane.level;
  if (Math.abs(gap) > 1e-7) return null;
  const applied = dot(startMotion.acceleration, tangent), frictionBound = -normalAcceleration * plane.friction;
  const resumeAcceleration = Math.abs(applied) <= frictionBound ? 0 : applied - frictionBound * Math.sign(applied);
  let segment = reuse ? previous.motion : undefined, stop = reuse ? previous.stop : undefined;
  if (!segment) {
    const sign = axis ? plane.normal[axis] : 0;
    const position = axis ? {...initial.position, [axis]: (plane.level - plane.lowerOffset) * sign}
      : {x: initial.position.x - plane.normal.x * gap, y: initial.position.y - plane.normal.y * gap};
    const speed = dot(initial.velocity, tangent);
    const along = speed === 0 ? resumeAcceleration : applied - frictionBound * Math.sign(speed);
    const acceleration = axis ? {...startMotion.acceleration, [axis]: 0} : {x: tangent.x * along, y: tangent.y * along};
    if (axis && frictionBound) {
      acceleration.x = tangent.x * along; acceleration.y = tangent.y * along;
    }
    const velocity = axis ? initial.velocity : {x: tangent.x * speed, y: tangent.y * speed};
    segment = motionSegment(start, position, velocity, acceleration, initial.angle, initial.spin);
    if (speed * along < 0 && frictionBound) stop = start.add(Rational.from(-speed).divide(Rational.from(along)));
  }
  let frictionAcceleration = plane.friction ? dot(segment.acceleration, tangent) - applied : 0;
  let hasVelocityEvent = false;
  if (stop && stop.subtract(end).numerator <= 0n) {
    hasVelocityEvent = true;
    const event = segment.exactAt(stop);
    const firstDuration = Math.max(0, stop.subtract(start).toNumber()), duration = end.subtract(start).toNumber();
    frictionAcceleration = (frictionAcceleration * firstDuration + (resumeAcceleration - applied) * (duration - firstDuration)) / duration;
    segment = motionSegment(stop, event.position, {x: 0, y: 0},
      {x: tangent.x * resumeAcceleration, y: tangent.y * resumeAcceleration}, event.angle, event.spin);
    stop = undefined;
  }
  const state = segment.at(end);
  const intervals = planes.map(plane => [plane!.supportMin, plane!.supportMax]).sort((a, b) => a[0] - b[0]);
  if (!intervals.length) return null;
  let low = intervals[0][0], high = intervals[0][1];
  for (const interval of intervals.slice(1)) {
    if (interval[0] > high + 1e-12) return null;
    low = Math.min(low, interval[0]); high = Math.max(high, interval[1]);
  }
  const centre = dot(state.position, tangent);
  // A block needs its whole lower face supported. A sphere needs its point
  // of tangency supported. Boundary transitions stay with collision/arc CCD.
  const c = Math.cos(initial.angle), s = Math.sin(initial.angle);
  const extent = definition.kind === 'box' ? Math.abs(tangent.x * c + tangent.y * s) * definition.width / 2
    + Math.abs(-tangent.x * s + tangent.y * c) * definition.height / 2 : 0;
  if (centre - extent < low || centre + extent > high) return null;
  // The whole interval, not only its averaged friction impulse, must admit a
  // centre of pressure inside the supported face. Otherwise the block tips.
  if (definition.kind === 'box' && !body.isFixedRotation() && Math.abs(plane.lowerOffset) * plane.friction > extent) return null;
  const amount = -body.getMass() * normalAcceleration;
  const friction = body.getMass() * frictionAcceleration;
  const application = centre + (body.isFixedRotation() || !amount ? 0 : plane.lowerOffset * friction / amount);
  if (application < centre - extent || application > centre + extent) return null;
  const point = {x: plane.normal.x * plane.level + tangent.x * application, y: plane.normal.y * plane.level + tangent.y * application};
  const vector = {x: plane.normal.x * amount, y: plane.normal.y * amount};
  const frictionVector = {x: tangent.x * friction, y: tangent.y * friction};
  const frictionKind = dot(state.velocity, tangent) === 0 && dot(initial.velocity, tangent) === 0 ? 'staticFriction' as const : 'kineticFriction' as const;
  const reactions = [
    {body, kind: 'normal' as const, point, vector, source: `plane:${definition.id}`},
    {body: plane.support, kind: 'normal' as const, point, vector: {x: -vector.x, y: -vector.y}, source: `plane:${definition.id}`},
    ...(friction ? [{body, kind: frictionKind, point, vector: frictionVector, source: `plane:${definition.id}`},
      {body: plane.support, kind: frictionKind, point, vector: {x: -frictionVector.x, y: -frictionVector.y}, source: `plane:${definition.id}`} ] : []),
  ];
  return {state, segment: {motion: segment, normal: plane.normal, level: plane.level, friction: plane.friction, load: startMotion.acceleration, stop},
    contacts, reactions, hasVelocityEvent};
}
