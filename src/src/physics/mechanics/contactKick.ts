import type {Body, Contact} from 'planck';
import type {Vector} from './scene';

export type KickReaction = {body: Body; contact: Contact; point: Vector; vector: Vector; kind: 'normal' | 'friction'; pointIndex: number};
type InverseMass = {linear: number; angular: number};
type Row = {contact: Contact; pointIndex: number; a: Body; b: Body; point: Vector; normal: Vector; tangent: Vector;
  normalMass: number; tangentMass: number; normalImpulse: number; tangentImpulse: number; friction: number; tangentSpeed: number};
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const cross = (a: Vector, b: Vector) => a.x * b.y - a.y * b.x;
const sub = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});
const scale = (v: Vector, n: number) => ({x: v.x * n, y: v.y * n});
function inverseMass(body: Body): InverseMass {
  if (!body.isDynamic()) return {linear: 0, angular: 0};
  const mass = body.getMass(), centre = body.getLocalCenter();
  // The public inertia is about the local origin; contact impulses rotate
  // about the centre of mass. Account for fixtures with an offset centroid.
  const inertia = body.getInertia() - mass * dot(centre, centre);
  return {linear: mass > 0 ? 1 / mass : 0, angular: !body.isFixedRotation() && inertia > 0 ? 1 / inertia : 0};
}
function relativeVelocity(row: Row) {
  return sub(row.b.getLinearVelocityFromWorldPoint(row.point), row.a.getLinearVelocityFromWorldPoint(row.point));
}
function apply(row: Row, impulseOnB: Vector) {
  if (row.a.isDynamic()) row.a.applyLinearImpulse(scale(impulseOnB, -1), row.point, true);
  if (row.b.isDynamic()) row.b.applyLinearImpulse(impulseOnB, row.point, true);
}

/** Project only newly restored force kicks through actual contact impulses.
 * Positions, geometry, restitution and the engine's existing contact impulses
 * are unchanged. The extra Coulomb budget is limited to the extra normal load.
 * Callbacks report final accumulated impulses, including equal/opposite loads
 * on immobile supports, rather than exposing PGS iteration corrections. */
export function projectContactKick(seeds: Iterable<Body>, options: {
  iterations?: number;
  onImpulse?: (reaction: KickReaction) => void;
} = {}) {
  const contacts = new Set<Contact>(), visited = new Set<Body>(), queue = [...seeds];
  while (queue.length) {
    const body = queue.pop()!;
    if (visited.has(body) || !body.isDynamic()) continue;
    visited.add(body);
    for (let edge = body.getContactList(); edge; edge = edge.next) {
      const contact = edge.contact;
      if (contacts.has(contact) || !contact.isEnabled() || !contact.isTouching()
        || contact.getFixtureA().isSensor() || contact.getFixtureB().isSensor()) continue;
      contacts.add(contact);
      const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
      if (a.isDynamic() && !visited.has(a)) queue.push(a);
      if (b.isDynamic() && !visited.has(b)) queue.push(b);
    }
  }
  const rows: Row[] = [];
  for (const contact of contacts) {
    const manifold = contact.getWorldManifold(null);
    if (!manifold) continue;
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    const massA = inverseMass(a), massB = inverseMass(b);
    const normal = {...manifold.normal}, tangent = {x: normal.y, y: -normal.x};
    for (let pointIndex = 0; pointIndex < manifold.pointCount; pointIndex++) {
      const point = {...manifold.points[pointIndex]}, ra = sub(point, a.getWorldCenter()), rb = sub(point, b.getWorldCenter());
      const inverse = (axis: Vector) => massA.linear + massB.linear + massA.angular * cross(ra, axis) ** 2 + massB.angular * cross(rb, axis) ** 2;
      const normalInverse = inverse(normal), tangentInverse = inverse(tangent);
      if (!(normalInverse > 0)) continue;
      rows.push({contact, pointIndex, a, b, point, normal, tangent, normalMass: 1 / normalInverse,
        tangentMass: tangentInverse > 0 ? 1 / tangentInverse : 0, normalImpulse: 0, tangentImpulse: 0,
        friction: contact.getFriction(), tangentSpeed: contact.getTangentSpeed()});
    }
  }
  const iterations = Number.isFinite(options.iterations) ? Math.max(1, Math.min(64, Math.trunc(options.iterations!))) : 24;
  for (let iteration = 0; iteration < iterations; iteration++) {
    let changed = false;
    for (const row of rows) {
      const normal = Math.max(0, row.normalImpulse - dot(relativeVelocity(row), row.normal) * row.normalMass);
      const normalChange = normal - row.normalImpulse;
      row.normalImpulse = normal;
      if (normalChange !== 0) {apply(row, scale(row.normal, normalChange)); changed = true;}
      const limit = row.friction * row.normalImpulse;
      const tangent = Math.max(-limit, Math.min(limit,
        row.tangentImpulse - (dot(relativeVelocity(row), row.tangent) - row.tangentSpeed) * row.tangentMass));
      const tangentChange = tangent - row.tangentImpulse;
      row.tangentImpulse = tangent;
      if (tangentChange !== 0) {apply(row, scale(row.tangent, tangentChange)); changed = true;}
    }
    if (!changed) break;
  }
  for (const row of rows) for (const [kind, axis, amount] of [
    ['normal', row.normal, row.normalImpulse], ['friction', row.tangent, row.tangentImpulse],
  ] as const) {
    if (amount === 0) continue;
    for (const [body, sign] of [[row.a, -1], [row.b, 1]] as const) options.onImpulse?.({
      body, contact: row.contact, pointIndex: row.pointIndex, point: {...row.point}, vector: scale(axis, amount * sign), kind,
    });
  }
  return {contacts, maxClosingSpeed: Math.max(0, ...rows.map(row => -dot(relativeVelocity(row), row.normal)))};
}
