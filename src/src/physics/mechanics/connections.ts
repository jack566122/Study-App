import {boundedNumber, isDynamic, isRecord, toRadians, type ExperimentObject, type Vector} from './scene';
import {closestBodyPoint} from './placement';
import {worldToLocal} from './shapeGeometry';
import {isModelColor} from './modelColors';
import {validItemNumber} from './itemNumbers';

export type ConnectionKind = 'spring' | 'rope' | 'rod';
export type ConnectionAnchor = Vector & {bodyId: string | null};
export type ExperimentConnection = {
  id: string;
  number?: number;
  color?: string;
  kind: ConnectionKind;
  a: ConnectionAnchor;
  b: ConnectionAnchor;
  length: number;
  stiffness: number;
  damping: number;
  // When true, B is a massless free tip (not a joint). If A is attached,
  // both coordinates use A's body frame so the free connector follows that body.
  freeEnd?: boolean;
  // Optional for experiments saved before suspension editing was introduced.
  angle?: number;
  fixed?: boolean;
};

export const connectionLabels: Record<ConnectionKind, string> = {spring: '弹簧', rope: '轻绳', rod: '轻杆'};
export const maxConnections = 120;
export const connectionLimits = {
  length: [1e-9, 1e9], stiffness: [0.01, 10000], damping: [0, 1000], anchor: [-1e9, 1e9],
} as const;

export function connectionWorldPoint(anchor: ConnectionAnchor, objects: ExperimentObject[]): Vector | null {
  if (anchor.bodyId === null) return {x: anchor.x, y: anchor.y};
  const body = objects.find(object => object.id === anchor.bodyId);
  if (!body) return null;
  const angle = body.angle * toRadians;
  return {
    x: body.x + anchor.x * Math.cos(angle) - anchor.y * Math.sin(angle),
    y: body.y + anchor.x * Math.sin(angle) + anchor.y * Math.cos(angle),
  };
}

export function isValidConnections(value: unknown, objects: ExperimentObject[]): value is ExperimentConnection[] {
  if (!Array.isArray(value) || value.length > maxConnections) return false;
  const ids = new Set<string>();
  const dynamic = (anchor: ConnectionAnchor) => objects.some(object => object.id === anchor.bodyId && isDynamic(object.kind));
  function validAnchor(anchor: unknown): anchor is ConnectionAnchor {
    return isRecord(anchor) && (anchor.bodyId === null || typeof anchor.bodyId === 'string' && objects.some(object => object.id === anchor.bodyId))
      && boundedNumber(anchor.x, connectionLimits.anchor) && boundedNumber(anchor.y, connectionLimits.anchor);
  }
  return value.every(connection => {
    if (!isRecord(connection) || typeof connection.id !== 'string' || !connection.id || ids.has(connection.id)
      || (connection.color !== undefined && !isModelColor(connection.color))
      || (connection.number !== undefined && !validItemNumber(connection.number))
      || typeof connection.kind !== 'string' || !Object.hasOwn(connectionLabels, connection.kind)
      || !validAnchor(connection.a) || !validAnchor(connection.b)
      || (connection.freeEnd !== undefined && typeof connection.freeEnd !== 'boolean')
      || (connection.fixed !== undefined && (typeof connection.fixed !== 'boolean' || connection.kind === 'spring' && connection.fixed))
      || (connection.angle !== undefined && !boundedNumber(connection.angle, [0, 360]))
      || (connection.freeEnd === true
        ? connection.a.bodyId !== connection.b.bodyId
          || connection.kind !== 'spring' && Math.abs(Math.hypot(connection.b.x - connection.a.x, connection.b.y - connection.a.y) - Number(connection.length)) > Math.max(1e-12, Number(connection.length) * 1e-7)
        : connection.a.bodyId === connection.b.bodyId || !(dynamic(connection.a) || dynamic(connection.b)))
      || !boundedNumber(connection.length, connectionLimits.length)
      || !boundedNumber(connection.stiffness, connectionLimits.stiffness)
      || !boundedNumber(connection.damping, connectionLimits.damping)) return false;
    ids.add(connection.id);
    return true;
  });
}

