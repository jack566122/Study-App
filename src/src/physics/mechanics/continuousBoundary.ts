import {radialAt} from './arcMotion';
import {localToWorld, objectGeometry} from './shapeGeometry';
import type {ExperimentObject, Vector} from './scene';

export type BoundaryOwner = {id: string; friction: number; restitution: number};
/** from/to parameterize the whole edge in [0,1], retaining material changes. */
export type BoundarySpan = {owner: BoundaryOwner; from: number; to: number};
type Base = {id: string; a: Vector; b: Vector; length: number; spans: BoundarySpan[]};
export type BoundaryLine = Base & {kind: 'line'; tangent: Vector; normal: Vector; level: number};
export type BoundaryArc = Base & {kind: 'arc'; centre: Vector; radius: number; start: number; sweep: number;
  /** Radial sign: -1 points into a concave circular void, +1 out of a solid circle. */
  normalSide: -1 | 1; twoSided: boolean};
export type BoundaryEdge = BoundaryLine | BoundaryArc;
type End = {edgeId: string; end: 'a' | 'b'};
export type BoundaryJoin = {point: Vector; first: End; second: End; tangent: Vector; normal: Vector; smooth: boolean};
export type BoundaryChain = {edgeIds: string[]; traversal: {edgeId: string; reversed: boolean}[]; closed: boolean};

const tau = 2 * Math.PI;
const sub = (a: Vector, b: Vector) => ({x: a.x - b.x, y: a.y - b.y});
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
const scale = (a: Vector, n: number) => ({x: a.x * n || 0, y: a.y * n || 0});
const length = (a: Vector) => Math.hypot(a.x, a.y);
const unit = (a: Vector) => scale(a, 1 / length(a));
const precision = (...points: Vector[]) => 32 * Number.EPSILON * Math.max(1, ...points.flatMap(p => [Math.abs(p.x), Math.abs(p.y)]));
const same = (a: Vector, b: Vector) => length(sub(a, b)) <= precision(a, b);
const at = (a: Vector, tangent: Vector, distance: number) => ({x: a.x + tangent.x * distance, y: a.y + tangent.y * distance});

export function boundaryFrame(edge: BoundaryEdge, parameter: number) {
  const u = Math.max(0, Math.min(1, parameter));
  if (edge.kind === 'line') return {point: u === 0 ? edge.a : u === 1 ? edge.b : at(edge.a, edge.tangent, edge.length * u),
    tangent: edge.tangent, normal: edge.normal};
  const radial = radialAt(edge.start + edge.sweep * u), sign = Math.sign(edge.sweep);
  const point = u === 0 ? edge.a : u === 1 ? edge.b : at(edge.centre, radial, edge.radius);
  return {point, tangent: {x: -radial.y * sign || 0, y: radial.x * sign || 0}, normal: scale(radial, edge.normalSide)};
}

function makeLine(id: string, a: Vector, b: Vector, spans: BoundarySpan[], normal?: Vector): BoundaryLine {
  const delta = sub(b, a), size = length(delta), tangent = unit(delta);
  const outward = normal ?? {x: tangent.y || 0, y: -tangent.x || 0};
  return {id, kind: 'line', a, b, tangent, normal: outward, length: size, level: dot(a, outward), spans};
}

