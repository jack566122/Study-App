import {connectionWorldPoint, type ConnectionAnchor, type ExperimentConnection} from './connections';
import type {ExperimentObject, Vector} from './scene';
import {connectionPath, ConnectionSurface} from './ConnectionSurface';

export function ConnectionsLayer({connections, objects, selected, scale, pending, pointer, materials}: {
  connections: ExperimentConnection[]; objects: ExperimentObject[]; selected: string | null;
  scale: number; pending: ConnectionAnchor | null; pointer: Vector | null; materials: string;
}) {
  const start = pending && connectionWorldPoint(pending, objects);
  return <g className="mechanics-connections">
    {connections.map(connection => {
      const a = connectionWorldPoint(connection.a, objects);
      const b = connectionWorldPoint(connection.b, objects);
      if (!a || !b) return null;
      const path = connectionPath(connection.kind, a, b, connection.length);
      return <g key={connection.id} data-connection-id={connection.id} data-kind={connection.kind}
        data-number={connection.number}
        data-selected={selected === connection.id} data-free-end={connection.freeEnd || undefined} data-length={connection.length} data-endpoints={[a.x, a.y, b.x, b.y].join(',')}>
        <path className="mechanics-connection-hit" d={path} strokeWidth={18 / scale}/>
        <ConnectionSurface kind={connection.kind} path={path} materials={materials} color={connection.color} scale={scale} anchors={[a, b]} selected={selected === connection.id}/>
        {connection.number !== undefined && <g transform={`translate(${(a.x + b.x) / 2} ${(a.y + b.y) / 2}) scale(${1 / scale} ${-1 / scale})`} pointerEvents="none">
          <text className="mechanics-item-number" y="-9" textAnchor="middle">#{connection.number}</text>
        </g>}
      </g>;
    })}
    {start && <g className="mechanics-connection-preview">
      <circle cx={start.x} cy={start.y} r={5 / scale} vectorEffect="non-scaling-stroke"/>
      {pointer && <><path d={`M${start.x} ${start.y}L${pointer.x} ${pointer.y}`} vectorEffect="non-scaling-stroke"/>
        <circle cx={pointer.x} cy={pointer.y} r={4 / scale} vectorEffect="non-scaling-stroke"/></>}
    </g>}
  </g>;
}
