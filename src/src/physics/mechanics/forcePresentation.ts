import type {ForceReading} from './forceAnalysis';
import type {ExperimentObject, Vector} from './scene';

export const centredForces = (body: ExperimentObject) => ['point', 'particle', 'box'].includes(body.kind);

/** Display adapter only: combine manifold points of the same contact, preserving
 * separate contact faces, force kinds and the original solver records. */
export function presentForces(body: ExperimentObject, forces: ForceReading[]) {
  if (!centredForces(body)) return forces;
  const grouped = new Map<string, ForceReading>();
  for (const force of forces) {
    const source = force.source.startsWith('contact-') ? force.source.replace(/:[^:]+$/, '') : force.source;
    const key = `${force.kind}:${source}:${force.impact}:${force.time}`;
    const previous = grouped.get(key);
    grouped.set(key, {...force, id: `${body.id}:display:${force.kind}:${source}:${force.impact}`, point: {x: body.x, y: body.y},
      vector: {x: force.vector.x + (previous?.vector.x ?? 0), y: force.vector.y + (previous?.vector.y ?? 0)},
      impulse: {x: force.impulse.x + (previous?.impulse.x ?? 0), y: force.impulse.y + (previous?.impulse.y ?? 0)}});
  }
  return [...grouped.values()];
}

/** Perpendicular from the centre to the true line of force, in world units. */
export function forceArm(centre: Vector, point: Vector, force: Vector) {
  const squared = force.x ** 2 + force.y ** 2;
  if (!squared) return null;
  const t = ((centre.x - point.x) * force.x + (centre.y - point.y) * force.y) / squared;
  const foot = {x: point.x + t * force.x, y: point.y + t * force.y};
  return Math.hypot(foot.x - centre.x, foot.y - centre.y) > 1e-6 ? foot : null;
}
