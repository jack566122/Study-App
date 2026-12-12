import {ManifoldType, Settings, type Body, type Contact} from 'planck';
import {arcPlatformGeometry} from './arcPlatform';
import {objectGeometry} from './shapeGeometry';
import {toRadians, type ExperimentObject, type Vector} from './scene';
import type {createForceRecorder, ForceKind} from './forceAnalysis';
import {along, arcOffset, dot, followArc, perpendicular, radialAt} from './arcMotion';
import type {BoundaryLine} from './continuousBoundary';

const difference = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});

type Arc = {
  body: Body; definition: ExperimentObject; centre: Vector; start: number; sweep: number;
  spans?: readonly Arc[];
};

const tau = 2 * Math.PI;
const angleTolerance = 64 * Number.EPSILON;
const includesBody = (arc: Arc, body: Body) => arc.body === body || !!arc.spans?.some(span => span.body === body);

function surfaceOwner(arc: Arc, angle: number, speed = 0): Arc {
  if (!arc.spans) return arc;
  const radial = radialAt(angle);
  const candidates = arc.spans.filter(span => onArc(span, radial));
  const interior = candidates.find(span => {
    const offset = arcOffset(span.start, radial);
    return offset > angleTolerance && offset < span.sweep - angleTolerance;
  });
  return interior ?? candidates.find(span => speed >= 0
    ? arcOffset(span.start, radial) <= angleTolerance
    : Math.abs(arcOffset(span.start, radial) - span.sweep) <= angleTolerance) ?? candidates[0] ?? arc.spans[0];
}

/** Adjacent intervals of one geometric circle are one collision surface.
 * Piece ownership remains available for reaction loads, while internal tips
 * do not become new collision events. Material changes stay separate. */
export function continuousCircularSurfaces(input: readonly Arc[]): Arc[] {
  const surfaces = [...input];
  function merge(first: Arc, second: Arc): Arc | null {
    if (!first.body.isStatic() || !second.body.isStatic() || first.definition.radius !== second.definition.radius
      || first.definition.friction !== second.definition.friction || first.definition.restitution !== second.definition.restitution) return null;
    const precision = 64 * Number.EPSILON * Math.max(1, first.definition.radius,
      Math.abs(first.centre.x), Math.abs(first.centre.y), Math.abs(second.centre.x), Math.abs(second.centre.y));
    if (Math.hypot(first.centre.x - second.centre.x, first.centre.y - second.centre.y) > precision) return null;
    let offset = ((second.start - first.start) % tau + tau) % tau;
    if (offset >= tau - angleTolerance) offset = 0;
    if (Math.abs(offset - first.sweep) <= angleTolerance) offset = first.sweep;
    if (offset > first.sweep + angleTolerance) return null;
    const sweep = Math.max(first.sweep, offset + second.sweep);
    // A closed loop needs periodic angular coordinates rather than an open
    // interval. Do not manufacture a terminal seam by claiming it is open.
    if (sweep >= tau - angleTolerance) return null;
    return {...first, sweep, spans: [...(first.spans ?? [first]), ...(second.spans ?? [second])]};
  }
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < surfaces.length; i++) for (let j = i + 1; j < surfaces.length; j++) {
      const joined = merge(surfaces[i], surfaces[j]) ?? merge(surfaces[j], surfaces[i]);
      if (!joined) continue;
      surfaces[i] = joined; surfaces.splice(j, 1); changed = true; break outer;
    }
  }
  return surfaces;
}

export function circularSurface(body: Body, definition: ExperimentObject, _platform?: ReturnType<typeof arcPlatformGeometry>): Arc {
  const arc = objectGeometry(definition).arc!;
  return {body, definition, start: arc.start + body.getAngle(), sweep: arc.sweep,
    centre: body.getWorldPoint(arc.centre)};
}

function onArc(arc: Arc, radial: Vector) {
  return arcOffset(arc.start, radial) <= arc.sweep + 1e-10;
}

/** Roots of |start + t * travel| = radius. The stable quadratic form also
 * handles sweeps starting on the surface and grazing its tangent. */
