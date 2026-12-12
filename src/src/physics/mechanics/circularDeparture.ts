import type {Body, PolygonShape} from 'planck';
import {along, arcOffset, dot, followArc, perpendicular, radialAt} from './arcMotion';
import type {circularSurface} from './circularContact';
import type {BoundaryLine} from './continuousBoundary';
import {continuousSupport} from './continuousSupport';
import {motionSegment, Rational} from './exactMotion';
import {isRound, type ExperimentObject, type Vector} from './scene';

/** Pure future-load proposal for a body leaving its current circular support.
 * The same circle kernel used by the actual resolver locates the endpoint.
 * A dynamic recipient is only proposed: the caller must certify its complete
 * force/moment balance over the returned delayed interval before committing. */
export function circularDeparture(body: Body, definition: ExperimentObject, equation: ReturnType<typeof motionSegment>,
  start: Rational, end: Rational, arcs: readonly ReturnType<typeof circularSurface>[], appliedAcceleration: Vector,
  runs: readonly BoundaryLine[], bodies: ReadonlyMap<string, Body>) {
  if (!isRound(definition.kind) || body.getJointList()) return null;
  const initial = equation.at(start), duration = end.subtract(start).toNumber();
  if (!(duration > 0)) return null;
  const mass = body.getMass(), inertia = body.getInertia();
  const inverseInertia = !body.isFixedRotation() && inertia > 0 ? 1 / inertia : 0;
  for (const arc of arcs) {
    if (Math.sqrt(definition.friction * arc.definition.friction) !== 0) continue;
    const displacement = {x: initial.position.x - arc.centre.x, y: initial.position.y - arc.centre.y};
    const distance = Math.hypot(displacement.x, displacement.y);
    if (!distance) continue;
    const offset = arcOffset(arc.start, displacement);
    if (offset > arc.sweep + 64 * Number.EPSILON) continue;
    const side = distance < arc.definition.radius ? -1 : 1;
    const radius = arc.definition.radius + side * definition.radius;
    const precision = 128 * Number.EPSILON * Math.max(1, arc.definition.radius, definition.radius,
      Math.abs(initial.position.x), Math.abs(initial.position.y), Math.abs(arc.centre.x), Math.abs(arc.centre.y));
    if (!(radius > 0) || Math.abs(distance - radius) > precision) continue;
    const radial = {x: displacement.x / distance, y: displacement.y / distance};
    const normalSpeed = dot(initial.velocity, radial);
    if (Math.abs(normalSpeed) > 16 * Number.EPSILON * Math.hypot(initial.velocity.x, initial.velocity.y)) continue;
    const next = followArc({start: arc.start, sweep: arc.sweep, radius, side, acceleration: appliedAcceleration,
      mass, inverseInertia, friction: 0, lever: -side * definition.radius},
    {offset, speed: dot(initial.velocity, perpendicular(radial)), spin: initial.spin}, duration);
    const leaving = next.remaining > 0;
    if (leaving && next.offset > 64 * Number.EPSILON && Math.abs(next.offset - arc.sweep) > 64 * Number.EPSILON) continue;
    if (!leaving && side !== -1) continue;
    const actualRadial = radialAt(arc.start + next.offset);
    const actualPosition = along(arc.centre, actualRadial, radius);
    const actualVelocity = along({x: 0, y: 0}, perpendicular(actualRadial), next.speed);
    const candidates = leaving ? [next.offset] : [0, arc.sweep].sort((a, b) => Math.abs(a - next.offset) - Math.abs(b - next.offset));
    for (const endpointOffset of candidates) {
      const endRadial = radialAt(arc.start + endpointOffset), endTangent = perpendicular(endRadial);
      const point = along(arc.centre, endRadial, arc.definition.radius);
      const normal = {x: side * endRadial.x, y: side * endRadial.y};
      const velocity = {x: endTangent.x * next.speed, y: endTangent.y * next.speed};
      const delay = duration - next.remaining, lineStart = end.subtract(Rational.from(next.remaining));
      for (const line of runs) {
        if (Math.hypot(line.normal.x - normal.x, line.normal.y - normal.y) > 64 * Number.EPSILON) continue;
        const linePrecision = 128 * Number.EPSILON * Math.max(1, line.length, Math.abs(point.x), Math.abs(point.y));
        const atStart = Math.hypot(point.x - line.a.x, point.y - line.a.y) <= linePrecision;
        const atEnd = Math.hypot(point.x - line.b.x, point.y - line.b.y) <= linePrecision;
        const speed = dot(velocity, line.tangent);
        if (!atStart && !atEnd || leaving && !(atStart && speed > 0 || atEnd && speed < 0)) continue;
        if (!leaving) {
          if (line.spans.some(span => Math.sqrt(span.owner.friction * definition.friction) !== 0)) continue;
          // A concave circle and a tangent line share one separating plane. If
          // the sphere stays outside that plane, and every actual polygon of
          // the recipient stays inside, no corner contact can occur on the
          // true constrained path. This proof has no approach-distance cutoff.
          const gap = (position: Vector) => dot(position, line.normal) - line.level - definition.radius;
          if (gap(initial.position) < -linePrecision || gap(actualPosition) < -linePrecision) continue;
          const owners = new Set<Body>();
          let valid = true;
          for (const span of line.spans) {
            const owner = bodies.get(span.owner.id);
            if (!owner || owner === body) {valid = false; break;}
            owners.add(owner);
            if (!owner.isDynamic()) continue;
            let hasPolygon = false;
            for (let fixture = owner.getFixtureList(); fixture; fixture = fixture.getNext()) {
              const shape = fixture.getShape();
              if (shape.getType() !== 'polygon') {valid = false; break;}
              hasPolygon = true;
              if ((shape as PolygonShape).m_vertices.some(vertex => dot(owner.getWorldPoint(vertex), line.normal) - line.level > linePrecision)) {
                valid = false; break;
              }
            }
            if (!hasPolygon || !valid) {valid = false; break;}
          }
          if (!valid || !owners.size) continue;
          // This zero-duration segment is only an endpoint snapshot for the
          // certificate/collision guard; it never advances the physical body.
          const snapshot = motionSegment(end, actualPosition, actualVelocity, {x: 0, y: 0}, initial.angle + next.rotation, next.spin);
          const proposal: NonNullable<ReturnType<typeof continuousSupport>> = {
            state: snapshot.at(end), segment: {motion: snapshot, normal: line.normal, level: line.level,
              friction: 0, load: appliedAcceleration, stop: undefined},
            contacts: [], reactions: [], hasVelocityEvent: false, owners, events: [0], loadsAt: () => [],
          };
          return {proposal, delay: duration, duration: 0, line};
        }
        // Use the authored line endpoint as the shared geometric authority.
        // Independent circle/trigonometric evaluations can differ by an ULP.
        const endpoint = atStart ? line.a : line.b;
        const position = along(endpoint, line.normal, definition.radius);
        const tangentVelocity = {x: line.tangent.x * speed, y: line.tangent.y * speed};
        const lineEquation = motionSegment(lineStart, position, tangentVelocity, appliedAcceleration,
          initial.angle + next.rotation, next.spin);
        const proposal = continuousSupport(body, definition, lineEquation, undefined, lineStart, end, [line], bodies);
        if (proposal) return {proposal, delay, duration: next.remaining, line};
      }
    }
  }
  return null;
}