function authoredEdges(definition: ExperimentObject): BoundaryEdge[] {
  const geometry = objectGeometry(definition);
  const owner = {id: definition.id, friction: definition.friction, restitution: definition.restitution};
  const spans = () => [{owner, from: 0, to: 1}];
  const turn = (v: Vector) => localToWorld({...definition, x: 0, y: 0}, v);
  if (geometry.kind === 'circle') {
    const a = {x: definition.x + definition.radius, y: definition.y};
    return [{id: `${owner.id}:circle`, kind: 'arc', a, b: a, centre: {x: definition.x, y: definition.y}, radius: definition.radius,
      start: 0, sweep: tau, normalSide: 1, twoSided: false, length: tau * definition.radius, spans: spans()}];
  }
  const result: BoundaryEdge[] = [];
  const arc = geometry.arc;
  const contour = arc ? arc.backing : geometry.vertices;
  for (let i = 0; i < contour.length - (arc ? 1 : 0); i++) {
    const a = contour[i], b = contour[(i + 1) % contour.length], delta = sub(b, a);
    if (length(delta) === 0) continue;
    const normal = turn(unit({x: delta.y, y: -delta.x}));
    result.push(makeLine(`${owner.id}:line:${i}`, localToWorld(definition, a), localToWorld(definition, b), spans(), normal));
  }
  if (arc) {
    const closed = geometry.loop;
    // The closed platform's material lies outside its concave circular face:
    // its CCW solid outline therefore traverses this arc clockwise.
    const start = arc.start + (closed ? arc.sweep : 0) + definition.angle * Math.PI / 180;
    const sweep = closed ? -arc.sweep : arc.sweep;
    result.push({id: `${owner.id}:arc`, kind: 'arc', centre: localToWorld(definition, arc.centre), radius: arc.radius, start, sweep,
      normalSide: -1, twoSided: !closed, a: localToWorld(definition, closed ? arc.last : arc.first),
      b: localToWorld(definition, closed ? arc.first : arc.last), length: Math.abs(sweep) * arc.radius, spans: spans()});
  }
  return result;
}

function overlap(first: BoundaryLine, second: BoundaryLine) {
  const eps = precision(first.a, first.b, second.a, second.b);
  if (Math.abs(dot(sub(second.a, first.a), first.normal)) > eps || Math.abs(dot(sub(second.b, first.a), first.normal)) > eps) return null;
  const ends = [dot(sub(second.a, first.a), first.tangent), dot(sub(second.b, first.a), first.tangent)];
  const from = Math.max(0, Math.min(...ends)), to = Math.min(first.length, Math.max(...ends));
  return to - from > eps ? {from, to} : null;
}

/** Remove only opposite shared face intervals, leaving step faces exposed. */
function exteriorLines(lines: BoundaryLine[]) {
  const hidden = new Map<BoundaryLine, {from: number; to: number}[]>();
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    if (a.spans[0].owner.id === b.spans[0].owner.id || dot(a.normal, b.normal) > -1 + 32 * Number.EPSILON) continue;
    const first = overlap(a, b), second = overlap(b, a);
    if (!first || !second) continue;
    hidden.set(a, [...hidden.get(a) ?? [], first]); hidden.set(b, [...hidden.get(b) ?? [], second]);
  }
  const result: BoundaryLine[] = [];
  for (const line of lines) {
    const intervals = hidden.get(line);
    if (!intervals) {result.push(line); continue;}
    const pieces: {from: number; to: number}[] = [];
    let cursor = 0;
    for (const interval of intervals.sort((a, b) => a.from - b.from)) {
      if (interval.from > cursor) pieces.push({from: cursor, to: interval.from});
      cursor = Math.max(cursor, interval.to);
    }
    if (cursor < line.length) pieces.push({from: cursor, to: line.length});
    for (const piece of pieces) {
      if (piece.to - piece.from <= precision(line.a, line.b)) continue;
      const a = piece.from === 0 ? line.a : at(line.a, line.tangent, piece.from);
      const b = piece.to === line.length ? line.b : at(line.a, line.tangent, piece.to);
      result.push(makeLine(`${line.id}:${piece.from}:${piece.to}`, a, b, line.spans, line.normal));
    }
  }
  return result;
}

function mergedLines(input: BoundaryLine[]) {
  const lines = [...input];
  for (let i = 0; i < lines.length; i++) {
    let changed = true;
    while (changed) {
      changed = false;
      for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i], b = lines[j], eps = precision(a.a, a.b, b.a, b.b);
        if (dot(a.normal, b.normal) < 1 - 32 * Number.EPSILON || dot(a.tangent, b.tangent) < 1 - 32 * Number.EPSILON
          || Math.abs(dot(sub(b.a, a.a), a.normal)) > eps || Math.abs(dot(sub(b.b, a.a), a.normal)) > eps) continue;
        const offset = dot(sub(b.a, a.a), a.tangent), far = offset + b.length;
        if (offset > a.length + eps || far < -eps) continue;
        const low = Math.min(0, offset), high = Math.max(a.length, far), size = high - low;
        const spans = [
          ...a.spans.map(span => ({...span, from: (span.from * a.length - low) / size, to: (span.to * a.length - low) / size})),
          ...b.spans.map(span => ({...span, from: (offset + span.from * b.length - low) / size, to: (offset + span.to * b.length - low) / size})),
        ].sort((first, second) => first.from - second.from);
        lines[i] = makeLine(`${a.id}+${b.id}`, offset < 0 ? b.a : a.a, far > a.length ? b.b : a.b, spans, a.normal);
        lines.splice(j, 1); changed = true; break;
      }
    }
  }
  return lines;
}