function circleCrossings(start: Vector, travel: Vector, radius: number) {
  const a = dot(travel, travel);
  if (!a) return [];
  const b = dot(start, travel), c = (Math.hypot(start.x, start.y) - radius) * (Math.hypot(start.x, start.y) + radius);
  const discriminant = b * b - a * c;
  if (discriminant < 0) return [];
  const q = -b - (b < 0 ? -1 : 1) * Math.sqrt(discriminant);
  return q ? [q / a, c / q] : [-b / a];
}

type Hit = {arc: Arc; time: number; side: number; radial: Vector; radius: number; tip?: Vector; entry?: number};

function sweepArc(arc: Arc, radius: number, from: Vector, travel: Vector) {
  const start = difference(from, arc.centre), end = along(start, travel, 1);
  const surface = arc.definition.radius;
  const reach = surface + radius;
  if (Math.min(start.x, end.x) > reach || Math.max(start.x, end.x) < -reach
    || Math.min(start.y, end.y) > reach || Math.max(start.y, end.y) < -reach) return undefined;
  const distance = Math.hypot(start.x, start.y), endDistance = Math.hypot(end.x, end.y);
  const tolerance = Math.max(surface, radius) * 32 * Number.EPSILON;
  let best: Hit | undefined;
  function consider(hit: Hit) {
    if (!best || hit.time < best.time) best = hit;
  }
  for (const side of [-1, 1]) {
    const track = surface + side * radius;
    if (track <= 0) continue;
    // Resolve overlap when an experiment initially places a ball slightly
    // inside the surface. Normal motion otherwise uses the first swept hit.
    if (onArc(arc, start) && (distance - surface) * side >= 0 && (distance - track) * side < -tolerance
      && (endDistance - track) * side < 0 && endDistance && onArc(arc, end)) {
      consider({arc, time: 0, side, radial: {x: end.x / endDistance, y: end.y / endDistance}, radius: track});
    }
    for (const root of circleCrossings(start, travel, track)) {
      if (root < -1e-10 || root > 1) continue;
      const radial = along(start, travel, Math.max(0, root));
      if (side * dot(radial, travel) >= 0 || !onArc(arc, radial)) continue;
      const norm = Math.hypot(radial.x, radial.y);
      consider({arc, time: Math.max(0, root), side, radial: {x: radial.x / norm, y: radial.y / norm}, radius: track});
    }
    // Vertical return to a vertical tangent is a grazing contact at the
    // endpoint. Detect entry across the angular boundary as well as radial hits.
    for (const entry of [0, arc.sweep]) {
      const radial = radialAt(arc.start + entry);
      const inward = perpendicular(radial);
      const rate = dot(travel, inward);
      if (entry === 0 ? rate <= 0 : rate >= 0) continue;
      const root = -dot(start, inward) / rate;
      if (root < -1e-10 || root > 1) continue;
      const atEntry = along(start, travel, Math.max(0, root));
      const radialSpeed = dot(travel, radial);
      if (Math.abs(dot(atEntry, radial) - track) <= Math.max(surface, radius) * 1e-11
        && side * radialSpeed <= 1e-10 * Math.abs(rate)) {
        consider({arc, time: Math.max(0, root), side, radial, radius: track, entry});
      }
    }
  }
  // The open arc has physical endpoints. The platform has separate straight
  // fixtures for its end caps and backing.
  for (const angle of [arc.start, arc.start + arc.sweep]) {
    if (surfaceOwner(arc, angle).definition.kind !== 'arc') continue;
    const tip = along(arc.centre, radialAt(angle), surface);
    const relative = difference(from, tip);
    for (const root of circleCrossings(relative, travel, radius)) {
      if (root < -1e-10 || root > 1) continue;
      const offset = along(relative, travel, Math.max(0, root));
      // A trajectory tangent to the tip can produce two nearly coincident
      // roots from roundoff. It has no closing impulse at the tip.
      const grazing = 8 * Math.sqrt(Number.EPSILON) * radius * Math.hypot(travel.x, travel.y);
      if (dot(offset, travel) >= -grazing || onArc(arc, difference(along(from, travel, Math.max(0, root)), arc.centre))) continue;
      const norm = Math.hypot(offset.x, offset.y);
      consider({arc, time: Math.max(0, root), side: 1, radial: {x: offset.x / norm, y: offset.y / norm}, radius, tip});
    }
  }
  return best;
}

export type ArcMotionState = {support: Body} | {flight: true};

