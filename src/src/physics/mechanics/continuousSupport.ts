import type {Body, Contact} from 'planck';
import type {BoundaryLine} from './continuousBoundary';
import {planarMotion, type PlanarSegment} from './planarMotion';
import type {motionSegment, Rational} from './exactMotion';
import {isRound, type ExperimentObject} from './scene';

/** Propose a plane constraint from a whole authored boundary run, rather than
 * waiting for two independent solver manifolds to agree at a fixture corner.
 * Dynamic owners are only candidates here; the caller must certify their
 * force/moment equilibrium before committing this motion or its reaction. */
export function continuousSupport(body: Body, definition: ExperimentObject, equation: ReturnType<typeof motionSegment>, previous: PlanarSegment | undefined,
  start: Rational, end: Rational, runs: readonly BoundaryLine[], bodies: ReadonlyMap<string, Body>) {
  if (!isRound(definition.kind) || body.getJointList()) return null;
  const initial = equation.at(start);
  for (const run of runs) {
    const gap = initial.position.x * run.normal.x + initial.position.y * run.normal.y - run.level - definition.radius;
    const precision = 128 * Number.EPSILON * Math.max(1, Math.abs(run.level), Math.abs(initial.position.x), Math.abs(initial.position.y));
    if (Math.abs(gap) > precision) continue;
    const coordinate = (p: {x: number; y: number}) => ((p.x - run.a.x) * run.tangent.x + (p.y - run.a.y) * run.tangent.y) / run.length;
    const begin = coordinate(initial.position);
    if (begin < 0 || begin > 1) continue;
    const span = run.spans.find(span => begin >= span.from - Number.EPSILON && begin <= span.to + Number.EPSILON);
    if (!span || Math.sqrt(span.owner.friction * definition.friction) !== 0) continue;
    const owner = bodies.get(span.owner.id);
    if (!owner) continue;
    const owners = new Set(run.spans.map(span => bodies.get(span.owner.id)).filter((body): body is Body => !!body));
    const contacts: Contact[] = [];
    let obstructed = false;
    for (let edge = body.getContactList(); edge; edge = edge.next) if (edge.contact.isEnabled() && edge.contact.isTouching()) {
      if (edge.other && owners.has(edge.other)) contacts.push(edge.contact); else obstructed = true;
    }
    if (obstructed) continue;
    const tangent = {x: -run.normal.y, y: run.normal.x};
    const ends = [run.a.x * tangent.x + run.a.y * tangent.y, run.b.x * tangent.x + run.b.y * tangent.y];
    const proposal = planarMotion(body, definition, equation, previous, start, end, {contacts, planes: [{normal: run.normal, level: run.level,
      lowerOffset: -definition.radius, support: owner, friction: 0, supportMin: Math.min(...ends), supportMax: Math.max(...ends),
      tangentMin: initial.position.x * tangent.x + initial.position.y * tangent.y, tangentMax: initial.position.x * tangent.x + initial.position.y * tangent.y}]});
    if (!proposal) continue;
    const finish = coordinate(proposal.state.position);
    if (finish < 0 || finish > 1) continue;
    // A material boundary is a model event. Do not integrate through a rough
    // piece under the smooth-plane law, even if the geometric run is shared.
    if (run.spans.some(s => Math.max(begin, finish) > s.from && Math.min(begin, finish) < s.to
      && Math.sqrt(s.owner.friction * definition.friction) !== 0)) continue;
    const duration = end.subtract(start).toNumber();
    const speed = (initial.velocity.x * run.tangent.x + initial.velocity.y * run.tangent.y) / run.length;
    const acceleration = (proposal.segment.motion.acceleration.x * run.tangent.x + proposal.segment.motion.acceleration.y * run.tangent.y) / run.length;
    if (speed * (speed + acceleration * duration) < 0) continue;
    const timeAt = (coordinate: number) => {
      if (coordinate === finish) return duration;
      const delta = coordinate - begin;
      if (delta === 0) return 0;
      return acceleration === 0 ? delta / speed : 2 * delta / (speed + Math.sign(delta) * Math.sqrt(Math.max(0, speed * speed + 2 * acceleration * delta)));
    };
    const own = proposal.reactions[0];
    proposal.reactions = [own];
    let totalFraction = 0;
    for (const part of run.spans) {
      const recipient = bodies.get(part.owner.id);
      if (!recipient) continue;
      const low = Math.max(Math.min(begin, finish), part.from), high = Math.min(Math.max(begin, finish), part.to);
      if (high < low || high === low && begin !== finish) continue;
      const times = begin === finish ? [0, duration] : [timeAt(low), timeAt(high)].sort((a, b) => a - b);
      const fraction = (times[1] - times[0]) / duration;
      if (!(fraction > 0)) continue;
      totalFraction += fraction;
      const meanTime = (times[0] + times[1]) / 2;
      const meanSquareTime = (times[0] ** 2 + times[0] * times[1] + times[1] ** 2) / 3;
      const meanCoordinate = begin + speed * meanTime + acceleration * meanSquareTime / 2;
      const point = {x: run.a.x + run.tangent.x * run.length * meanCoordinate, y: run.a.y + run.tangent.y * run.length * meanCoordinate};
      proposal.reactions.push({body: recipient, kind: 'normal', source: own.source, point,
        vector: {x: -own.vector.x * fraction, y: -own.vector.y * fraction}});
      if (begin === finish) break;
    }
    // Overlapping solids are not an authored continuous manifold: do not
    // apply two equal counterloads for a single rider reaction.
    if (Math.abs(totalFraction - 1) > 128 * Number.EPSILON) continue;
    const events = [0, duration, ...run.spans.flatMap(part => [part.from, part.to]).filter(coordinate => coordinate > Math.min(begin, finish)
      && coordinate < Math.max(begin, finish)).map(timeAt)];
    const loadsAt = (time: number, side: number) => {
      const coordinate = begin + speed * time + acceleration * time * time / 2;
      const possible = run.spans.filter(part => coordinate >= part.from - 32 * Number.EPSILON && coordinate <= part.to + 32 * Number.EPSILON);
      const direction = Math.sign(speed + acceleration * time) * side;
      const selected = possible.find(part => direction > 0 ? Math.abs(part.from - coordinate) <= 32 * Number.EPSILON
        : direction < 0 && Math.abs(part.to - coordinate) <= 32 * Number.EPSILON) ?? possible[0];
      const recipient = selected && bodies.get(selected.owner.id);
      return recipient ? [{body: recipient, kind: 'normal' as const, source: own.source,
        point: {x: run.a.x + run.tangent.x * run.length * coordinate, y: run.a.y + run.tangent.y * run.length * coordinate},
        vector: {x: -own.vector.x, y: -own.vector.y}}] : [];
    };
    return {...proposal, owners, events, loadsAt};
  }
  return null;
}
