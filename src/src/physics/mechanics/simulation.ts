import {Chain, Circle, DistanceJoint, Edge, Polygon, RevoluteJoint, RopeJoint, Settings, testOverlap, WheelJoint, World, type Body, type Fixture, type Joint, type Shape} from 'planck';
import {isValidConnections, type ConnectionAnchor, type ExperimentConnection} from './connections';
import {defaultGroundFriction, defaultGroundRestitution, groundHalfWidth, isDynamic, isRound, rotates, toRadians, worldGravity, type ExperimentObject, type ExperimentScene, type Vector} from './scene';
import {arcPlatformGeometry} from './arcPlatform';
import {circularSurface, continuousCircularSurfaces, isDuplicateArcEndpoint, resolveCircularSurfaces, type ArcMotionState} from './circularContact';
import {objectGeometry} from './shapeGeometry';
import type {BodyMeasurement} from './telemetry';
import {createForceRecorder} from './forceAnalysis';
import {dampSpring, kickSpring, springSubsteps, type Spring} from './springDynamics';
import {motionSegment, Rational, simulationTime} from './exactMotion';
import {createStaticEquilibrium} from './staticEquilibrium';
import {idealLineCollision} from './idealCollision';
import {planarMotion, type PlanarSegment} from './planarMotion';
import {createStaticTopology} from './contactTopology';
import {createIdealSpringMotion} from './idealSpringMotion';
import {buildContinuousBoundary} from './continuousBoundary';
import {continuousSupport} from './continuousSupport';
import {projectContactKick} from './contactKick';
import {rebuildStaticBoundary} from './boundaryFixtures';
import {circularDeparture} from './circularDeparture';
import {createFieldMotion, type FieldError, type FieldForce, type FieldState} from './fieldMotion';

export const SIMULATION_STEP = 1 / 120;
// Keep Planck's skin-to-slop ratio for continuous collision detection, but
// use a tolerance just above Planck's 1e-9 numerical epsilon. The stock
// 0.005 m slop and 0.01 m skins separate flush authored geometry visibly.
const contactTolerance = 1e-8;

function matchContactBoundary(shape: Shape) {
  if (shape.getType() !== 'circle') shape.m_radius = 2 * contactTolerance;
  return shape;
}

function stepPhysics(world: World, dt: number) {
  // Planck reads its tolerance during the synchronous solve (including TOI).
  // Restore the default for anything outside this mechanics world.
  const previous = Settings.linearSlop;
  Settings.linearSlop = contactTolerance;
  try {
    world.step(dt, 10, 6);
  } finally {
    Settings.linearSlop = previous;
  }
}
// A new token is created when this module is replaced in the live preview.
export const SIMULATION_IMPLEMENTATION = {};
type WorldSettings = Pick<ExperimentScene, 'gravity' | 'gravityAngle' | 'gravityEnabled' | 'ground' | 'groundFriction' | 'groundRestitution' | 'fields'>;
type Motion = Pick<ExperimentObject, 'x' | 'y' | 'angle' | 'vx' | 'vy' | 'angularVelocity'>;