function endpointFrame(edge: BoundaryEdge, end: 'a' | 'b') {
  const frame = boundaryFrame(edge, end === 'a' ? 0 : 1);
  return {...frame, away: scale(frame.tangent, end === 'a' ? 1 : -1)};
}

function adjacency(edges: BoundaryEdge[]) {
  const joins: BoundaryJoin[] = [];
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const first = edges[i], second = edges[j];
    if (first.kind === 'arc' && Math.abs(first.sweep) === tau || second.kind === 'arc' && Math.abs(second.sweep) === tau) continue;
    for (const a of ['a', 'b'] as const) for (const b of ['a', 'b'] as const) {
      const left = endpointFrame(first, a), right = endpointFrame(second, b);
      if (!same(left.point, right.point)) continue;
      const smooth = dot(left.away, right.away) <= -1 + 64 * Number.EPSILON && dot(left.normal, right.normal) >= 1 - 64 * Number.EPSILON;
      joins.push({point: left.point, first: {edgeId: first.id, end: a}, second: {edgeId: second.id, end: b},
        tangent: left.tangent, normal: left.normal, smooth});
    }
  }
  return joins;
}

function chainsOf(edges: BoundaryEdge[], joins: BoundaryJoin[]): BoundaryChain[] {
  const links = new Map<string, End[]>();
  for (const join of joins) for (const [first, second] of [[join.first, join.second], [join.second, join.first]]) {
    const key = `${first.edgeId}/${first.end}`;
    links.set(key, [...links.get(key) ?? [], second]);
  }
  const visited = new Set<string>(), chains: BoundaryChain[] = [];
  // Start at open/branching endpoints before tracing closed loops.
  const ordered = [...edges].sort((a, b) => Number((links.get(`${a.id}/a`)?.length ?? 0) === 1 && (links.get(`${a.id}/b`)?.length ?? 0) === 1)
    - Number((links.get(`${b.id}/a`)?.length ?? 0) === 1 && (links.get(`${b.id}/b`)?.length ?? 0) === 1));
  for (const edge of ordered) {
    if (visited.has(edge.id)) continue;
    const start: End = {edgeId: edge.id, end: (links.get(`${edge.id}/a`)?.length ?? 0) !== 1 ? 'a' : 'b'};
    let current = start, closed = edge.kind === 'arc' && Math.abs(edge.sweep) === tau;
    const traversal: BoundaryChain['traversal'] = [];
    while (!visited.has(current.edgeId)) {
      visited.add(current.edgeId); traversal.push({edgeId: current.edgeId, reversed: current.end === 'b'});
      const end = current.end === 'a' ? 'b' : 'a', next = links.get(`${current.edgeId}/${end}`);
      if (!next || next.length !== 1) break;
      current = next[0];
      if (current.edgeId === start.edgeId) {closed = current.end === start.end; break;}
    }
    chains.push({edgeIds: traversal.map(item => item.edgeId), traversal, closed});
  }
  return chains;
}

/** Pure authored topology. No solver skin, snap radius, velocity threshold or
 * dynamic-body union participates. Interpenetrating solids are not a CSG union;
 * only coincident opposite line faces are removed from this continuous shell. */
export function buildContinuousBoundary(entries: Iterable<{definition: ExperimentObject; fixed: boolean}>) {
  const authored = [...entries].filter(entry => entry.fixed).flatMap(entry => authoredEdges(entry.definition));
  const runs = mergedLines(exteriorLines(authored.filter((edge): edge is BoundaryLine => edge.kind === 'line')));
  const edges: BoundaryEdge[] = [...runs, ...authored.filter((edge): edge is BoundaryArc => edge.kind === 'arc')];
  const joins = adjacency(edges);
  return {edges, runs, joins, chains: chainsOf(edges, joins)};
}
