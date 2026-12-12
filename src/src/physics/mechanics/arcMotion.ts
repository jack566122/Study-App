import type {Vector} from './scene';

const tau = 2 * Math.PI;
export const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y;
export const along = (point: Vector, direction: Vector, distance: number) => ({
  x: point.x + direction.x * distance,
  y: point.y + direction.y * distance,
});

export function radialAt(angle: number): Vector {
  const x = Math.cos(angle), y = Math.sin(angle);
  // Cardinal endpoints have exactly horizontal or vertical tangents.
  return {x: Math.abs(x) < 4 * Number.EPSILON ? 0 : x, y: Math.abs(y) < 4 * Number.EPSILON ? 0 : y};
}

export const perpendicular = (radial: Vector): Vector => ({x: -radial.y, y: radial.x});

export function arcOffset(start: number, radial: Vector) {
  const offset = ((Math.atan2(radial.y, radial.x) - start) % tau + tau) % tau;
  return offset >= tau - 1e-12 ? 0 : offset;
}

type Parameters = {
  start: number;
  sweep: number;
  radius: number;
  side: number;
  acceleration: Vector;
  friction: number;
  inverseInertia: number;
  mass: number;
  lever: number;
};

type Motion = {offset: number; speed: number; spin: number};
type ContactStep = Motion & {normalImpulse: number; tangentImpulse: number; slipping: boolean};

function reaction(params: Parameters, offset: number, speed: number) {
  return params.side * (-speed * speed / params.radius - dot(params.acceleration, radialAt(params.start + offset)));
}

/**
 * Integrate the signed tangential speed directly on the circle. For constant
 * acceleration and zero friction the average tangent is the exact work per
 * unit arc length, so the midpoint update conserves kinetic + potential energy.
 */
function contactStep(params: Parameters, current: Motion, dt: number): ContactStep {
  let delta = current.speed * dt / params.radius;
  let result: ContactStep = {...current, normalImpulse: 0, tangentImpulse: 0, slipping: false};
  const effectiveInverseMass = 1 / params.mass + params.lever ** 2 * params.inverseInertia;
  for (let i = 0; i < 16; i++) {
    const half = delta / 2;
    const midpoint = current.offset + half;
    const sinc = half === 0 ? 1 : Math.sin(half) / half;
    const freeSpeed = current.speed + dt * sinc * dot(params.acceleration, perpendicular(radialAt(params.start + midpoint)));
    const normalImpulse = Math.max(0, reaction(params, midpoint, (current.speed + result.speed) / 2)) * params.mass * dt;
    const required = -(freeSpeed + params.lever * current.spin) / effectiveInverseMass;
    const limit = params.friction * normalImpulse;
    const tangentImpulse = Math.max(-limit, Math.min(limit, required));
    const spin = current.spin + params.lever * tangentImpulse * params.inverseInertia;
    const speed = params.inverseInertia === 0 && Math.abs(required) <= limit
      ? 0 : freeSpeed + tangentImpulse / params.mass;
    const nextDelta = (current.speed + speed) * dt / (2 * params.radius);
    result = {offset: current.offset + nextDelta, speed, spin, normalImpulse, tangentImpulse, slipping: Math.abs(required) > limit};
    if (Math.abs(nextDelta - delta) < 2e-15 && (i > 0 || !params.friction)) break;
    delta = nextDelta;
  }
  return result;
}

export function followArc(params: Parameters, initial: Motion, duration: number) {
  let state = initial;
  let remaining = duration, normalImpulse = 0, tangentImpulse = 0, rotation = 0, slipping = false;
  // Resolve angular travel and the radial acceleration time scale even for a
  // tiny track. Long steps can cross both an endpoint and a zero reaction.
  const acceleration = Math.hypot(params.acceleration.x, params.acceleration.y);
  while (remaining > 0) {
    if (reaction(params, state.offset, state.speed) < -1e-10) break;
    const rate = Math.abs(state.speed) / params.radius + Math.sqrt(acceleration / params.radius);
    const dt = Math.min(remaining, .15 / rate);
    let next = contactStep(params, state, dt);
    function inside(candidate: Motion) {
      return candidate.offset >= 0 && candidate.offset <= params.sweep
        && reaction(params, candidate.offset, candidate.speed) >= -1e-10;
    }
    const release = !inside(next);
    let consumed = dt;
    if (release) {
      let lo = 0, hi = dt;
      for (let i = 0; i < 48; i++) {
        const mid = (lo + hi) / 2;
        if (inside(contactStep(params, state, mid))) lo = mid;
        else hi = mid;
      }
      const boundary = contactStep(params, state, hi).offset;
      consumed = lo;
      next = contactStep(params, state, lo);
      if (boundary < 0) next.offset = 0;
      else if (boundary > params.sweep) next.offset = params.sweep;
    }
    normalImpulse += next.normalImpulse;
    tangentImpulse += next.tangentImpulse;
    rotation += (state.spin + next.spin) * consumed / 2;
    slipping ||= next.slipping;
    state = next;
    const left = Math.max(0, remaining - consumed);
    if (left === remaining) break;
    remaining = left;
    if (release) break;
  }
  return {...state, normalImpulse, tangentImpulse, rotation, slipping, remaining};
}
