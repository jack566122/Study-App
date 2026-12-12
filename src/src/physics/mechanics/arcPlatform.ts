import type {ExperimentObject, Vector} from './scene';

export const defaultArcStart = 270;
export const defaultArcEnd = 360;
const radians = Math.PI / 180;

export function arcPlatformSweep(start: number, end: number) {
  return (end - start + 360) % 360;
}

/** Returns the sampled contour, the straight backing and the exact arc centre. */
export function arcPlatformGeometry({radius, arcStart = defaultArcStart, arcEnd = defaultArcEnd, arcPadding = radius / 4}: ExperimentObject) {
  const sweep = arcPlatformSweep(arcStart, arcEnd);
  const end = arcStart + sweep;
  // Split at the cardinal angles so the extrema are real vertices.
  const stops = [arcStart];
  for (let angle = (Math.floor(arcStart / 90) + 1) * 90; angle < end; angle += 90) stops.push(angle);
  stops.push(end);
  const component = (value: number) => Math.abs(value) < 1e-14 ? 0 : value * radius;
  const pointAt = (angle: number) => ({x: component(Math.cos(angle * radians)), y: component(Math.sin(angle * radians))});
  const arc = [pointAt(arcStart)];
  for (let i = 1; i < stops.length; i++) {
    const span = stops[i] - stops[i - 1];
    const count = Math.max(1, Math.min(Math.ceil(span / 2), Math.floor(span * radians * radius / .006)));
    for (let j = 1; j <= count; j++) arc.push(pointAt(j === count ? stops[i] : stops[i - 1] + span * j / count));
  }

  // Grow the support outward, but cut it off at each circular endpoint's
  // tangent plane: neither end acquires an extra horizontal/vertical track.
  const minX = Math.min(...arc.map(p => p.x)), maxX = Math.max(...arc.map(p => p.x));
  const minY = Math.min(...arc.map(p => p.y)), maxY = Math.max(...arc.map(p => p.y));
  let left = minX - arcPadding, right = maxX + arcPadding;
  let floor = minY - arcPadding, top = maxY + arcPadding;
  function trim(point: Vector, angle: number, sign: number) {
    const dx = -Math.sin(angle * radians) * sign, dy = Math.cos(angle * radians) * sign;
    const tolerance = radius * 1e-12;
    if (Math.abs(point.x - minX) <= tolerance && dx < -1e-12) left = minX;
    if (Math.abs(point.x - maxX) <= tolerance && dx > 1e-12) right = maxX;
    if (Math.abs(point.y - minY) <= tolerance && dy < -1e-12) floor = minY;
    if (Math.abs(point.y - maxY) <= tolerance && dy > 1e-12) top = maxY;
  }
  trim(arc[0], arcStart, -1); trim(arc[arc.length - 1], end, 1);
  // Radial end caps close the material thickness, without extending the arc
  // along its tangent. All vertices on the circular surface stay unchanged.
  function onBox(point: Vector, angle: number): Vector {
    const zero = (v: number) => Math.abs(v) < 1e-14 ? 0 : v;
    const dx = zero(Math.cos(angle * radians)), dy = zero(Math.sin(angle * radians));
    const tx = dx ? ((dx > 0 ? right : left) - point.x) / dx : Infinity;
    const ty = dy ? ((dy > 0 ? top : floor) - point.y) / dy : Infinity;
    return tx <= ty ? {x: dx > 0 ? right : left, y: point.y + dy * tx}
      : {x: point.x + dx * ty, y: dy > 0 ? top : floor};
  }

  const width = right - left, height = top - floor;
  const perimeter = 2 * (width + height);
  const corners = [{x: left, y: floor}, {x: right, y: floor}, {x: right, y: top}, {x: left, y: top}];
  const offsets = [0, width, width + height, 2 * width + height];
  function offset(point: Vector) {
    if (point.y === floor) return point.x - left;
    if (point.x === right) return width + point.y - floor;
    if (point.y === top) return width + height + right - point.x;
    return 2 * width + height + top - point.y;
  }
  function alongBox(from: Vector, to: Vector) {
    const start = offset(from);
    const finish = offset(to) < start ? offset(to) + perimeter : offset(to);
    const route = [from];
    for (const lap of [0, perimeter]) {
      for (let i = 0; i < corners.length; i++) {
        if (offsets[i] + lap > start && offsets[i] + lap < finish) route.push(corners[i]);
      }
    }
    route.push(to);
    return route;
  }

  const first = onBox(arc[0], arcStart), last = onBox(arc[arc.length - 1], end);
  const counterclockwise = alongBox(last, first);
  const clockwise = alongBox(first, last).reverse();
  const hasBase = (route: Vector[]) => route.some((p, i) => i > 0 && p.y === floor && route[i - 1].y === floor && p.x !== route[i - 1].x);
  const route = hasBase(clockwise) && (!hasBase(counterclockwise) || clockwise.length <= counterclockwise.length)
    ? clockwise : counterclockwise;
  const outline = [...arc, ...route].filter((p, i, points) => {
    const before = points[(i + points.length - 1) % points.length];
    return p.x !== before.x || p.y !== before.y;
  }).map(p => ({x: p.x - (left + right) / 2, y: p.y - floor}));
  const signedArea = outline.reduce((sum, p, index) => {
    const q = outline[(index + 1) % outline.length];
    return sum + p.x * q.y - p.y * q.x;
  }, 0);
  const backing = [arc[arc.length - 1], ...route, arc[0]].filter((p, i, points) =>
    i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y)
    .map(p => ({x: p.x - (left + right) / 2, y: p.y - floor}));
  return {backing: signedArea < 0 ? backing.reverse() : backing, outline: signedArea < 0 ? outline.reverse() : outline,
    center: {x: -(left + right) / 2, y: -floor},
    arc: arc.map(p => ({x: p.x - (left + right) / 2, y: p.y - floor}))};
}

export function arcPlatformOutline(object: ExperimentObject): Vector[] {
  return arcPlatformGeometry(object).outline;
}
