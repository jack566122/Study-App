import {connectionWorldPoint, type ExperimentConnection} from './connections';
import type {ExperimentObject} from './scene';

/** Drag targets centered on the connection's physical anchors. */
export function ConnectionHandles({connection, objects, scale, onNudge}: {
  connection: ExperimentConnection; objects: ExperimentObject[]; scale: number;
  onNudge: (delta: number, vertical: boolean) => void;
}) {
  if (connection.a.bodyId !== null && !connection.freeEnd) return null;
  const a = connectionWorldPoint(connection.a, objects)!;
  const b = connectionWorldPoint(connection.b, objects)!;
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  return <g className="mechanics-connection-handles" data-handle-connection={connection.id}>
    {connection.a.bodyId === null && <circle className="mechanics-connection-handle" cx={a.x} cy={a.y} r={22 / scale} fill="transparent"/>}
    <g className="mechanics-connection-handle" data-connection-handle="endpoint"
      role="button" aria-label="拖动终点" tabIndex={0} transform={`translate(${b.x} ${b.y})`}
      onKeyDown={event => {
        const delta = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
        if (delta) { event.preventDefault(); event.stopPropagation(); onNudge(delta, event.key === 'ArrowUp' || event.key === 'ArrowDown'); }
      }}>
      <circle r={Math.min(22 / scale, span / 2)} fill="transparent"/>
      <circle className="mechanics-endpoint-ring" r={6 / scale} vectorEffect="non-scaling-stroke"/>
    </g>
  </g>;
}