/** The backing ends where the analytic face begins. Its endpoint must not
 * apply a second contact to a supported ball or a grazing departure/return. */
export function isDuplicateArcEndpoint(contact: Contact, arc: Arc, previous: ArcMotionState | undefined, continuous?: readonly Arc[]) {
  const manifold = contact.getManifold();
  if (manifold.type !== ManifoldType.e_circles) return false;
  const fixture = contact.getFixtureB();
  if (fixture.getType() !== 'circle') return false;
  const endpoint = arc.body.getWorldPoint(manifold.localPoint);
  const ball = fixture.getBody();
  const offset = difference(ball.getWorldCenter(), endpoint);
  const tolerance = 32 * Number.EPSILON * Math.max(1, Math.abs(endpoint.x), Math.abs(endpoint.y), arc.definition.radius);
  for (const angle of [arc.start, arc.start + arc.sweep]) {
    const radial = radialAt(angle);
    const tip = along(arc.centre, radial, arc.definition.radius);
    if (Math.hypot(endpoint.x - tip.x, endpoint.y - tip.y) > tolerance) continue;
    const distance = dot(offset, radial);
    if (distance >= 0) continue;
    if (continuous?.some(surface => includesBody(surface, arc.body) && surface.spans
      && arcOffset(surface.start, radial) > angleTolerance
      && arcOffset(surface.start, radial) < surface.sweep - angleTolerance)) return true;
    if (previous && 'support' in previous && previous.support === arc.body) return true;
    if (Math.abs(distance + fixture.getShape().getRadius()) <= tolerance
      && Math.abs(dot(ball.getLinearVelocity(), radial)) <= 1e-9) return true;
  }
  return false;
}

type Recorder = ReturnType<typeof createForceRecorder>;

export type CircularTransitionOptions = {
  appliedAcceleration: Vector;
  lines: readonly BoundaryLine[];
  bodies: ReadonlyMap<string, Body>;
  onTakeoverContacts?: (contacts: readonly Contact[]) => void;
  onLineInterval?: (line: BoundaryLine, start: number, duration: number) => void;
  blockedByCollision?: boolean;
  certifiedBodies?: ReadonlySet<Body>;
};

function recordImpulse(recorder: Recorder, ball: Body, definition: ExperimentObject, arc: Arc, point: Vector,
  kind: ForceKind, axis: Vector, amount: number, impact: boolean) {
  arc = surfaceOwner(arc, Math.atan2(point.y - arc.centre.y, point.x - arc.centre.x));
  const j = along({x: 0, y: 0}, axis, amount);
  recorder.record(ball, kind, `circular-surface:${arc.definition.id}`, point, j, impact);
  recorder.record(arc.body, kind, `circular-surface:${definition.id}`, point, {x: -j.x, y: -j.y}, impact);
}

function freePosition(from: Vector, velocity: Vector, acceleration: Vector, dt: number) {
  return along(along(from, velocity, dt), acceleration, dt * dt / 2);
}

/** Resolve supported motion in angular coordinates and use swept intersections
 * for airborne arrivals. Planck supplies velocity changes from other forces
 * and collisions during its part of each substep. */
