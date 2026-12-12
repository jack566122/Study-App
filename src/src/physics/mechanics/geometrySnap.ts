import {isRound, objectPlacement, type ExperimentObject, type Vector} from './scene';
import {circularArcGeometry, closestCircularPoint, localToWorld, objectGeometry, onCircularArc, rotatedBounds, solvePointOnPlane, type CircularArcGeometry} from './shapeGeometry';
import {angleDifference, editObject, objectHandles, type ObjectHandle} from './objectEditing';
import {arcOffset, radialAt} from './arcMotion';

export type SnapGuide = {a: Vector; b: Vector; kind: 'surface' | 'tangent' | 'alignment'};
export type SnapLock = string | null;
type Plane = {a: Vector; b: Vector; normal: Vector; id: string; offset?: Vector};
type Port = {point: Vector; tangent: Vector; id: string};
type Curve = CircularArcGeometry;
type Features = {object: ExperimentObject; points: Vector[]; planes: Plane[]; ports: Port[]; curve?: Curve; bounds: {minX: number; maxX: number; minY: number; maxY: number}};
export type SnapContext = {others: Features[]; ground: boolean; scale: number; enabled: boolean};
export type SnapResult = {object: ExperimentObject; lock: SnapLock; guides: SnapGuide[]};
const add = (a: Vector, b: Vector) => ({x: a.x + b.x, y: a.y + b.y});
const sub = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});
const mul = (v: Vector, n: number) => ({x: v.x * n, y: v.y * n});
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const norm = (v: Vector) => Math.hypot(v.x, v.y);
const unit = (v: Vector) => mul(v, 1 / (norm(v) || 1));
const turn = (object: ExperimentObject, p: Vector) => sub(localToWorld(object, p), object);
const held = (lock: SnapLock, key: string) => !!lock?.split('|').includes(key);
const snapPixels = (lock: SnapLock, key: string) => held(lock, key) ? 17 : 9;
function closest(p: Vector, a: Vector, b: Vector) {
  const d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1)));
  return add(a, mul(d, t));
}
function lineAngle(a: Vector, b: Vector) {
  const d = angleDifference(Math.atan2(a.y, a.x) * 180 / Math.PI, Math.atan2(b.y, b.x) * 180 / Math.PI);
  return d > 90 ? d - 180 : d < -90 ? d + 180 : d;
}

export function geometryFeatures(object: ExperimentObject): Features {
  if (isRound(object.kind)) return {object, points: [], planes: [], ports: [], bounds: {
    minX: object.x - object.radius, maxX: object.x + object.radius, minY: object.y - object.radius, maxY: object.y + object.radius}};
  const local = objectGeometry(object);
  const points = local.vertices.map(p => localToWorld(object, p));
  const curve = circularArcGeometry(object);
  const planes: Plane[] = [];
  const contour = local.arc ? local.arc.backing : local.vertices;
  for (let i = 0; i < contour.length - (curve ? 1 : 0); i++) {
    const localA = contour[i], localB = contour[(i + 1) % contour.length], d = sub(localB, localA);
    if (norm(d) < 1e-12) continue;
    const offset = localToWorld({...object, x: 0, y: 0}, localA);
    planes.push({a: localToWorld(object, localA), b: localToWorld(object, localB), offset,
      normal: localToWorld({...object, x: 0, y: 0}, unit({x: d.y, y: -d.x})), id: String(i)});
  }
  const ports: Port[] = curve ? [curve.start, curve.start + curve.sweep].map((angle, i) => {
    const radial = radialAt(angle);
    return {point: add(curve.centre, mul(radial, curve.radius)), tangent: {x: -radial.y, y: radial.x}, id: `arc-${i}`};
  }) : [];
  const bounds = rotatedBounds(object);
  return {object, points, planes, ports, curve, bounds: {minX: object.x + bounds.minX, maxX: object.x + bounds.maxX,
    minY: object.y + bounds.minY, maxY: object.y + bounds.maxY}};
}

