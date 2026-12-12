import {isRound, objectLimits, rotates, type ExperimentObject, type Vector} from './scene';
import {localBounds, localToWorld, objectOutline, worldToLocal} from './shapeGeometry';
import {arcPlatformGeometry} from './arcPlatform';

export type ObjectHandle = {id: string; label: string; point: Vector; kind: 'size' | 'radius' | 'rotate' | 'arcStart' | 'arcEnd'; sx?: number; sy?: number};
const clamp = (n: number, limits: readonly [number, number]) => Math.max(limits[0], Math.min(limits[1], n));
const deg = 180 / Math.PI;
export const angleDifference = (a: number, b: number) => ((a - b + 540) % 360 + 360) % 360 - 180;

export function arcGeometry(object: ExperimentObject) {
  if (object.kind === 'arcPlatform') return arcPlatformGeometry(object);
  return {center: {x: 0, y: object.radius}, arc: objectOutline(object)};
}

export function objectHandles(object: ExperimentObject, scale: number): ObjectHandle[] {
  const bounds = localBounds(object);
  const handles: ObjectHandle[] = [];
  if (isRound(object.kind)) {
    for (const [id, sx, sy] of [['e', 1, 0], ['n', 0, 1], ['w', -1, 0], ['s', 0, -1]] as const)
      handles.push({id, kind: 'radius', label: '调整半径', point: {x: sx * object.radius, y: sy * object.radius}});
  } else if (object.kind === 'arcPlatform' || object.kind === 'arc') {
    const {arc} = arcGeometry(object);
    handles.push({id: 'radius', kind: 'radius', label: '调整圆弧半径', point: arc[Math.floor(arc.length / 2)]});
    handles.push({id: 'arcEnd', kind: 'arcEnd', label: '调整圆弧结束角', point: arc[arc.length - 1]});
    if (object.kind === 'arcPlatform') handles.push({id: 'arcStart', kind: 'arcStart', label: '调整圆弧起始角', point: arc[0]});
  } else {
    const positions = object.kind === 'ramp'
      ? [['sw', -1, -1], ['s', 0, -1], ['se', 1, -1], ['e', 1, 0], ['ne', 1, 1]] as const
      : [['sw', -1, -1], ['s', 0, -1], ['se', 1, -1], ['e', 1, 0], ['ne', 1, 1], ['n', 0, 1], ['nw', -1, 1], ['w', -1, 0]] as const;
    for (const [id, sx, sy] of positions) handles.push({id, kind: 'size', sx, sy,
      label: sx && sy ? '调整宽高' : sx ? '调整宽度' : '调整高度', point: {x: sx * object.width / 2, y: sy * object.height / 2}});
  }
  if (rotates(object.kind)) handles.push({id: 'rotate', kind: 'rotate', label: '旋转物体',
    point: {x: (bounds.minX + bounds.maxX) / 2, y: bounds.maxY + 32 / scale}});
  return handles;
}

/** Edits are derived from the pointer-down snapshot, never accumulated pixel deltas.
 * A rectangle's opposite edge/corner is an invariant, including after rotation.
 */
export function editObject(object: ExperimentObject, handle: ObjectHandle | null, from: Vector, to: Vector): ExperimentObject {
  if (!handle) return {...object, x: object.x + to.x - from.x, y: object.y + to.y - from.y};
  const a = worldToLocal(object, from), b = worldToLocal(object, to);
  if (handle.kind === 'size') {
    const sx = handle.sx ?? 0, sy = handle.sy ?? 0;
    const width = sx ? clamp(object.width + sx * (b.x - a.x), objectLimits.width) : object.width;
    const height = sy ? clamp(object.height + sy * (b.y - a.y), objectLimits.height) : object.height;
    const centre = localToWorld(object, {x: sx * (width - object.width) / 2, y: sy * (height - object.height) / 2});
    return {...object, ...centre, width, height};
  }
  if (handle.kind === 'rotate') {
    const pivot = {x: 0, y: 0};
    const angle = object.angle + angleDifference(Math.atan2(b.y - pivot.y, b.x - pivot.x) * deg, Math.atan2(a.y, a.x) * deg);
    return {...object, angle: clamp(angle, objectLimits.angle)};
  }
  if (handle.kind === 'arcStart' || handle.kind === 'arcEnd') {
    const {center} = arcGeometry(object);
    const theta = Math.atan2(handle.point.y + b.y - a.y - center.y, handle.point.x + b.x - a.x - center.x) * deg;
    if (object.kind === 'arc') return {...object, arcAngle: clamp(theta + 90, objectLimits.arcAngle)};
    const value = ((theta % 360) + 360) % 360;
    const other = handle.kind === 'arcStart' ? object.arcEnd ?? 360 : object.arcStart ?? 270;
    if (Math.abs(angleDifference(value, other)) < 1) return object;
    const next = {...object, [handle.kind]: value};
    const oldCenter = localToWorld(object, center), nextCenter = localToWorld(next, arcGeometry(next).center);
    return {...next, x: next.x + oldCenter.x - nextCenter.x, y: next.y + oldCenter.y - nextCenter.y};
  }
  if (isRound(object.kind)) {
    const length = Math.hypot(handle.point.x, handle.point.y);
    const delta = ((b.x - a.x) * handle.point.x + (b.y - a.y) * handle.point.y) / length;
    return {...object, radius: clamp(object.radius + delta, objectLimits.radius)};
  }
  // A radial handle on an arc includes the change in its authored origin/bounds.
  // Differentiate that exact same handle, so the drawn radius follows the finger.
  const epsilon = object.radius * .001;
  const probe = objectHandles({...object, radius: object.radius + epsilon}, 54).find(item => item.id === handle.id)!;
  const dx = (probe.point.x - handle.point.x) / epsilon, dy = (probe.point.y - handle.point.y) / epsilon;
  const delta = ((b.x - a.x) * dx + (b.y - a.y) * dy) / (dx * dx + dy * dy);
  return {...object, radius: clamp(object.radius + delta, objectLimits.radius)};
}