export function resolveCircularSurfaces(ball: Body, definition: ExperimentObject, from: Vector, initialVelocity: Vector, arcs: readonly Arc[],
  previous: ArcMotionState | undefined, dt: number, recorder: Recorder, options?: CircularTransitionOptions): ArcMotionState | undefined {
  const worldVelocity = ball.getLinearVelocity();
  const observedAcceleration = along({x: 0, y: 0}, difference(worldVelocity, initialVelocity), 1 / dt);
  let acceleration = observedAcceleration;
  const inertia = ball.getInertia();
  const inverseInertia = !ball.isFixedRotation() && inertia > 0 ? 1 / inertia : 0;
  const mass = ball.getMass();
  const spin = ball.getAngularVelocity();

  const linePrecision = (line: BoundaryLine) => 128 * Number.EPSILON * Math.max(1, definition.radius, line.length,
    Math.abs(line.a.x), Math.abs(line.a.y), Math.abs(line.b.x), Math.abs(line.b.y));
  const coordinate = (line: BoundaryLine, position: Vector) => dot(difference(position, line.a), line.tangent);
  function lineContacts(line: BoundaryLine) {
    const owners = new Set(line.spans.map(span => options?.bodies.get(span.owner.id)).filter((body): body is Body => !!body));
    const contacts: Contact[] = [];
    for (let edge = ball.getContactList(); edge; edge = edge.next) {
      if (!edge.contact.isEnabled() || !edge.contact.isTouching()) continue;
      if (owners.has(edge.other!)) contacts.push(edge.contact);
      else if (!arcs.some(arc => edge.other && includesBody(arc, edge.other))) return null;
    }
    return contacts;
  }
  function usableLine(line: BoundaryLine) {
    return options && !options.blockedByCollision && line.spans.every(span =>
      Math.sqrt(span.owner.friction * definition.friction) === 0 && (options.bodies.get(span.owner.id)?.isStatic()
        || options.certifiedBodies?.has(options.bodies.get(span.owner.id)!)))
      && dot(options.appliedAcceleration, line.normal) <= 0 && lineContacts(line) !== null;
  }
  function arcAt(point: Vector, normal: Vector, velocity: Vector) {
    for (const arc of arcs) for (const entry of [0, arc.sweep]) {
      const radial = radialAt(arc.start + entry), tangent = perpendicular(radial);
      const tip = along(arc.centre, radial, arc.definition.radius);
      const precision = 128 * Number.EPSILON * Math.max(1, arc.definition.radius, Math.abs(point.x), Math.abs(point.y));
      if (Math.hypot(point.x - tip.x, point.y - tip.y) > precision) continue;
      const speed = dot(velocity, tangent), direction = speed || dot(options?.appliedAcceleration ?? acceleration, tangent);
      if (entry === 0 ? direction <= 0 : direction >= 0) continue;
      for (const side of [-1, 1]) if (Math.hypot(normal.x - side * radial.x, normal.y - side * radial.y) <= angleTolerance) {
        const radius = arc.definition.radius + side * definition.radius;
        if (radius > 0) return {arc, entry, radial, side, radius, time: 0};
      }
    }
    return undefined;
  }
  function lineExit(line: BoundaryLine, position: Vector, velocity: Vector, duration: number) {
    const begin = coordinate(line, position), speed = dot(velocity, line.tangent);
    const change = dot(options!.appliedAcceleration, line.tangent);
    let exit: {time: number; coordinate: number} | undefined;
    for (const end of [0, line.length]) {
      const delta = end - begin;
      const discriminant = speed * speed + 2 * change * delta;
      const q = -speed - (speed < 0 ? -1 : 1) * Math.sqrt(Math.max(0, discriminant));
      const roots = change === 0 ? speed ? [delta / speed] : []
        : q ? [q / change, -2 * delta / q] : [0];
      for (const rawTime of roots) {
        if (speed * speed + 2 * change * delta < 0 || rawTime < -1e-12 || rawTime > duration) continue;
        const time = Math.max(0, rawTime), rate = speed + change * time;
        if (end === 0 ? (rate || change) >= 0 : (rate || change) <= 0) continue;
        if (!exit || time < exit.time) exit = {time, coordinate: end};
      }
    }
    return exit;
  }
  function recordLine(line: BoundaryLine, position: Vector, velocity: Vector, duration: number, start: number) {
    if (!(duration > 0)) return;
    options!.onTakeoverContacts?.(lineContacts(line) ?? []);
    options!.onLineInterval?.(line, start, duration);
    const speed = dot(velocity, line.tangent), change = dot(options!.appliedAcceleration, line.tangent), begin = coordinate(line, position);
    const finish = begin + speed * duration + change * duration * duration / 2;
    const normal = -mass * dot(options!.appliedAcceleration, line.normal);
    const timeAt = (value: number) => {
      const delta = value - begin;
      if (!delta) return 0;
      return change === 0 ? delta / speed : 2 * delta / (speed + Math.sign(speed || change || delta) * Math.sqrt(Math.max(0, speed * speed + 2 * change * delta)));
    };
    for (const span of line.spans) {
      const lo = Math.max(Math.min(begin, finish), span.from * line.length), hi = Math.min(Math.max(begin, finish), span.to * line.length);
      if (hi < lo || hi === lo && begin !== finish) continue;
      const times = begin === finish ? [0, duration] : [timeAt(lo), timeAt(hi)].sort((a, b) => a - b);
      const occupied = Math.max(0, Math.min(duration, times[1]) - Math.max(0, times[0]));
      if (!occupied) continue;
      const mean = begin + speed * (times[0] + times[1]) / 2
        + change * (times[0] ** 2 + times[0] * times[1] + times[1] ** 2) / 6;
      const point = along(line.a, line.tangent, mean), impulse = along({x: 0, y: 0}, line.normal, normal * occupied);
      const owner = options!.bodies.get(span.owner.id)!;
      recorder.record(ball, 'normal', `linear-surface:${line.id}`, point, impulse);
      recorder.recordWorld(owner, 'normal', `linear-surface:${definition.id}`, point, {x: -impulse.x, y: -impulse.y});
      if (begin === finish) break;
    }
  }
  function advanceLine(line: BoundaryLine, position: Vector, velocity: Vector, angularVelocity: number, duration: number): ArcMotionState {
    const change = dot(options!.appliedAcceleration, line.tangent), speed = dot(velocity, line.tangent);
    const exit = lineExit(line, position, velocity, duration), consumed = exit?.time ?? duration;
    const stop = change ? -speed / change : -1;
    if (stop > 0 && stop < consumed) {
      const start = dt - duration;
      recordLine(line, position, velocity, stop, start);
      const distance = coordinate(line, position) + speed * stop + change * stop * stop / 2;
      const stopped = along(along(line.a, line.normal, definition.radius), line.tangent, distance);
      return advanceLine(line, stopped, {x: 0, y: 0}, angularVelocity, duration - stop);
    }
    recordLine(line, position, velocity, consumed, dt - duration);
    const distance = exit?.coordinate ?? coordinate(line, position) + speed * consumed + change * consumed * consumed / 2;
    const nextPosition = along(along(line.a, line.normal, definition.radius), line.tangent, distance);
    const nextVelocity = along({x: 0, y: 0}, line.tangent, speed + change * consumed);
    ball.setTransform(nextPosition, ball.getAngle()); ball.setLinearVelocity(nextVelocity);
    const remaining = duration - consumed;
    if (remaining > 0) {
      const point = distance === 0 ? line.a : line.b, hit = arcAt(point, line.normal, nextVelocity);
      return hit ? track(hit, nextVelocity, angularVelocity, remaining, angularVelocity) : fly(nextPosition, nextVelocity, remaining);
    }
    const at = Math.max(0, Math.min(1, distance / line.length));
    const owner = line.spans.find(span => at >= span.from && at <= span.to);
    return owner ? {support: options!.bodies.get(owner.owner.id)!} : {flight: true};
  }

  function fly(position: Vector, velocity: Vector, duration: number): ArcMotionState {
    ball.setTransform(freePosition(position, velocity, acceleration, duration), ball.getAngle());
    ball.setLinearVelocity(along(velocity, acceleration, duration));
    return {flight: true};
  }

  function track(hit: Hit, velocity: Vector, angularVelocity: number, duration: number, projectedSpin = spin,
    zeroTimeTransitions = new Set<Arc>()): ArcMotionState {
    const {arc, side, radius} = hit;
    const offset = hit.entry ?? Math.min(arc.sweep, arcOffset(arc.start, hit.radial));
    const initialSpeed = dot(velocity, perpendicular(hit.radial));
    const next = followArc({start: arc.start, sweep: arc.sweep, radius, side, acceleration, mass, inverseInertia,
      friction: Math.sqrt(definition.friction * arc.definition.friction), lever: -side * definition.radius},
    {offset, speed: initialSpeed, spin: angularVelocity}, duration);
    const radial = radialAt(arc.start + next.offset), tangent = perpendicular(radial);
    const position = along(arc.centre, radial, radius);
    const endVelocity = along({x: 0, y: 0}, tangent, next.speed);
    const angle = ball.getAngle() + next.rotation + next.spin * next.remaining - projectedSpin * duration;
    ball.setTransform(position, angle);
    ball.setLinearVelocity(endVelocity);
    ball.setAngularVelocity(next.spin);
    const point = along(arc.centre, radial, arc.definition.radius);
    if (next.normalImpulse) recordImpulse(recorder, ball, definition, arc, point, 'normal', along({x: 0, y: 0}, radial, side), next.normalImpulse, false);
    if (next.tangentImpulse) recordImpulse(recorder, ball, definition, arc, point,
      next.slipping ? 'kineticFriction' : 'staticFriction', tangent, next.tangentImpulse, false);
    if (next.remaining > 0) {
      // A tangent-continuous seam changes the active surface, not the elapsed
      // time or the velocity. Consume the remaining interval on its neighbour.
      if (next.offset <= angleTolerance || Math.abs(next.offset - arc.sweep) <= angleTolerance) {
        if (next.remaining < duration) zeroTimeTransitions = new Set<Arc>();
        zeroTimeTransitions.add(arc);
        const precision = 64 * Number.EPSILON * Math.max(1, definition.radius, arc.definition.radius, Math.abs(point.x), Math.abs(point.y));
        const normal = along({x: 0, y: 0}, radial, side);
        for (const line of options?.lines ?? []) if (usableLine(line)
          && Math.hypot(normal.x - line.normal.x, normal.y - line.normal.y) <= angleTolerance) {
          const speed = dot(endVelocity, line.tangent), precision = linePrecision(line);
          const atStart = Math.hypot(point.x - line.a.x, point.y - line.a.y) <= precision;
          const atEnd = Math.hypot(point.x - line.b.x, point.y - line.b.y) <= precision;
          if (atStart && speed > 0 || atEnd && speed < 0) {
            acceleration = options!.appliedAcceleration;
            return advanceLine(line, position, endVelocity, next.spin, next.remaining);
          }
        }
        for (const neighbour of arcs) {
          if (zeroTimeTransitions.has(neighbour)) continue;
          for (const entry of [0, neighbour.sweep]) {
            const candidateRadial = radialAt(neighbour.start + entry), candidateTangent = perpendicular(candidateRadial);
            const candidatePoint = along(neighbour.centre, candidateRadial, neighbour.definition.radius);
            if (Math.hypot(point.x - candidatePoint.x, point.y - candidatePoint.y) > precision) continue;
            const speed = dot(endVelocity, candidateTangent);
            if (entry === 0 ? speed <= 0 : speed >= 0) continue;
            for (const candidateSide of [-1, 1]) {
              const candidateNormal = along({x: 0, y: 0}, candidateRadial, candidateSide);
              if (Math.hypot(normal.x - candidateNormal.x, normal.y - candidateNormal.y) > angleTolerance) continue;
              const candidateRadius = neighbour.definition.radius + candidateSide * definition.radius;
              if (candidateRadius <= 0) continue;
              return track({arc: neighbour, side: candidateSide, radius: candidateRadius, radial: candidateRadial, entry, time: 0},
                endVelocity, next.spin, next.remaining, next.spin, zeroTimeTransitions);
            }
          }
        }
      }
      return fly(position, endVelocity, next.remaining);
    }
    return {support: surfaceOwner(arc, arc.start + next.offset, next.speed).body};
  }

  // The incoming part is still constrained by its plane. Gravity's normal
  // component cannot be integrated as free fall before the actual seam time.
  for (const line of options?.lines ?? []) if (usableLine(line)) {
    const precision = linePrecision(line), begin = coordinate(line, from);
    if (Math.abs(dot(from, line.normal) - line.level - definition.radius) > precision || begin < -precision || begin > line.length + precision
      || Math.abs(dot(initialVelocity, line.normal)) > 16 * Number.EPSILON * Math.hypot(initialVelocity.x, initialVelocity.y)) continue;
    const exit = lineExit(line, from, initialVelocity, dt);
    if (!exit) continue;
    const point = exit.coordinate === 0 ? line.a : line.b;
    const speed = dot(initialVelocity, line.tangent) + dot(options!.appliedAcceleration, line.tangent) * exit.time;
    const velocity = along({x: 0, y: 0}, line.tangent, speed);
    if (!arcAt(point, line.normal, velocity)) continue;
    acceleration = options!.appliedAcceleration;
    options!.onTakeoverContacts?.(lineContacts(line) ?? []);
    return advanceLine(line, from, initialVelocity, spin, dt);
  }

  let resting: Hit | undefined;
  for (const arc of arcs) {
    const offset = difference(from, arc.centre), distance = Math.hypot(offset.x, offset.y);
    if (!distance || !onArc(arc, offset)) continue;
    const side = distance < arc.definition.radius ? -1 : 1;
    const radius = arc.definition.radius + side * definition.radius;
    const radial = along({x: 0, y: 0}, offset, 1 / distance);
    const normalSpeed = side * dot(initialVelocity, radial);
    const wasSupported = previous && 'support' in previous && includesBody(arc, previous.support);
    if (radius > 0 && Math.abs(distance - radius) <= 1e-11 * Math.max(arc.definition.radius, definition.radius)
      && Math.abs(normalSpeed) <= (wasSupported ? 1e-7 : 1e-9)) {
      resting = {arc, side, radius, radial, time: 0};
      break;
    }
  }
  if (resting) {
    if (options && !options.blockedByCollision) acceleration = options.appliedAcceleration;
    return track(resting, initialVelocity, spin, dt);
  }

  // When following an arc-launched projectile, integrate the free part with
  // constant acceleration. Leave Planck's positional collision corrections in
  // place when the ball also touches another fixture.
  const worldEnd = ball.getWorldCenter();
  const worldDrift = along(from, worldVelocity, dt);
  const correction = Math.hypot(worldEnd.x - worldDrift.x, worldEnd.y - worldDrift.y);
  const ballistic = previous && 'flight' in previous && correction <= 1e-11;
  const end = ballistic ? freePosition(from, initialVelocity, acceleration, dt) : worldEnd;
  const travel = difference(end, from);
  let hit: Hit | undefined;
  for (const arc of arcs) {
    const candidate = sweepArc(arc, definition.radius, from, travel);
    if (candidate && (!hit || candidate.time < hit.time)) hit = candidate;
  }
  if (!hit) return ballistic ? fly(from, initialVelocity, dt) : undefined;

  const {arc, side, radial, radius, tip, entry} = hit;
  let elapsed = hit.time * dt;
  if (ballistic && entry !== undefined) {
    // Refine the ray-crossing time on the parabola. The chord gives a good
    // starting estimate even when the flight is oblique.
    const direction = perpendicular(radial);
    for (let i = 0; i < 6; i++) {
      const rate = dot(along(initialVelocity, acceleration, elapsed), direction);
      if (!rate) break;
      const error = dot(difference(freePosition(from, initialVelocity, acceleration, elapsed), arc.centre), direction);
      elapsed = Math.max(0, Math.min(dt, elapsed - error / rate));
    }
  }
  const remaining = dt - elapsed;
  const velocity = ballistic || correction <= 1e-11 ? along(initialVelocity, acceleration, elapsed) : worldVelocity;
  const normal = along({x: 0, y: 0}, radial, side), tangent = perpendicular(radial);
  const approach = -dot(velocity, normal);
  const rebound = approach > Settings.velocityThreshold ? Math.sqrt(definition.restitution * arc.definition.restitution) : 0;
  const impact = approach > .02;
  const position = along(tip ?? arc.centre, radial, radius);
  const point = tip ?? along(arc.centre, radial, arc.definition.radius);
  const normalImpulse = Math.max(0, approach) * (1 + rebound) * mass;
  const lever = -side * definition.radius;
  const required = -(dot(velocity, tangent) + lever * spin) / (1 / mass + lever ** 2 * inverseInertia);
  const limit = Math.sqrt(definition.friction * arc.definition.friction) * normalImpulse;
  const friction = Math.max(-limit, Math.min(limit, required));
  ball.setTransform(position, ball.getAngle());
  if (normalImpulse) recordImpulse(recorder, ball, definition, arc, point, 'normal', normal, normalImpulse, impact);
  if (friction) recordImpulse(recorder, ball, definition, arc, point,
    Math.abs(required) <= limit ? 'staticFriction' : 'kineticFriction', tangent, friction, impact);
  const angularVelocity = spin + lever * friction * inverseInertia;
  ball.setAngularVelocity(angularVelocity);
  const postHit = along(along(velocity, normal, normalImpulse / mass), tangent, friction / mass);
  if (rebound || tip) {
    ball.setTransform(position, ball.getAngle() + (angularVelocity - spin) * remaining);
    return fly(position, postHit, remaining);
  }
  return track(hit, postHit, angularVelocity, remaining);
}
