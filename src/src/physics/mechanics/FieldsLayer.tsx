import {memo, useMemo} from 'react';
import {compileField, fieldLabels, type ExperimentField} from './fields';
import {fieldPath} from './fieldGeometry';
import type {Vector} from './scene';
import './fields.css';

export type FieldViewBounds = {minX: number; maxX: number; minY: number; maxY: number};
export type FieldsLayerProps = {
  fields: ExperimentField[]; selected: string | null; scale: number; time: number;
  bounds?: FieldViewBounds; onSelect?: (id: string) => void;
};
const finite = (value: number) => Number.isFinite(value) ? value : 0;
const coord = (value: number) => Number(finite(value).toFixed(6));
const pointText = (point: Vector) => `${coord(point.x)} ${coord(point.y)}`;

function localBounds(field: ExperimentField): FieldViewBounds {
  if ((field.shape === 'polygon' || field.shape === 'freehand' || field.shape === 'triangle') && field.points.length > 0) {
    return {minX: Math.min(...field.points.map(point => point.x)), maxX: Math.max(...field.points.map(point => point.x)),
      minY: Math.min(...field.points.map(point => point.y)), maxY: Math.max(...field.points.map(point => point.y))};
  }
  const height = field.shape === 'circle' || field.shape === 'square' ? field.width
    : field.shape === 'equilateral' ? field.width * Math.sqrt(3) / 2 : field.height;
  return {minX: -field.width / 2, maxX: field.width / 2, minY: -height / 2, maxY: height / 2};
}

function toWorld(field: ExperimentField, point: Vector): Vector {
  const angle = field.angle * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
  return {x: field.x + point.x * cos - point.y * sin, y: field.y + point.x * sin + point.y * cos};
}

function worldBounds(field: ExperimentField): FieldViewBounds {
  const bounds = localBounds(field);
  const points = [
    toWorld(field, {x: bounds.minX, y: bounds.minY}), toWorld(field, {x: bounds.maxX, y: bounds.minY}),
    toWorld(field, {x: bounds.maxX, y: bounds.maxY}), toWorld(field, {x: bounds.minX, y: bounds.maxY}),
  ];
  return {minX: Math.min(...points.map(point => point.x)), maxX: Math.max(...points.map(point => point.x)),
    minY: Math.min(...points.map(point => point.y)), maxY: Math.max(...points.map(point => point.y))};
}

function visibleBounds(field: ExperimentField, viewport?: FieldViewBounds): FieldViewBounds {
  const expanded = field.shape === 'mathematical' || field.conditions.some(condition => condition.operation === 'union');
  if (expanded) return viewport ?? {minX: field.x - 16, maxX: field.x + 16, minY: field.y - 12, maxY: field.y + 12};
  const bounds = worldBounds(field);
  if (!viewport) return bounds;
  return {minX: Math.max(bounds.minX, viewport.minX), maxX: Math.min(bounds.maxX, viewport.maxX),
    minY: Math.max(bounds.minY, viewport.minY), maxY: Math.min(bounds.maxY, viewport.maxY)};
}

/** Display approximation only. Physics always uses compileField.contains. */
function sampleRegion(bounds: FieldViewBounds, scale: number, contains: (point: Vector) => boolean) {
  const width = bounds.maxX - bounds.minX, height = bounds.maxY - bounds.minY;
  if (!(width > 0 && height > 0)) return {fill: '', outline: ''};
  const cell = Math.max(12 / scale, Math.sqrt(width * height / 2200));
  const nx = Math.max(1, Math.ceil(width / cell)), ny = Math.max(1, Math.ceil(height / cell));
  const dx = width / nx, dy = height / ny;
  const vertices: Vector[][] = [], inside: boolean[][] = [];
  for (let y = 0; y <= ny; y++) {
    vertices[y] = []; inside[y] = [];
    for (let x = 0; x <= nx; x++) {
      const point = {x: bounds.minX + x * dx, y: bounds.minY + y * dy};
      vertices[y][x] = point; inside[y][x] = contains(point);
    }
  }
  const fills: string[] = [], outlines: string[] = [];
  function crossing(a: Vector, b: Vector, aInside: boolean) {
    let low = a, high = b;
    for (let i = 0; i < 5; i++) {
      const middle = {x: (low.x + high.x) / 2, y: (low.y + high.y) / 2};
      if (contains(middle) === aInside) low = middle; else high = middle;
    }
    return {x: (low.x + high.x) / 2, y: (low.y + high.y) / 2};
  }
  function triangle(points: Vector[], states: boolean[]) {
    const polygon: Vector[] = [], edge: Vector[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (states[i]) polygon.push(points[i]);
      if (states[i] !== states[j]) {
        const intersection = crossing(points[i], points[j], states[i]);
        polygon.push(intersection); edge.push(intersection);
      }
    }
    if (polygon.length >= 3) fills.push(`M${polygon.map(pointText).join('L')}Z`);
    if (edge.length === 2) outlines.push(`M${pointText(edge[0])}L${pointText(edge[1])}`);
  }
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const a = vertices[y][x], b = vertices[y][x + 1], c = vertices[y + 1][x + 1], d = vertices[y + 1][x];
    const va = inside[y][x], vb = inside[y][x + 1], vc = inside[y + 1][x + 1], vd = inside[y + 1][x];
    if (va && vb && vc && vd) fills.push(`M${pointText(a)}H${coord(b.x)}V${coord(c.y)}H${coord(d.x)}Z`);
    else if (va || vb || vc || vd) {triangle([a, b, c], [va, vb, vc]); triangle([a, c, d], [va, vc, vd]);}
    else {
      // A sub-cell island can miss every corner; keep its centre sample visible.
      const center = {x: (a.x + c.x) / 2, y: (a.y + c.y) / 2};
      if (contains(center)) {
        triangle([a, b, center], [false, false, true]); triangle([b, c, center], [false, false, true]);
        triangle([c, d, center], [false, false, true]); triangle([d, a, center], [false, false, true]);
      }
    }
  }
  return {fill: fills.join(''), outline: outlines.join('')};
}

