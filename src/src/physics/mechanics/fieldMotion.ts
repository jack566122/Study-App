import {compileField, type ExperimentField} from './fields';
import type {Vector} from './scene';

export type FieldState = {position: Vector; velocity: Vector};
export type FieldForce = {source: string; kind: 'electric' | 'magnetic' | 'field'; vector: Vector};
export type FieldError = {id: string; message: string};
type Source = {definition: ExperimentField; compiled: ReturnType<typeof compileField>};
type Coefficients = {acceleration: Vector; omega: number; forces: FieldForce[]; magnetic: {source: string; strength: number}[]};
const magnitude = (v: Vector) => Math.hypot(v.x, v.y);

/** Closed form of v'=a+ω(vy,-vx), with cancellation-safe small-angle terms.
 * Fields apply at the centre of mass; the model is a concentrated charge and
 * out-of-plane B, with no field reaction, collider or torque.
 */
function uniformMotion(state: FieldState, acceleration: Vector, omega: number, dt: number): FieldState {
  const angle = omega * dt, small = Math.abs(angle) < 1e-3, square = angle * angle;
  const sinc = small ? 1 - square / 6 + square * square / 120 - square ** 3 / 5040 : Math.sin(angle) / angle;
  const cosc = small ? .5 - square / 24 + square * square / 720 - square ** 3 / 40320 : (1 - Math.cos(angle)) / square;
  const sincc = small ? 1 / 6 - square / 120 + square * square / 5040 - square ** 3 / 362880 : (angle - Math.sin(angle)) / (angle * square);
  const sine = small ? angle * sinc : Math.sin(angle), cosine = small ? 1 - square * cosc : Math.cos(angle);
  // Large angles must not form θ² or θ³ in the actual propagator: they can
  // overflow even though the bounded cyclotron orbit is perfectly finite.
  const a1 = small ? dt * sinc : sine / omega;
  const a2 = small ? dt * angle * cosc : (1 - cosine) / omega;
  const b1 = small ? dt * dt * cosc : a2 / omega;
  const b2 = small ? dt * dt * angle * sincc : (dt - a1) / omega;
  const v = state.velocity, a = acceleration;
  return {
    position: {
      x: state.position.x + a1 * v.x + a2 * v.y + b1 * a.x + b2 * a.y,
      y: state.position.y + a1 * v.y - a2 * v.x + b1 * a.y - b2 * a.x,
    },
    velocity: {x: cosine * v.x + sine * v.y + a1 * a.x + a2 * a.y,
      y: cosine * v.y - sine * v.x + a1 * a.y - a2 * a.x},
  };
}

/** A compiler cache owned by one simulation. Uniform pieces use the exact
 * Lorentz propagator. Nonuniform pieces use error-controlled RK4 step doubling
 * (Richardson corrected); impulse integrals share those same stages.
 * Boundary roots of presets/linear-quadratic predicates come from geometry;
 * curved trajectories and general implicit/time predicates use numerical event
 * localisation. Arbitrarily oscillatory discontinuous functions are not a
 * symbolic event solver, and resolution failures are exposed as diagnostics.
 */
