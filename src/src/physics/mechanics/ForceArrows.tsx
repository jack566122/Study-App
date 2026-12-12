import {forceStyles, type ForceFrame, type ForceReading, type ForceView} from './forceAnalysis';
import type {ExperimentObject, Vector} from './scene';
import {worldToScreen, type Camera, type ViewSize} from './view';
import {rotatedBounds} from './shapeGeometry';
import type {CSSProperties} from 'react';
import {forceArm, presentForces} from './forcePresentation';

const length = (v: Vector) => Math.hypot(v.x, v.y);
const format = (n: number) => n < .0005 ? '0.000' : n < 1 ? n.toFixed(3) : n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : n < 10000 ? n.toFixed(0) : n.toExponential(2);
const order = Object.keys(forceStyles);
type Label = {x: number; y: number; w: number; h: number};

/** Screen-space strokes/text, true world-space application points. Every arrow
 * uses the same linear px/N scale; no independent normalization or length caps.
 */
export function ForceArrows({frame, objects, views, scale, camera, size}: {
  frame: ForceFrame; objects: ExperimentObject[]; views: Record<string, ForceView>; scale: number; camera: Camera; size: ViewSize;
}) {
  const enabled = objects.filter(body => views[body.id]?.enabled);
  const readings: {reading: ForceReading; event?: boolean}[] = [];
  for (const body of enabled) {
    const forces = frame.forces.filter(f => f.bodyId === body.id).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.id.localeCompare(b.id));
    readings.push(...presentForces(body, forces).map(reading => ({reading})));
    if (views[body.id].values) readings.push(...presentForces(body, frame.impacts.filter(f => f.bodyId === body.id && !forces.some(current => current.id === f.id && current.time === f.time)))
      .map(reading => ({reading, event: true})));
    if (views[body.id].resultant && frame.ready) {
      const vector = forces.reduce((sum, force) => ({x: sum.x + force.vector.x, y: sum.y + force.vector.y}), {x: 0, y: 0});
      readings.push({reading: {id: `${body.id}:resultant`, bodyId: body.id, kind: 'resultant', source: 'sum', vector,
        point: {x: body.x, y: body.y}, impulse: {x: vector.x * frame.interval, y: vector.y * frame.interval},
        time: frame.time, interval: frame.interval, impact: forces.some(f => f.impact)}});
    }
  }
  const labels: Label[] = objects.filter(body => body.number !== undefined).map(body => {
    const top = worldToScreen({x: body.x, y: body.y + rotatedBounds(body).maxY}, camera, size);
    const w = String(body.number).length * 7 + 14;
    return {x: top.x - w / 2, y: top.y - 18, w, h: 16};
  });
  return <g className="mechanics-force-arrows" pointerEvents="none" aria-label="场景受力箭头">
    {readings.filter(({reading}) => reading.kind === 'resultant' && views[reading.bodyId]?.values || length(reading.vector) >= .0005).map(({reading: force, event}) => {
      const style = forceStyles[force.kind], n = length(force.vector);
      const body = objects.find(body => body.id === force.bodyId)!;
      const showValues = !!views[force.bodyId].values;
      const origin = worldToScreen(force.point, camera, size);
      const foot = !event && body.kind === 'circle' && views[body.id].leverArm ? forceArm(body, force.point, force.vector) : null;
      const arm = foot && worldToScreen(foot, camera, size), centre = worldToScreen(body, camera, size);
      const tip = {x: origin.x + force.vector.x * scale, y: origin.y - force.vector.y * scale};
      const pixels = n * scale, head = Math.min(7, pixels * .3);
      const direction = n ? {x: force.vector.x / n, y: -force.vector.y / n} : {x: 0, y: -1};
      const base = {x: tip.x - direction.x * head, y: tip.y - direction.y * head};
      const label = `${style.symbol} ${format(n)} N${force.impact ? ` ·碰撞${event ? ` @${force.time.toFixed(2)}s` : ''}` : ''}`;
      // Leave room for full-width collision/event glyphs as well as numbers.
      const w = [...label].reduce((width, char) => width + (/[\u2e80-\u9fff]/u.test(char) ? 11 : 6.6), 12), h = 19;
      let box: Label = {x: 0, y: 0, w, h};
      if (showValues) {
        const anchor = {x: Math.max(6, Math.min(size.width - w - 6, tip.x)), y: Math.max(58, Math.min(size.height - h - 88, tip.y))};
        const candidates = [[8, -23], [8, 5], [-w - 8, -23], [-w - 8, 5], [8, -46], [8, 28], [-w - 8, -46], [-w - 8, 28]];
        box = {x: anchor.x + 8, y: anchor.y - 23, w, h};
        for (let ring = 0; ring < 5; ring++) {
          let found = false;
          for (const [dx, dy] of candidates) {
            const candidate = {x: Math.max(4, Math.min(size.width - w - 4, anchor.x + dx)),
              y: Math.max(56, Math.min(size.height - h - 82, anchor.y + dy + ring * 22)), w, h};
            if (labels.every(p => candidate.x + w + 3 < p.x || p.x + p.w + 3 < candidate.x || candidate.y + h + 2 < p.y || p.y + p.h + 2 < candidate.y)) {
              box = candidate; found = true; break;
            }
          }
          if (found) break;
        }
        labels.push(box);
      }
      const number = objects.find(body => body.id === force.bodyId)?.number;
      return <g key={`${force.id}:${event ? force.time : 'current'}`} role="img"
        aria-label={`#${number ?? force.bodyId} ${style.name} ${label}`}
        data-force-kind={force.kind} data-force-body={force.bodyId} data-force-vector={`${force.vector.x},${force.vector.y}`}
        data-force-point={`${force.point.x},${force.point.y}`} data-force-impact={force.impact || undefined} data-force-event={event || undefined}
        data-force-time={force.time} data-force-interval={force.interval} data-force-pixels={pixels}
        style={{color: style.color, '--force-color': style.color} as CSSProperties}>
        <title>{showValues ? `${style.name}: ${n.toPrecision(6)} N；${force.impact ? '碰撞冲击均值' : `平均时间窗 ${(force.interval * 1000).toFixed(1)} ms`}` : style.name}</title>
        {arm && <path data-force-lever="true" className="mechanics-force-leader" strokeDasharray="3 3"
          d={`M${centre.x} ${centre.y}L${arm.x} ${arm.y}L${origin.x} ${origin.y}`}/>}
        <path className="mechanics-force-shaft" d={`M${origin.x} ${origin.y}L${tip.x} ${tip.y}`} strokeDasharray={force.impact ? '4 3' : undefined}/>
        {n > 0 && <path className="mechanics-force-head" d={`M${tip.x} ${tip.y}L${base.x - direction.y * head * .5} ${base.y + direction.x * head * .5}L${base.x + direction.y * head * .5} ${base.y - direction.x * head * .5}Z`}/>}
        <circle className="mechanics-force-origin" cx={origin.x} cy={origin.y} r="2"/>
        {showValues && <><path className="mechanics-force-leader" d={`M${tip.x} ${tip.y}L${box.x + w / 2} ${box.y + h / 2}`}/>
        <rect className="mechanics-force-label-bg" x={box.x} y={box.y} width={w} height={h} rx="4"/>
        <text className="mechanics-force-label" x={box.x + 6} y={box.y + 13}>{label}</text></>}
      </g>;
    })}
  </g>;
}
