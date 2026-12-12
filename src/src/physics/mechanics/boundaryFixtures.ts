import {Chain, Edge, Vec2, type Body, type Fixture} from 'planck';
import {boundaryFrame, buildContinuousBoundary, type BoundaryEdge, type BoundaryLine} from './continuousBoundary';
import {objectGeometry} from './shapeGeometry';
import type {ExperimentObject, Vector} from './scene';

type Entry = {body: Body; definition: ExperimentObject};
type Options = {roundCategory: number; contactTolerance: number; onArcBacking?: (fixture: Fixture, body: Body) => void};
export type BoundaryFixtureSource = {ownerId: string; edgeId: string; from: number; to: number};
const along = (a: Vector, b: Vector, distance: number) => ({x: a.x + b.x * distance, y: a.y + b.y * distance});

/** Rebuild the numerical collision shell from the authored continuous exterior.
 * Bodies and material owners remain separate. Only static polygon/chain
 * fixtures are replaced; dynamic fixtures, mass, joints and poses are untouched.
 * Call this outside World.step, after a static scene edit. */
export function rebuildStaticBoundary(entries: Entry[], options: Options) {
  const fixed = entries.filter(entry => entry.body.isStatic() && objectGeometry(entry.definition).kind !== 'circle');
  const owners = new Map(fixed.map(entry => [entry.definition.id, entry]));
  const boundary = buildContinuousBoundary(fixed.map(entry => ({definition: entry.definition, fixed: true})));
  const edgeById = new Map(boundary.edges.map(edge => [edge.id, edge]));
  const fixtures = new Map<Fixture, BoundaryFixtureSource>();
  for (const {body} of fixed) {
    for (let fixture = body.getFixtureList(); fixture;) {
      const next = fixture.getNext(); body.destroyFixture(fixture); fixture = next;
    }
  }

  function ghost(edge: BoundaryEdge, end: 'a' | 'b', extent: number): Vector | undefined {
    const neighbors = boundary.joins.flatMap(join => {
      if (join.first.edgeId === edge.id && join.first.end === end) return [join.second];
      if (join.second.edgeId === edge.id && join.second.end === end) return [join.first];
      return [];
    });
    // A branching surface has no unique ghost edge. Do not manufacture a
    // continuation that could suppress a genuinely exposed collision face.
    if (neighbors.length !== 1) return undefined;
    const neighbor = edgeById.get(neighbors[0].edgeId)!;
    const neighborEnd = neighbors[0].end;
    if (neighbor.kind === 'line') return neighborEnd === 'a' ? neighbor.b : neighbor.a;
    const frame = boundaryFrame(neighbor, neighborEnd === 'a' ? 0 : 1);
    const sign = neighborEnd === 'a' ? 1 : -1;
    return along(frame.point, frame.tangent, sign * Math.min(extent, neighbor.radius));
  }

  function edgeFragment(line: BoundaryLine, from: number, to: number, ownerId: string) {
    const entry = owners.get(ownerId);
    if (!entry || to <= from) return;
    const {body, definition} = entry;
    const a = boundaryFrame(line, from).point, b = boundaryFrame(line, to).point;
    if (a.x === b.x && a.y === b.y) return;
    const shape = new Edge(body.getLocalPoint(a), body.getLocalPoint(b));
    const previous = from > 0 ? line.a : ghost(line, 'a', (to - from) * line.length);
    const next = to < 1 ? line.b : ghost(line, 'b', (to - from) * line.length);
    if (previous) shape.setPrevVertex(body.getLocalPoint(previous));
    if (next) shape.setNextVertex(body.getLocalPoint(next));
    const arcBacking = definition.kind === 'arcPlatform' || definition.kind === 'arc';
    shape.m_radius = arcBacking ? 0 : 2 * options.contactTolerance;
    const fixture = body.createFixture(shape, {friction: definition.friction, restitution: definition.restitution,
      // The curved chain no longer duplicates its backing. These real outer
      // straight faces must therefore collide with circles AND polygons.
      filterCategoryBits: 1, filterMaskBits: 0xffff});
    fixtures.set(fixture, {ownerId, edgeId: line.id, from, to});
    if (arcBacking) options.onArcBacking?.(fixture, body);
  }

  for (const line of boundary.runs) {
    // Coincident overlays can share a run. Partition its parameter domain so
    // an interval receives one fixture, never duplicate normal/friction forces.
    const stops = [...new Set([0, 1, ...line.spans.flatMap(span => [span.from, span.to])])].sort((a, b) => a - b);
    for (let index = 1; index < stops.length; index++) {
      const from = stops[index - 1], to = stops[index], middle = (from + to) / 2;
      const span = line.spans.find(span => middle >= span.from && middle <= span.to);
      if (span) edgeFragment(line, from, to, span.owner.id);
    }
  }

  for (const {body, definition} of fixed) {
    const geometry = objectGeometry(definition);
    if (!geometry.arc) continue;
    const arc = geometry.arc;
    // Preserve the descriptor's existing discrete circular fallback for
    // non-round bodies, without reintroducing its removed straight backing.
    const tolerance = 32 * Number.EPSILON * Math.max(1, arc.radius);
    let vertices = geometry.vertices.filter(point => Math.abs(Math.hypot(point.x - arc.centre.x, point.y - arc.centre.y) - arc.radius) <= tolerance);
    const boundaryArc = boundary.edges.find(edge => edge.kind === 'arc' && edge.spans.some(span => span.owner.id === definition.id));
    if (!boundaryArc || vertices.length < 2) continue;
    // Descriptor closed outlines already run clockwise on the concave arc;
    // normalize by the analytic endpoint instead of depending on sample order.
    const first = body.getLocalPoint(boundaryArc.a);
    if (Math.hypot(vertices[0].x - first.x, vertices[0].y - first.y)
      > Math.hypot(vertices[vertices.length - 1].x - first.x, vertices[vertices.length - 1].y - first.y)) vertices = [...vertices].reverse();
    const shape = new Chain(vertices, false);
    const previous = ghost(boundaryArc, 'a', boundaryArc.length), next = ghost(boundaryArc, 'b', boundaryArc.length);
    if (previous) {const point = body.getLocalPoint(previous); shape.setPrevVertex(new Vec2(point.x, point.y));}
    if (next) {const point = body.getLocalPoint(next); shape.setNextVertex(new Vec2(point.x, point.y));}
    shape.m_radius = 2 * options.contactTolerance;
    const fixture = body.createFixture(shape, {friction: definition.friction, restitution: definition.restitution,
      filterCategoryBits: 1, filterMaskBits: 0xffff ^ options.roundCategory});
    fixtures.set(fixture, {ownerId: definition.id, edgeId: boundaryArc.id, from: 0, to: 1});
  }
  return {boundary, fixtures};
}