function FieldControls({field, scale}: {field: ExperimentField; scale: number}) {
  const bounds = localBounds(field);
  const {minX, maxX, minY, maxY} = bounds;
  const midX = (minX + maxX) / 2, midY = (minY + maxY) / 2;
  const handles = [
    {id: 'nw', x: minX, y: maxY, label: '调整左上边界'}, {id: 'n', x: midX, y: maxY, label: '调整上边界'},
    {id: 'ne', x: maxX, y: maxY, label: '调整右上边界'}, {id: 'e', x: maxX, y: midY, label: '调整右边界'},
    {id: 'se', x: maxX, y: minY, label: '调整右下边界'}, {id: 's', x: midX, y: minY, label: '调整下边界'},
    {id: 'sw', x: minX, y: minY, label: '调整左下边界'}, {id: 'w', x: minX, y: midY, label: '调整左边界'},
    {id: 'rotate', x: midX, y: maxY + 30 / scale, label: '旋转场区域'},
  ];
  return <g data-field-controls={field.id} transform={`translate(${field.x} ${field.y}) rotate(${field.angle})`}>
    <rect x={minX} y={minY} width={maxX - minX} height={maxY - minY} className="mechanics-field-control-bounds" vectorEffect="non-scaling-stroke"/>
    <path d={`M${midX} ${maxY}v${30 / scale}`} className="mechanics-field-control-stem" vectorEffect="non-scaling-stroke"/>
    {handles.map(handle => <g key={handle.id} data-field-id={field.id} data-field-handle={handle.id}
      role="button" aria-label={handle.label} className="mechanics-field-control">
      <circle cx={handle.x} cy={handle.y} r={14 / scale} fill="transparent"/>
      <circle cx={handle.x} cy={handle.y} r={6 / scale} className="mechanics-field-control-dot" vectorEffect="non-scaling-stroke"/>
      {handle.id === 'rotate' && <path d={`M${handle.x - 2 / scale} ${handle.y - 2 / scale}a${3 / scale} ${3 / scale} 0 1 0 ${4 / scale} 0`}
        fill="none" stroke="currentColor" strokeWidth={1 / scale} pointerEvents="none"/>}
    </g>)}
  </g>;
}

