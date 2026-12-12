import type {Body, Contact, Joint, World} from 'planck';
import type {Vector} from './scene';

export type ForceKind = 'gravity' | 'normal' | 'staticFriction' | 'kineticFriction' | 'tension' | 'spring' | 'damping' | 'rod' | 'constraint' | 'external' | 'electric' | 'magnetic' | 'field' | 'resultant';
export type ForceReading = {
  id: string; bodyId: string; source: string; kind: ForceKind; point: Vector; vector: Vector;
  impulse: Vector; interval: number; time: number; impact: boolean;
};
export type ForceFrame = {time: number; interval: number; ready: boolean; forces: ForceReading[]; impacts: ForceReading[]};
export type ForceView = {enabled: boolean; resultant: boolean; values?: boolean; leverArm?: boolean};
export const forceScaleLimits = [.02, 1000] as const;
export const defaultForceScale = 5;
export const forceStyles: Record<ForceKind, {symbol: string; name: string; color: string}> = {
  gravity: {symbol: 'G', name: '重力', color: '#697BD5'}, normal: {symbol: 'N', name: '支持力', color: '#269A8A'},
  staticFriction: {symbol: 'fₛ', name: '静摩擦力', color: '#C18A35'}, kineticFriction: {symbol: 'fₖ', name: '滑动摩擦力', color: '#DB8558'},
  tension: {symbol: 'T', name: '绳张力', color: '#398DB9'}, spring: {symbol: 'Fₖ', name: '弹簧弹力', color: '#A376C2'},
  damping: {symbol: 'Fᵈ', name: '弹簧阻尼力', color: '#A08B6F'}, rod: {symbol: 'R', name: '杆约束力', color: '#6D9A4E'},
  constraint: {symbol: 'Rᶜ', name: '导向约束力', color: '#629D9F'}, external: {symbol: 'F', name: '外加力', color: '#D7739A'},
  electric: {symbol: 'Fᴱ', name: '电场力', color: '#C18A35'}, magnetic: {symbol: 'Fᴮ', name: '洛伦兹力', color: '#9676C5'},
  field: {symbol: 'Fᶠ', name: '力场力', color: '#398DB9'},
  resultant: {symbol: 'ΣF', name: '合力', color: '#4473CB'},
};

type Stored = Omit<ForceReading, 'point' | 'vector'> & {local: Vector; body: Body; worldPoint?: Vector; worldMoment?: number};
const vec = (v: Vector) => ({x: v.x, y: v.y});
const magnitude = (v: Vector) => Math.hypot(v.x, v.y);

/** Read-only observer of Planck public post-solve impulses and actual spring
 * kicks. All impulses in one fixed tick are divided by that same tick duration,
 * including TOI and adaptive spring substeps. No force is inferred from animation.
 */