/** Cache stationary outlines once per gesture; only the edited shape is rebuilt. */
export function createSnapContext(objects: ExperimentObject[], id: string, enabled: boolean, ground: boolean, scale: number): SnapContext {
  return {others: objects.filter(item => item.id !== id).map(geometryFeatures), enabled, ground, scale};
}

function contains(point: Vector, polygon: Vector[]) {
  if (polygon.some((a, i) => norm(sub(closest(point, a, polygon[(i + 1) % polygon.length]), point)) < 1e-8)) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Positive-area overlap, using actual convex/concave outlines; touching is legal. */
export function objectsOverlap(a: ExperimentObject, b: ExperimentObject): boolean {
  const ab = rotatedBounds(a), bb = rotatedBounds(b), eps = 1e-7;
  if (a.x + ab.maxX <= b.x + bb.minX + eps || b.x + bb.maxX <= a.x + ab.minX + eps
    || a.y + ab.maxY <= b.y + bb.minY + eps || b.y + bb.maxY <= a.y + ab.minY + eps) return false;
  if (isRound(a.kind) && isRound(b.kind)) return norm(sub(a, b)) < a.radius + b.radius - eps;
  if (isRound(a.kind) || isRound(b.kind)) {
    const circle = isRound(a.kind) ? a : b, polygon = geometryFeatures(circle === a ? b : a);
    if (polygon.curve) {
      const curve = polygon.curve;
      const inVoid = onCircularArc(curve, circle) && norm(sub(circle, curve.centre)) <= curve.radius;
      if (!inVoid && polygon.object.kind !== 'arc' && contains(circle, polygon.points)) return true;
      return norm(sub(closestCircularPoint(curve, circle), circle)) < circle.radius - eps
        || polygon.planes.some(plane => norm(sub(closest(circle, plane.a, plane.b), circle)) < circle.radius - eps);
    }
    if (polygon.object.kind !== 'arc' && contains(circle, polygon.points)) return true;
    return polygon.points.slice(0, polygon.object.kind === 'arc' ? -1 : undefined).some((p, i) =>
      norm(sub(closest(circle, p, polygon.points[(i + 1) % polygon.points.length]), circle)) < circle.radius - eps);
  }
  const ap = geometryFeatures(a).points, bp = geometryFeatures(b).points;
  const cross = (p: Vector, q: Vector, r: Vector) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  for (let i = 0; i < ap.length - (a.kind === 'arc' ? 1 : 0); i++) {
    const p = ap[i], q = ap[(i + 1) % ap.length];
    for (let j = 0; j < bp.length - (b.kind === 'arc' ? 1 : 0); j++) {
      const u = bp[j], v = bp[(j + 1) % bp.length];
      if (cross(p, q, u) * cross(p, q, v) < -1e-14 && cross(u, v, p) * cross(u, v, q) < -1e-14) return true;
    }
  }
  // Include interior probes to recognize coincident polygons, not just crossings.
  const probes = (p: Vector[]) => p.flatMap((v, i) => {
    const w = p[(i + 1) % p.length], n = unit({x: v.y - w.y, y: w.x - v.x});
    return [v, add(mul(add(v, w), .5), mul(n, eps * 2))];
  });
  return b.kind !== 'arc' && probes(ap).some(p => contains(p, bp)) || a.kind !== 'arc' && probes(bp).some(p => contains(p, ap));
}

function nearby(object: ExperimentObject, context: SnapContext) {
  const a = rotatedBounds(object), margin = 30 / context.scale;
  return context.others.filter(({bounds: b}) => {
    return object.x + a.maxX + margin >= b.minX && object.x + a.minX - margin <= b.maxX
      && object.y + a.maxY + margin >= b.minY && object.y + a.minY - margin <= b.maxY;
  });
}

function planesInContext(others: Features[], context: SnapContext): Plane[] {
  return [...others.flatMap(feature => feature.planes.map(p => ({...p, id: `${feature.object.id}:${p.id}`}))),
    ...(context.ground ? [{id: 'ground', a: {x: -1e9, y: 0}, b: {x: 1e9, y: 0}, normal: {x: 0, y: 1}}] : [])];
}

function valid(object: ExperimentObject, context: SnapContext, others: Features[]) {
  return (!context.ground || object.y + rotatedBounds(object).minY >= -1e-7)
    && !others.some(other => objectsOverlap(object, other.object));
}

type Candidate = SnapResult & {cost: number; slideAxis?: Vector};

/** Same-facing parallel edges provide a second independent axis
 * after face contact. They also work when resizing beside another object. */
function edgeAlignments(object: ExperimentObject, others: Features[], direction?: Vector) {
  const candidates: {shift: Vector; position: Vector; axis: Vector; key: string; guide: SnapGuide}[] = [];
  for (const face of geometryFeatures(object).planes) {
    for (const other of others) for (const target of other.planes) {
      if (dot(face.normal, target.normal) < 1 - 1e-8) continue;
      const position = solvePointOnPlane(object, face.offset!, target.a, target.normal, direction);
      const shift = sub(position, object);
      const tangent = unit(sub(target.b, target.a));
      const extent = [target.a, target.b, add(face.a, shift), add(face.b, shift)]
        .map(p => dot(sub(p, target.a), tangent));
      candidates.push({shift, position, axis: face.normal, key: `align:${face.id}:${other.object.id}:${target.id}`, guide: {
        a: add(target.a, mul(tangent, Math.min(...extent) - .15)),
        b: add(target.a, mul(tangent, Math.max(...extent) + .15)), kind: 'alignment'}});
    }
  }
  return candidates;
}

function alignEdges(base: SnapResult, context: SnapContext, others: Features[], lock: SnapLock, slideAxis?: Vector) {
  let result = base;
  const used: Vector[] = [];
  for (let axis = 0; axis < (slideAxis ? 1 : 2); axis++) {
    const direction = slideAxis ?? (used.length ? {x: -used[0].y, y: used[0].x} : undefined);
    const candidates = edgeAlignments(result.object, others, direction).filter(candidate => {
      return norm(candidate.shift) * context.scale <= snapPixels(lock, candidate.key)
        && (!slideAxis || Math.abs(dot(candidate.axis, slideAxis)) > 1 - 1e-8)
        && !used.some(previous => Math.abs(dot(previous, candidate.axis)) > .99);
    }).sort((a, b) => norm(a.shift) * context.scale - (held(lock, a.key) ? 3 : 0)
      - norm(b.shift) * context.scale + (held(lock, b.key) ? 3 : 0));
    const best = candidates.find(candidate => valid({...result.object, ...candidate.position}, context, others));
    if (!best) break;
    result = {object: {...result.object, ...best.position}, lock: [result.lock, best.key].filter(Boolean).join('|'),
      guides: [...result.guides, best.guide]};
    used.push(best.axis);
  }
  return result;
}

function circleCurveSites(circle: ExperimentObject, curve: Curve) {
  const radial = unit(sub(circle, curve.centre));
  const directions = [
    {id: 'radial', radial, special: false},
    ...[curve.start, curve.start + curve.sweep / 2, curve.start + curve.sweep, 0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]
      .map((angle, index) => ({id: String(index), radial: radialAt(angle), special: true})),
  ].filter(site => norm(site.radial) > 0 && arcOffset(curve.start, site.radial) <= curve.sweep + 1e-10);
  return directions.flatMap(site => [-1, 1].flatMap(side => {
    const track = curve.radius + side * circle.radius;
    if (track <= 0) return [];
    const contact = add(curve.centre, mul(site.radial, curve.radius)), tangent = {x: -site.radial.y, y: site.radial.x};
    return [{point: add(curve.centre, mul(site.radial, track)), key: `${side}:${site.id}`, special: site.special,
      guide: {a: add(contact, mul(tangent, -.6)), b: add(contact, mul(tangent, .6)), kind: 'tangent' as const}}];
  }));
}
export function snapObject(raw: ExperimentObject, context: SnapContext, lock: SnapLock, rotate = false): SnapResult {
  if (!context.enabled) return {object: raw, guides: [], lock: null};
  const others = nearby(raw, context), targets = planesInContext(others, context);
  const candidates: Candidate[] = [];
  const tolerance = (key: string) => snapPixels(lock, key) / context.scale;
  const offer = (object: ExperimentObject, key: string, guides: SnapGuide[], error = 0, priority = 0, slideAxis?: Vector) => {
    const move = norm(sub(object, raw));
    if (move > tolerance(key)) return;
    candidates.push({object, lock: key, guides, slideAxis, cost: (move + error) * context.scale + priority - (held(lock, key) ? 3 : 0)});
  };
  const features = geometryFeatures(raw);
  for (const target of targets) {
    const td = unit(sub(target.b, target.a));
    for (const face of features.planes) {
      const key = `face:${face.id}:${target.id}`;
      const da = lineAngle(td, sub(face.b, face.a));
      if (Math.abs(da) > (rotate ? 4.5 : .01)) continue;
      const aligned = {...raw, angle: raw.angle + da};
      const plane = geometryFeatures(aligned).planes.find(p => p.id === face.id)!;
      if (dot(plane.normal, target.normal) > -.99) continue;
      const position = solvePointOnPlane(raw, plane.offset!, target.a, target.normal);
      const shift = sub(position, raw);
      const p = add(plane.a, shift), q = add(plane.b, shift);
      const projected = [dot(sub(p, target.a), td), dot(sub(q, target.a), td)];
      if (Math.max(...projected) < -1e-8 || Math.min(...projected) > norm(sub(target.b, target.a)) + 1e-8) continue;
      const guide = target.id === 'ground' ? {a: {x: raw.x - 2, y: 0}, b: {x: raw.x + 2, y: 0}, kind: 'surface' as const}
        : {a: target.a, b: target.b, kind: 'surface' as const};
      offer({...aligned, ...position}, key, [guide], Math.abs(da) * Math.PI / 180 * Math.max(raw.width, raw.height) / 2, -3, td);
    }
    if (features.points.length && !(rotate && features.planes.some(face => Math.abs(lineAngle(td, sub(face.b, face.a))) < 4.5))) {
      // A rotated polygon may touch a plane at a vertex rather than a parallel face.
      const contact = features.points.reduce((a, b) => dot(a, target.normal) < dot(b, target.normal) ? a : b);
      const shift = mul(target.normal, dot(sub(target.a, contact), target.normal));
      const point = add(contact, shift);
      if (norm(sub(closest(point, target.a, target.b), point)) < 1e-8) offer({...raw, ...add(raw, shift)},
        `support:${target.id}`, [{a: add(point, mul(td, -.8)), b: add(point, mul(td, .8)), kind: 'surface'}], 0, 0, td);
    }
    if (isRound(raw.kind)) {
      const centreOnLine = sub(raw, mul(target.normal, dot(sub(raw, target.a), target.normal)));
      if (norm(sub(closest(centreOnLine, target.a, target.b), centreOnLine)) > 1e-8) continue;
      const gap = raw.radius - dot(sub(raw, target.a), target.normal);
      const point = add(raw, mul(target.normal, gap));
      const contact = sub(point, mul(target.normal, raw.radius));
      offer({...raw, ...point}, `circle:${target.id}`, [{a: add(contact, mul(td, -.6)), b: add(contact, mul(td, .6)), kind: 'tangent'}], 0, 0, td);
    }
    // Exact analytic arc endpoint + tangent against the endpoint of a straight face.
    for (const port of features.ports) for (const end of [target.a, target.b]) {
      const da = lineAngle(td, port.tangent);
      if (Math.abs(da) > 4.5) continue;
      const aligned = {...raw, angle: raw.angle + da};
      const localPort = geometryFeatures({...aligned, x: 0, y: 0}).ports.find(p => p.id === port.id)!;
      offer({...aligned, ...sub(end, localPort.point)}, `port:${port.id}:${target.id}:${end.x}:${end.y}`,
        [{a: add(end, mul(td, -.7)), b: add(end, mul(td, .7)), kind: 'tangent'}], 0, -20);
    }
  }
  // Symmetric arc-to-plane mating when the straight platform is being moved.
  for (const other of others) {
    if (features.curve && isRound(other.object.kind)) for (const site of circleCurveSites(other.object, features.curve)) {
      const shift = sub(other.object, site.point);
      offer({...raw, ...add(raw, shift)}, `arc-ball:${other.object.id}:${site.key}`,
        [{...site.guide, a: add(site.guide.a, shift), b: add(site.guide.b, shift)}], 0, site.special ? -20 : -4);
    }
    if (isRound(other.object.kind) && !isRound(raw.kind)) for (const face of features.planes) {
      const circle = other.object, tangent = unit(sub(face.b, face.a));
      const projection = sub(circle, mul(face.normal, dot(sub(circle, face.a), face.normal)));
      if (norm(sub(closest(projection, face.a, face.b), projection)) > 1e-8) continue;
      const gap = dot(sub(circle, face.a), face.normal) - circle.radius;
      const shift = mul(face.normal, gap), contact = sub(circle, mul(face.normal, circle.radius));
      offer({...raw, ...add(raw, shift)}, `face-circle:${face.id}:${circle.id}`,
        [{a: add(contact, mul(tangent, -.5)), b: add(contact, mul(tangent, .5)), kind: 'tangent'}]);
    }
    for (const port of other.ports) for (const face of features.planes) for (const endIndex of [0, 1]) {
      const da = lineAngle(port.tangent, sub(face.b, face.a));
      if (Math.abs(da) > 4.5) continue;
      const aligned = {...raw, angle: raw.angle + da};
      const localFace = geometryFeatures({...aligned, x: 0, y: 0}).planes.find(p => p.id === face.id)!;
      const localEnd = endIndex === 0 ? localFace.a : localFace.b;
      // An exact track seam outranks an already touching backing/end cap.
      // Use topology for the key: world coordinates change throughout a drag.
      offer({...aligned, ...sub(port.point, localEnd)}, `mating:${face.id}:${other.object.id}:${port.id}:${endIndex}`,
        [{a: add(port.point, mul(port.tangent, -.7)), b: add(port.point, mul(port.tangent, .7)), kind: 'tangent'}], 0, -20);
    }
    if (isRound(raw.kind)) {
      if (isRound(other.object.kind)) {
        const axis = unit(sub(raw, other.object));
        const point = add(other.object, mul(axis, raw.radius + other.object.radius));
        const contact = add(other.object, mul(axis, other.object.radius)), tangent = {x: -axis.y, y: axis.x};
        offer({...raw, ...point}, `balls:${other.object.id}`, [{a: add(contact, mul(tangent, -.5)), b: add(contact, mul(tangent, .5)), kind: 'tangent'}]);
      } else if (other.curve) {
        for (const site of circleCurveSites(raw, other.curve)) {
          offer({...raw, ...site.point}, `ball-arc:${other.object.id}:${site.key}`, [site.guide], 0, site.special ? -20 : -4);
        }
      } else {
        let nearest: Vector | null = null;
        for (let i = 0; i < other.points.length - (other.object.kind === 'arc' ? 1 : 0); i++) {
          const q = closest(raw, other.points[i], other.points[(i + 1) % other.points.length]);
          if (!nearest || norm(sub(raw, q)) < norm(sub(raw, nearest))) nearest = q;
        }
        if (nearest) {
          const axis = unit(sub(raw, nearest));
          const direction = other.object.kind !== 'arc' && contains(raw, other.points) ? -1 : 1;
          const point = add(nearest, mul(axis, direction * raw.radius));
          offer({...raw, ...point}, `curve:${other.object.id}`, [{a: nearest, b: point, kind: 'tangent'}]);
        }
      }
    }
    // Corner alignment (two coordinates) supplements normal face attraction.
    if (!isRound(raw.kind) && !features.ports.length) for (const face of features.planes) for (const end of [face.a, face.b]) {
      for (const target of other.planes) for (const point of [target.a, target.b]) {
        const shift = sub(point, end);
        offer({...raw, ...add(raw, shift)}, `corner:${face.id}:${other.object.id}:${target.id}:${point.x}:${point.y}`,
          [{a: {x: point.x - .4, y: point.y}, b: {x: point.x + .4, y: point.y}, kind: 'alignment'},
            {a: {x: point.x, y: point.y - .4}, b: {x: point.x, y: point.y + .4}, kind: 'alignment'}]);
      }
    }
  }
  if (rotate) {
    const angle = Math.round(raw.angle / 15) * 15;
    if (Math.abs(angleDifference(angle, raw.angle)) < 3) offer({...raw, angle}, 'angle',
      [{a: raw, b: localToWorld({...raw, angle}, {x: Math.max(raw.width, raw.height, raw.radius) * .8, y: 0}), kind: 'alignment'}], 12 / context.scale);
  }
  candidates.sort((a, b) => a.cost - b.cost);
  const best = candidates.find(candidate => valid(candidate.object, context, others));
  if (best) {
    if (!best.slideAxis) return best;
    const aligned = alignEdges(best, context, others, lock, best.slideAxis);
    // Surface contact constrains only its normal. Keep magnetic grid placement
    // on the remaining axis, without moving the solved contact or replacing
    // a second geometric alignment. Curved/rotated contacts keep their own law.
    const axis = Math.abs(best.slideAxis.x) === 1 ? 'x' : Math.abs(best.slideAxis.y) === 1 ? 'y' : null;
    if (rotate || !axis || aligned.lock !== best.lock) return aligned;
    const coordinate = objectPlacement(aligned.object, aligned.object, true, false, context.scale)[axis];
    const object = {...aligned.object, [axis]: coordinate};
    if (coordinate === aligned.object[axis] || !valid(object, context, others)) return aligned;
    return {...aligned, object};
  }
  const aligned = alignEdges({object: raw, guides: [], lock: null}, context, others, lock);
  if (aligned.lock) return aligned;
  return {object: rotate ? raw : {...raw, ...objectPlacement(raw, raw, true, context.ground, context.scale)}, guides: [], lock: null};
}

/** Snap a resize control in its own degrees of freedom. Reconstructing through
 * editObject preserves the opposite side, rather than translating the whole body.
 */
export function snapResize(original: ExperimentObject, handle: ObjectHandle, from: Vector, to: Vector, context: SnapContext, lock: SnapLock): SnapResult {
  let raw = editObject(original, handle, from, to);
  if (!context.enabled) return {object: raw, guides: [], lock: null};
  const heldGround = context.ground && handle.kind !== 'size' && Math.abs(original.y + rotatedBounds(original).minY) < 1e-7;
  if (heldGround) {
    if (isRound(original.kind)) {
      const axis = unit(turn(original, handle.point)), factor = 1 + axis.y;
      if (factor > .1) raw = {...raw, radius: original.radius + (raw.radius - original.radius) / factor};
    }
    raw = {...raw, y: -rotatedBounds(raw).minY};
  }
  if (handle.kind === 'radius' && original.kind === 'arcPlatform') {
    const ports = geometryFeatures(original).ports;
    const mate = ports.find(port => context.others.some(other => other.planes.some(plane =>
      Math.abs(lineAngle(port.tangent, sub(plane.b, plane.a))) < .01
      && Math.min(norm(sub(port.point, plane.a)), norm(sub(port.point, plane.b))) < 1e-7)));
    if (mate) {
      const next = geometryFeatures(raw).ports.find(port => port.id === mate.id)!;
      raw = {...raw, ...add(raw, sub(mate.point, next.point))};
    }
  }
  if (handle.kind === 'arcStart' || handle.kind === 'arcEnd') return snapObject(raw, context, lock);
  const point = localToWorld(raw, objectHandles(raw, context.scale).find(item => item.id === handle.id)!.point);
  const axes = handle.kind === 'size' ? {x: handle.sx || 0, y: handle.sy || 0} : unit(handle.point);
  const axis = unit(turn(original, axes));
  const others = nearby(raw, context), candidates: Candidate[] = [];
  if (isRound(raw.kind) && !heldGround) for (const other of others) {
    if (!other.curve || !onCircularArc(other.curve, raw)) continue;
    const radius = Math.abs(norm(sub(raw, other.curve.centre)) - other.curve.radius);
    const key = `radius-arc:${other.object.id}`;
    const error = Math.abs(radius - raw.radius) * context.scale;
    if (radius <= 0 || error > snapPixels(lock, key)) continue;
    const contact = closestCircularPoint(other.curve, raw);
    const radial = unit(sub(contact, other.curve.centre)), tangent = {x: -radial.y, y: radial.x};
    candidates.push({object: {...raw, radius}, lock: key, cost: error, guides: [{a: add(contact, mul(tangent, -.6)),
      b: add(contact, mul(tangent, .6)), kind: 'tangent'}]});
  }
  if (isRound(raw.kind)) for (const plane of planesInContext(others, context)) {
    if (heldGround && plane.id === 'ground') continue;
    const radius = dot(sub(raw, plane.a), plane.normal);
    const contact = sub(raw, mul(plane.normal, radius));
    const key = `radius:${plane.id}`, error = Math.abs(radius - raw.radius) * context.scale;
    if (radius <= 0 || error > (lock === key ? 17 : 9) || norm(sub(closest(contact, plane.a, plane.b), contact)) > 1e-7) continue;
    const object = {...raw, radius, ...(heldGround ? {y: radius} : {})}, tangent = unit(sub(plane.b, plane.a));
    candidates.push({object, lock: key, cost: error, guides: [{a: add(contact, mul(tangent, -.7)), b: add(contact, mul(tangent, .7)), kind: 'tangent'}]});
  }
  const offer = (target: Vector, key: string, guide: SnapGuide, priority = 0) => {
    if (norm(sub(target, point)) * context.scale > (lock === key ? 17 : 9)) return;
    const delta = sub(target, point);
    const object = editObject(original, handle, from, add(to, delta));
    candidates.push({object, guides: [guide], lock: key, cost: norm(delta) * context.scale - (lock === key ? 3 : 0) + priority});
  };
  if (handle.kind === 'size') for (const other of others) for (const port of other.ports) {
    for (const face of geometryFeatures(raw).planes) {
      // Resize only the grabbed side; the opposite side remains authored.
      if (dot(face.normal, axis) < .05 || Math.abs(lineAngle(port.tangent, sub(face.b, face.a))) > .01) continue;
      const normal = {x: -port.tangent.y, y: port.tangent.x};
      const divisor = dot(axis, normal);
      const target = handle.sx && handle.sy ? port.point : Math.abs(divisor) > .05
        ? add(point, mul(axis, dot(sub(port.point, point), normal) / divisor)) : null;
      if (!target) continue;
      const proposed = editObject(original, handle, from, add(to, sub(target, point)));
      const nextFace = geometryFeatures(proposed).planes.find(p => p.id === face.id)!;
      // A continuous track requires an endpoint, not an infinite tangent line.
      if (Math.min(norm(sub(nextFace.a, port.point)), norm(sub(nextFace.b, port.point))) > 1e-7) continue;
      offer(target, `resize-port:${handle.id}:${other.object.id}:${port.id}:${face.id}`,
        {a: add(port.point, mul(port.tangent, -.7)), b: add(port.point, mul(port.tangent, .7)), kind: 'tangent'}, -20);
    }
  }
  if (handle.kind === 'size') for (const alignment of edgeAlignments(raw, others)) {
    if (norm(alignment.shift) < 1e-12) continue;
    // The opposite edge is invariant during a one-sided resize. Only the
    // face controlled by this handle may acquire a new alignment.
    if (dot(alignment.axis, axis) < .05) continue;
    const direction = unit(alignment.shift);
    if (handle.sx && handle.sy || Math.abs(dot(direction, axis)) > .99) {
      offer(add(point, alignment.shift), alignment.key, alignment.guide);
    }
  }
  for (const plane of planesInContext(others, context)) {
    const gap = dot(sub(plane.a, point), plane.normal);
    const divisor = dot(axis, plane.normal);
    const delta = handle.kind === 'size' && handle.sx && handle.sy ? mul(plane.normal, gap)
      : Math.abs(divisor) > .05 ? mul(axis, gap / divisor) : null;
    if (!delta) continue;
    const target = add(point, delta);
    if (norm(sub(closest(target, plane.a, plane.b), target)) > 1e-6) continue;
    const tangent = unit(sub(plane.b, plane.a));
    offer(target, `resize:${handle.id}:${plane.id}`, {a: add(target, mul(tangent, -.8)), b: add(target, mul(tangent, .8)), kind: 'surface'});
    if (handle.sx && handle.sy) for (const end of [plane.a, plane.b]) offer(end, `resize-corner:${plane.id}:${end.x}:${end.y}`,
      {a: end, b: point, kind: 'alignment'});
  }
  candidates.sort((a, b) => a.cost - b.cost);
  const best = candidates.find(candidate => valid(candidate.object, context, others));
  return best ?? {object: raw, guides: heldGround ? [{a: {x: raw.x - 1, y: 0}, b: {x: raw.x + 1, y: 0}, kind: 'surface'}] : [], lock: heldGround ? 'resize-ground' : null};
}

/** Massless connector anchors use the same true surfaces and endpoint guides.
 * This only authors geometry; attaching to a body still needs confirmation.
 */
export function snapGeometryPoint(point: Vector, context: SnapContext, lock: SnapLock) {
  if (!context.enabled) return {point, lock: null, guides: [] as SnapGuide[]};
  const candidates: {point: Vector; lock: string; guide: SnapGuide; cost: number}[] = [];
  const offer = (target: Vector, key: string, guide: SnapGuide) => {
    const distance = norm(sub(target, point)) * context.scale;
    if (distance <= (lock === key ? 17 : 9)) candidates.push({point: target, lock: key, guide, cost: distance - (lock === key ? 3 : 0)});
  };
  for (const feature of context.others) {
    if (isRound(feature.object.kind)) {
      const axis = unit(sub(point, feature.object)), target = add(feature.object, mul(axis, feature.object.radius));
      offer(target, `point-circle:${feature.object.id}`, {a: target, b: point, kind: 'tangent'});
    }
    for (const port of feature.ports) offer(port.point, `point-port:${feature.object.id}:${port.id}`,
      {a: add(port.point, mul(port.tangent, -.5)), b: add(port.point, mul(port.tangent, .5)), kind: 'tangent'});
    if (feature.curve) {
      const target = closestCircularPoint(feature.curve, point);
      const radial = unit(sub(target, feature.curve.centre)), tangent = {x: -radial.y, y: radial.x};
      offer(target, `point-arc:${feature.object.id}`,
        {a: add(target, mul(tangent, -.5)), b: add(target, mul(tangent, .5)), kind: 'tangent'});
    }
  }
  for (const plane of planesInContext(context.others, context)) {
    const target = closest(point, plane.a, plane.b), tangent = unit(sub(plane.b, plane.a));
    offer(target, `point-plane:${plane.id}`, {a: add(target, mul(tangent, -.5)), b: add(target, mul(tangent, .5)), kind: 'surface'});
    for (const p of [plane.a, plane.b]) offer(p, `point-end:${plane.id}:${p.x}:${p.y}`, {a: p, b: point, kind: 'alignment'});
  }
  candidates.sort((a, b) => a.cost - b.cost);
  const best = candidates[0];
  return best ? {point: best.point, lock: best.lock, guides: [best.guide]} : {point, lock: null, guides: [] as SnapGuide[]};
}
