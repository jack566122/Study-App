import type {ExperimentObject, Vector} from './scene';
import {arcPlatformGeometry, arcPlatformSweep, defaultArcEnd, defaultArcStart} from './arcPlatform';
import {arcOffset, radialAt} from './arcMotion';

export type ObjectBounds = {minX: number; maxX: number; minY: number; maxY: number};
export type CircularArcGeometry = {centre: Vector; radius: number; start: number; sweep: number; backing: Vector[]};
type LocalArc = CircularArcGeometry & {first: Vector; last: Vector};
export type ObjectGeometry = {kind: 'circle' | 'polygon' | 'chain'; radius: number; vertices: Vector[];
  loop: boolean; arc?: LocalArc; bounds: ObjectBounds; path: string};
const radians = Math.PI / 180;

function rotation(degrees: number) {
  const quarterTurns = degrees / 90;
  if (Number.isInteger(quarterTurns)) {
    const quadrant = (quarterTurns % 4 + 4) % 4;
    return {c: [1, 0, -1, 0][quadrant], s: [0, 1, 0, -1][quadrant]};
  }
  return {c: Math.cos(degrees * radians), s: Math.sin(degrees * radians)};
}

/** Shared rigid transform for solver poses (radians). Only mathematically
 * exact quarter turns take the cardinal branch; nearby angles stay nearby. */
export function rotateRadians(point: Vector, angle: number): Vector {
  const turns = angle / (Math.PI / 2);
  const quadrant = Number.isInteger(turns) ? (turns % 4 + 4) % 4 : -1;
  const c = quadrant < 0 ? Math.cos(angle) : [1, 0, -1, 0][quadrant];
  const s = quadrant < 0 ? Math.sin(angle) : [0, 1, 0, -1][quadrant];
  return {x: point.x * c - point.y * s, y: point.x * s + point.y * c};
}

/** Closed-form intersection of the centre's permitted motion line and a
 * plane through target. offset is the body's boundary point relative to its
 * centre. The attraction threshold is deliberately absent from this solve. */
export function solvePointOnPlane(origin: Vector, offset: Vector, target: Vector, normal: Vector, direction = normal): Vector {
  if (normal.x === 0 && direction.x === 0) return {x: origin.x, y: target.y - offset.y};
  if (normal.y === 0 && direction.y === 0) return {x: target.x - offset.x, y: origin.y};
  const across = {x: -direction.y, y: direction.x};
  const level = (target.x - offset.x) * normal.x + (target.y - offset.y) * normal.y;
  const retained = origin.x * across.x + origin.y * across.y;
  const determinant = normal.x * across.y - normal.y * across.x;
  if (determinant === 0) return origin;
  return {x: (level * across.y - normal.y * retained) / determinant,
    y: (normal.x * retained - level * across.x) / determinant};
}

export function localToWorld(object: Pick<ExperimentObject, 'x' | 'y' | 'angle'>, point: Vector): Vector {
  const {c, s} = rotation(object.angle);
  return {x: object.x + point.x * c - point.y * s, y: object.y + point.x * s + point.y * c};
}

export function worldToLocal(object: Pick<ExperimentObject, 'x' | 'y' | 'angle'>, point: Vector): Vector {
  const {c, s} = rotation(object.angle);
  const x = point.x - object.x, y = point.y - object.y;
  return {x: x * c + y * s, y: -x * s + y * c};
}

function localBoundary(object: ExperimentObject): {vertices: Vector[]; arc?: LocalArc} {
  if (object.kind === 'arcPlatform') {
    const platform = arcPlatformGeometry(object);
    const start = object.arcStart ?? defaultArcStart;
    return {vertices: platform.outline, arc: {centre: platform.center, radius: object.radius, start: start * radians,
      sweep: arcPlatformSweep(start, object.arcEnd ?? defaultArcEnd) * radians, first: platform.arc[0],
      last: platform.arc[platform.arc.length - 1], backing: platform.backing}};
  }
  if (object.kind === 'arc') {
    const sweep = object.arcAngle ?? 90;
    // Planck chain vertices must stay farther apart than its 5 mm linear slop.
    const count = Math.max(1, Math.min(Math.ceil(sweep / 2), Math.floor(sweep * radians * object.radius / .006)));
    const vertices = Array.from({length: count + 1}, (_, index) => {
      const radial = radialAt(-Math.PI / 2 + sweep * radians * index / count);
      return {x: object.radius * radial.x, y: object.radius + object.radius * radial.y};
    });
    return {vertices, arc: {centre: {x: 0, y: object.radius}, radius: object.radius, start: -Math.PI / 2,
      sweep: sweep * radians, first: vertices[0], last: vertices[vertices.length - 1], backing: []}};
  }
  const x = object.width / 2, y = object.height / 2;
  if (object.kind === 'ramp') return {vertices: [{x: -x, y: -y}, {x, y: -y}, {x, y}]};
  return {vertices: [{x: -x, y: -y}, {x, y: -y}, {x, y}, {x: -x, y}]};
}

