import type {ConnectionKind} from './connections';
import {colorShades, modelColor} from './modelColors';
import type {Vector} from './scene';

export function connectionPath(kind: ConnectionKind, a: Vector, b: Vector, restLength = 0) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (kind === 'rope') {
    const slack = Math.sqrt(Math.max(0, restLength ** 2 - length ** 2)) * .5;
    return `M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - slack} ${b.x} ${b.y}`;
  }
  if (kind !== 'spring' || length < .001) return `M${a.x} ${a.y}L${b.x} ${b.y}`;
  const amplitude = Math.min(.11, length * .075);
  const point = (t: number, offset: number) => `${a.x + dx * t - dy / length * offset} ${a.y + dy * t + dx / length * offset}`;
  let path = `M${a.x} ${a.y}L${point(.15, 0)}`;
  const turns = Math.max(6, Math.min(14, Math.round(length * 4)));
  for (let i = 0; i < turns; i++) {
    const start = .15 + .7 * i / turns;
    const end = .15 + .7 * (i + 1) / turns;
    const offset = (i % 2 ? -1 : 1) * amplitude;
    path += `C${point(start + .01, offset)} ${point(end - .01, offset)} ${point(end, 0)}`;
  }
  return path + `L${b.x} ${b.y}`;
}

/** The massless centreline and original hit area are unchanged. */
export function ConnectionSurface({kind, path, materials, scale, anchors, selected = false, color: customColor}: {
  kind: ConnectionKind; path: string; materials: string; scale: number; anchors?: Vector[]; selected?: boolean; color?: string;
}) {
  const color = modelColor(kind, customColor), shades = colorShades(color);
  const width = kind === 'rod' ? 5 : kind === 'rope' ? 3.8 : 3.2;
  return <g pointerEvents="none" className="mechanics-connection-material" data-material="soft" data-color={color}>
    {selected && <path className="mechanics-model-selection" d={path} fill="none" strokeWidth={(width + 3) / scale}/>}
    <path className="mechanics-connection-line" d={path} fill="none" strokeLinecap="round" strokeLinejoin="round"
      style={{stroke: shades.rim, strokeWidth: width / scale, strokeDasharray: 'none'}}/>
    <path d={path} fill="none" strokeLinecap="round" strokeLinejoin="round" stroke={color} strokeWidth={(width - .8) / scale}/>
    <path d={path} fill="none" strokeLinecap="round" strokeLinejoin="round" stroke={`url(#${materials}-soft-line)`} strokeWidth={(width - .8) / scale}/>
    <path d={path} fill="none" stroke={shades.glow} strokeOpacity=".6" strokeWidth={.65 / scale}
      strokeLinecap="round" transform={`translate(0 ${.5 / scale})`}/>
    {anchors?.map((point, i) => <g key={i} transform={`translate(${point.x} ${point.y})`}>
      <circle r={3.2 / scale} fill={shades.rim}/><circle r={2.6 / scale} fill={color}/>
      <path d={`M${-1.5 / scale} ${1.2 / scale}H${1 / scale}`} stroke={shades.glow} strokeOpacity=".8" strokeWidth={.7 / scale}/>
    </g>)}
  </g>;
}