export function createHangingConnection(kind: ConnectionKind, point: Vector, length: number, id: string, angle = 270): ExperimentConnection {
  const unit = (component: number) => Math.abs(component) < 1e-14 ? 0 : component;
  return {id, kind, a: {bodyId: null, ...point}, b: {bodyId: null,
    x: point.x + unit(Math.cos(angle * toRadians)) * length, y: point.y + unit(Math.sin(angle * toRadians)) * length},
    length, angle, fixed: false, stiffness: 20, damping: 0, freeEnd: true};
}

export function resizeHangingConnection(connection: ExperimentConnection, point: Vector): ExperimentConnection {
  const dx = point.x - connection.a.x, dy = point.y - connection.a.y;
  const length = Math.max(connectionLimits.length[0], Math.min(connectionLimits.length[1], Math.hypot(dx, dy)));
  const distance = Math.hypot(dx, dy);
  return {...connection, length: connection.kind === 'spring' ? connection.length : length, b: {bodyId: connection.b.bodyId, x: connection.a.x + (distance ? dx / distance : 0) * length,
    y: connection.a.y + (distance ? dy / distance : -1) * length}};
}

export function withConnectionLength(connection: ExperimentConnection, length: number): ExperimentConnection {
  if (!connection.freeEnd || connection.kind === 'spring') return {...connection, length};
  const dx = connection.b.x - connection.a.x, dy = connection.b.y - connection.a.y;
  const distance = Math.hypot(dx, dy);
  return {...connection, length, b: {bodyId: connection.b.bodyId, x: connection.a.x + (distance ? dx / distance : 0) * length,
    y: connection.a.y + (distance ? dy / distance : -1) * length}};
}

export type AttachmentCandidate = {connectionId: string; bodyId: string; endpoint: 'a' | 'b'};

export function findHangingAttachment(body: ExperimentObject, connections: ExperimentConnection[], scale: number, objects: ExperimentObject[] = [body]) {
  let best: (AttachmentCandidate & {distance: number}) | null = null;
  const current = [...objects.filter(item => item.id !== body.id), body];
  for (const connection of connections) {
    for (const endpoint of ['a', 'b'] as const) {
      if (!(endpoint === 'b' && connection.freeEnd) && connection[endpoint].bodyId !== null) continue;
      const other = connection[endpoint === 'a' ? 'b' : 'a'].bodyId;
      if (other === body.id) continue;
      if (!(connection.freeEnd && endpoint === 'a') && !isDynamic(body.kind) && !current.some(item => item.id === other && isDynamic(item.kind))) continue;
      const point = connectionWorldPoint(connection[endpoint], current);
      if (!point) continue;
      const nearest = closestBodyPoint(body, point);
      const distance = Math.hypot(nearest.x - point.x, nearest.y - point.y) * scale;
      if (distance <= 14 && (!best || distance < best.distance)) best = {connectionId: connection.id, bodyId: body.id, endpoint, distance};
    }
  }
  return best;
}

export function attachHangingConnection(connection: ExperimentConnection, body: ExperimentObject, endpoint: 'a' | 'b' = 'b', objects: ExperimentObject[] = [body]) {
  const point = connectionWorldPoint(connection[endpoint], objects)!;
  const nearest = closestBodyPoint(body, point);
  const moved = {...body, x: body.x + point.x - nearest.x, y: body.y + point.y - nearest.y};
  const attached = {bodyId: body.id, ...worldToLocal(moved, point)};
  if (endpoint === 'a' && connection.freeEnd) {
    const tip = connectionWorldPoint(connection.b, objects)!;
    return {body: moved, connection: {...connection, a: attached,
      b: {bodyId: body.id, ...worldToLocal(moved, tip)}}};
  }
  return {body: moved, connection: {...connection, [endpoint]: attached, freeEnd: false}};
}

export function createConnection(kind: ConnectionKind, a: ConnectionAnchor, b: ConnectionAnchor, objects: ExperimentObject[], id: string): ExperimentConnection | null {
  const start = connectionWorldPoint(a, objects);
  const end = connectionWorldPoint(b, objects);
  if (!start || !end) return null;
  const connection = {id, kind, a: {...a}, b: {...b}, length: Math.hypot(end.x - start.x, end.y - start.y), stiffness: 20, damping: 0};
  return isValidConnections([connection], objects) ? connection : null;
}
