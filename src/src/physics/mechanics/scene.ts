import {rotatedBounds} from './shapeGeometry';
import {isValidConnections, type ExperimentConnection} from './connections';
import {gridSpacing} from './view';
import {arcPlatformSweep, defaultArcEnd, defaultArcStart} from './arcPlatform';
import {forceScaleLimits, type ForceView} from './forceAnalysis';
import {isModelColor} from './modelColors';
import {validItemNumber} from './itemNumbers';
import {validField, type ExperimentField} from './fields';

export type Vector = {x: number; y: number};
export type ObjectKind = 'point' | 'particle' | 'box' | 'circle' | 'platform' | 'wall' | 'ramp' | 'arc' | 'arcPlatform';

export const objectLabels: Record<ObjectKind, string> = {
  point: '质点', particle: '质点小球', box: '刚体物块', circle: '刚体小球',
  platform: '地面', wall: '墙面', ramp: '斜面', arc: '圆弧面', arcPlatform: '圆弧台',
};

export type ExperimentObject = {
  id: string;
  number?: number;
  color?: string;
  kind: ObjectKind;
  x: number;
  y: number;
  angle: number;
  width: number;
  height: number;
  radius: number;
  mass: number;
  charge?: number;
  vx: number;
  vy: number;
  angularVelocity: number;
  friction: number;
  restitution: number;
  arcAngle?: number;
  arcStart?: number;
  arcEnd?: number;
  arcPadding?: number;
};

export type ExperimentScene = {
  version: 1;
  gravity: number;
  gravityEnabled?: boolean;
  gravityAngle: number;
  ground: boolean;
  groundFriction?: number;
  groundRestitution?: number;
  snap: boolean;
  grid: boolean;
  objects: ExperimentObject[];
  fields?: ExperimentField[];
  connections?: ExperimentConnection[];
  nextItemNumber?: number;
  readouts?: string[];
  forceScale?: number;
  forceAnalysis?: Record<string, ForceView>;
};

export type NumericObjectField = Exclude<keyof ExperimentObject, 'id' | 'kind' | 'number' | 'color'>;
export type ObjectPatch = Partial<Pick<ExperimentObject, NumericObjectField>>;
export const objectLimits: Record<NumericObjectField, readonly [number, number]> = {
  x: [-1e9, 1e9], y: [-1e9, 1e9], angle: [-36000, 36000],
  width: [1e-9, 1e9], height: [1e-9, 1e9], radius: [1e-9, 1e9], mass: [0.001, 1000],
  charge: [-1e9, 1e9],
  vx: [-100, 100], vy: [-100, 100], angularVelocity: [-3600, 3600],
  arcPadding: [1e-9, 1e9], friction: [0, 2], restitution: [0, 1], arcAngle: [10, 170], arcStart: [0, 360], arcEnd: [0, 360],
};
export const gravityLimits = [0, 100] as const;
export const maxObjects = 120;
export const groundHalfWidth = 1e9;
export const defaultGroundFriction = .55;
export const defaultGroundRestitution = 1;
export const toRadians = Math.PI / 180;

export function createScene(): ExperimentScene {
  return {version: 1, gravity: 9.81, gravityEnabled: true, gravityAngle: -90, ground: true, snap: true, grid: true, objects: [], connections: []};
}

export function isDynamic(kind: ObjectKind) {
  return kind === 'point' || kind === 'particle' || kind === 'box' || kind === 'circle';
}

export function isRound(kind: ObjectKind) {
  return kind === 'point' || kind === 'particle' || kind === 'circle';
}

export function rotates(kind: ObjectKind) {
  return kind !== 'point' && kind !== 'particle';
}

export function worldGravity(scene: Pick<ExperimentScene, 'gravity' | 'gravityAngle' | 'gravityEnabled'>): Vector {
  if (scene.gravityEnabled === false) return {x: 0, y: 0};
  const direction = scene.gravityAngle * toRadians;
  const component = (value: number) => Math.abs(value) < 1e-12 ? 0 : value;
  return {x: component(scene.gravity * Math.cos(direction)), y: component(scene.gravity * Math.sin(direction))};
}

