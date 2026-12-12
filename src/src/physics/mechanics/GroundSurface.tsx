/** Stylized turf and earth retain the complete original y=0 ground silhouette. */
export function GroundSurface({left, right, bottom, id}: {left: number; right: number; bottom: number; id: string}) {
  return <g pointerEvents="none" data-ground-surface="true">
    <defs>
      <linearGradient id={`${id}-earth`} x1="0" y1="1" x2="0" y2="0">
        <stop stopColor="#EBDAC0"/><stop offset="1" stopColor="#E2CCAD"/>
      </linearGradient>
      <linearGradient id={`${id}-turf`} x1="0" y1="1" x2="0" y2="0">
        <stop stopColor="#B3E2C4"/><stop offset="1" stopColor="#95CEAA"/>
      </linearGradient>
    </defs>
    <rect data-ground-layer="soil" x={left} y={bottom} width={right - left} height={-bottom} fill={`url(#${id}-earth)`}/>
    <rect data-ground-layer="grass" x={left} y="-.14" width={right - left} height=".14" fill={`url(#${id}-turf)`}/>
    <path d={`M${left} ${-.018}H${right}`} stroke="#D2F1DD" strokeWidth=".025"/>
  </g>;
}
