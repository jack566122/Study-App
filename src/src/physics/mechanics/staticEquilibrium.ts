import type {Body, CircleShape, Contact, EdgeShape, Fixture, PolygonShape, World} from 'planck';
import type {ExperimentObject, Vector} from './scene';
import {rotateRadians} from './shapeGeometry';

export type EquilibriumBody = {body: Body; definition: ExperimentObject};
export type Wrench = {force: Vector; torque: number};
export type EquilibriumReaction = {body: Body; kind: 'normal' | 'staticFriction'; point: Vector; vector: Vector; source: string};
export type EquilibriumResult = {locked: Set<Body>; contacts: Set<Contact>; reactions: EquilibriumReaction[]; impulses: EquilibriumReaction[]};
type Pose = {position: Vector; angle: number; velocity: Vector; spin: number};
export type ContactPlane = {
  normal: Vector; level: number; lowerOffset: number; tangentMin: number; tangentMax: number;
  supportMin: number; supportMax: number;
  support: Body; friction: number; contact: Contact; alignedAngle?: number;
};

const zero = () => ({x: 0, y: 0});
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const cross = (a: Vector, b: Vector) => a.x * b.y - a.y * b.x;
const sub = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});
const scale = (v: Vector, n: number) => ({x: v.x * n, y: v.y * n});
const magnitude = (v: Vector) => Math.hypot(v.x, v.y);
const tangentOf = (n: Vector) => ({x: -n.y, y: n.x});
const currentPose = (body: Body): Pose => ({position: {...body.getPosition()}, angle: body.getAngle(), velocity: {...body.getLinearVelocity()}, spin: body.getAngularVelocity()});

function transform(body: Body, local: Vector, poses?: ReadonlyMap<Body, Pose>) {
  const pose = poses?.get(body);
  if (!pose) return body.getWorldPoint(local);
  const rotated = rotateRadians(local, pose.angle);
  return {x: pose.position.x + rotated.x, y: pose.position.y + rotated.y};
}

function vertices(fixture: Fixture, poses?: ReadonlyMap<Body, Pose>) {
  const shape = fixture.getShape(), body = fixture.getBody();
  if (shape.getType() === 'polygon') return (shape as PolygonShape).m_vertices.map(p => transform(body, p, poses));
  if (shape.getType() === 'edge') {
    const edge = shape as EdgeShape;
    return [transform(body, edge.m_vertex1, poses), transform(body, edge.m_vertex2, poses)];
  }
  return null;
}

/** A true flat support plane and the actual intersection of its face with the
 * supported face. Curved chains are deliberately left to the arc solver. */