export function boundedNumber(value: unknown, [low, high]: readonly [number, number]): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;
}

export function placementPosition(position: Vector, snap: boolean, scale = 54): Vector {
  const tolerance = Math.min(.16, 8 / scale);
  const coordinate = (value: number) => {
    const step = gridSpacing(scale);
    const integer = Math.round(value / step) * step;
    const placed = snap && Math.abs(integer - value) <= tolerance ? integer : value;
    return Math.max(-1e9, Math.min(1e9, placed)) || 0;
  };
  return {x: coordinate(position.x), y: coordinate(position.y)};
}

function edgeSnap(position: number, min: number, max: number, tolerance: number, step: number) {
  const minShift = Math.round((position + min) / step) * step - position - min;
  const maxShift = Math.round((position + max) / step) * step - position - max;
  const shift = Math.abs(minShift) <= Math.abs(maxShift) ? minShift : maxShift;
  return Math.abs(shift) <= tolerance ? position + shift : position;
}

export function objectPlacement(object: ExperimentObject, position: Vector, snap: boolean, ground: boolean, scale = 54): Vector {
  const bounds = rotatedBounds(object);
  const step = gridSpacing(scale);
  const tolerance = Math.min(step * .16, 8 / scale);
  const x = snap ? edgeSnap(position.x, bounds.minX, bounds.maxX, tolerance, step) : position.x;
  let y = snap ? edgeSnap(position.y, bounds.minY, bounds.maxY, tolerance, step) : position.y;
  const bottom = y + bounds.minY;
  if (ground && Math.abs(position.x) <= groundHalfWidth) {
    // Magnetic ground contact acts on the actual lower shape edge, including static terrain.
    if (snap && Math.abs(bottom) <= tolerance) y = -bounds.minY;
    if (position.y >= 0 && y + bounds.minY < 0) y = -bounds.minY;
  }
  return placementPosition({x, y}, false);
}

export function placeObject(kind: ObjectKind, position: Vector, snap: boolean, id: string, ground = false, scale = 54): ExperimentObject {
  const object: ExperimentObject = {
    id, kind, x: 0, y: 0, angle: 0,
    width: kind === 'platform' ? 5 : kind === 'wall' ? 0.28 : kind === 'ramp' ? 4 : 1,
    height: kind === 'wall' ? 4 : kind === 'platform' ? 0.28 : kind === 'ramp' ? 2 : 1,
    radius: kind === 'point' ? 0.05 : kind === 'arc' || kind === 'arcPlatform' ? 2 : 0.5,
    mass: 1, vx: 0, vy: 0, angularVelocity: 0, friction: 0.35, restitution: 0,
    ...(kind === 'arc' ? {arcAngle: 90} : {}),
    ...(kind === 'arcPlatform' ? {arcStart: defaultArcStart, arcEnd: defaultArcEnd, arcPadding: .5 * gridSpacing(scale)} : {}),
  };
  const unit = gridSpacing(scale);
  object.width *= unit; object.height *= unit; object.radius *= unit;
  return {...object, ...objectPlacement(object, position, snap, ground, scale)};
}

function validArcPlatformAngles(start: unknown, end: unknown) {
  return boundedNumber(start, objectLimits.arcStart) && boundedNumber(end, objectLimits.arcEnd) && arcPlatformSweep(start, end) > 0;
}