export function createForceRecorder(world: World, bodyIds: Map<Body, string>, tickDuration: number) {
  let current = new Map<string, Stored>(), latest: ForceFrame | null = null;
  let beforeSubstep = new Map<string, Stored>();
  let subDt = tickDuration, time = 0, active = false, nextContact = 0;
  const contactIds = new WeakMap<Contact, string>();
  const entering = new WeakSet<Contact>();
  world.on('begin-contact', contact => entering.add(contact));
  const approaching = new WeakMap<Contact, {normal: number[]; tangent: number[]}>();
  const contactCache = new WeakMap<Contact, {body: Body; kind: ForceKind; source: string; point: Vector; force: Vector}[]>();
  const jointCache = new WeakMap<Joint, Vector>();
  let solved = new Set<Contact>(), awake = new Set<Body>();
  const history = new Map<string, ForceReading>();
  function record(body: Body, kind: ForceKind, source: string, point: Vector, impulse: Vector, impact = false, worldAnchored = false) {
    const bodyId = bodyIds.get(body);
    if (!bodyId || magnitude(impulse) < 1e-14) return;
    const id = `${bodyId}:${kind}:${source}:${impact ? 'impact' : 'continuous'}`;
    const previous = current.get(id), local = body.getLocalPoint(point);
    current.set(id, {id, bodyId, body, kind, source, local: vec(local),
      worldPoint: worldAnchored ? vec(point) : undefined,
      worldMoment: worldAnchored ? (previous?.worldMoment ?? 0) + point.x * impulse.y - point.y * impulse.x : undefined,
      impulse: {x: (previous?.impulse.x ?? 0) + impulse.x, y: (previous?.impulse.y ?? 0) + impulse.y},
      time, interval: tickDuration, impact: impact || !!previous?.impact});
  }
  function recordWorld(body: Body, kind: ForceKind, source: string, point: Vector, impulse: Vector, impact = false) {
    // Analytic support points belong to the authored world surface, not an
    // intermediate solver pose. Retain their integrated moment as well as J.
    record(body, kind, source, point, impulse, impact, true);
  }
  world.on('pre-solve', contact => {
    if (!active) return;
    const wm = contact.getWorldManifold(null);
    if (!wm) return;
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    const n = wm.normal, tangent = {x: n.y, y: -n.x};
    const normal: number[] = [], slip: number[] = [];
    for (let i = 0; i < wm.pointCount; i++) {
      const va = a.getLinearVelocityFromWorldPoint(wm.points[i]), vb = b.getLinearVelocityFromWorldPoint(wm.points[i]);
      normal.push((vb.x - va.x) * n.x + (vb.y - va.y) * n.y);
      slip.push((vb.x - va.x) * tangent.x + (vb.y - va.y) * tangent.y - contact.getTangentSpeed());
    }
    approaching.set(contact, {normal, tangent: slip});
  });
  world.on('post-solve', (contact, impulse) => {
    if (!active) return;
    solved.add(contact);
    let id = contactIds.get(contact);
    if (!id) {id = `contact-${++nextContact}`; contactIds.set(contact, id);}
    const wm = contact.getWorldManifold(null);
    if (!wm) return;
    const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
    const normals = [...impulse.normalImpulses], tangents = [...impulse.tangentImpulses];
    const cache: {body: Body; kind: ForceKind; source: string; point: Vector; force: Vector}[] = [];
    for (let i = 0; i < Math.min(wm.pointCount, normals.length); i++) {
      const point = wm.points[i], n = wm.normal, t = {x: n.y, y: -n.x};
      const va = a.getLinearVelocityFromWorldPoint(point), vb = b.getLinearVelocityFromWorldPoint(point);
      const postSlip = (vb.x - va.x) * t.x + (vb.y - va.y) * t.y - contact.getTangentSpeed();
      // Planck has a single Coulomb coefficient; classify observed stick/slip,
      // without inventing separate static and kinetic coefficients.
      const slipping = Math.max(Math.abs(approaching.get(contact)?.tangent[i] ?? 0), Math.abs(postSlip)) > .001;
      const speed = approaching.get(contact)?.normal[i] ?? 0;
      const impact = speed < -.5 || entering.has(contact) && speed < -.02;
      const pointId = contact.getManifold().points[i].id.key;
      for (const [kind, axis, amount] of [['normal', n, normals[i]],
        [slipping ? 'kineticFriction' : 'staticFriction', t, tangents[i] ?? 0]] as [ForceKind, Vector, number][]) {
        const source = `${id}:${pointId}`;
        for (const [body, sign] of [[a, -1], [b, 1]] as const) {
          const j = {x: axis.x * amount * sign, y: axis.y * amount * sign};
          record(body, kind, source, point, j, impact);
          if (!impact) cache.push({body, kind, source, point: vec(body.getLocalPoint(point)), force: {x: j.x / subDt, y: j.y / subDt}});
        }
      }
    }
    // Sleep reuses only a previously solved continuous contact, never an impact.
    contactCache.set(contact, cache);
    entering.delete(contact);
  });

  function beginTick(endTime: number) {time = endTime; current = new Map(); active = true;}
  function beginSubstep(dt: number) {
    beforeSubstep = new Map(current);
    subDt = dt; solved = new Set(); awake = new Set([...bodyIds.keys()].filter(body => body.isAwake() && body.isDynamic()));
  }
  function restoreSource(kind: ForceKind, source: string) {
    for (const [key, reading] of current) {
      if (reading.kind !== kind || reading.source !== source) continue;
      const previous = beforeSubstep.get(key);
      if (previous) current.set(key, previous); else current.delete(key);
    }
  }
  function replaceContactReactions(contacts: Iterable<Contact>, reactions: Iterable<{body: Body; kind: ForceKind; source: string; point: Vector; vector: Vector}>) {
    const sources = new Set([...contacts].flatMap(contact => contactIds.has(contact) ? [contactIds.get(contact)!] : []));
    for (const [key, reading] of current) {
      if (!['normal', 'staticFriction', 'kineticFriction'].includes(reading.kind) || !sources.has(reading.source.split(':')[0])) continue;
      const previous = beforeSubstep.get(key);
      if (previous) current.set(key, previous);
      else current.delete(key);
    }
    for (const reaction of reactions) record(reaction.body, reaction.kind, reaction.source, reaction.point,
      {x: reaction.vector.x * subDt, y: reaction.vector.y * subDt});
  }
  function scaleContactWindow(contacts: Iterable<Contact>, fraction: number) {
    const sources = new Set([...contacts].flatMap(contact => contactIds.has(contact) ? [contactIds.get(contact)!] : []));
    for (const [key, reading] of current) {
      if (!['normal', 'staticFriction', 'kineticFriction'].includes(reading.kind) || !sources.has(reading.source.split(':')[0])) continue;
      const previous = beforeSubstep.get(key);
      if (fraction === 0) {if (previous) current.set(key, previous); else current.delete(key);}
      else current.set(key, {...reading, impulse: {x: (previous?.impulse.x ?? 0) + (reading.impulse.x - (previous?.impulse.x ?? 0)) * fraction,
        y: (previous?.impulse.y ?? 0) + (reading.impulse.y - (previous?.impulse.y ?? 0)) * fraction}});
    }
  }
  function collectContacts() {
    for (let contact = world.getContactList(); contact; contact = contact.getNext()) {
      if (solved.has(contact) || !contact.isEnabled() || !contact.isTouching()) continue;
      const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody();
      if (a.isDynamic() && a.isAwake() || b.isDynamic() && b.isAwake()) continue;
      for (const stored of contactCache.get(contact) ?? []) record(stored.body, stored.kind, stored.source,
        stored.body.getWorldPoint(stored.point), {x: stored.force.x * subDt, y: stored.force.y * subDt});
    }
  }
  function collectJoint(joint: Joint, source: string, kind: ForceKind) {
    const a = joint.getBodyA(), b = joint.getBodyB();
    const force = awake.has(a) || awake.has(b) || a.isDynamic() && a.isAwake() || b.isDynamic() && b.isAwake() || !jointCache.has(joint) ? joint.getReactionForce(1 / subDt) : jointCache.get(joint)!;
    jointCache.set(joint, vec(force));
    const j = {x: force.x * subDt, y: force.y * subDt};
    record(a, kind, source, joint.getAnchorA(), {x: -j.x, y: -j.y});
    record(b, kind, source, joint.getAnchorB(), j);
  }
  function gravityReadings(at: number): ForceReading[] {
    const gravity = world.getGravity();
    return [...bodyIds].flatMap(([body, bodyId]) => {
      if (!body.isDynamic()) return [];
      const vector = {x: body.getMass() * body.getGravityScale() * gravity.x, y: body.getMass() * body.getGravityScale() * gravity.y};
      if (magnitude(vector) < 1e-12) return [];
      return [{id: `${bodyId}:gravity`, bodyId, source: 'world', kind: 'gravity', point: vec(body.getWorldCenter()), vector,
        impulse: {x: vector.x * tickDuration, y: vector.y * tickDuration}, interval: tickDuration, time: at, impact: false}];
    });
  }
  function endTick() {
    active = false;
    const forces: ForceReading[] = [...current.values()].map(({body, local, worldPoint, worldMoment, ...reading}) => {
      let point = worldPoint ?? vec(body.getWorldPoint(local));
      if (worldPoint && worldMoment !== undefined) {
        // Place the resultant on its equivalent line of action. Using the
        // last substep's point would lose the moment of a moving load.
        const j = reading.impulse, square = j.x * j.x + j.y * j.y;
        const lever = square ? (worldMoment - (point.x * j.y - point.y * j.x)) / square : 0;
        point = {x: point.x + j.y * lever, y: point.y - j.x * lever};
      }
      return {...reading, point, vector: {x: reading.impulse.x / tickDuration, y: reading.impulse.y / tickDuration}};
    });
    forces.push(...gravityReadings(time));
    for (const reading of forces) if (reading.impact) history.set(reading.id, reading);
    for (const [id, reading] of history) if (time - reading.time > .12 || ![...bodyIds.values()].includes(reading.bodyId)) history.delete(id);
    latest = {time, interval: tickDuration, ready: true, forces, impacts: [...history.values()]};
  }
  return {beginTick, beginSubstep, collectContacts, collectJoint, replaceContactReactions, scaleContactWindow, restoreSource, record, recordWorld, endTick,
    invalidate() {active = false; latest = null; history.clear();},
    resetTime() {if (latest) latest = {...latest, time: 0, forces: latest.forces.map(f => ({...f, time: 0})), impacts: []}; history.clear();},
    snapshot(at: number): ForceFrame {
      return latest ?? {time: at, interval: tickDuration, ready: false, forces: gravityReadings(at), impacts: []};
    },
  };
}