const FieldLayer = memo(function FieldLayer({field, selected, scale, time, bounds, onSelect}: {
  field: ExperimentField; selected: boolean; scale: number; time: number; bounds?: FieldViewBounds; onSelect?: (id: string) => void;
}) {
  const compiled = useMemo(() => compileField(field.enabled ? field : {...field, enabled: true}), [field]);
  const approximate = field.shape === 'mathematical' || field.conditions.length > 0;
  const {minX, maxX, minY, maxY} = visibleBounds(field, bounds);
  const regionTime = field.conditions.some(condition => /\bt\b/i.test(condition.expression)) ? time : 0;
  const markingTime = field.conditions.some(condition => /\bt\b/i.test(condition.expression))
    || (field.kind === 'magneticField' ? [field.bz] : [field.fx, field.fy]).some(expression => /\bt\b/i.test(expression)) ? time : 0;
  const region = useMemo(() => approximate && !compiled.error
    ? sampleRegion({minX, maxX, minY, maxY}, scale, point => compiled.contains(point, regionTime)) : null,
  [compiled, approximate, minX, maxX, minY, maxY, scale, regionTime]);
  const path = useMemo(() => fieldPath(field), [field]);
  const markings = useMemo(() => {
    if (!field.visible || !field.markings || compiled.error || !(maxX > minX && maxY > minY)) return [];
    const width = maxX - minX, height = maxY - minY;
    const spacing = Math.max(48 / scale, Math.sqrt(width * height / 64));
    const nx = Math.max(1, Math.min(10, Math.floor(width / spacing))), ny = Math.max(1, Math.min(8, Math.floor(height / spacing)));
    const samples: {point: Vector; x: number; y: number; z: number; magnitude: number}[] = [];
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const point = {x: minX + width * (x + .5) / nx, y: minY + height * (y + .5) / ny};
      if (!compiled.contains(point, markingTime)) continue;
      const vector = compiled.vector(point, markingTime);
      if (![vector.x, vector.y, vector.z].every(Number.isFinite)) continue;
      samples.push({point, ...vector, magnitude: field.kind === 'magneticField' ? Math.abs(vector.z) : Math.hypot(vector.x, vector.y)});
    }
    return samples;
  }, [compiled, field.visible, field.markings, field.kind, minX, maxX, minY, maxY, scale, markingTime]);
  if (!field.visible && !selected) return null;
  const maxMagnitude = Math.max(0, ...markings.map(sample => sample.magnitude));
  const strokeWidth = (selected ? 1.7 : 1) / scale;
  return <g className="mechanics-field-region" data-field-id={field.id} data-selected={selected} data-enabled={field.enabled}
    style={{color: field.color}} onClick={onSelect ? () => onSelect(field.id) : undefined}>
    <title>{field.number ? `#${field.number} ` : ''}{fieldLabels[field.kind]}{!field.enabled ? ' · 已关闭' : ''}{compiled.error ? ` · ${compiled.error}` : ''}</title>
    {selected && !field.visible && <rect x={localBounds(field).minX} y={localBounds(field).minY}
      width={localBounds(field).maxX - localBounds(field).minX} height={localBounds(field).maxY - localBounds(field).minY}
      transform={`translate(${field.x} ${field.y}) rotate(${field.angle})`} fill="transparent"/>}
    {field.visible && <>
      {region ? <>
        <path d={region.fill} fill="currentColor" fillOpacity={field.opacity * (field.enabled ? 1 : .45)} stroke="none"/>
        <path d={region.outline} className="mechanics-field-outline" fill="none" strokeWidth={strokeWidth}/>
      </> : <path d={path} transform={`translate(${field.x} ${field.y}) rotate(${field.angle})`}
        className="mechanics-field-outline" fill="currentColor" fillOpacity={field.opacity * (field.enabled ? 1 : .45)} strokeWidth={strokeWidth}/>}
      <g className="mechanics-field-markings" opacity={field.enabled ? .82 : .35}>
        {markings.filter(sample => sample.magnitude > 1e-12).map((sample, index) => {
          const {point} = sample;
          if (field.kind === 'magneticField') {
            const radius = 4.5 / scale, diagonal = 2.2 / scale;
            return <g key={index}><circle cx={point.x} cy={point.y} r={radius} strokeWidth={1.2 / scale}/>
              {sample.z > 0 ? <circle cx={point.x} cy={point.y} r={1.3 / scale} style={{fill: 'currentColor', stroke: 'none'}}/>
                : <path d={`M${point.x - diagonal} ${point.y - diagonal}l${2 * diagonal} ${2 * diagonal}m${-2 * diagonal} 0l${2 * diagonal} ${-2 * diagonal}`} strokeWidth={1.2 / scale}/>}</g>;
          }
          const length = Math.min(28, 12 + 16 * Math.sqrt(sample.magnitude / maxMagnitude)) / scale;
          const ux = sample.x / sample.magnitude, uy = sample.y / sample.magnitude;
          const end = {x: point.x + ux * length / 2, y: point.y + uy * length / 2};
          const start = {x: point.x - ux * length / 2, y: point.y - uy * length / 2};
          const head = 4 / scale;
          return <path key={index} d={`M${pointText(start)}L${pointText(end)}M${coord(end.x - ux * head - uy * head * .6)} ${coord(end.y - uy * head + ux * head * .6)}L${pointText(end)}L${coord(end.x - ux * head + uy * head * .6)} ${coord(end.y - uy * head - ux * head * .6)}`}
            strokeWidth={1.3 / scale}/>;
        })}
      </g>
    </>}
    {selected && <FieldControls field={field} scale={scale}/>}
  </g>;
});

export function FieldsLayer({fields, selected, scale, time, bounds, onSelect}: FieldsLayerProps) {
  const safeScale = Math.max(.001, scale);
  return <g className="mechanics-fields-layer">{fields.map(field => <FieldLayer key={field.id} field={field}
    selected={field.id === selected} scale={safeScale} time={time} bounds={bounds} onSelect={onSelect}/>)}</g>;
}