export function updateObject(object: ExperimentObject, changes: ObjectPatch, ground = false) {
  if (!Object.entries(changes).every(([key, value]) => {
    const limits = objectLimits[key as NumericObjectField];
    return !!limits && boundedNumber(value, limits);
  })) return null;
  const next = {...object, ...changes};
  if (next.kind !== 'arcPlatform') return next;
  if (!validArcPlatformAngles(next.arcStart, next.arcEnd)) return null;
  const reshaped = changes.radius !== undefined || changes.angle !== undefined || changes.arcStart !== undefined || changes.arcEnd !== undefined || changes.arcPadding !== undefined;
  if (ground && reshaped && changes.y === undefined && Math.abs(next.x) <= groundHalfWidth) {
    const previousBottom = object.y + rotatedBounds(object).minY;
    const nextBottom = rotatedBounds(next).minY;
    if (Math.abs(previousBottom) <= 1e-9 || next.y + nextBottom < 0 && previousBottom >= 0) next.y = -nextBottom || 0;
  }
  return next;
}

type UnknownRecord = Record<string, unknown>;
export function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isExperimentScene(value: unknown): value is ExperimentScene {
  if (!isRecord(value) || value.version !== 1 || !boundedNumber(value.gravity, gravityLimits)
    || (value.fields !== undefined && (!Array.isArray(value.fields) || value.fields.length > 48 || !value.fields.every(validField)))
    || (value.gravityEnabled !== undefined && typeof value.gravityEnabled !== 'boolean')
    || !boundedNumber(value.gravityAngle, objectLimits.angle) || typeof value.ground !== 'boolean'
    || typeof value.snap !== 'boolean' || typeof value.grid !== 'boolean'
    || (value.groundFriction !== undefined && !boundedNumber(value.groundFriction, objectLimits.friction))
    || (value.groundRestitution !== undefined && !boundedNumber(value.groundRestitution, objectLimits.restitution))
    || (value.nextItemNumber !== undefined && !validItemNumber(value.nextItemNumber))
    || (value.forceScale !== undefined && !boundedNumber(value.forceScale, forceScaleLimits))
    || (value.forceAnalysis !== undefined && (!isRecord(value.forceAnalysis) || Object.keys(value.forceAnalysis).length > maxObjects
      || !Object.values(value.forceAnalysis).every(item => isRecord(item) && typeof item.enabled === 'boolean' && typeof item.resultant === 'boolean'
        && (item.values === undefined || typeof item.values === 'boolean') && (item.leverArm === undefined || typeof item.leverArm === 'boolean'))))
    || (value.readouts !== undefined && (!Array.isArray(value.readouts) || !value.readouts.every(item => typeof item === 'string' && item.length <= 160)))
    || !Array.isArray(value.objects) || value.objects.length > maxObjects) return false;
  const ids = new Set<string>();
  const validObjects = value.objects.every(object => {
    if (!isRecord(object) || typeof object.id !== 'string' || !object.id || ids.has(object.id)
      || typeof object.kind !== 'string' || !Object.hasOwn(objectLabels, object.kind)
      || (object.color !== undefined && !isModelColor(object.color))
      || (object.number !== undefined && !validItemNumber(object.number))
      || !Object.entries(objectLimits).every(([key, limits]) =>
        ['charge', 'arcAngle', 'arcStart', 'arcEnd', 'arcPadding'].includes(key) && object[key] === undefined || boundedNumber(object[key], limits))
      || object.kind === 'arcPlatform' && !validArcPlatformAngles(object.arcStart, object.arcEnd)) return false;
    ids.add(object.id);
    return true;
  });
  if (!validObjects || value.connections !== undefined && !isValidConnections(value.connections, value.objects as ExperimentObject[])) return false;
  for (const connection of (value.connections ?? []) as ExperimentConnection[]) ids.add(connection.id);
  for (const field of (value.fields ?? []) as ExperimentField[]) {
    if (ids.has(field.id)) return false;
    ids.add(field.id);
  }
  const numbers = [...value.objects, ...((value.connections ?? []) as ExperimentConnection[]), ...((value.fields ?? []) as ExperimentField[])].flatMap(item => item.number === undefined ? [] : [item.number as number]);
  return new Set(numbers).size === numbers.length && (value.nextItemNumber === undefined || numbers.every(number => number < Number(value.nextItemNumber)));
}