export function createFieldMotion(fields: ExperimentField[] = []) {
  const errors = new Map<string, string>();
  const sources: Source[] = fields.filter(field => field.enabled).map(definition => ({definition, compiled: compileField(definition)}));
  for (const {definition, compiled} of sources) if (compiled.error) errors.set(definition.id, compiled.error);
  const relevant = (source: Source, charge: number) => !errors.has(source.definition.id)
    && (source.definition.kind === 'forceField' || charge !== 0);
  function raw(source: Source, point: Vector, time: number) {
    try {
      const value = source.compiled.rawVector(point, time);
      if (![value.x, value.y, value.z].every(Number.isFinite)) throw new Error('场强在当前位置或时间不是有限值');
      return value;
    } catch (error) {
      errors.set(source.definition.id, error instanceof Error ? error.message : '场强计算失败');
      return {x: 0, y: 0, z: 0};
    }
  }
  function force(source: Source, state: FieldState, time: number, charge: number): FieldForce {
    const value = raw(source, state.position, time), kind = source.definition.kind;
    let vector = kind === 'magneticField' ? {x: charge * value.z * state.velocity.y, y: -charge * value.z * state.velocity.x}
      : {x: value.x * (kind === 'electricField' ? charge : 1), y: value.y * (kind === 'electricField' ? charge : 1)};
    if (![vector.x, vector.y].every(Number.isFinite)) {errors.set(source.definition.id, '电荷与场强计算的场力超出有限数值范围'); vector = {x: 0, y: 0};}
    return {source: source.definition.id, kind: kind === 'electricField' ? 'electric' : kind === 'magneticField' ? 'magnetic' : 'field', vector};
  }
  function activeAt(state: FieldState, time: number, charge: number) {
    return sources.filter(source => relevant(source, charge) && source.compiled.contains(state.position, time));
  }
  function coefficients(active: Source[], state: FieldState, time: number, mass: number, charge: number, base: Vector): Coefficients {
    const result: Coefficients = {acceleration: {...base}, omega: 0, forces: [], magnetic: []};
    for (const source of active) {
      if (!relevant(source, charge)) continue;
      if (source.definition.kind === 'magneticField') {
        const strength = charge * raw(source, state.position, time).z;
        if (!Number.isFinite(strength / mass)) {errors.set(source.definition.id, '回旋频率超出有限数值范围'); continue;}
        result.omega += strength / mass;
        result.magnetic.push({source: source.definition.id, strength});
      } else {
        const reading = force(source, state, time, charge);
        if (![result.acceleration.x + reading.vector.x / mass, result.acceleration.y + reading.vector.y / mass].every(Number.isFinite)) {
          errors.set(source.definition.id, '场力叠加产生的加速度超出有限数值范围'); continue;
        }
        result.forces.push(reading);
        result.acceleration.x += reading.vector.x / mass; result.acceleration.y += reading.vector.y / mass;
      }
    }
    return result;
  }
  function numerical(active: Source[], initial: FieldState, time: number, duration: number, mass: number, charge: number, base: Vector) {
    const bounds = {speed: magnitude(initial.velocity), acceleration: magnitude(base), rotationRate: 0};
    let values = [initial.position.x, initial.position.y, initial.velocity.x, initial.velocity.y, ...active.flatMap(() => [0, 0])];
    const derivative = (at: number[], t: number) => {
      const state = {position: {x: at[0], y: at[1]}, velocity: {x: at[2], y: at[3]}};
      const readings = active.map(source => relevant(source, charge) ? force(source, state, t, charge).vector : {x: 0, y: 0});
      const value = [at[2], at[3], base.x + readings.reduce((n, v) => n + v.x, 0) / mass,
        base.y + readings.reduce((n, v) => n + v.y, 0) / mass, ...readings.flatMap(v => [v.x, v.y])];
      bounds.speed = Math.max(bounds.speed, Math.hypot(at[2], at[3]));
      bounds.acceleration = Math.max(bounds.acceleration, Math.hypot(value[2], value[3]));
      bounds.rotationRate = Math.max(bounds.rotationRate, Math.abs(active.filter(source => source.definition.kind === 'magneticField' && relevant(source, charge))
        .reduce((sum, source) => sum + charge * raw(source, state.position, t).z / mass, 0)));
      return value;
    };
    const rk = (at: number[], t: number, h: number) => {
      const a = derivative(at, t), b = derivative(at.map((v, i) => v + h * a[i] / 2), t + h / 2);
      const c = derivative(at.map((v, i) => v + h * b[i] / 2), t + h / 2), d = derivative(at.map((v, i) => v + h * c[i]), t + h);
      return at.map((v, i) => v + h * (a[i] + 2 * b[i] + 2 * c[i] + d[i]) / 6);
    };
    let elapsed = 0, h = duration, attempts = 0;
    while (elapsed < duration) {
      if (++attempts > 20000) throw new Error('非均匀场积分超过误差控制预算');
      h = Math.min(h, duration - elapsed);
      const full = rk(values, time + elapsed, h), half = rk(rk(values, time + elapsed, h / 2), time + elapsed + h / 2, h / 2);
      const error = Math.max(...half.map((value, i) => Math.abs(value - full[i]) / (1e-11 + 1e-10 * Math.max(Math.abs(value), Math.abs(values[i])))));
      if (!Number.isFinite(error)) throw new Error('非均匀场轨迹不是有限值');
      if (error <= 1) {values = half.map((value, i) => value + (value - full[i]) / 15); elapsed += h;}
      const next = h * Math.max(.1, Math.min(4, .85 * (error ? error ** -.2 : 4)));
      if (elapsed < duration && next < Math.max(1e-16, duration * 1e-13)) throw new Error('非均匀场无法在有限精度下满足误差要求');
      h = next;
    }
    return {state: {position: {x: values[0], y: values[1]}, velocity: {x: values[2], y: values[3]}},
      bounds, impulses: active.map((source, i) => ({source: source.definition.id, kind: source.definition.kind === 'electricField' ? 'electric' as const
        : source.definition.kind === 'magneticField' ? 'magnetic' as const : 'field' as const, vector: {x: values[4 + i * 2], y: values[5 + i * 2]}}))};
  }
  function piece(active: Source[], state: FieldState, time: number, duration: number, mass: number, charge: number, base: Vector) {
    if (!active.every(source => source.compiled.uniform)) return numerical(active, state, time, duration, mass, charge, base);
    const c = coefficients(active, state, time, mass, charge, base), next = uniformMotion(state, c.acceleration, c.omega, duration);
    const speed = magnitude(state.velocity) + magnitude(c.acceleration) * duration;
    return {state: next, bounds: {speed, acceleration: magnitude(c.acceleration) + Math.abs(c.omega) * speed, rotationRate: Math.abs(c.omega)},
      impulses: [...c.forces.map(reading => ({...reading, vector: {x: reading.vector.x * duration, y: reading.vector.y * duration}})),
      ...c.magnetic.map(({source, strength}) => ({source, kind: 'magnetic' as const,
        vector: {x: strength * (next.position.y - state.position.y), y: -strength * (next.position.x - state.position.x)}}))]};
  }
  function firstEvent(active: Source[], state: FieldState, time: number, duration: number, mass: number, charge: number, base: Vector) {
    const c = coefficients(active, state, time, mass, charge, base);
    const speed = magnitude(state.velocity), acceleration = magnitude(c.acceleration) + Math.abs(c.omega) * speed;
    const free = active.every(source => source.compiled.uniform);
    const cache = new Map<number, FieldState>([[0, state]]);
    const at = (dt: number) => {
      let result = cache.get(dt);
      if (!result) {result = piece(active, state, time, dt, mass, charge, base).state; cache.set(dt, result);}
      return result;
    };
    const travel = c.omega && free ? Math.min(speed * duration + magnitude(c.acceleration) * duration ** 2 / 2,
      2 * speed / Math.abs(c.omega) + magnitude(c.acceleration) * duration / Math.abs(c.omega) + 2 * magnitude(c.acceleration) / (c.omega * c.omega))
      : speed * duration + acceleration * duration ** 2 / 2;
    // A convex region containing this conservative motion box cannot be left,
    // even after many full cyclotron turns. This avoids an artificial B CFL
    // limit for exact, collision-free uniform motion.
    if (free && sources.filter(source => relevant(source, charge)).every(source => active.includes(source)
      && !source.definition.conditions.length && !['polygon', 'freehand', 'mathematical'].includes(source.definition.shape)
      && [-1, 1].every(x => [-1, 1].every(y => source.compiled.contains({x: state.position.x + x * travel, y: state.position.y + y * travel}, time))))) return undefined;
    const feature = Math.min(...sources.filter(source => relevant(source, charge)).map(source => Math.min(source.definition.width, source.definition.height)), 1);
    const intervals = Math.max(1, Math.ceil(Math.abs(c.omega) * duration / .12), Math.ceil(duration * Math.sqrt(acceleration / Math.max(feature / 32, 1e-14))));
    if (intervals > 32768) throw new Error('曲线场边界超出当前事件定位精度预算');
    let event: {time: number; source: Source; inside: boolean} | undefined;
    for (let i = 0; i < intervals; i++) {
      const left = duration * i / intervals, right = duration * (i + 1) / intervals;
      if (event && left > event.time) break;
      const from = at(left), to = at(right);
      for (const source of sources) {
        if (!relevant(source, charge)) continue;
        const initialInside = active.includes(source);
        const roots = source.compiled.boundaryFractions(from.position, to.position, time + left, time + right);
        const cuts = [...new Set([0, ...roots, 1])].sort((a, b) => a - b);
        let previous = left;
        for (let j = 0; j < cuts.length - 1; j++) {
          const probe = left + (right - left) * (cuts[j] + cuts[j + 1]) / 2;
          const inside = source.compiled.contains(at(probe).position, time + probe);
          if (inside !== initialInside) {
            let lo = previous, hi = probe;
            for (let iteration = 0; iteration < 48 && hi - lo > Math.max(1e-15, duration * 1e-12); iteration++) {
              const mid = (lo + hi) / 2;
              if (source.compiled.contains(at(mid).position, time + mid) === initialInside) lo = mid; else hi = mid;
            }
            const crossing = (lo + hi) / 2;
            if (!event || crossing < event.time) event = {time: crossing, source, inside};
            break;
          }
          previous = probe;
        }
        // Time-only conditions and a crossing at the final endpoint may have
        // no spatial chord root. Midpoint/end membership still brackets them.
        const inside = source.compiled.contains(to.position, time + right);
        if (inside !== initialInside && !event) {
          let lo = previous, hi = right;
          for (let j = 0; j < 48; j++) {const mid = (lo + hi) / 2;
            if (source.compiled.contains(at(mid).position, time + mid) === initialInside) lo = mid; else hi = mid;}
          event = {time: (lo + hi) / 2, source, inside};
        }
      }
    }
    return event;
  }

  return {
    responsive: (charge: number) => sources.some(source => relevant(source, charge)),
    errors: (): FieldError[] => [...errors].map(([id, message]) => ({id, message})),
    sample(state: FieldState, time: number, charge: number): FieldForce[] {return activeAt(state, time, charge).map(source => force(source, state, time, charge));},
    advance(initial: FieldState, time: number, duration: number, mass: number, charge: number, base: Vector) {
      let state = initial, elapsed = 0, active = activeAt(state, time, charge), events = 0;
      const bounds = {speed: magnitude(initial.velocity), acceleration: magnitude(base), rotationRate: 0};
      const impulses = new Map<string, FieldForce>();
      while (elapsed < duration) {
        if (++events > 4096) throw new Error('单步场边界事件过多，无法可靠推进');
        const remaining = duration - elapsed;
        const event = firstEvent(active, state, time + elapsed, remaining, mass, charge, base);
        const h = event ? event.time : remaining;
        const next = piece(active, state, time + elapsed, h, mass, charge, base);
        state = next.state; elapsed += h;
        bounds.speed = Math.max(bounds.speed, next.bounds.speed);
        bounds.acceleration = Math.max(bounds.acceleration, next.bounds.acceleration);
        bounds.rotationRate = Math.max(bounds.rotationRate, next.bounds.rotationRate);
        for (const reading of next.impulses) {
          const previous = impulses.get(reading.source)?.vector ?? {x: 0, y: 0};
          impulses.set(reading.source, {...reading, vector: {x: previous.x + reading.vector.x, y: previous.y + reading.vector.y}});
        }
        if (!event) break;
        active = active.filter(source => source !== event.source && relevant(source, charge));
        if (event.inside && relevant(event.source, charge)) active.push(event.source);
      }
      return {state, impulses: [...impulses.values()], bounds};
    },
  };
}