export function contactPlane(body: Body, contact: Contact, poses?: ReadonlyMap<Body, Pose>): ContactPlane | null {
  if (!contact.isEnabled() || !contact.isTouching() || contact.getTangentSpeed() !== 0) return null;
  const a = contact.getFixtureA(), b = contact.getFixtureB();
  const onB = b.getBody() === body;
  if (!onB && a.getBody() !== body) return null;
  const own = onB ? b : a, supporting = onB ? a : b;
  const world = contact.getWorldManifold(null);
  if (!world || !world.pointCount) return null;
  const direction = scale(world.normal, onB ? 1 : -1);
  const position = poses?.get(body)?.position ?? body.getPosition();
  const faceVertices = vertices(supporting, poses);
  let normal: Vector | undefined, level = 0, face: Vector[] = [];
  if (supporting.getType() === 'circle') {
    const shape = supporting.getShape() as CircleShape;
    const centre = transform(supporting.getBody(), shape.m_p, poses);
    if (own.getType() === 'circle') {
      const delta = sub(transform(body, (own.getShape() as CircleShape).m_p, poses), centre);
      const distance = magnitude(delta);
      if (!distance) return null;
      normal = scale(delta, 1 / distance);
    } else {
      const points = vertices(own, poses);
      if (!points) return null;
      for (let i = 0; i < points.length; i++) {
        const edge = sub(points[(i + 1) % points.length], points[i]), length = magnitude(edge);
        const candidate = {x: -edge.y / length, y: edge.x / length};
        if (dot(candidate, direction) > 1 - 1e-9) {normal = candidate; break;}
      }
    }
    if (!normal || dot(normal, direction) < 1 - 1e-9) return null;
    const point = {x: centre.x + normal.x * shape.getRadius(), y: centre.y + normal.y * shape.getRadius()};
    face = [point]; level = dot(point, normal);
  } else if (!faceVertices) return null;
  for (let i = 0; faceVertices && i < faceVertices.length - (supporting.getType() === 'edge' ? 1 : 0); i++) {
    const p = faceVertices[i], q = faceVertices[(i + 1) % faceVertices.length];
    const edge = sub(q, p), length = magnitude(edge);
    if (!length) continue;
    let candidate = {x: edge.y / length, y: -edge.x / length};
    if (supporting.getType() === 'edge' && dot(candidate, direction) < 0) candidate = scale(candidate, -1);
    if (dot(candidate, direction) < 1 - 1e-9) continue;
    normal = candidate; level = dot(p, normal); face = [p, q]; break;
  }
  if (!normal) return null;
  const tangent = tangentOf(normal);
  let ownFace: Vector[], lowerOffset: number, alignedAngle: number | undefined;
  if (own.getType() === 'circle') {
    const shape = own.getShape() as CircleShape, centre = transform(body, shape.m_p, poses);
    lowerOffset = dot(sub(centre, position), normal) - shape.getRadius();
    ownFace = [centre];
  } else {
    const points = vertices(own, poses);
    if (!points) return null;
    lowerOffset = Math.min(...points.map(p => dot(sub(p, position), normal)));
    const precision = 256 * Number.EPSILON * Math.max(1, magnitude(position));
    ownFace = points.filter(p => Math.abs(dot(sub(p, position), normal) - lowerOffset) <= precision);
    if (own.getType() === 'polygon' && ownFace.length === 2) {
      const local = (own.getShape() as PolygonShape).m_vertices;
      const indices = ownFace.map(p => points.indexOf(p));
      const edge = sub(local[indices[1]], local[indices[0]]), worldEdge = sub(ownFace[1], ownFace[0]);
      const target = scale(tangent, dot(worldEdge, tangent) >= 0 ? 1 : -1);
      const before = poses?.get(body)?.angle ?? body.getAngle();
      const rawAngle = Math.atan2(target.y, target.x) - Math.atan2(edge.y, edge.x);
      // Pick the equivalent full-turn branch without sin(2π) roundoff.
      const turns = Math.round((before - rawAngle) / (2 * Math.PI));
      alignedAngle = rawAngle + turns * (2 * Math.PI);
    }
  }
  const supportMin = Math.min(...face.map(p => dot(p, tangent))), supportMax = Math.max(...face.map(p => dot(p, tangent)));
  const tangentMin = Math.max(supportMin, Math.min(...ownFace.map(p => dot(p, tangent))));
  const tangentMax = Math.min(supportMax, Math.max(...ownFace.map(p => dot(p, tangent))));
  if (tangentMin > tangentMax + 1e-12) return null;
  return {normal, level, lowerOffset, tangentMin, tangentMax, supportMin, supportMax,
    support: supporting.getBody(), friction: contact.getFriction(), contact, alignedAngle};
}

/** A conservative static solver for single-plane support forests. Every locked
 * body has force balance, torque balance and a feasible Coulomb reaction inside
 * its true support interval. Moving/contacting bodies invalidate the whole
 * touching island, rather than being snapped to zero by a speed threshold. */
