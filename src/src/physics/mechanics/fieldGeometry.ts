import type {Vector} from './scene';
import type {ExperimentField} from './fields';
import {compileCondition, uniqueFieldFractions} from './fieldExpressions';

function localPoint(field: ExperimentField, point: Vector): Vector {
  const turn = field.angle / 90;
  const quadrant = Number.isInteger(turn) ? (turn % 4 + 4) % 4 : -1;
  const c = quadrant < 0 ? Math.cos(field.angle * Math.PI / 180) : [1, 0, -1, 0][quadrant];
  const s = quadrant < 0 ? Math.sin(field.angle * Math.PI / 180) : [0, 1, 0, -1][quadrant];
  const x = point.x - field.x, y = point.y - field.y;
  return {x: x * c + y * s, y: -x * s + y * c};
}

export function fieldVertices(field: ExperimentField): Vector[] {
  const x = field.width / 2, y = (field.shape === 'square' ? field.width : field.height) / 2;
  if (field.shape === 'polygon' || field.shape === 'freehand') return field.points;
  if (field.shape === 'triangle' && field.points.length === 3) return field.points;
  if (field.shape === 'equilateral') {
    const halfAltitude = field.width * Math.sqrt(3) / 4;
    return [{x: -x, y: -halfAltitude}, {x, y: -halfAltitude}, {x: 0, y: halfAltitude}];
  }
  if (field.shape === 'triangle') return [{x: -x, y: -y}, {x, y: -y}, {x: 0, y}];
  if (field.shape === 'rectangle' || field.shape === 'square') return [{x: -x, y: -y}, {x, y: -y}, {x, y}, {x: -x, y}];
  return [];
}

/** Local coordinates, positive y upward; consumers apply the field pose once. */
export function fieldPath(field: ExperimentField): string {
  if (field.shape === 'mathematical') return '';
  if (field.shape === 'circle' || field.shape === 'ellipse') {
    const x = field.width / 2, y = (field.shape === 'circle' ? field.width : field.height) / 2;
    return `M ${-x} 0 A ${x} ${y} 0 1 0 ${x} 0 A ${x} ${y} 0 1 0 ${-x} 0 Z`;
  }
  const points = fieldVertices(field);
  return points.length < 3 ? '' : `M ${points.map(point => `${point.x} ${point.y}`).join(' L ')} Z`;
}

function cross(a: Vector, b: Vector) { return a.x * b.y - a.y * b.x; }
function subtract(a: Vector, b: Vector): Vector { return {x: a.x - b.x, y: a.y - b.y}; }

function polygonContains(points: Vector[], point: Vector): boolean {
  if (points.length < 3) return false;
  let winding = 0;
  for (let index = 0; index < points.length; index++) {
    const a = points[index], b = points[(index + 1) % points.length];
    const edge = subtract(b, a), relative = subtract(point, a), side = cross(edge, relative);
    // A scale-relative roundoff allowance, rather than a fixed metre tolerance,
    // keeps very narrow fields and tiny polygon notches physically distinct.
    const error = Number.EPSILON * 4 * (Math.abs(edge.x * relative.y) + Math.abs(edge.y * relative.x));
    if (Math.abs(side) <= error && point.x >= Math.min(a.x, b.x) && point.x <= Math.max(a.x, b.x) && point.y >= Math.min(a.y, b.y) && point.y <= Math.max(a.y, b.y)) return true;
    if (a.y <= point.y && b.y > point.y && side > 0) winding++;
    if (a.y > point.y && b.y <= point.y && side < 0) winding--;
  }
  return winding !== 0;
}

function baseContains(field: ExperimentField, point: Vector): boolean {
  if (field.shape === 'mathematical') return false;
  if (field.shape === 'circle' || field.shape === 'ellipse') {
    const x = point.x / (field.width / 2), y = point.y / ((field.shape === 'circle' ? field.width : field.height) / 2);
    return x * x + y * y <= 1 + 4 * Number.EPSILON;
  }
  return polygonContains(fieldVertices(field), point);
}

