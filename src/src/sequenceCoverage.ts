import type { SequenceBand, SequenceViewport } from './sequenceTypes';
import { scatterBodyDiameter } from './sequenceMarks';

function monotoneStride(expression?: string): 1 | 2 | undefined {
  if (expression === 'n') return 1;
  if (expression === '(-1)^n') return 2;
  // A reciprocal of a positive integer power of n (or n+1) is monotone
  // within each parity, with the largest adjacent change at its start.
  const match = /^(1|\(-1\)\^n)\/(?:n(?:\^[1-9]\d?)?|\(n\^[1-9]\d?\)|\(n\+1\)(?:\^[1-9]\d?)?)$/.exec(expression ?? '');
  if (match) return match[1] === '1' ? 1 : 2;
}

function nonnegativeGeometricRatio(expression?: string){
  const match=/^(?:\(([^()]+)\)|([^()]+))\^n$/.exec(expression??'');
  const ratio=match?Number(match[1]??match[2]):NaN;
  return Number.isFinite(ratio)&&ratio>=0?ratio:undefined;
}

function decreasingPower(expression?: string){
  const match=/^1\/(n|\(n\+1\))\^(?:\(([^()]+)\)|([^()]+))$/.exec(expression??'');
  if(!match)return;
  const exponent=Number(match[2]??match[3]);
  if(!Number.isFinite(exponent)||exponent<0)return;
  const shift=match[1]==='n'?0:1;
  return (n:number)=>1/(n+shift)**exponent;
}

type CoverageInput = {
  first: number; last: number; viewport: SequenceViewport; read: (n: number) => number;
  general?: string; sequential: boolean; budget: number;
};

export function sequenceCoverage({ first, last, viewport, read, general, sequential, budget }: CoverageInput) {
  const { xScale, yScale, bottom, top, width } = viewport;
  const columnWidth = Math.max(3, width / 240);
  const columnSize = Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(columnWidth / xScale)));
  const rowSize = 2;
  const margin = 3 / yScale;
  const minValue = bottom - margin, maxValue = top + margin;
  if (!sequential && general === 'n') {
    first = Math.max(first, Math.ceil(minValue));
    last = Math.min(last, Math.floor(maxValue));
  }
  if (first > last) return { bands: [], unavailable: false, limited: false };
  const columns = Math.floor(last / columnSize) - Math.floor(first / columnSize) + 1;
  const perColumn = Math.max(1, Math.floor(budget / columns));
  const ratio=nonnegativeGeometricRatio(general);
  const decreasing=ratio!==undefined&&ratio<=1 ? (n:number)=>ratio**n : decreasingPower(general);
  const monotoneSum=sequential&&(ratio!==undefined||!!decreasing);
  const stride = sequential ? undefined : decreasing ? 1 : monotoneStride(general);
  const bands: SequenceBand[] = [];
  let unavailable = false, limited = false, aboveView = false;
  const sample = (n: number) => {
    try {
      const value=read(n);
      if(!Number.isFinite(value))unavailable=true;
      return value;
    }
    catch { unavailable = true; return NaN; }
  };

  for (let start = first; start <= last;) {
    const end = start + Math.min(last - start, columnSize - 1 - (start % columnSize));
    if(!sequential&&ratio!==undefined&&ratio>1){
      const firstValue=sample(start);
      if(!Number.isFinite(firstValue)||firstValue>maxValue)break;
    }
    // These prefixes never decrease. When individual steps are subpixel,
    // the exact endpoints cover the column without re-bucketing every prefix.
    if(sequential&&decreasing&&decreasing(start)*yScale<=2){
      const low=sample(start);
      if(!Number.isFinite(low)||low>maxValue)break;
      const high=sample(end);
      if(!Number.isFinite(high))break;
      if(high>=minValue)bands.push({left:start,right:end,bottom:low,top:high});
      start=end+1;
      continue;
    }
    const proven: SequenceBand[] = [];
    let certified = stride !== undefined;
    if (stride !== undefined) {
      for (let offset = 0; offset < stride && offset <= end - start; offset++) {
        const a = start + offset;
        const b = end - (end - a) % stride;
        const u = sample(a), v = sample(b);
        const neighbour = b > a ? sample(a + stride) : u;
        if (![u, v, neighbour].every(Number.isFinite) || Math.abs(neighbour - u) * yScale > 2) {
          certified = false;
          break;
        }
        const low = Math.min(u, v), high = Math.max(u, v);
        if (high >= minValue && low <= maxValue) {
          proven.push({ left: a, right: b, bottom: low, top: high });
        }
      }
    }
    if (certified) {
      bands.push(...proven);
    } else {
      const occupied = new Map<number, SequenceBand>();
      function record(n: number) {
        const value = sample(n);
        if(monotoneSum&&value>maxValue)aboveView=true;
        if (!Number.isFinite(value) || value < minValue || value > maxValue) return;
        const row = Math.floor((value - bottom) * yScale / rowSize);
        const span = occupied.get(row);
        if (span) {
          span.right = n;
          span.bottom = Math.min(span.bottom, value);
          span.top = Math.max(span.top, value);
        } else occupied.set(row, {left:n,right:n,bottom:value,top:value});
      }
      if (sequential || end - start < perColumn) {
        for (let n = start; n <= end; n++) {
          record(n);
          if (sequential && (unavailable||aboveView)) break;
        }
      } else {
        limited = true;
        // Contiguous runs retain neighbouring phases instead of following one global stride.
        const run = Math.max(1, Math.floor(perColumn / 3));
        const middle = start + Math.floor((end - start - run + 1) / 2);
        const windows = perColumn === 1 ? [middle] : perColumn === 2 ? [start, end] : [start, middle, end - run + 1];
        for (const from of windows) {
          for (let i = 0; i < run; i++) record(from + i);
        }
      }
      let previous: SequenceBand | undefined;
      for (const band of [...occupied.values()].sort((a, b) => a.bottom - b.bottom)) {
        if (previous && (band.bottom - previous.top) * yScale <= scatterBodyDiameter) {
          previous.left = Math.min(previous.left, band.left);
          previous.right = Math.max(previous.right, band.right);
          previous.top = Math.max(previous.top, band.top);
        }
        else {
          previous = band;
          bands.push(previous);
        }
      }
    }
    if (sequential && (unavailable||aboveView)) break;
    start = end + 1;
  }
  return { bands, unavailable, limited };
}
