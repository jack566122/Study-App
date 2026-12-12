export type TracePoint = {x: number; y: number};
export type TriggerEdge = 'auto' | 'rising' | 'falling';
type NodeSample = {time: number; nodes: Record<string, number>};
type Phasor = {re: number; im: number};

const prefixes = ['p', 'n', 'µ', 'm', '', 'k', 'M', 'G', 'T'];
export function engineering(value: number, unit: string, precision = 3) {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return ('0 ' + unit).trimEnd();
  const group = Math.max(-4, Math.min(4, Math.floor(Math.log10(Math.abs(value)) / 3)));
  return (Number((value / 10 ** (3 * group)).toPrecision(precision)) + ' ' + prefixes[group + 4] + unit).trimEnd();
}

export function scopeVoltage(nodes: Record<string, number>, scopeId: string, channel: 0 | 1) {
  return nodes[scopeId + ':' + channel] - nodes[scopeId + ':2'];
}

export function scopeFrame<T extends NodeSample>(
  history: T[], scopeId: string, span: number, channel: 0 | 1, edge: TriggerEdge, level: number,
) {
  const first = history[0]?.time ?? 0;
  const last = history.at(-1)?.time ?? 0;
  const lead = span * 0.2, tail = span - lead;
  let triggerTime: number | null = null;
  if (edge !== 'auto') {
    for (let i = history.length - 1; i > 0; i--) {
      const a = history[i - 1], b = history[i];
      if (a.time > last - tail) continue;
      if (b.time < first + lead) break;
      const y0 = scopeVoltage(a.nodes, scopeId, channel);
      const y1 = scopeVoltage(b.nodes, scopeId, channel);
      const crosses = edge === 'rising' ? y0 < level && level <= y1 : y0 > level && level >= y1;
      if (!crosses) continue;
      const t = a.time + (b.time - a.time) * ((level - y0) / (y1 - y0));
      if (t >= first + lead && t <= last - tail) { triggerTime = t; break; }
    }
  }
  const start = triggerTime === null ? Math.max(first, last - span) : triggerTime - lead;
  const end = start + span;
  // One adjacent sample at each edge preserves the slope where the display clips a segment.
  const a = history.findIndex(sample => sample.time >= start);
  const b = history.findIndex(sample => sample.time > end);
  return {start, end, triggerTime, samples: history.slice(Math.max(0, a - 1), b < 0 ? undefined : b + 1)};
}

// Keep extrema in time order, including short spikes and breaks in the acquisition.
export function simplifyTrace(points: TracePoint[], budget = 640): TracePoint[] {
  if (points.length <= budget) return points;
  const step = Math.ceil(points.length / Math.max(1, Math.floor(budget / 4)));
  const result: TracePoint[] = [];
  let start = 0;
  while (start < points.length) {
    if (!Number.isFinite(points[start].y)) {
      result.push(points[start]);
      while (++start < points.length && !Number.isFinite(points[start].y)) { /* one gap marker */ }
      continue;
    }
    let end = start, low = start, high = start;
    while (end < points.length && end - start < step && Number.isFinite(points[end].y)) {
      if (points[end].y < points[low].y) low = end;
      if (points[end].y > points[high].y) high = end;
      end++;
    }
    for (const i of [...new Set([start, low, high, end - 1])].sort((a,b) => a-b)) result.push(points[i]);
    start = end;
  }
  return result;
}

export function frequencyScale(start: number, stop: number, count = 61): number[] {
  if (!(start > 0 && stop > start && Number.isFinite(stop) && Number.isInteger(count) && count >= 2))
    throw new Error('起始频率须大于零，终止频率须高于起始频率。');
  const low = Math.log10(start), high = Math.log10(stop);
  return Array.from({length:count}, (_,i) =>
    i === 0 ? start : i === count - 1 ? stop : 10 ** (low + (high - low) * i / (count - 1)));
}

export function transfer(output: Phasor, input: Phasor) {
  const source = Math.hypot(input.re, input.im), magnitude = Math.hypot(output.re, output.im);
  if (!source || !Number.isFinite(source) || !Number.isFinite(magnitude)) return null;
  if (!magnitude) return {gainDb: -Infinity, phase: null};
  const degrees = (Math.atan2(output.im, output.re) - Math.atan2(input.im, input.re)) * 180 / Math.PI;
  return {gainDb: 20 * (Math.log10(magnitude) - Math.log10(source)), phase: ((degrees + 540) % 360) - 180};
}

export function unwrapPhase(values: (number | null)[]) {
  let previous: number | null = null;
  return values.map(value => {
    if (value === null) { previous = null; return null; }
    const next: number = previous === null ? value : value + Math.round((previous - value) / 360) * 360;
    previous = next;
    return next;
  });
}