function polygonFractions(points: Vector[], from: Vector, to: Vector): number[] {
  const delta = subtract(to, from), result: number[] = [];
  const lengthSquared = delta.x * delta.x + delta.y * delta.y;
  if (lengthSquared === 0) return result;
  for (let index = 0; index < points.length; index++) {
    const a = points[index], b = points[(index + 1) % points.length], edge = subtract(b, a), relative = subtract(a, from);
    const determinant = cross(delta, edge);
    if (determinant === 0) {
      if (cross(relative, delta) === 0) {
        result.push((relative.x * delta.x + relative.y * delta.y) / lengthSquared);
        const end = subtract(b, from);
        result.push((end.x * delta.x + end.y * delta.y) / lengthSquared);
      }
      continue;
    }
    const fraction = cross(relative, edge) / determinant, edgeFraction = cross(relative, delta) / determinant;
    if (edgeFraction >= 0 && edgeFraction <= 1) result.push(fraction);
  }
  return result;
}

function baseFractions(field: ExperimentField, from: Vector, to: Vector): number[] {
  if (field.shape === 'mathematical') return [];
  if (field.shape !== 'circle' && field.shape !== 'ellipse') return polygonFractions(fieldVertices(field), from, to);
  const rx = field.width / 2, ry = (field.shape === 'circle' ? field.width : field.height) / 2;
  const p = {x: from.x / rx, y: from.y / ry}, d = {x: (to.x - from.x) / rx, y: (to.y - from.y) / ry};
  const length = Math.hypot(d.x, d.y);
  if (length === 0 || !Number.isFinite(length)) return [];
  const ux = d.x / length, uy = d.y / length;
  const center = -(p.x * ux + p.y * uy) / length;
  const distance = p.x * uy - p.y * ux;
  if (Math.abs(distance) > 1) return [];
  const halfSpan = Math.sqrt((1 - distance) * (1 + distance)) / length;
  return [center - halfSpan, center + halfSpan];
}

export function compileFieldRegion(field: ExperimentField) {
  const conditions = field.conditions.map(condition => ({...condition, compiled: compileCondition(condition.expression)}));
  const localContains = (point: Vector, time: number, boundary = false) => {
    let contained = baseContains(field, point);
    conditions.forEach((condition, index) => {
      const value = boundary ? condition.compiled.evaluateBoundary(point, time) : condition.compiled.evaluate(point, time);
      if (field.shape === 'mathematical' && index === 0) contained = value;
      else if (condition.operation === 'intersection') contained = contained && value;
      else if (condition.operation === 'union') contained = contained || value;
      else contained = contained && !value;
    });
    return contained;
  };
  const contains = (point: Vector, time = 0) => field.enabled && localContains(localPoint(field, point), time);
  return {contains, boundaryFractions: (from: Vector, to: Vector, time = 0, endTime = time) => {
    if (!field.enabled) return [];
    const a = localPoint(field, from), b = localPoint(field, to);
    const candidates = uniqueFieldFractions([...baseFractions(field, a, b), ...conditions.flatMap(condition => condition.compiled.boundaryFractions(a, b, time, endTime))]);
    if (!conditions.length) return candidates;
    const at = (fraction: number, boundary = false) => localContains({x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction}, time + (endTime - time) * fraction, boundary);
    return candidates.filter((fraction, index) => {
      const before = at((fraction + (candidates[index - 1] ?? Math.min(0, fraction - .01))) / 2);
      const after = at((fraction + (candidates[index + 1] ?? Math.max(1, fraction + .01))) / 2);
      return before !== after || at(fraction, true) !== before;
    });
  }};
}

export function fieldContains(field: ExperimentField, point: Vector, time = 0): boolean {
  try { return compileFieldRegion(field).contains(point, time); } catch { return false; }
}

/** Exact straight-line intersections for all preset/polygon outlines. General
 * mathematical expressions use the expression parser's documented numeric fallback. */
export function fieldBoundaryFractions(field: ExperimentField, from: Vector, to: Vector, time = 0, endTime = time): number[] {
  try { return compileFieldRegion(field).boundaryFractions(from, to, time, endTime); } catch { return []; }
}
