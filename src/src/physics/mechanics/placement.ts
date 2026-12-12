import {isRound, objectPlacement, type ExperimentObject, type Vector} from './scene';
import {circularArcGeometry, closestCircularPoint, localToWorld, objectOutline, onCircularArc} from './shapeGeometry';
import {createSnapContext, snapObject} from './geometrySnap';

const sub = (a: Vector, b: Vector): Vector => ({x: a.x - b.x, y: a.y - b.y});
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const size = (p: Vector) => Math.hypot(p.x, p.y);
function closestSegment(p: Vector, a: Vector, b: Vector): Vector {
  const ab = sub(b, a), length = dot(ab, ab);
  const t = length ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / length)) : 0;
  return {x: a.x + ab.x * t, y: a.y + ab.y * t};
}
function vertices(body: ExperimentObject) { return objectOutline(body).map(p => localToWorld(body, p)); }
function edges(points: Vector[], open: boolean) {
  return points.slice(0, open ? -1 : undefined).map((p, i) => [p, points[(i + 1) % points.length]]);
}
function inside(p: Vector, polygon: Vector[], concave: boolean) {
  if (concave) {
    let inside = false;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside;
    }
    return inside;
  }
  const span = Math.max(Math.max(...polygon.map(v => v.x)) - Math.min(...polygon.map(v => v.x)),
    Math.max(...polygon.map(v => v.y)) - Math.min(...polygon.map(v => v.y)));
  return polygon.every((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= -1e-12 * span * Math.hypot(b.x - a.x, b.y - a.y);
  });
}

/** Nearest physical surface, or the point itself when it is inside a solid.
 * Used for attachment anchors as well as magnetic placement. */
export function closestBodyPoint(body: ExperimentObject, point: Vector): Vector {
  if (isRound(body.kind)) {
    const delta = sub(point, body), d = size(delta);
    return d <= body.radius ? point : {x: body.x + delta.x * body.radius / d, y: body.y + delta.y * body.radius / d};
  }
  const curve = circularArcGeometry(body);
  if (curve) {
    const inVoid = onCircularArc(curve, point) && size(sub(point, curve.centre)) <= curve.radius;
    if (!inVoid && body.kind === 'arcPlatform' && inside(point, vertices(body), true)) return point;
    const candidates = [closestCircularPoint(curve, point)];
    for (let i = 1; i < curve.backing.length; i++) candidates.push(closestSegment(point, curve.backing[i - 1], curve.backing[i]));
    return candidates.reduce((best, candidate) => size(sub(candidate, point)) < size(sub(best, point)) ? candidate : best);
  }
  const polygon = vertices(body);
  if (body.kind !== 'arc' && inside(point, polygon, body.kind === 'arcPlatform')) return point;
  return edges(polygon, body.kind === 'arc').map(([a, b]) => closestSegment(point, a, b))
    .reduce((best, p) => size(sub(p, point)) < size(sub(best, point)) ? p : best);
}

export function placeInScene(body: ExperimentObject, point: Vector, snap: boolean, ground: boolean, scale: number, objects: ExperimentObject[]): Vector & {angle?: number} {
  const fallback = objectPlacement(body, point, snap, ground, scale);
  if (!snap) return fallback;
  const result = snapObject({...body, ...point}, createSnapContext(objects, body.id, true, ground, scale), null).object;
  // snapObject already enforces the ground constraint. A second placement
  // pass must not overwrite a solved seam/face relation with a grid fallback.
  return {x: result.x, y: result.y, angle: result.angle};
}