export function createStaticEquilibrium(world: World, entries: () => Iterable<EquilibriumBody>, options: {
  load?: (body: Body) => Wrench;
  blocked?: (body: Body) => boolean;
  ignored?: (body: Body) => boolean;
  contactTolerance?: number;
} = {}) {
  let poses = new Map<Body, Pose>();
  let held = new Set<Body>();
  let impulses = new Map<Body, {normal: Vector; friction: Vector; torque: number}>();
  let stepDuration = 1 / 120;
  world.on('post-solve', (contact, solved) => {
    const wm = contact.getWorldManifold(null);
    if (!wm) return;
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    const tangent = {x: wm.normal.y, y: -wm.normal.x};
    for (const [body, sign] of [[a, -1], [b, 1]] as const) {
      if (!body.isDynamic()) continue;
      const total = impulses.get(body) ?? {normal: zero(), friction: zero(), torque: 0};
      for (let i = 0; i < Math.min(wm.pointCount, solved.normalImpulses.length); i++) {
        const normal = scale(wm.normal, sign * solved.normalImpulses[i]);
        const friction = scale(tangent, sign * (solved.tangentImpulses[i] ?? 0));
        total.normal.x += normal.x; total.normal.y += normal.y;
        total.friction.x += friction.x; total.friction.y += friction.y;
        total.torque += cross(sub(wm.points[i], body.getWorldCenter()), {x: normal.x + friction.x, y: normal.y + friction.y});
      }
      impulses.set(body, total);
    }
  });

  function genuinelyStopped(body: Body, pose: Pose, plane: ContactPlane) {
    if (pose.velocity.x === 0 && pose.velocity.y === 0 && pose.spin === 0) return true;
    if (held.has(body)) return !body.isAwake();
    const tangent = tangentOf(plane.normal), previousSlip = dot(pose.velocity, tangent);
    if (!body.isFixedRotation() && plane.tangentMin === plane.tangentMax) {
      const normalLever = plane.level - dot(pose.position, plane.normal);
      // A single point impulse cannot remove angular momentum about that
      // point. In particular, sliding spheres retain an undamped rolling
      // mode even when its velocity is below floating point residual scales.
      if (body.getInertia() * pose.spin - normalLever * body.getMass() * previousSlip !== 0) return false;
    }
    const observed = impulses.get(body);
    if (!observed) return false;
    const velocity = body.getLinearVelocity();
    const numeric = 128 * Number.EPSILON * Math.max(1, magnitude(pose.velocity), magnitude(observed.normal) / body.getMass(), magnitude(observed.friction) / body.getMass());
    if (magnitude(velocity) > numeric || Math.abs(body.getAngularVelocity()) > numeric) return false;
    // A freely sliding body, however slow, has no dissipative tangential
    // impulse and cannot become a static solution through this predicate.
    if (previousSlip !== 0 && dot(observed.friction, tangent) * previousSlip >= 0) return false;
    if (pose.spin !== 0 && observed.torque * pose.spin >= 0) return false;
    return true;
  }

  function normalLanding(body: Body, pose: Pose, plane: ContactPlane) {
    // This is a model qualification, not a speed threshold. Pure normal
    // inelastic incidence has no free tangential/rolling momentum to preserve.
    if (plane.contact.getRestitution() !== 0 || pose.spin !== 0
      || dot(pose.velocity, tangentOf(plane.normal)) !== 0 || dot(pose.velocity, plane.normal) >= 0) return false;
    const additional = options.load?.(body) ?? {force: zero(), torque: 0};
    const gravity = world.getGravity(), mass = body.getMass() * body.getGravityScale();
    const force = {x: additional.force.x + gravity.x * mass, y: additional.force.y + gravity.y * mass};
    if (additional.torque !== 0 || dot(force, tangentOf(plane.normal)) !== 0) return false;
    // Contact was detected during this step (including TOI). Do not require
    // the iterative position solve to have already achieved the exact plane:
    // that is the geometry solved by the equilibrium certificate below.
    const gap = dot(pose.position, plane.normal) + plane.lowerOffset - plane.level;
    return gap >= -(options.contactTolerance ?? 1e-7)
      - 256 * Number.EPSILON * Math.max(1, magnitude(pose.position));
  }

  function beginStep(dt = 1 / 120) {
    stepDuration = dt;
    poses = new Map([...entries()].map(({body}) => [body, currentPose(body)]));
    impulses = new Map();
  }

  function finishStep(apply = true): EquilibriumResult {
    const definitions = new Map([...entries()].filter(entry => !options.ignored?.(entry.body)).map(entry => [entry.body, entry.definition]));
    const dynamic = [...definitions.keys()].filter(body => body.isDynamic());
    const adjacency = new Map(dynamic.map(body => [body, new Set<Body>()]));
    const contacts = new Map(dynamic.map(body => [body, [] as Contact[]]));
    for (let contact = world.getContactList(); contact; contact = contact.getNext()) {
      if (!contact.isEnabled() || !contact.isTouching()) continue;
      const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
      if (options.ignored?.(a) || options.ignored?.(b)) continue;
      contacts.get(a)?.push(contact); contacts.get(b)?.push(contact);
      if (a.isDynamic() && b.isDynamic()) {adjacency.get(a)?.add(b); adjacency.get(b)?.add(a);}
    }
    const result: EquilibriumResult = {locked: new Set(), contacts: new Set(), reactions: [], impulses: []};
    const visited = new Set<Body>();
    for (const seed of dynamic) {
      if (visited.has(seed)) continue;
      const island: Body[] = [], queue = [seed];
      while (queue.length) {
        const body = queue.pop()!;
        if (visited.has(body)) continue;
        visited.add(body); island.push(body);
        queue.push(...adjacency.get(body) ?? []);
      }
      const planes = new Map<Body, ContactPlane>();
      let accepted = true;
      for (const body of island) {
        const pose = poses.get(body);
        if (!pose || options.blocked?.(body)) {accepted = false; break;}
        const gravity = world.getGravity(), mass = body.getMass() * body.getGravityScale();
        const additional = options.load?.(body)?.force ?? zero();
        const applied = {x: gravity.x * mass + additional.x, y: gravity.y * mass + additional.y};
        const candidates = contacts.get(body)!.map(contact => contactPlane(body, contact, poses)).filter((plane): plane is ContactPlane => !!plane
          && dot(plane.normal, applied) < 0
          && (!plane.support.isDynamic() || definitions.has(plane.support)));
        const plane = candidates.find(candidate => {
          const gap = dot(pose.position, candidate.normal) + candidate.lowerOffset - candidate.level;
          const precision = 256 * Number.EPSILON * Math.max(1, magnitude(pose.position));
          return Math.abs(gap) <= (options.contactTolerance ?? 1e-7) + precision && genuinelyStopped(body, pose, candidate)
            || normalLanding(body, pose, candidate);
        });
        if (!plane) {accepted = false; break;}
        planes.set(body, plane);
      }
      if (!accepted) continue;
      // Determine the geometric equilibrium before evaluating moment arms.
      // Recompute each upper support from the located parent, so a stack has
      // no accumulated collision-skin offsets in its reaction application points.
      const equilibriumPoses = new Map(poses);
      const located = new Set<Body>();
      while (located.size < island.length) {
        const body = island.find(candidate => !located.has(candidate)
          && (!planes.get(candidate)!.support.isDynamic() || located.has(planes.get(candidate)!.support)));
        if (!body) {accepted = false; break;}
        // Reusing a proved equilibrium is an exact constant solution. Repeated
        // projection through an irrational plane basis would introduce fresh
        // roundoff even though neither the load nor the geometry changed.
        if (held.has(body) && !body.isAwake()) {
          const plane = contactPlane(body, planes.get(body)!.contact, equilibriumPoses);
          if (!plane) {accepted = false; break;}
          planes.set(body, plane); located.add(body);
          continue;
        }
        const candidate = contactPlane(body, planes.get(body)!.contact, equilibriumPoses);
        if (candidate?.alignedAngle !== undefined) {
          equilibriumPoses.set(body, {...equilibriumPoses.get(body)!, angle: candidate.alignedAngle});
        }
        const plane = contactPlane(body, planes.get(body)!.contact, equilibriumPoses);
        if (!plane) {accepted = false; break;}
        const pose = equilibriumPoses.get(body)!, tangent = tangentOf(plane.normal);
        const normalPosition = plane.level - plane.lowerOffset, tangentPosition = dot(pose.position, tangent);
        const position = {x: plane.normal.x * normalPosition + tangent.x * tangentPosition,
          y: plane.normal.y * normalPosition + tangent.y * tangentPosition};
        equilibriumPoses.set(body, {...pose, position});
        planes.set(body, plane); located.add(body);
      }
      if (!accepted) continue;
      // Prove that the whole incoming island momentum can be removed by
      // unilateral inelastic impulses before accepting its static solution.
      // This prevents iterative landing noise becoming a permanent rolling mode.
      const momenta = new Map(island.map(body => {
        const pose = poses.get(body)!;
        return [body, {force: scale(pose.velocity, body.getMass()), torque: body.getInertia() * pose.spin}];
      }));
      const impulseSolved = new Set<Body>();
      const impactReactions: EquilibriumReaction[] = [];
      const landing = island.filter(body => normalLanding(body, poses.get(body)!, planes.get(body)!));
      const capture = landing.length > 0;
      let arrival: {body: Body; time: number; force: Vector} | undefined;
      if (landing.length === 1 && stepDuration > 0 && Number.isFinite(stepDuration)) {
        const body = landing[0], pose = poses.get(body)!, plane = planes.get(body)!;
        const additional = options.load?.(body) ?? {force: zero(), torque: 0};
        const gravity = world.getGravity(), mass = body.getMass();
        const force = {x: additional.force.x + gravity.x * mass * body.getGravityScale(), y: additional.force.y + gravity.y * mass * body.getGravityScale()};
        const acceleration = scale(force, 1 / mass), tangent = tangentOf(plane.normal);
        // Only one new leaf landing on a previously proved stationary tree.
        // Multiple incoming bodies, tangential acceleration and moments keep
        // an undivided window impulse instead of inventing a multi-body TOI.
        if (additional.torque === 0 && dot(acceleration, tangent) === 0
          && island.every(other => other === body || held.has(other) && poses.get(other)!.velocity.x === 0
            && poses.get(other)!.velocity.y === 0 && poses.get(other)!.spin === 0)
          && island.every(other => planes.get(other)!.support !== body)) {
          const gap = Math.max(0, dot(pose.position, plane.normal) + plane.lowerOffset - plane.level);
          const speed = dot(pose.velocity, plane.normal), change = dot(acceleration, plane.normal);
          const discriminant = speed * speed - 2 * change * gap;
          const time = gap === 0 ? 0 : change === 0 ? -gap / speed
            : discriminant >= 0 ? 2 * gap / (-speed + Math.sqrt(discriminant)) : Infinity;
          if (time >= 0 && time <= stepDuration) {
            arrival = {body, time, force};
            momenta.set(body, {force: scale({x: pose.velocity.x + acceleration.x * time, y: pose.velocity.y + acceleration.y * time}, mass), torque: 0});
          }
        }
      }
      while (capture && impulseSolved.size < island.length) {
        const body = island.find(candidate => !impulseSolved.has(candidate)
          && island.every(other => impulseSolved.has(other) || planes.get(other)!.support !== candidate));
        if (!body) {accepted = false; break;}
        const plane = planes.get(body)!, pose = equilibriumPoses.get(body)!, momentum = momenta.get(body)!;
        const reaction = scale(momentum.force, -1), normal = dot(reaction, plane.normal), tangent = tangentOf(plane.normal);
        const friction = dot(reaction, tangent);
        if (normal < 0 || Math.abs(friction) > plane.friction * normal) {accepted = false; break;}
        if (normal === 0) {
          if (momentum.torque !== 0) {accepted = false; break;}
          impulseSolved.add(body); continue;
        }
        if (plane.contact.getRestitution() !== 0) {accepted = false; break;}
        const centreTangent = dot(pose.position, tangent), normalLever = plane.level - dot(pose.position, plane.normal);
        const application = body.isFixedRotation() ? centreTangent : centreTangent + (momentum.torque + normalLever * friction) / normal;
        const precision = 256 * Number.EPSILON * Math.max(1, Math.abs(application), Math.abs(plane.level));
        if (plane.tangentMin === plane.tangentMax ? application !== plane.tangentMin
          : application < plane.tangentMin - precision || application > plane.tangentMax + precision) {accepted = false; break;}
        const point = {x: plane.normal.x * plane.level + tangent.x * application, y: plane.normal.y * plane.level + tangent.y * application};
        const source = `landing:${definitions.get(body)!.id}`;
        for (const [receiver, sign] of [[body, 1], [plane.support, -1]] as const) {
          impactReactions.push({body: receiver, kind: 'normal', point, vector: scale(plane.normal, normal * sign), source});
          if (friction) impactReactions.push({body: receiver, kind: 'staticFriction', point, vector: scale(tangent, friction * sign), source});
        }
        if (plane.support.isDynamic()) {
          const parent = momenta.get(plane.support)!;
          parent.force.x -= reaction.x; parent.force.y -= reaction.y;
          parent.torque += cross(sub(point, equilibriumPoses.get(plane.support)!.position), scale(reaction, -1));
        }
        impulseSolved.add(body);
      }
      if (!accepted) continue;
      const loads = new Map(island.map(body => {
        const additional = options.load?.(body) ?? {force: zero(), torque: 0};
        const g = world.getGravity(), mass = body.getMass() * body.getGravityScale();
        return [body, {force: {x: additional.force.x + g.x * mass, y: additional.force.y + g.y * mass}, torque: additional.torque}];
      }));
      const solved = new Set<Body>(), reactions: EquilibriumReaction[] = [];
      // Load travels from each child to its one supporting parent.
      while (solved.size < island.length) {
        const body = island.find(candidate => !solved.has(candidate)
          && island.every(other => solved.has(other) || planes.get(other)!.support !== candidate));
        if (!body) {accepted = false; break;}
        const plane = planes.get(body)!, pose = equilibriumPoses.get(body)!, load = loads.get(body)!;
        const reaction = scale(load.force, -1), normal = dot(reaction, plane.normal), tangent = tangentOf(plane.normal);
        const friction = dot(reaction, tangent);
        // A small unbalanced force is still a force. Do not enlarge the
        // friction cone by an absolute tolerance or zero-friction motion would
        // incorrectly freeze under a sufficiently small tangential load.
        if (normal <= 0 || Math.abs(friction) > plane.friction * normal) {accepted = false; break;}
        const centreTangent = dot(pose.position, tangent), normalLever = plane.level - dot(pose.position, plane.normal);
        const application = body.isFixedRotation() ? centreTangent : centreTangent + (load.torque + normalLever * friction) / normal;
        const geometricPrecision = 256 * Number.EPSILON * Math.max(1, Math.abs(application), Math.abs(plane.level));
        if (plane.tangentMin === plane.tangentMax ? application !== plane.tangentMin
          : application < plane.tangentMin - geometricPrecision || application > plane.tangentMax + geometricPrecision) {accepted = false; break;}
        const point = {x: plane.normal.x * plane.level + tangent.x * application, y: plane.normal.y * plane.level + tangent.y * application};
        const source = `equilibrium:${definitions.get(body)!.id}`;
        for (const [receiver, sign] of [[body, 1], [plane.support, -1]] as const) {
          reactions.push({body: receiver, kind: 'normal', point, vector: scale(plane.normal, normal * sign), source});
          if (friction) reactions.push({body: receiver, kind: 'staticFriction', point, vector: scale(tangent, friction * sign), source});
        }
        if (plane.support.isDynamic()) {
          const parentLoad = loads.get(plane.support);
          if (!parentLoad) {accepted = false; break;}
          parentLoad.force.x -= reaction.x; parentLoad.force.y -= reaction.y;
          parentLoad.torque += cross(sub(point, equilibriumPoses.get(plane.support)!.position), scale(reaction, -1));
        }
        solved.add(body);
      }
      if (!accepted) continue;
      let windowReactions = reactions;
      if (arrival) {
        windowReactions = [...reactions];
        const fraction = arrival.time / stepDuration, appliedAt = equilibriumPoses.get(arrival.body)!.position;
        let body = arrival.body;
        while (body.isDynamic()) {
          const plane = planes.get(body)!, pose = equilibriumPoses.get(body)!;
          const source = `equilibrium:${definitions.get(body)!.id}`;
          const own = reactions.filter(reaction => reaction.source === source && reaction.body === body);
          const oldForce = own.reduce((total, reaction) => ({x: total.x + reaction.vector.x, y: total.y + reaction.vector.y}), zero());
          const oldMoment = own.reduce((total, reaction) => total + cross(sub(reaction.point, pose.position), reaction.vector), 0);
          const force = body === arrival.body ? scale(oldForce, 1 - fraction)
            : {x: oldForce.x + arrival.force.x * fraction, y: oldForce.y + arrival.force.y * fraction};
          const moment = body === arrival.body ? oldMoment * (1 - fraction)
            : oldMoment + cross(sub(appliedAt, pose.position), arrival.force) * fraction;
          const tangent = tangentOf(plane.normal), normal = dot(force, plane.normal), friction = dot(force, tangent);
          windowReactions = windowReactions.filter(reaction => reaction.source !== source);
          if (normal > 0) {
            const application = dot(pose.position, tangent) + ((plane.level - dot(pose.position, plane.normal)) * friction - moment) / normal;
            const point = {x: plane.normal.x * plane.level + tangent.x * application, y: plane.normal.y * plane.level + tangent.y * application};
            for (const [receiver, sign] of [[body, 1], [plane.support, -1]] as const) {
              windowReactions.push({body: receiver, kind: 'normal', point, vector: scale(plane.normal, normal * sign), source});
              if (friction) windowReactions.push({body: receiver, kind: 'staticFriction', point, vector: scale(tangent, friction * sign), source});
            }
          }
          body = plane.support;
        }
      } else if (capture) {
        // The total window momentum is certified, but its collision/support
        // split is unknown. Preserve it as a combined contact impulse.
        for (const reaction of reactions) impactReactions.push({...reaction, vector: scale(reaction.vector, stepDuration)});
        for (const reaction of impactReactions) reaction.source = `combined-contact:${reaction.source}`;
        windowReactions = [];
      }
      for (const body of island) {
        if (apply && (!held.has(body) || body.isAwake())) {
          body.setTransform(equilibriumPoses.get(body)!.position, equilibriumPoses.get(body)!.angle);
          body.setLinearVelocity(zero()); body.setAngularVelocity(0); body.setAwake(false);
        }
        result.locked.add(body);
        for (const contact of contacts.get(body)!) result.contacts.add(contact);
      }
      result.reactions.push(...windowReactions);
      result.impulses.push(...impactReactions);
    }
    if (apply) held = result.locked;
    return result;
  }

  return {beginStep, finishStep, isHeld: (body: Body) => held.has(body), invalidate() {
    for (const body of held) body.setAwake(true);
    held.clear(); poses.clear();
  }};
}