export function createSimulation(initial: ExperimentScene, initialTime = 0) {
  const world = new World({gravity: worldGravity(initial), continuousPhysics: true});
  let fieldDefinitions = initial.fields ?? [];
  let fields = createFieldMotion(fieldDefinitions);
  let fieldTime = initialTime;
  let resumeFieldCold = false, savedWarmStarting = world.getWarmStarting();
  const fieldIntegrationErrors = new Map<string, string>();
  const fieldLoads = new Map<Body, Vector>();
  const arcs = new Map<Body, ReturnType<typeof circularSurface>>();
  const arcBackings = new WeakMap<Fixture, ReturnType<typeof circularSurface>>();
  const arcMotion = new Map<Body, ArcMotionState>();
  let topology = createStaticTopology([]);
  let topologyDirty = false;
  let prepareContacts = true;
  let boundaryStamp = '';
  let boundary = buildContinuousBoundary([]);
  let continuousArcs: ReturnType<typeof continuousCircularSurfaces> = [];
  const surfaceRiders = new Map<Body, Set<Body>>();
  const surfaceLoads = new Map<Body, {force: Vector; torque: number}>();
  const kickContacts = new WeakMap<object, number>();
  let nextKickContact = 0;
  // Both contact coefficients use the geometric mean of the two materials.
  // e retains normal relative speed, not energy; Planck's low-speed contact
  // threshold remains unchanged to keep resting contacts stable.
  // Instance callback keeps this rule local; Planck's global mixing stays intact.
  world.on('pre-solve', contact => {
    const first = contact.getFixtureA().getBody(), second = contact.getFixtureB().getBody();
    if (surfaceRiders.get(first)?.has(second) || surfaceRiders.get(second)?.has(first)) {contact.setEnabled(false); return;}
    if (topology.hiddenContact(contact)) {contact.setEnabled(false); return;}
    const a = contact.getFixtureA(), b = contact.getFixtureB();
    const arc = arcBackings.get(a);
    if (arc && isDuplicateArcEndpoint(contact, arc, arcMotion.get(b.getBody()), continuousArcs)) {
      contact.setEnabled(false);
      return;
    }
    contact.setFriction(Math.sqrt(a.getFriction() * b.getFriction()));
    contact.setRestitution(Math.sqrt(a.getRestitution() * b.getRestitution()));
  });
  const objects = new Map<string, {body: Body; definition: ExperimentObject}>();
  // Keep the ordinary chain for polygons. Round bodies see the analytic arc
  // and the platform's separate straight backing fixtures.
  const roundCategory = 0x0002;
  const accelerations = new Map<string, {x: number; y: number}>();
  const connections = new Map<string, {definition: ExperimentConnection; joint?: Joint; guides?: Joint[]; spring?: Spring}>();
  const bodyIds = new Map<Body, string>();
  const equations = new Map<Body, ReturnType<typeof motionSegment>>();
  const idealSprings = new Map<Spring, NonNullable<ReturnType<typeof createIdealSpringMotion>>>();
  const planar = new Map<Body, PlanarSegment>();
  const interrupted = new Set<Body>();
  world.on('post-solve', (contact, impulse) => {
    if (![...impulse.normalImpulses, ...impulse.tangentImpulses].some(value => value !== 0)) return;
    interrupted.add(contact.getFixtureA().getBody());
    interrupted.add(contact.getFixtureB().getBody());
  });
  const forceRecorder = createForceRecorder(world, bodyIds, SIMULATION_STEP);
  const external = new Map<string, {bodyId: string; force: {x: number; y: number}; localPoint: {x: number; y: number}}>();
  let constrained = new Set<Body>();
  const equilibrium = createStaticEquilibrium(world, () => objects.values(), {
    ignored: body => surfaceRiders.has(body),
    blocked: body => constrained.has(body) || arcMotion.has(body),
    contactTolerance: 8 * contactTolerance,
    load(body) {
      const force = {x: 0, y: 0};
      let torque = 0;
      const carried = surfaceLoads.get(body);
      if (carried) {force.x += carried.force.x; force.y += carried.force.y; torque += carried.torque;}
      const field = fieldLoads.get(body);
      if (field) {force.x += field.x; force.y += field.y;}
      for (const applied of external.values()) {
        if (objects.get(applied.bodyId)?.body !== body) continue;
        force.x += applied.force.x; force.y += applied.force.y;
        const point = body.getWorldPoint(applied.localPoint), centre = body.getWorldCenter();
        torque += (point.x - centre.x) * applied.force.y - (point.y - centre.y) * applied.force.x;
      }
      return {force, torque};
    },
  });
  const fixedAnchor = world.createBody();
  let ground: Body | undefined;
  let ticks = Math.round(initialTime / SIMULATION_STEP);
  let physicalTicks = 0;
  let remainder = 0;

  function refreshFields() {
    fields = createFieldMotion(fieldDefinitions);
    fieldIntegrationErrors.clear(); fieldLoads.clear();
  }

  function setWorld(settings: WorldSettings) {
    fieldDefinitions = settings.fields ?? [];
    refreshFields();
    prepareContacts = true;
    idealSprings.clear();
    equilibrium.invalidate();
    equations.clear();
    planar.clear();
    forceRecorder.invalidate();
    world.setGravity(worldGravity(settings));
    if (settings.ground && !ground) {
      ground = world.createBody();
      ground.createFixture(matchContactBoundary(new Edge({x: -groundHalfWidth, y: 0}, {x: groundHalfWidth, y: 0})));
    } else if (!settings.ground && ground) {
      world.destroyBody(ground);
      ground = undefined;
    }
    ground?.getFixtureList()?.setFriction(settings.groundFriction ?? defaultGroundFriction);
    ground?.getFixtureList()?.setRestitution(settings.groundRestitution ?? defaultGroundRestitution);
    for (const {body} of objects.values()) {
      if (body.isDynamic()) body.setAwake(true);
    }
  }

  function removeConnection(id: string) {
    idealSprings.clear();
    equilibrium.invalidate();
    equations.clear();
    planar.clear();
    forceRecorder.invalidate();
    const connection = connections.get(id);
    for (const joint of [connection?.joint, ...(connection?.guides ?? [])]) {
      if (!joint) continue;
      const a = joint.getBodyA();
      const b = joint.getBodyB();
      world.destroyJoint(joint);
      a.setAwake(true);
      b.setAwake(true);
    }
    connections.delete(id);
  }

  function removeObject(id: string) {
    prepareContacts = true;
    idealSprings.clear();
    equilibrium.invalidate();
    for (const [connectionId, {definition}] of connections) {
      if (definition.a.bodyId === id || definition.b.bodyId === id) removeConnection(connectionId);
    }
    const entry = objects.get(id);
    if (entry) {
      // A runtime failure can depend on charge, mass, pose or velocity. Object
      // edits/removal must allow a fresh evaluation without resetting time.
      if (fieldIntegrationErrors.size || fields.errors().length) {
        refreshFields();
      }
      bodyIds.delete(entry.body);
      equations.delete(entry.body);
      planar.delete(entry.body);
      arcs.delete(entry.body);
      arcMotion.delete(entry.body);
      for (const [ball, mode] of arcMotion) if ('support' in mode && mode.support === entry.body) arcMotion.delete(ball);
      world.destroyBody(entry.body);
    }
    objects.delete(id);
    if (entry?.body.isStatic()) topologyDirty = true;
    accelerations.delete(id);
    forceRecorder.invalidate();
  }

  function replaceObject(definition: ExperimentObject) {
    const attached = [...connections.values()].map(entry => entry.definition)
      .filter(connection => connection.a.bodyId === definition.id || connection.b.bodyId === definition.id);
    removeObject(definition.id);
    const dynamic = isDynamic(definition.kind);
    const round = isRound(definition.kind);
    const rotation = rotates(definition.kind);
    const body = world.createBody({
      type: dynamic ? 'dynamic' : 'static',
      position: {x: definition.x, y: definition.y},
      angle: rotation ? definition.angle * toRadians : 0,
      fixedRotation: !rotation,
      linearVelocity: dynamic ? {x: definition.vx, y: definition.vy} : undefined,
      angularVelocity: dynamic && rotation ? definition.angularVelocity * toRadians : 0,
      bullet: dynamic,
      allowSleep: false,
    });
    const area = round ? Math.PI * definition.radius ** 2 : definition.width * definition.height;
    const platform = definition.kind === 'arcPlatform' ? arcPlatformGeometry(definition) : undefined;
    const geometry = objectGeometry(definition);
    const shape = geometry.kind === 'circle' ? new Circle(geometry.radius)
      : geometry.kind === 'chain' ? new Chain(geometry.vertices, geometry.loop) : new Polygon(geometry.vertices);
    const isArc = definition.kind === 'arc' || !!platform;
    const material = {friction: definition.friction, restitution: definition.restitution};
    body.createFixture(matchContactBoundary(shape), {
      filterCategoryBits: round ? roundCategory : 1,
      filterMaskBits: isArc ? 0xffff ^ roundCategory : 0xffff,
      density: dynamic ? definition.mass / area : 0,
      ...material,
    });
    if (dynamic) body.setMassData({mass: definition.mass, center: {x: 0, y: 0},
      I: round ? definition.mass * definition.radius ** 2 / 2 : definition.mass * (definition.width ** 2 + definition.height ** 2) / 12});
    const arc = isArc ? circularSurface(body, definition, platform) : undefined;
    if (arc) arcs.set(body, arc);
    if (arc && platform && platform.backing.length > 1) {
      const backing = new Chain(platform.backing, false);
      // A round ball uses the physical edge. A nonzero Planck skin would
      // push it off the vertical tangent before it returns to the arc.
      backing.m_radius = 0;
      arcBackings.set(body.createFixture(backing, {...material, filterMaskBits: roundCategory}), arc);
    }
    objects.set(definition.id, {body, definition});
    if (!dynamic) topologyDirty = true;
    bodyIds.set(body, definition.id);
    for (const connection of attached) replaceConnection(connection);
  }

  function bodyFor(anchor: ConnectionAnchor) {
    return anchor.bodyId === null ? fixedAnchor : objects.get(anchor.bodyId)?.body;
  }

  function replaceConnection(definition: ExperimentConnection) {
    const definitions = [...objects.values()].map(entry => entry.definition);
    if (!isValidConnections([definition], definitions)) return false;
    if (definition.freeEnd) {
      removeConnection(definition.id);
      connections.set(definition.id, {definition: {...definition, a: {...definition.a}, b: {...definition.b}}});
      return true;
    }
    const bodyA = bodyFor(definition.a)!;
    const bodyB = bodyFor(definition.b)!;
    removeConnection(definition.id);
    if (definition.kind === 'spring') {
      const a = bodyA.getWorldPoint(definition.a), b = bodyB.getWorldPoint(definition.b);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const angle = (definition.angle ?? 0) * toRadians;
      const copy = {...definition, a: {...definition.a}, b: {...definition.b}};
      connections.set(definition.id, {definition: copy, spring: {definition: copy, bodyA, bodyB,
        onImpulse: (kind, a, b, j) => {
          forceRecorder.record(bodyA, kind, definition.id, a, {x: -j.x, y: -j.y});
          forceRecorder.record(bodyB, kind, definition.id, b, j);
        },
        direction: length ? {x: (b.x - a.x) / length, y: (b.y - a.y) / length} : {x: Math.cos(angle), y: Math.sin(angle)}}});
      bodyA.setAwake(true); bodyB.setAwake(true);
      return true;
    }
    const common = {bodyA, bodyB, localAnchorA: {x: definition.a.x, y: definition.a.y},
      localAnchorB: {x: definition.b.x, y: definition.b.y}, collideConnected: true};
    const a = bodyA.getWorldPoint(common.localAnchorA), b = bodyB.getWorldPoint(common.localAnchorB);
    const angle = definition.angle === undefined ? Math.atan2(b.y - a.y, b.x - a.x) : definition.angle * toRadians;
    const axis = bodyA.getLocalVector({x: Math.cos(angle), y: Math.sin(angle)});
    const end = {x: common.localAnchorA.x + definition.length * axis.x, y: common.localAnchorA.y + definition.length * axis.y};
    const joint = definition.fixed && definition.kind === 'rod'
      // Pin the far attachment, allowing the attached body to rotate about it.
      ? new RevoluteJoint({...common, localAnchorA: end})
      : definition.kind === 'rope' ? new RopeJoint({...common, maxLength: definition.length})
      : new DistanceJoint({...common, length: definition.length});
    const guides: Joint[] = [];
    if (definition.fixed && definition.kind === 'rope') {
      // A massless point-on-line guide prevents swing without locking body rotation.
      // The two unilateral limits bound the ray to 0 <= distance <= length;
      // neither exerts compression within that interval, so slack still falls freely.
      // Planck 1.4.2 leaves axial lever arms uninitialized at exactly zero Hz,
      // producing 0 * undefined in its solver. A negligible positive frequency
      // uses the public API and keeps axial spring forces below numeric tolerance.
      guides.push(new WheelJoint({...common, localAxisA: axis, frequencyHz: 1e-6, dampingRatio: 0}),
        new RopeJoint({...common, localAnchorA: end, maxLength: definition.length}));
      for (const guide of guides) world.createJoint(guide);
    }
    world.createJoint(joint);
    bodyA.setAwake(true);
    bodyB.setAwake(true);
    connections.set(definition.id, {definition: {...definition, a: {...definition.a}, b: {...definition.b}}, joint, guides});
    return true;
  }

  function read(id: string): Motion | undefined {
    const entry = objects.get(id);
    if (!entry) return;
    const {body} = entry;
    const position = body.getPosition();
    const velocity = body.getLinearVelocity();
    return {
      x: position.x, y: position.y, angle: body.getAngle() / toRadians,
      vx: velocity.x, vy: velocity.y, angularVelocity: body.getAngularVelocity() / toRadians,
    };
  }

  function setExternalForce(id: string, bodyId: string, force: {x: number; y: number}, localPoint = {x: 0, y: 0}) {
    idealSprings.clear();
    if (!objects.get(bodyId)?.body.isDynamic() || ![force.x, force.y, localPoint.x, localPoint.y].every(Number.isFinite)) return false;
    external.set(id, {bodyId, force: {...force}, localPoint: {...localPoint}});
    equilibrium.invalidate();
    equations.delete(objects.get(bodyId)!.body);
    planar.delete(objects.get(bodyId)!.body);
    objects.get(bodyId)!.body.setAwake(true);
    forceRecorder.invalidate();
    return true;
  }

  function nearAcceleratedSweep(body: Body, definition: ExperimentObject, acceleration: {x: Rational; y: Rational}) {
    const position = body.getPosition(), velocity = body.getLinearVelocity();
    const extent = isRound(definition.kind) ? definition.radius : Math.hypot(definition.width, definition.height) / 2;
    const bounds = (axis: 'x' | 'y') => {
      const a = acceleration[axis].toNumber(), v = velocity[axis], p = position[axis];
      const values = [p, p + v * SIMULATION_STEP + a * SIMULATION_STEP ** 2 / 2];
      const turn = a ? -v / a : -1;
      if (turn > 0 && turn < SIMULATION_STEP) values.push(p + v * turn + a * turn * turn / 2);
      return [Math.min(...values) - extent, Math.max(...values) + extent];
    };
    const horizontal = bounds('x'), vertical = bounds('y');
    let nearby = false;
    world.queryAABB({lowerBound: {x: horizontal[0], y: vertical[0]}, upperBound: {x: horizontal[1], y: vertical[1]}}, fixture => {
      if (fixture.getBody() === body || fixture.isSensor()) return true;
      nearby = true;
      return false;
    });
    return nearby;
  }

  function freeDrift(body: Body, acceleration: Vector, dt: number) {
    if (arcMotion.has(body)) return false;
    const contacts = [];
    for (let edge = body.getContactList(); edge; edge = edge.next) {
      if (edge.contact.isEnabled() && edge.contact.isTouching()) contacts.push(edge.contact);
    }
    if (contacts.length) return contacts.every(contact => {
      const other = contact.getFixtureA().getBody() === body ? contact.getFixtureB().getBody() : contact.getFixtureA().getBody();
      // Coupled bodies must use the same contact integration. An independent
      // half-kick can create relative velocity between co-falling bodies.
      // Only an opening contact with an immobile surface qualifies here.
      if (!other.isStatic()) return false;
      const normal = contact.getWorldManifold(null)?.normal;
      if (!normal) return false;
      const sign = contact.getFixtureB().getBody() === body ? 1 : -1;
      const velocity = body.getLinearVelocity();
      const speed = sign * (normal.x * velocity.x + normal.y * velocity.y);
      const change = sign * (normal.x * acceleration.x + normal.y * acceleration.y);
      return speed >= 0 && (change > 0 || speed + change * dt > 0);
    });
    // Newly authored contacts have not reached Planck's contact list yet.
    // Preserve the contact solver's full force integration for those bodies.
    for (let own = body.getFixtureList(); own; own = own.getNext()) {
      let touching = false;
      world.queryAABB(own.getAABB(0), other => {
        if (other.getBody() === body || other.isSensor()) return true;
        const a = own!.getShape(), b = other.getShape();
        for (let i = 0; i < a.getChildCount(); i++) for (let j = 0; j < b.getChildCount(); j++) {
          if (testOverlap(a, i, b, j, body.getTransform(), other.getBody().getTransform())) {
            touching = true;
            return false;
          }
        }
        return true;
      });
      if (touching) return false;
    }
    return true;
  }

  function nearFieldSweep(body: Body, definition: ExperimentObject, reach: number) {
    const extent = isRound(definition.kind) ? definition.radius : Math.hypot(definition.width, definition.height) / 2;
    const p = body.getPosition(), radius = reach + extent;
    let near = false;
    // A radial bound covers the whole curved path, including loops which end
    // where they began and excursions behind the initial velocity tangent.
    world.queryAABB({lowerBound: {x: p.x - radius, y: p.y - radius}, upperBound: {x: p.x + radius, y: p.y + radius}}, fixture => {
      if (fixture.getBody() === body || fixture.isSensor()) return true;
      near = true; return false;
    });
    return near;
  }

  function step() {
    if (fieldIntegrationErrors.size || fields.errors().length) {forceRecorder.invalidate(); return;}
    surfaceRiders.clear(); surfaceLoads.clear();
    if (topologyDirty) {
      rebuildStaticBoundary([...objects.values()], {roundCategory, contactTolerance, onArcBacking(fixture, body) {
        const arc = arcs.get(body); if (arc) arcBackings.set(fixture, arc);
      }});
      topology = createStaticTopology(objects.values()); topologyDirty = false; prepareContacts = true;
    }
    if (prepareContacts) {world.step(0); prepareContacts = false;}
    const before = new Map([...objects].map(([id, {body}]) => [id, {...body.getLinearVelocity()}]));
    const fieldCheckpoint = fields.responsive(0) || [...objects.values()].some(({definition}) => fields.responsive(definition.charge ?? 0))
      ? new Map([...objects.values()].map(({body}) => [body, {position: {...body.getPosition()}, velocity: {...body.getLinearVelocity()},
        angle: body.getAngle(), spin: body.getAngularVelocity()}])) : undefined;
    const discardFieldTick = () => {
      for (const [body, state] of fieldCheckpoint ?? []) {
        body.setTransform(state.position, state.angle); body.setLinearVelocity(state.velocity); body.setAngularVelocity(state.spin);
      }
      world.clearForces(); equations.clear(); planar.clear(); idealSprings.clear(); arcMotion.clear();
      fieldLoads.clear(); surfaceRiders.clear(); surfaceLoads.clear(); equilibrium.invalidate(); forceRecorder.invalidate(); prepareContacts = true;
      // Public Planck control discards warm-start impulses from an abandoned
      // partial tick when the user corrects the field and resumes.
      if (!resumeFieldCold) savedWarmStarting = world.getWarmStarting();
      world.setWarmStarting(false); resumeFieldCold = true;
    };
    const velocityEvents = new Set<Body>();
    const definitions = new Map([...objects.values()].map(({body, definition}) => [body, definition]));
    const fieldBodies = new Set([...objects.values()].filter(({body, definition}) => body.isDynamic() && fields.responsive(definition.charge ?? 0)).map(({body}) => body));
    const springs = [...connections.values()].flatMap(entry => entry.spring ? [entry.spring] : []);
    const springCount = springSubsteps(springs, SIMULATION_STEP);
    const springBodies = new Set(springs.flatMap(spring => [spring.bodyA, spring.bodyB]).filter(body => body.isDynamic()));
    constrained = new Set([...connections.values()].flatMap(({definition}) => definition.freeEnd ? []
      : [definition.a, definition.b].flatMap(anchor => anchor.bodyId ? [objects.get(anchor.bodyId)!.body] : [])));
    const analyticAcceleration = new Map<Body, {x: Rational; y: Rational}>();
    for (const {body} of objects.values()) if (body.isDynamic() && !constrained.has(body) && !fieldBodies.has(body)) {
      const gravity = world.getGravity();
      const scale = Rational.from(body.getGravityScale());
      analyticAcceleration.set(body, {x: Rational.from(gravity.x).multiply(scale), y: Rational.from(gravity.y).multiply(scale)});
    }
    for (const applied of external.values()) {
      const body = objects.get(applied.bodyId)?.body;
      const acceleration = body && analyticAcceleration.get(body);
      if (!body || !acceleration) continue;
      if (!body.isFixedRotation() && (applied.localPoint.x || applied.localPoint.y)) {
        analyticAcceleration.delete(body);
        continue;
      }
      const mass = Rational.from(body.getMass());
      acceleration.x = acceleration.x.add(Rational.from(applied.force.x).divide(mass));
      acceleration.y = acceleration.y.add(Rational.from(applied.force.y).divide(mass));
    }
    const fieldBase = (body: Body) => {
      const g = world.getGravity(), base = {x: g.x * body.getGravityScale(), y: g.y * body.getGravityScale()};
      for (const applied of external.values()) if (objects.get(applied.bodyId)?.body === body) {
        base.x += applied.force.x / body.getMass(); base.y += applied.force.y / body.getMass();
      }
      return base;
    };
    const fieldBounds = new Map<Body, {speed: number; acceleration: number; rotationRate: number}>();
    for (const body of fieldBodies) {
      try {
        fieldBounds.set(body, fields.advance({position: {...body.getPosition()}, velocity: {...body.getLinearVelocity()}}, ticks * SIMULATION_STEP,
          SIMULATION_STEP, body.getMass(), definitions.get(body)!.charge ?? 0, fieldBase(body)).bounds);
      } catch (error) {
        fieldIntegrationErrors.set(definitions.get(body)!.id, error instanceof Error ? error.message : '场积分失败');
      }
    }
    if (fieldIntegrationErrors.size || fields.errors().length) {discardFieldTick(); return;}
    let fieldCount = Math.max(1, ...[...fieldBounds.values()].map(bound => Math.ceil(bound.speed * SIMULATION_STEP / 1.5)));
    const travelRate = Math.max(0, ...[...objects.values()].filter(({body}) => body.isDynamic()).map(({body}) => {
      const velocity = body.getLinearVelocity(), acceleration = analyticAcceleration.get(body);
      const field = fieldBounds.get(body);
      if (field) return field.speed;
      return Math.hypot(velocity.x, velocity.y) + SIMULATION_STEP * (acceleration
        ? Math.hypot(acceleration.x.toNumber(), acceleration.y.toNumber()) : 0);
    }));
    // CCD must inspect the entire analytic sweep even once free-fall speed
    // exceeds Planck's per-step maximum translation.
    let curvatureCount = 1;
    for (const {body, definition} of objects.values()) {
      const acceleration = analyticAcceleration.get(body);
      const field = fieldBounds.get(body);
      if (!acceleration && !field) continue;
      const amount = field?.acceleration ?? Math.hypot(acceleration!.x.toNumber(), acceleration!.y.toNumber());
      const near = field ? nearFieldSweep(body, definition, field.speed * SIMULATION_STEP) : nearAcceleratedSweep(body, definition, acceleration!);
      if (!amount || !near && !constrained.has(body)) continue;
      const size = isRound(definition.kind) ? definition.radius : Math.min(definition.width, definition.height) / 2;
      // The parabolic deviation from a CCD chord is a*h²/8. Keep it below
      // one eighth of the moving shape's smallest dimension near geometry.
      curvatureCount = Math.max(curvatureCount, Math.ceil(SIMULATION_STEP * Math.sqrt(amount / size)));
      if (field) fieldCount = Math.max(fieldCount, Math.ceil(SIMULATION_STEP * Math.sqrt(amount / size)));
      // Contacts and joints use forces evaluated at their actual constrained
      // states, with a small rotation increment instead of a fictitious free
      // Lorentz trajectory. Free uniform motion has no such stability limit.
      if (field && (constrained.has(body) || !freeDrift(body, fieldBase(body), SIMULATION_STEP))) {
        curvatureCount = Math.max(curvatureCount, Math.ceil(SIMULATION_STEP * field.rotationRate / .025));
        fieldCount = Math.max(fieldCount, Math.ceil(SIMULATION_STEP * field.rotationRate / .025));
      }
    }
    if (!Number.isFinite(fieldCount) || fieldCount > 16384) {
      for (const body of fieldBodies) fieldIntegrationErrors.set(definitions.get(body)!.id, '场力要求的接触求解子步超过单步预算，已保留上一有效状态并暂停');
      discardFieldTick(); return;
    }
    const count = Math.max(springCount, curvatureCount, Math.ceil(travelRate * SIMULATION_STEP / 1.5));
    const dt = SIMULATION_STEP / count;
    forceRecorder.beginTick((ticks + 1) * SIMULATION_STEP);
    const arcSurfaces = continuousArcs = continuousCircularSurfaces([...arcs.values()]);
    const gravity = world.getGravity();
    function gravityCorrection(sign: number) {
      // Planck kicks gravity for a full h before drifting positions. Shift half
      // of that kick after the drift on spring bodies to match velocity Verlet.
      // This also keeps the damped hanging equilibrium exactly at extension mg/k.
      for (const body of springBodies) {
        const amount = sign * body.getMass() * body.getGravityScale() * dt / 2;
        if (gravity.x || gravity.y) body.applyLinearImpulse({x: gravity.x * amount, y: gravity.y * amount}, body.getWorldCenter(), true);
        const field = fieldLoads.get(body);
        if (field) body.applyLinearImpulse({x: sign * field.x * dt / 2, y: sign * field.y * dt / 2}, body.getWorldCenter(), true);
      }
    }
    for (let substep = 0; substep < count; substep++) {
      surfaceRiders.clear(); surfaceLoads.clear();
      fieldTime = ticks * SIMULATION_STEP + substep * dt;
      fieldLoads.clear();
      for (const body of fieldBodies) fieldLoads.set(body, fields.sample({position: body.getPosition(), velocity: body.getLinearVelocity()}, fieldTime, definitions.get(body)!.charge ?? 0)
        .reduce((force, reading) => ({x: force.x + reading.vector.x, y: force.y + reading.vector.y}), {x: 0, y: 0}));
      if (fields.errors().length) {discardFieldTick(); return;}
      equilibrium.beginStep(dt);
      // A certified recipient stays at its step-start pose. Loads must use
      // that same moment origin, not the temporary Planck prediction which
      // the equilibrium solver has not restored yet.
      const supportCentres = new Map([...objects.values()].map(({body}) => [body, {...body.getWorldCenter()}]));
      interrupted.clear();
      const startTime = simulationTime(physicalTicks, substep, count);
      const endTime = simulationTime(physicalTicks, substep + 1, count);
      const candidates = new Map<Body, ReturnType<typeof motionSegment>>();
      for (const {body} of objects.values()) {
        const acceleration = analyticAcceleration.get(body);
        if (!acceleration) { equations.delete(body); continue; }
        let equation = equations.get(body);
        if (!equation) {
          equation = motionSegment(startTime, body.getPosition(), body.getLinearVelocity(), acceleration, body.getAngle(), body.getAngularVelocity());
        }
        candidates.set(body, equation);
      }
      const fixedEntries = [...objects.values()].filter(({body}) => body.isStatic() || !constrained.has(body)
        && body.getLinearVelocity().x === 0 && body.getLinearVelocity().y === 0 && body.getAngularVelocity() === 0)
        .map(({body, definition}) => ({fixed: true, definition: {...definition, x: body.getPosition().x, y: body.getPosition().y, angle: body.getAngle() / toRadians}}));
      const stamp = JSON.stringify(fixedEntries);
      if (stamp !== boundaryStamp) {boundaryStamp = stamp; boundary = buildContinuousBoundary(fixedEntries);}
      const bodies = new Map([...objects].map(([id, {body}]) => [id, body]));
      const prePlanes = new Map<Body, NonNullable<ReturnType<typeof continuousSupport>>>();
      for (const [body, equation] of candidates) {
        const proposal = continuousSupport(body, definitions.get(body)!, equation, planar.get(body), startTime, endTime, boundary.runs, bodies);
        if (proposal && (![...proposal.owners].some(owner => owner.isDynamic())
          || proposal.segment.motion.acceleration.x === 0 && proposal.segment.motion.acceleration.y === 0)) prePlanes.set(body, proposal);
      }
      const departures = new Map<Body, NonNullable<ReturnType<typeof circularDeparture>> & {used?: boolean}>();
      for (const [body, equation] of candidates) if (!prePlanes.has(body)) {
        const departure = circularDeparture(body, definitions.get(body)!, equation, startTime, endTime, arcSurfaces, equation.acceleration, boundary.runs, bodies);
        if (departure && [...departure.proposal.owners].some(owner => owner.isDynamic())
          && departure.proposal.segment.motion.acceleration.x === 0 && departure.proposal.segment.motion.acceleration.y === 0) departures.set(body, departure);
      }
      const supportPlans = new Map([...prePlanes, ...[...departures].map(([body, departure]) => [body, departure.proposal] as const)]);
      const removeSupport = (body: Body) => {prePlanes.delete(body); departures.delete(body); supportPlans.delete(body);};
      const rejectedByCollision = new Set<Body>();
      const extent = (body: Body) => {const shape = definitions.get(body)!;
        return isRound(shape.kind) ? shape.radius : Math.hypot(shape.width, shape.height) / 2;};
      for (const [rider, proposal] of supportPlans) for (const {body: other} of objects.values()) {
        if (!other.isDynamic() || other === rider || proposal.owners.has(other)) continue;
        const second = supportPlans.get(other), from = other.getPosition(), to = second?.state.position ?? from;
        const radius = extent(other) + (second ? 0 : 2); // Planck's maximum numerical substep translation.
        const bounds = {minX: Math.min(from.x, to.x) - radius, maxX: Math.max(from.x, to.x) + radius,
          minY: Math.min(from.y, to.y) - radius, maxY: Math.max(from.y, to.y) + radius};
        const targets = [rider, ...proposal.owners].filter(target => target.isDynamic());
        for (const target of targets) {
          const start = target.getPosition(), end = target === rider ? proposal.state.position : start, reach = extent(target);
          if (Math.min(start.x, end.x) - reach <= bounds.maxX && Math.max(start.x, end.x) + reach >= bounds.minX
            && Math.min(start.y, end.y) - reach <= bounds.maxY && Math.max(start.y, end.y) + reach >= bounds.minY) rejectedByCollision.add(rider);
        }
      }
      rejectedByCollision.forEach(removeSupport);
      const carriedLoads = (time?: number, side = 1) => {
        surfaceRiders.clear(); surfaceLoads.clear();
        for (const [body, proposal] of supportPlans) {
          surfaceRiders.set(body, proposal.owners);
          const departure = departures.get(body), localTime = time === undefined ? undefined : time - (departure?.delay ?? 0);
          if (localTime !== undefined && (localTime < 0 || localTime === 0 && side < 0 && departure)) continue;
          const weight = time === undefined && departure ? departure.duration / dt : 1;
          for (const reaction of localTime === undefined ? proposal.reactions : proposal.loadsAt(localTime, side)) if (reaction.body !== body && reaction.body.isDynamic()) {
            const load = surfaceLoads.get(reaction.body) ?? {force: {x: 0, y: 0}, torque: 0};
            const centre = supportCentres.get(reaction.body)!;
            load.force.x += reaction.vector.x * weight; load.force.y += reaction.vector.y * weight;
            load.torque += ((reaction.point.x - centre.x) * reaction.vector.y - (reaction.point.y - centre.y) * reaction.vector.x) * weight;
            surfaceLoads.set(reaction.body, load);
          }
        }
      };
      const maximumCertificates = prePlanes.size + departures.size;
      for (let attempt = 0; supportPlans.size && attempt <= maximumCertificates; attempt++) {
        carriedLoads();
        const rejectedBodies = new Set<Body>();
        const times = [...new Set([0, dt, ...[...supportPlans].flatMap(([body, proposal]) => proposal.events.map(time => time + (departures.get(body)?.delay ?? 0)))])];
        for (const time of times) for (const side of [-1, 1]) {
          carriedLoads(time, side);
          const certificate = equilibrium.finishStep(false);
          for (const [rider, proposal] of supportPlans) if ([...proposal.owners].some(owner => owner.isDynamic() && !certificate.locked.has(owner))) rejectedBodies.add(rider);
        }
        const rejected = [...supportPlans].filter(([body]) => rejectedBodies.has(body));
        carriedLoads();
        if (!rejected.length) break;
        rejected.forEach(([body]) => removeSupport(body));
        carriedLoads();
      }
      const springCandidates = new Map<Spring, NonNullable<ReturnType<typeof createIdealSpringMotion>>>();
      for (const spring of springs) {
        const pair = [spring.bodyA, spring.bodyB];
        const blocked = pair.some(body => fieldBodies.has(body) || body.isDynamic() && [...connections.values()].filter(entry => !entry.definition.freeEnd
          && [entry.definition.a.bodyId, entry.definition.b.bodyId].includes(bodyIds.get(body) ?? null)).length !== 1)
          || [...objects.values()].some(({body}) => body.isDynamic() && !pair.includes(body));
        const load = (body: Body) => {
          const g = world.getGravity(), result = {x: g.x * body.getGravityScale(), y: g.y * body.getGravityScale()};
          for (const force of external.values()) if (objects.get(force.bodyId)?.body === body) {
            if (!body.isFixedRotation() && (force.localPoint.x || force.localPoint.y)) return null;
            result.x += force.force.x / body.getMass(); result.y += force.force.y / body.getMass();
          }
          return result;
        };
        const firstLoad = load(spring.bodyA), secondLoad = load(spring.bodyB);
        const motion = !blocked && firstLoad && secondLoad && (idealSprings.get(spring)
          ?? createIdealSpringMotion(spring, firstLoad, secondLoad, startTime));
        if (!motion) {idealSprings.delete(spring); continue;}
        const radius = (body: Body) => {
          const definition = definitions.get(body);
          return definition ? isRound(definition.kind) ? definition.radius : Math.hypot(definition.width, definition.height) / 2 : 0;
        };
        let unsafe = motion.minimumLength <= radius(spring.bodyA) + radius(spring.bodyB);
        for (const body of pair) for (let edge = body.getContactList(); edge; edge = edge.next) {
          if (edge.contact.isEnabled() && edge.contact.isTouching()) unsafe = true;
        }
        for (const bound of motion.bounds(startTime, endTime)) {
          const extent = radius(bound.body);
          world.queryAABB({lowerBound: {x: bound.minX - extent, y: bound.minY - extent}, upperBound: {x: bound.maxX + extent, y: bound.maxY + extent}}, fixture => {
            if (!(fixture.getBody().isDynamic() && pair.includes(fixture.getBody())) && !fixture.isSensor()) unsafe = true;
            return !unsafe;
          });
        }
        if (unsafe) {idealSprings.delete(spring); continue;}
        springCandidates.set(spring, motion);
      }
      forceRecorder.beginSubstep(dt);
      const fieldCandidates = new Map<Body, {state: FieldState; start: Vector; spin: number; angle: number; kick: Vector}>();
      for (const body of fieldBodies) {
        const definition = definitions.get(body)!, mass = body.getMass();
        const state = {position: {...body.getPosition()}, velocity: {...body.getLinearVelocity()}};
        const base = fieldBase(body);
        let torque = false;
        for (const applied of external.values()) if (objects.get(applied.bodyId)?.body === body) {
          if (!body.isFixedRotation() && (applied.localPoint.x || applied.localPoint.y)) torque = true;
        }
        const actual = fields.sample(state, fieldTime, definition.charge ?? 0);
        const actualAcceleration = actual.reduce((a, reading) => ({x: a.x + reading.vector.x / mass, y: a.y + reading.vector.y / mass}), {...base});
        const canDrift = !constrained.has(body) && !torque && freeDrift(body, actualAcceleration, dt);
        let prediction: {state: FieldState; impulses: FieldForce[]};
        try {
          prediction = canDrift ? fields.advance(state, fieldTime, dt, mass, definition.charge ?? 0, base)
            : {state, impulses: actual.map(reading => ({...reading, vector: {x: reading.vector.x * dt, y: reading.vector.y * dt}}))};
        } catch (error) {
          fieldIntegrationErrors.set(definition.id, error instanceof Error ? error.message : '场积分失败');
          discardFieldTick(); return;
        }
        if (fields.errors().length) {discardFieldTick(); return;}
        const impulse = prediction.impulses.reduce((sum, reading) => ({x: sum.x + reading.vector.x, y: sum.y + reading.vector.y}), {x: 0, y: 0});
        const fieldForce = {x: impulse.x / dt, y: impulse.y / dt};
        fieldLoads.set(body, fieldForce);
        if (fieldForce.x || fieldForce.y) body.applyForceToCenter(fieldForce, true);
        for (const reading of prediction.impulses) forceRecorder.record(body, reading.kind, reading.source, body.getWorldCenter(), reading.vector);
        if (!fieldIntegrationErrors.has(definition.id) && canDrift) {
          fieldCandidates.set(body, {state: prediction.state, start: state.position, spin: body.getAngularVelocity(),
            angle: body.getAngle() + body.getAngularVelocity() * dt,
            kick: {x: base.x * dt + impulse.x / mass, y: base.y * dt + impulse.y / mass}});
        }
      }
      for (const [rider, proposal] of prePlanes) for (const reaction of proposal.reactions) {
        const application = reaction.body === rider ? {x: rider.getPosition().x + reaction.point.x - proposal.state.position.x,
          y: rider.getPosition().y + reaction.point.y - proposal.state.position.y} : reaction.point;
        if (reaction.body.isDynamic() && (reaction.body === rider || reaction.body.isAwake())) reaction.body.applyForce(reaction.vector, application, true);
        forceRecorder.record(reaction.body, reaction.kind, reaction.source, application, {x: reaction.vector.x * dt, y: reaction.vector.y * dt});
      }
      for (const [id, applied] of external) {
        const body = objects.get(applied.bodyId)?.body;
        if (!body) continue;
        const point = body.getWorldPoint(applied.localPoint);
        if (body.isAwake()) body.applyForce(applied.force, point, true);
        forceRecorder.record(body, 'external', id, point, {x: applied.force.x * dt, y: applied.force.y * dt});
      }
      for (const spring of springs) dampSpring(spring, dt / 2);
      for (const spring of springs) kickSpring(spring, dt / 2);
      gravityCorrection(-1);
      for (const [ball, mode] of arcMotion) if ('support' in mode) ball.setAwake(true);
      const roundStarts = arcSurfaces.length ? [...objects.values()].filter(({definition}) => isRound(definition.kind))
        .map(({body, definition}) => ({body, definition, start: {...body.getWorldCenter()}, velocity: {...body.getLinearVelocity()}})) : [];
      const halfKicks: {body: Body; acceleration: Vector}[] = [];
      for (const [body, equation] of candidates) {
        if (!body.isAwake()) continue;
        const acceleration = prePlanes.get(body)?.segment.motion.acceleration ?? equation.acceleration, velocity = body.getLinearVelocity();
        if ((!acceleration.x && !acceleration.y) || !prePlanes.has(body) && !freeDrift(body, acceleration, dt)) continue;
        body.setLinearVelocity({x: velocity.x - acceleration.x * dt / 2, y: velocity.y - acceleration.y * dt / 2});
        halfKicks.push({body, acceleration});
      }
      for (const [body, candidate] of fieldCandidates) {
        // Present the exact trajectory chord to Planck's CCD. Its forces then
        // kick to this drift speed; only an uninterrupted chord may receive
        // the analytic endpoint velocity below.
        body.setLinearVelocity({x: (candidate.state.position.x - candidate.start.x) / dt - candidate.kick.x,
          y: (candidate.state.position.y - candidate.start.y) / dt - candidate.kick.y});
      }
      stepPhysics(world, dt);
      for (const [body, equation] of candidates) {
        const position = body.getPosition(), velocity = body.getLinearVelocity(), initial = equation.at(startTime);
        const predicted = {x: initial.position.x + velocity.x * dt, y: initial.position.y + velocity.y * dt};
        const tolerance = 64 * Number.EPSILON * Math.max(1, Math.abs(position.x), Math.abs(position.y));
        if (Math.hypot(position.x - predicted.x, position.y - predicted.y) > tolerance
          || Math.abs(body.getAngle() - initial.angle - body.getAngularVelocity() * dt) > 64 * Number.EPSILON * Math.max(1, Math.abs(initial.angle))) {
          interrupted.add(body);
        }
      }
      for (const {body, acceleration} of halfKicks) {
        const velocity = body.getLinearVelocity();
        body.setLinearVelocity({x: velocity.x + acceleration.x * dt / 2, y: velocity.y + acceleration.y * dt / 2});
      }
      projectContactKick(halfKicks.map(kick => kick.body), {onImpulse(reaction) {
        let id = kickContacts.get(reaction.contact);
        if (id === undefined) {id = ++nextKickContact; kickContacts.set(reaction.contact, id);}
        interrupted.add(reaction.body);
        forceRecorder.record(reaction.body, reaction.kind === 'normal' ? 'normal' : 'kineticFriction', `kick-contact-${id}:${reaction.pointIndex}`, reaction.point, reaction.vector);
      }});
      forceRecorder.collectContacts();
      for (const [id, entry] of connections) {
        if (entry.joint) forceRecorder.collectJoint(entry.joint, id, entry.definition.kind === 'rope' ? 'tension' : 'rod');
        entry.guides?.forEach((joint, index) => forceRecorder.collectJoint(joint, `${id}:guide-${index}`, 'constraint'));
      }
      for (let contact = world.getContactList(); contact; contact = contact.getNext()) {
        const ideal = idealLineCollision(contact, definitions, candidates, startTime, endTime);
        if (!ideal) continue;
        for (const [body, equation] of [[ideal.a, ideal.first], [ideal.b, ideal.second]] as const) {
          const state = equation.at(endTime);
          body.setTransform(state.position, state.angle); body.setLinearVelocity(state.velocity);
          body.setAngularVelocity(state.spin); candidates.set(body, equation); interrupted.delete(body);
        }
        const force = ideal.impulse * ideal.sign / dt;
        const vector = {x: ideal.axis === 'x' ? force : 0, y: ideal.axis === 'y' ? force : 0};
        forceRecorder.replaceContactReactions([contact], []);
        forceRecorder.record(ideal.a, 'normal', 'ideal-collision', ideal.point, {x: -vector.x * dt, y: -vector.y * dt}, true);
        forceRecorder.record(ideal.b, 'normal', 'ideal-collision', ideal.point, {x: vector.x * dt, y: vector.y * dt}, true);
      }
      for (const {body, definition, start, velocity} of roundStarts) {
        if (prePlanes.has(body)) continue;
        const load = analyticAcceleration.get(body);
        const field = fieldLoads.get(body);
        const departure = departures.get(body);
        const motion = resolveCircularSurfaces(body, definition, start, velocity, arcSurfaces, arcMotion.get(body), dt, forceRecorder, load ? {
          appliedAcceleration: {x: load.x.toNumber(), y: load.y.toNumber()}, lines: boundary.runs.filter(run => run.spans.every(span => bodies.get(span.owner.id)?.isStatic() || departure?.proposal.owners.has(bodies.get(span.owner.id)!))), bodies,
          certifiedBodies: departure?.proposal.owners,
          onLineInterval(line) {if (departure?.line.id === line.id) departure.used = true;},
          onTakeoverContacts(contacts) {forceRecorder.scaleContactWindow(contacts, 0);},
        } : field ? {appliedAcceleration: {x: gravity.x * body.getGravityScale() + field.x / body.getMass(),
          y: gravity.y * body.getGravityScale() + field.y / body.getMass()}, lines: boundary.runs, bodies} : undefined);
        if (motion) arcMotion.set(body, motion);
        else arcMotion.delete(body);
      }
      gravityCorrection(1);
      for (const spring of springs) kickSpring(spring, dt / 2);
      // Reverse the damper order for a symmetric dissipative split in networks.
      for (let i = springs.length - 1; i >= 0; i--) dampSpring(springs[i], dt / 2);
      for (const [spring, motion] of springCandidates) {
        if ([spring.bodyA, spring.bodyB].some(body => interrupted.has(body) || arcMotion.has(body))) {idealSprings.delete(spring); continue;}
        const state = motion.at(endTime);
        for (const [body, next] of [[spring.bodyA, state.a], [spring.bodyB, state.b]] as const) if (body.isDynamic()) {
          body.setTransform(next.position, next.angle); body.setLinearVelocity(next.velocity); body.setAngularVelocity(next.spin);
        }
        forceRecorder.restoreSource('spring', spring.definition.id);
        spring.onImpulse?.('spring', spring.bodyA.getWorldPoint(spring.definition.a), spring.bodyB.getWorldPoint(spring.definition.b), motion.impulse(startTime, endTime));
        idealSprings.set(spring, motion);
      }
      for (const [body, departure] of departures) if (!departure.used) removeSupport(body);
      carriedLoads();
      const resting = equilibrium.finishStep();
      forceRecorder.replaceContactReactions(resting.contacts, resting.reactions);
      for (const impulse of resting.impulses) forceRecorder.record(impulse.body, impulse.kind, impulse.source, impulse.point, impulse.vector, true);
      for (const {body, definition} of objects.values()) {
        const field = fieldCandidates.get(body);
        if (field && !interrupted.has(body) && !arcMotion.has(body) && !resting.locked.has(body)) {
          const position = body.getPosition(), expected = field.state.position;
          const tolerance = 128 * Number.EPSILON * Math.max(1, Math.abs(position.x), Math.abs(position.y), Math.abs(expected.x), Math.abs(expected.y));
          if (Math.hypot(position.x - expected.x, position.y - expected.y) <= tolerance && Math.abs(body.getAngle() - field.angle) <= tolerance) {
            body.setTransform(expected, field.angle); body.setLinearVelocity(field.state.velocity); body.setAngularVelocity(field.spin);
          }
        }
        const supported = prePlanes.get(body);
        if (supported && !interrupted.has(body) && [...supported.owners].every(owner => !owner.isDynamic() || resting.locked.has(owner))) {
          body.setTransform(supported.state.position, supported.state.angle); body.setLinearVelocity(supported.state.velocity); body.setAngularVelocity(supported.state.spin);
          planar.set(body, supported.segment); equations.delete(body); arcMotion.delete(body); continue;
        }
        const equation = candidates.get(body);
        const arc = arcMotion.get(body);
        const plane = equation && !arc && !resting.locked.has(body)
          ? planarMotion(body, definition, equation, planar.get(body), startTime, endTime) : null;
        if (plane) {
          if (plane.hasVelocityEvent) velocityEvents.add(body);
          body.setTransform(plane.state.position, plane.state.angle); body.setLinearVelocity(plane.state.velocity);
          body.setAngularVelocity(plane.state.spin); planar.set(body, plane.segment); equations.delete(body);
          forceRecorder.replaceContactReactions(plane.contacts, plane.reactions);
          continue;
        }
        planar.delete(body);
        if (!equation || interrupted.has(body) || arc || resting.locked.has(body)) {
          equations.delete(body);
          continue;
        }
        const state = equation.at(endTime);
        body.setTransform(state.position, state.angle);
        body.setLinearVelocity(state.velocity);
        body.setAngularVelocity(state.spin);
        equations.set(body, equation);
      }
    }
    for (const [id, {body}] of objects) {
      const previous = before.get(id)!;
      const velocity = body.getLinearVelocity();
      const average = {x: (velocity.x - previous.x) / SIMULATION_STEP, y: (velocity.y - previous.y) / SIMULATION_STEP};
      accelerations.set(id, velocityEvents.has(body) ? average : equations.get(body)?.acceleration ?? planar.get(body)?.motion.acceleration ?? average);
    }
    forceRecorder.endTick();
    if (resumeFieldCold) {world.setWarmStarting(savedWarmStarting); resumeFieldCold = false;}
    ticks++;
    physicalTicks++;
  }

  setWorld(initial);
  for (const object of initial.objects) replaceObject(object);
  for (const connection of initial.connections ?? []) replaceConnection(connection);

  return {
    implementation: SIMULATION_IMPLEMENTATION,
    get time() { return ticks * SIMULATION_STEP; },
    resetTime() { ticks = 0; remainder = 0; fieldTime = 0; refreshFields(); equilibrium.invalidate(); forceRecorder.resetTime(); },
    forceSnapshot: () => forceRecorder.snapshot(ticks * SIMULATION_STEP),
    fieldErrors: (): FieldError[] => [...fields.errors(), ...[...fieldIntegrationErrors].map(([id, message]) => ({id, message}))],
    motionEquation(id: string) { const body = objects.get(id)?.body; return body && (equations.get(body) ?? planar.get(body)?.motion)?.equation(); },
    oscillationEquation(id: string) {const body = objects.get(id)?.body;
      return [...idealSprings.entries()].find(([spring]) => spring.bodyA === body || spring.bodyB === body)?.[1].equation();},
    setExternalForce,
    removeExternalForce(id: string) {external.delete(id); idealSprings.clear(); equilibrium.invalidate(); equations.clear(); planar.clear(); forceRecorder.invalidate();},
    step, read, replaceObject, removeObject, setWorld, replaceConnection, removeConnection,
    connectionSnapshot: () => [...connections.values()].map(({definition}) => ({...definition, a: {...definition.a}, b: {...definition.b}})),
    snapshot: () => [...objects.values()].map(({definition}) => ({...definition, ...read(definition.id)})),
    measurements: (): BodyMeasurement[] => [...objects.values()].map(({definition, body}) => {
      const acceleration = accelerations.get(definition.id);
      return {id: definition.id, number: definition.number, ...read(definition.id)!,
        ax: acceleration?.x ?? (body.isDynamic() ? null : 0), ay: acceleration?.y ?? (body.isDynamic() ? null : 0)};
    }),
    advance(elapsed: number, speed: number) {
      remainder += Math.min(elapsed, 0.1) * speed;
      const count = Math.floor((remainder + 1e-12) / SIMULATION_STEP);
      for (let i = 0; i < count; i++) step();
      remainder = Math.max(0, remainder - count * SIMULATION_STEP);
      return count > 0;
    },
  };
}

export function updateSimulationImplementation(current: ReturnType<typeof createSimulation>, settings: ExperimentScene) {
  if (current.implementation === SIMULATION_IMPLEMENTATION) return current;
  return createSimulation({...settings, objects: current.snapshot(), connections: current.connectionSnapshot()}, current.time);
}
