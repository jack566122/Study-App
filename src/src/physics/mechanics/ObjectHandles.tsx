import {localBounds, localToWorld} from './shapeGeometry';
import {objectHandles, type ObjectHandle} from './objectEditing';
import type {ExperimentObject, Vector} from './scene';

export function ObjectHandles({object, scale, onNudge}: {
  object: ExperimentObject; scale: number; onNudge: (handle: ObjectHandle, delta: Vector) => void;
}) {
  const handles = objectHandles(object, scale), bounds = localBounds(object);
  return <g data-object-controls={object.id} className="mechanics-object-controls">
    {handles.map(handle => {
      const actual = localToWorld(object, handle.point);
      const rotation = handle.kind === 'rotate';
      const displayed = {...handle.point};
      if (handle.kind === 'size') {
        displayed.x += (handle.sx ?? 0) * Math.max(0, 36 / scale - object.width) / 2;
        displayed.y += (handle.sy ?? 0) * Math.max(0, 36 / scale - object.height) / 2;
      } else if (handle.kind === 'radius' && ['point', 'particle', 'circle'].includes(object.kind)) {
        const factor = Math.max(1, 22 / scale / object.radius);
        displayed.x *= factor; displayed.y *= factor;
      }
      const p = localToWorld(object, displayed);
      const base = localToWorld(object, {x: handle.point.x, y: bounds.maxY});
      const hit = Math.min(18, Math.max(9, Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * scale * .27));
      return <g key={handle.id} data-object-handle={handle.id} data-edit-object={object.id}
        role="button" aria-label={handle.label} tabIndex={0} className="mechanics-object-control"
        onKeyDown={event => {
          const delta: Record<string, Vector> = {ArrowRight: {x: 1, y: 0}, ArrowLeft: {x: -1, y: 0}, ArrowUp: {x: 0, y: 1}, ArrowDown: {x: 0, y: -1}};
          if (delta[event.key]) {event.preventDefault(); event.stopPropagation(); onNudge(handle, delta[event.key]);}
        }}>
        {rotation && <path d={`M${base.x} ${base.y}L${p.x} ${p.y}`} className="mechanics-control-stem" vectorEffect="non-scaling-stroke"/>}
        {!rotation && (actual.x !== p.x || actual.y !== p.y) && <path d={`M${actual.x} ${actual.y}L${p.x} ${p.y}`} className="mechanics-control-stem" vectorEffect="non-scaling-stroke"/>}
        <circle cx={p.x} cy={p.y} r={(rotation ? 20 : hit) / scale} fill="transparent"/>
        <circle cx={p.x} cy={p.y} r={(rotation ? 8 : 4.5) / scale} className="mechanics-control-dot" vectorEffect="non-scaling-stroke"/>
        {rotation && <g transform={`translate(${p.x} ${p.y}) scale(${1 / scale} ${-1 / scale})`} pointerEvents="none">
          <path d="M3 1a3.2 3.2 0 1 1-1-3M2-4v3h3" className="mechanics-control-arrow"/>
        </g>}
      </g>;
    })}
  </g>;
}