/** Legacy outline access shares the same local boundary as the descriptor. */
export function objectOutline(object: ExperimentObject): Vector[] {return localBoundary(object).vertices;}

/** Authoritative local geometry for drawing, editing and collision generation.
 * Curves retain their analytic circle as well as an explicitly discrete chain
 * fallback for collision algorithms that cannot consume a circular surface. */
export function objectGeometry(object: ExperimentObject): ObjectGeometry {
  const round = ['point', 'particle', 'circle'].includes(object.kind), r = object.radius;
  if (round) return {kind: 'circle', radius: r, vertices: [], loop: true,
    bounds: {minX: -r, maxX: r, minY: -r, maxY: r},
    path: `M${-r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`};
  const {vertices, arc} = localBoundary(object);
  let path: string;
  if (arc) {
    path = `M${arc.first.x} ${arc.first.y}A${r} ${r} 0 ${arc.sweep > Math.PI ? 1 : 0} 1 ${arc.last.x} ${arc.last.y}`;
    if (object.kind === 'arcPlatform') {
      const backing = arc.backing[0].x === arc.last.x && arc.backing[0].y === arc.last.y ? arc.backing : [...arc.backing].reverse();
      path += backing.slice(1, -1).map(point => `L${point.x} ${point.y}`).join('') + 'Z';
    }
  } else path = vertices.map((point, i) => `${i ? 'L' : 'M'}${point.x} ${point.y}`).join('') + 'Z';
  return {kind: arc ? 'chain' : 'polygon', radius: r, vertices, loop: object.kind !== 'arc', arc,
    bounds: arc ? circularBounds(arc) : boundsOf(vertices), path};
}

function boundsOf(points: Vector[]): ObjectBounds {
  return {
    minX: Math.min(...points.map(point => point.x)), maxX: Math.max(...points.map(point => point.x)),
    minY: Math.min(...points.map(point => point.y)), maxY: Math.max(...points.map(point => point.y)),
  };
}

/** The actual circular surface and straight backing in world coordinates.
 * Sampling remains available for polygon collision and painting fallbacks. */
export function circularArcGeometry(object: ExperimentObject): CircularArcGeometry | undefined {
  if (object.kind !== 'arc' && object.kind !== 'arcPlatform') return undefined;
  const {arc} = localBoundary(object);
  if (!arc) return undefined;
  return {centre: localToWorld(object, arc.centre), radius: arc.radius, start: arc.start + object.angle * radians, sweep: arc.sweep,
    backing: arc.backing.map(point => localToWorld(object, point))};
}

export function onCircularArc(curve: CircularArcGeometry, point: Vector) {
  return arcOffset(curve.start, {x: point.x - curve.centre.x, y: point.y - curve.centre.y}) <= curve.sweep + 1e-10;
}

export function closestCircularPoint(curve: CircularArcGeometry, point: Vector): Vector {
  const dx = point.x - curve.centre.x, dy = point.y - curve.centre.y, distance = Math.hypot(dx, dy);
  if (distance && onCircularArc(curve, point)) {
    return {x: curve.centre.x + dx * curve.radius / distance, y: curve.centre.y + dy * curve.radius / distance};
  }
  const at = (angle: number) => {
    const radial = radialAt(angle);
    return {x: curve.centre.x + radial.x * curve.radius, y: curve.centre.y + radial.y * curve.radius};
  };
  const first = at(curve.start), last = at(curve.start + curve.sweep);
  return Math.hypot(point.x - first.x, point.y - first.y) <= Math.hypot(point.x - last.x, point.y - last.y) ? first : last;
}

function circularBounds(curve: CircularArcGeometry) {
  const angles = [curve.start, curve.start + curve.sweep];
  for (const cardinal of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
    if (arcOffset(curve.start, radialAt(cardinal)) <= curve.sweep + 1e-10) angles.push(cardinal);
  }
  return boundsOf([...curve.backing, ...angles.map(value => {
    const radial = radialAt(value);
    return {x: curve.centre.x + radial.x * curve.radius, y: curve.centre.y + radial.y * curve.radius};
  })]);
}

export function localBounds(object: ExperimentObject): ObjectBounds {
  return objectGeometry(object).bounds;
}

export function rotatedBounds(object: ExperimentObject): ObjectBounds {
  if (['point', 'particle', 'circle'].includes(object.kind)) return localBounds(object);
  const curve = circularArcGeometry({...object, x: 0, y: 0});
  return curve ? circularBounds(curve) : boundsOf(objectOutline(object).map(point => localToWorld({x: 0, y: 0, angle: object.angle}, point)));
}
