import {useId} from 'react';
import {isRound, type ExperimentObject} from './scene';
import {colorShades, modelColor} from './modelColors';
import {objectGeometry, objectOutline, type ObjectBounds} from './shapeGeometry';

export function modelContour(object: ExperimentObject): {path: string; bounds: ObjectBounds} {
  const {path, bounds} = objectGeometry(object);
  return {path, bounds};
}

/** Shading is clipped inside the exact physical silhouette. No perspective,
 * image stretching, cast-shadow hit areas, or per-body blur filters. */
export function ModelSurface({object, materials: _materials, scale, selected = false}: {
  object: ExperimentObject; materials: string; scale: number; selected?: boolean;
}) {
  const id = useId();
  const {path, bounds} = modelContour(object);
  const round = isRound(object.kind), color = modelColor(object.kind, object.color);
  const shades = colorShades(color);
  const {radius: r, width: w, height: h} = object;
  const edge = Math.min(1.5 / scale, Math.min(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * .045);
  const points = object.kind === 'ramp' ? objectOutline(object) : [];
  const paint = {fill: `url(#${id}-body)`, stroke: 'none'};
  if (object.kind === 'arc') return <g data-material="soft" data-color={color} className="mechanics-model-surface">
    <path className="mechanics-object-shape mechanics-arc-shape" d={path}
      style={{fill: 'none', stroke: shades.shade, strokeWidth: 3.6}} vectorEffect="non-scaling-stroke"/>
    <path d={path} fill="none" stroke={color} strokeWidth={2.7 / scale} pointerEvents="none"/>
    <path d={path} fill="none" stroke={shades.glow} strokeOpacity=".6" strokeWidth={.65 / scale}
      transform={`translate(0 ${.55 / scale})`} pointerEvents="none"/>
    {selected && <path className="mechanics-model-selection" d={path} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>}
    <path className="mechanics-arc-hit" d={path} strokeWidth={16 / scale}/>
  </g>;

  return <g data-material="soft" data-color={color} className="mechanics-model-surface">
    <defs>
      <clipPath id={`${id}-clip`} clipPathUnits="userSpaceOnUse"><path d={path}/></clipPath>
      {round ? <radialGradient id={`${id}-body`} cx=".3" cy=".75" r=".88" gradientTransform={`rotate(${-object.angle} .5 .5)`}>
        <stop stopColor={shades.glow}/><stop offset=".42" stopColor={color}/><stop offset="1" stopColor={shades.rim}/>
      </radialGradient> : <linearGradient id={`${id}-body`} gradientUnits="userSpaceOnUse"
        x1={bounds.minX} y1={bounds.maxY} x2={bounds.maxX} y2={bounds.minY} gradientTransform={`rotate(${-object.angle})`}>
        <stop stopColor={shades.light}/><stop offset=".48" stopColor={color}/><stop offset="1" stopColor={shades.shade}/>
      </linearGradient>}
      <linearGradient id={`${id}-edge`} x1="0" y1="1" x2=".65" y2="0">
        <stop stopColor="#ffffff" stopOpacity=".75"/><stop offset=".45" stopColor={shades.glow} stopOpacity=".25"/>
        <stop offset="1" stopColor={shades.rim} stopOpacity=".55"/>
      </linearGradient>
    </defs>
    {round ? <circle className="mechanics-object-shape" r={r} style={paint}/>
      : object.kind === 'ramp' ? <polygon className="mechanics-object-shape" points={points.map(p => `${p.x},${p.y}`).join(' ')} style={paint}/>
      : object.kind === 'arcPlatform' ? <path className="mechanics-object-shape" d={path} style={paint}/>
      : <rect className="mechanics-object-shape" x={-w / 2} y={-h / 2} width={w} height={h} style={paint}/>}
    <g clipPath={`url(#${id}-clip)`} pointerEvents="none" data-surface-details="true">
      <path d={path} fill="none" stroke={shades.rim} strokeOpacity=".15" strokeWidth={edge * 4}
        transform={`translate(${edge * .35} ${-edge * .45})`}/>
      <path d={path} fill="none" stroke={`url(#${id}-edge)`} strokeWidth={edge * 2}/>
      {round && r * scale > 12 && <g transform={`rotate(${-object.angle})`}>
        <ellipse cx={-r * .28} cy={r * .46} rx={r * .2} ry={r * .09} transform="rotate(24)" fill="#fff" opacity=".17"/>
      </g>}
      {selected && <path className="mechanics-model-selection" d={path} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>}
    </g>
  </g>;
}
