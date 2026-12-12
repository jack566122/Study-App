import {ManifoldType, type Body, type Contact} from 'planck';
import {geometryFeatures} from './geometrySnap';
import type {ExperimentObject, Vector} from './scene';

type Segment = {a: Vector; b: Vector; normal: Vector};
const sub = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const at = (a: Vector, t: Vector, d: number) => ({x: a.x + t.x * d, y: a.y + t.y * d});

/** Adjacency of the authored static solid, independent of material and body
 * identity. Only coincident opposite faces are internal; a small actual gap is
 * still a gap. Contact tolerances never decide the authored topology. */
export function createStaticTopology(entries: Iterable<{body: Body; definition: ExperimentObject}>) {
  const surfaces = [...entries].filter(entry => entry.body.isStatic()).map(entry => ({...entry, features: geometryFeatures(entry.definition)}));
  const segments = new Map<Body, Segment[]>();
  for (let i = 0; i < surfaces.length; i++) for (let j = i + 1; j < surfaces.length; j++) {
    const first = surfaces[i], second = surfaces[j];
    for (const a of first.features.planes) for (const b of second.features.planes) {
      if (dot(a.normal, b.normal) > -1 + 32 * Number.EPSILON) continue;
      const precision = 128 * Number.EPSILON * Math.max(1, Math.abs(a.a.x), Math.abs(a.a.y), Math.abs(b.a.x), Math.abs(b.a.y));
      if (Math.abs(dot(sub(b.a, a.a), a.normal)) > precision || Math.abs(dot(sub(b.b, a.a), a.normal)) > precision) continue;
      const length = Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y);
      const tangent = {x: (a.b.x - a.a.x) / length, y: (a.b.y - a.a.y) / length};
      const offsets = [dot(sub(b.a, a.a), tangent), dot(sub(b.b, a.a), tangent)];
      const low = Math.max(0, Math.min(...offsets)), high = Math.min(length, Math.max(...offsets));
      if (high - low <= precision) continue;
      for (const [entry, normal] of [[first, a.normal], [second, b.normal]] as const) {
        const list = segments.get(entry.body) ?? [];
        list.push({a: at(a.a, tangent, low), b: at(a.a, tangent, high), normal});
        segments.set(entry.body, list);
      }
    }
  }
  return {segments, hiddenContact(contact: Contact) {
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    const manifold = contact.getWorldManifold(null);
    if (!manifold?.pointCount) return false;
    const local = contact.getManifold();
    const reference = local.type === ManifoldType.e_faceA ? a : local.type === ManifoldType.e_faceB ? b : null;
    for (const [body, sign] of [[a, 1], [b, -1]] as const) {
      const normal = {x: manifold.normal.x * sign, y: manifold.normal.y * sign};
      for (const segment of segments.get(body) ?? []) {
        if (dot(normal, segment.normal) < 1 - 1e-8) continue;
        if (reference !== body) continue;
        const length = Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y);
        const tangent = {x: (segment.b.x - segment.a.x) / length, y: (segment.b.y - segment.a.y) / length};
        // This tolerance locates solver-generated manifold points on a known
        // internal face. It cannot weld separate authored surfaces together.
        const tolerance = 1e-7 + 128 * Number.EPSILON * Math.max(1, Math.abs(segment.a.x), Math.abs(segment.a.y));
        if (Math.abs(dot(sub(body.getWorldPoint(local.localPoint), segment.a), segment.normal)) > tolerance) continue;
        const points = manifold.points.slice(0, manifold.pointCount);
        if (points.every(point => {
          const delta = sub(point, segment.a), position = dot(delta, tangent);
          return position >= -tolerance && position <= length + tolerance;
        })) return true;
      }
    }
    return false;
  }};
}
