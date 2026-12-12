import type {Vector} from './scene';
import {compileExpression, validateExpression} from './fieldExpressions';
import {compileFieldRegion} from './fieldGeometry';

export type FieldKind = 'electricField' | 'magneticField' | 'forceField';
export const fieldLabels: Record<FieldKind, string> = {electricField: '电场', magneticField: '磁场', forceField: '力场'};
export function isFieldKind(value: string): value is FieldKind { return Object.hasOwn(fieldLabels, value); }
export type FieldShape = 'circle' | 'ellipse' | 'square' | 'rectangle' | 'equilateral' | 'triangle' | 'polygon' | 'freehand' | 'mathematical';
export type FieldCondition = {id: string; expression: string; operation: 'intersection' | 'union' | 'difference'};
export type ExperimentField = {
  id: string; number?: number; kind: FieldKind; shape: FieldShape;
  x: number; y: number; width: number; height: number; angle: number;
  points: Vector[]; conditions: FieldCondition[];
  fx: string; fy: string; bz: string;
  enabled: boolean; visible: boolean; markings: boolean; color: string; opacity: number;
};
const shapes: FieldShape[] = ['circle', 'ellipse', 'square', 'rectangle', 'equilateral', 'triangle', 'polygon', 'freehand', 'mathematical'];
const colors: Record<FieldKind, string> = {electricField: '#e5a027', magneticField: '#9473d8', forceField: '#2baf9e'};

export function createField(kind: FieldKind, point: Vector, id: string, step = 1): ExperimentField {
  const spacing = Number.isFinite(step) && step > 0 ? step : 1;
  return {id, kind, shape: 'rectangle', x: point.x, y: point.y, width: 4 * spacing, height: 3 * spacing,
    angle: 0, points: [], conditions: [], fx: '1', fy: '0', bz: '1',
    enabled: true, visible: true, markings: true, color: colors[kind], opacity: .16};
}

/** Structural validation preserves editable but temporarily invalid formulas on import. */
export function validField(value: unknown): value is ExperimentField {
  if (!value || typeof value !== 'object') return false;
  const field = value as Record<string, unknown>;
  if (typeof field.id !== 'string' || !field.id || typeof field.kind !== 'string' || !isFieldKind(field.kind) || !shapes.includes(field.shape as FieldShape)) return false;
  if (field.number !== undefined && (!Number.isSafeInteger(field.number) || (field.number as number) < 1 || (field.number as number) >= Number.MAX_SAFE_INTEGER)) return false;
  if (!['x', 'y', 'width', 'height', 'angle', 'opacity'].every(key => typeof field[key] === 'number' && Number.isFinite(field[key]))) return false;
  if ((field.width as number) <= 0 || (field.height as number) <= 0 || (field.opacity as number) < 0 || (field.opacity as number) > 1) return false;
  if (!['enabled', 'visible', 'markings'].every(key => typeof field[key] === 'boolean')) return false;
  if (!['fx', 'fy', 'bz'].every(key => typeof field[key] === 'string' && (field[key] as string).length <= 4000)) return false;
  if (typeof field.color !== 'string' || !/^#[\da-f]{6}$/i.test(field.color)) return false;
  if (!Array.isArray(field.points) || field.points.length > 4096 || !field.points.every(point => point && typeof point === 'object' && typeof point.x === 'number' && Number.isFinite(point.x) && typeof point.y === 'number' && Number.isFinite(point.y))) return false;
  return Array.isArray(field.conditions) && field.conditions.length <= 128 && field.conditions.every(condition => condition && typeof condition === 'object' && typeof condition.id === 'string' && typeof condition.expression === 'string' && condition.expression.length <= 4000 && ['intersection', 'union', 'difference'].includes(condition.operation));
}

export type CompiledField = {
  contains(point: Vector, time?: number): boolean;
  boundaryFractions(from: Vector, to: Vector, time?: number, endTime?: number): number[];
  vector(point: Vector, time?: number): {x: number; y: number; z: number};
  /** Ungated coefficients for solvers which freeze region membership during an integration step.
   * Runtime singularities throw so callers can report and disable the offending field. */
  rawVector(point: Vector, time?: number): {x: number; y: number; z: number};
  uniform: boolean; error?: string;
};

export function compileField(field: ExperimentField): CompiledField {
  const zero = () => ({x: 0, y: 0, z: 0});
  try {
    if (!validField(field)) throw new Error('场的数据无效');
    const region = compileFieldRegion(field);
    const expressions = field.kind === 'magneticField' ? [compileExpression(field.bz)] : [compileExpression(field.fx), compileExpression(field.fy)];
    const contains = (point: Vector, time = 0) => field.enabled && region.contains(point, time);
    const rawVector = (point: Vector, time = 0) => {
      const values = expressions.map(expression => expression.evaluate(point, time));
      if (!values.every(Number.isFinite)) throw new Error('场强表达式在当前位置或时间没有有限值');
      return field.kind === 'magneticField' ? {x: 0, y: 0, z: values[0]} : {x: values[0], y: values[1], z: 0};
    };
    return {contains, boundaryFractions: region.boundaryFractions, rawVector, uniform: expressions.every(expression => expression.uniform), vector: (point, time = 0) => {
      if (!contains(point, time)) return zero();
      try { return rawVector(point, time); } catch { return zero(); }
    }};
  } catch (error) {
    return {contains: () => false, boundaryFractions: () => [], vector: zero, rawVector: zero, uniform: true,
      error: error instanceof Error ? error.message : '场的表达式无效'};
  }
}

// Re-exported for consumers editing expressions alongside the field model.
export {validateExpression};
