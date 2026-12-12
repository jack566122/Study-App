import {connectionLimits, connectionWorldPoint, createHangingConnection, type ConnectionKind, type ExperimentConnection} from './connections';
import {toRadians, type ExperimentObject, type Vector} from './scene';
import {worldToLocal} from './shapeGeometry';
import {gridSpacing} from './view';

export type EndpointDrag = 'length' | 'angle';
export type HangingPatch = {origin?: Vector; length?: number; span?: number; angle?: number; fixed?: boolean};
export type HangingEdit = {connection: ExperimentConnection; object?: ExperimentObject};
export const normalizeAngle = (angle: number) => ((angle % 360) + 360) % 360;

/** Magnetic grid vertices, with a screen-space tolerance at every zoom level. */
export function snapConnectionPoint(point: Vector, snap: boolean, scale: number): Vector {
  const step = gridSpacing(scale), tolerance = Math.min(step * .16, 8 / scale);
  const coordinate = (value: number) => {
    const nearest = Math.round(value / step) * step;
    return Math.max(-1e9, Math.min(1e9, snap && Math.abs(nearest - value) <= tolerance ? nearest : value)) || 0;
  };
  return {x: coordinate(point.x), y: coordinate(point.y)};
}

export function connectionAngle(connection: ExperimentConnection, objects: ExperimentObject[]) {
  const a = connectionWorldPoint(connection.a, objects), b = connectionWorldPoint(connection.b, objects);
  return a && b && Math.hypot(b.x - a.x, b.y - a.y) > 1e-12
    ? normalizeAngle(Math.atan2(b.y - a.y, b.x - a.x) / toRadians) : connection.angle ?? 270;
}

export function endpointDragMode(connection: ExperimentConnection, objects: ExperimentObject[], movement: Vector): EndpointDrag {
  const angle = connectionAngle(connection, objects) * toRadians;
  const radial = movement.x * Math.cos(angle) + movement.y * Math.sin(angle);
  const tangential = -movement.x * Math.sin(angle) + movement.y * Math.cos(angle);
  return Math.abs(radial) >= Math.abs(tangential) ? 'length' : 'angle';
}

export function createHangingFromPoints(kind: ConnectionKind, a: Vector, b: Vector, id: string) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < connectionLimits.length[0] || length > connectionLimits.length[1]) return null;
  return {...createHangingConnection(kind, a, length, id, normalizeAngle(Math.atan2(b.y - a.y, b.x - a.x) / toRadians)), b: {bodyId: null, ...b}};
}

/** Preserve the local attachment; move its body when an authored endpoint changes. */
export function editHangingConnection(connection: ExperimentConnection, objects: ExperimentObject[], patch: HangingPatch): HangingEdit {
  if (connection.a.bodyId !== null) {
    if (!connection.freeEnd) return {connection};
    const body = objects.find(item => item.id === connection.a.bodyId);
    if (!body) return {connection};
    const a = connectionWorldPoint(connection.a, objects)!, b = connectionWorldPoint(connection.b, objects)!;
    const edit = editHangingConnection({...connection, a: {bodyId: null, ...a}, b: {bodyId: null, ...b}}, objects, {...patch, origin: undefined});
    return {connection: {...edit.connection, a: connection.a, b: {bodyId: body.id, ...worldToLocal(body, edit.connection.b)}}};
  }
  const a = connectionWorldPoint(connection.a, objects)!, b = connectionWorldPoint(connection.b, objects)!;
  const origin = patch.origin ?? a;
  const angle = normalizeAngle(patch.angle ?? (connection.fixed ? connection.angle ?? connectionAngle(connection, objects) : connectionAngle(connection, objects)));
  const length = patch.length ?? connection.length;
  const span = connection.kind === 'spring' ? patch.span ?? Math.hypot(b.x - a.x, b.y - a.y) : connection.kind !== 'rod' && !connection.freeEnd && patch.length === undefined
    ? Math.hypot(b.x - a.x, b.y - a.y) : length;
  // Moving the suspension translates a slack rope as well; it must not become taut.
  const target = patch.span === undefined && (connection.kind === 'spring' || patch.length === undefined) && patch.angle === undefined
    ? {x: b.x + origin.x - a.x, y: b.y + origin.y - a.y}
    : {x: origin.x + span * Math.cos(angle * toRadians), y: origin.y + span * Math.sin(angle * toRadians)};
  const next = {...connection, a: {bodyId: null, ...origin}, length, angle, fixed: patch.fixed ?? connection.fixed ?? false};
  if (connection.freeEnd) return {connection: {...next, b: {bodyId: null, ...target}}};
  const body = objects.find(item => item.id === connection.b.bodyId);
  return {connection: next, object: body && {...body, x: body.x + target.x - b.x, y: body.y + target.y - b.y}};
}

/** Apply one drag movement without changing the other degree of freedom. */
export function dragHangingConnection(connection: ExperimentConnection, objects: ExperimentObject[], mode: 'anchor' | EndpointDrag, start: Vector, point: Vector): HangingEdit {
  const a = connectionWorldPoint(connection.a, objects)!;
  const movement = {x: point.x - start.x, y: point.y - start.y};
  if (mode === 'anchor') return editHangingConnection(connection, objects, {origin: {x: a.x + movement.x, y: a.y + movement.y}});
  const angle = connectionAngle(connection, objects);
  const radians = angle * toRadians;
  const direction = {x: Math.cos(radians), y: Math.sin(radians)};
  if (mode === 'length') {
    const delta = movement.x * direction.x + movement.y * direction.y;
    const b = connectionWorldPoint(connection.b, objects)!;
    const base = connection.kind === 'spring' ? Math.hypot(b.x - a.x, b.y - a.y) : connection.length;
    const value = Math.max(connectionLimits.length[0], Math.min(connectionLimits.length[1], Number((base + delta).toPrecision(9))));
    return editHangingConnection(connection, objects, connection.kind === 'spring' ? {span: value} : {length: value});
  }
  // Apply the change in the pointer's bearing, without snapping the endpoint to the finger.
  const from = {x: start.x - a.x, y: start.y - a.y};
  const to = {x: point.x - a.x, y: point.y - a.y};
  if (Math.hypot(from.x, from.y) < 1e-12 || Math.hypot(to.x, to.y) < 1e-12) return {connection};
  const turn = Math.atan2(from.x * to.y - from.y * to.x, from.x * to.x + from.y * to.y);
  return editHangingConnection(connection, objects, {angle: Math.round((angle + turn / toRadians) * 10000) / 10000});
}
