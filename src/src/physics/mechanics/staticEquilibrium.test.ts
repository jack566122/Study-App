import {Box, Circle, Edge, Settings, World} from 'planck';
import {describe, expect, it} from 'vitest';
import {placeObject} from './scene';
import {contactPlane, createStaticEquilibrium, type EquilibriumBody} from './staticEquilibrium';
import {createSimulation} from './simulation';
import {createScene} from './scene';

const dt = 1 / 120;
function fixtureWorld(gravity = {x: 0, y: -9.81}) {
  const world = new World({gravity});
  const edge = new Edge({x: -100, y: 0}, {x: 100, y: 0}); edge.m_radius = 2e-8;
  const ground = world.createBody(); ground.createFixture(edge, {friction: .5});
  const entries: EquilibriumBody[] = [];
  function box(id: string, x: number, y: number, width = 1, height = 1, vx = 0, friction = .5) {
    const shape = new Box(width / 2, height / 2); shape.m_radius = 2e-8;
    const body = world.createDynamicBody({position: {x, y}, linearVelocity: {x: vx, y: 0}, allowSleep: false});
    body.createFixture(shape, {density: 1 / (width * height), friction});
    entries.push({body, definition: {...placeObject('box', {x, y}, false, id), width, height, vx, friction}});
    return body;
  }
  const solver = createStaticEquilibrium(world, () => entries);
  function step(h = dt) {
    solver.beginStep(h); const previous = Settings.linearSlop; Settings.linearSlop = 1e-8;
    try {world.step(h, 10, 6);} finally {Settings.linearSlop = previous;}
    return solver.finishStep();
  }
  return {world, entries, box, step, solver};
}

describe('proved planar static equilibrium', () => {
  it('pre-proves stationary supports under an ignored moving load without mutating bodies or held state', () => {
    const scene=fixtureWorld();
    const base=scene.box('base',0,.5,4,1);
    let ignored: typeof base | undefined;
    let wrench={force:{x:0,y:0},torque:0};
    const solver=createStaticEquilibrium(scene.world,()=>scene.entries,{
      ignored:body=>body===ignored,
      load:body=>body===base?wrench:{force:{x:0,y:0},torque:0},
    });
    solver.beginStep();scene.world.step(dt,10,6);solver.finishStep();
    expect(solver.isHeld(base)).toBe(true);
    const rider=scene.world.createDynamicBody({position:{x:.25,y:1.5},linearVelocity:{x:2,y:0},allowSleep:false});
    rider.createFixture(new Circle(.5),{density:1,friction:0});
    scene.entries.push({body:rider,definition:placeObject('circle',rider.getPosition(),false,'rider')});
    ignored=rider;wrench={force:{x:0,y:-9.81},torque:-.25*9.81};
    const state=()=>[base,rider].map(body=>({position:{...body.getPosition()},velocity:{...body.getLinearVelocity()},angle:body.getAngle(),spin:body.getAngularVelocity(),awake:body.isAwake()}));
    solver.beginStep();
    const before=state(),preview=solver.finishStep(false);
    expect(preview.locked.has(base)).toBe(true);expect(preview.locked.has(rider)).toBe(false);
    expect(state()).toEqual(before);expect(solver.isHeld(base)).toBe(true);expect(solver.isHeld(rider)).toBe(false);
    scene.world.step(dt,10,6);
    const applied=solver.finishStep();
    expect(applied.locked.has(base)).toBe(true);
    expect(base.getPosition()).toEqual({x:0,y:.5});
    expect(base.getLinearVelocity()).toEqual({x:0,y:0});
    expect(rider.getLinearVelocity().x).toBeGreaterThan(1.9);
    // An eccentric moving load may physically tip the support; preview must
    // reject it while leaving the previous proof and all actual states intact.
    wrench={force:{x:0,y:-9.81},torque:-5*9.81};solver.beginStep();
    const beforeRejected=state(),rejected=solver.finishStep(false);
    expect(rejected.locked.has(base)).toBe(false);
    expect(state()).toEqual(beforeRejected);expect(solver.isHeld(base)).toBe(true);
  });
  it.each(['point', 'particle', 'circle', 'box'] as const)('captures a purely normal inelastic %s landing on a dynamic block without invented rolling', kind => {
    for (const x of [0, .23, .1]) {
      const base = {...placeObject('box', {x: 0, y: .5}, false, 'base'), width: 4};
      const ball = placeObject(kind, {x, y: 2.5}, false, 'ball');
      const run = createSimulation({...createScene(), objects: [base, ball]});
      for(let i=0;i<1200;i++)run.step();
      const expected = {x, y: 1 + (kind === 'box' ? ball.height / 2 : ball.radius), angle: 0, vx: 0, vy: 0, angularVelocity: 0};
      expect(run.read('ball')).toEqual(expected);
      for(let i=0;i<1200;i++) {
        run.step();
        const current = run.read('ball')!;
        if (Object.keys(expected).some(key => current[key as keyof typeof current] !== expected[key as keyof typeof expected])) throw new Error(`landing drift at step ${i}: ${JSON.stringify(current)}`);
      }
      expect(run.read('base')).toEqual({x:0,y:.5,angle:0,vx:0,vy:0,angularVelocity:0});
    }
  });
  it.each([1e-8, 1e-16])('preserves a genuine extremely slow rolling mode %s on a flat support', speed => {
    const base = {...placeObject('platform', {x:0,y:.5}, false, 'base'),width:4,height:1};
    const ball = {...placeObject('circle', {x:0,y:1.5}, false, 'ball'),vx:speed,angularVelocity:-2*speed*180/Math.PI};
    const run = createSimulation({...createScene(),objects:[base,ball]});
    for(let i=0;i<240;i++)run.step();
    expect(run.read('ball')!.x).toBeGreaterThan(speed);
    expect(run.read('ball')!.vx).toBeGreaterThan(speed/2);
    expect(run.read('ball')!.angularVelocity).toBeLessThan(0);
  });
  it('does not remove the undamped rolling momentum produced by an arbitrarily tiny initial slip', () => {
    const base = {...placeObject('platform', {x:0,y:.5}, false, 'base'),width:4,height:1};
    const ball = {...placeObject('circle', {x:0,y:1.5}, false, 'ball'),vx:1e-16};
    const run = createSimulation({...createScene(),objects:[base,ball]});
    for(let i=0;i<240;i++)run.step();
    expect(run.read('ball')!.vx).toBeGreaterThan(0);
    expect(run.read('ball')!.angularVelocity).toBeLessThan(0);
  });
  it('records the certified landing impulse separately from sustained support and balances its torque', () => {
    const scene = fixtureWorld();
    const base = scene.box('base',0,.5,4,1);
    scene.step();
    const ball = scene.world.createDynamicBody({position:{x:.3,y:1.5},linearVelocity:{x:0,y:-4},allowSleep:false});
    ball.createFixture(new Circle(.5),{density:1,friction:.5});
    ball.setMassData({mass:1,center:{x:0,y:0},I:.125});
    scene.entries.push({body:ball,definition:placeObject('circle',ball.getPosition(),false,'ball')});
    const result = scene.step();
    expect(result.locked.size).toBe(2);
    expect(result.impulses.filter(r=>r.body===ball).reduce((sum,r)=>sum+r.vector.y,0)).toBe(4);
    const baseImpulses=result.impulses.filter(r=>r.body===base);
    expect(baseImpulses.reduce((sum,r)=>sum+r.vector.y,0)).toBe(0);
    expect(baseImpulses.reduce((sum,r)=>sum+(r.point.x-base.getPosition().x)*r.vector.y-(r.point.y-base.getPosition().y)*r.vector.x,0)).toBeCloseTo(0,14);
    expect(result.reactions.filter(r=>r.body===ball).reduce((sum,r)=>sum+r.vector.y,0)).toBe(9.81);
    expect(scene.step().impulses).toEqual([]);
  });
  it.each([[1/120,.005],[1/240,.002],[1/1000,.0001]])('separates TOI impact from post-impact support on a proved tree at step %s', (h,gap) => {
    const scene = fixtureWorld({x:0,y:-10});
    const base=scene.box('base',0,.5,4,1);
    scene.step(h);
    const ball=scene.world.createDynamicBody({position:{x:.3,y:1.5+gap},linearVelocity:{x:0,y:-1},allowSleep:false,bullet:true});
    ball.createFixture(new Circle(.5),{density:1,friction:.5});
    ball.setMassData({mass:1,center:{x:0,y:0},I:.125});
    scene.entries.push({body:ball,definition:placeObject('circle',ball.getPosition(),false,'ball')});
    const result=scene.step(h);
    const impactTime=2*gap/(1+Math.sqrt(1+20*gap));
    const impulse=result.impulses.filter(r=>r.body===ball).reduce((sum,r)=>sum+r.vector.y,0);
    const support=result.reactions.filter(r=>r.body===ball).reduce((sum,r)=>sum+r.vector.y,0)*h;
    expect(impulse).toBeCloseTo(1+10*impactTime,13);
    expect(support).toBeCloseTo(10*(h-impactTime),13);
    expect(impulse+support).toBeCloseTo(1+10*h,13);
    const baseSupport=result.reactions.filter(r=>r.body===base);
    expect(baseSupport.reduce((sum,r)=>sum+r.vector.y,0)*h).toBeCloseTo(10*h,13);
    expect(baseSupport.reduce((sum,r)=>sum+(r.point.x-base.getPosition().x)*r.vector.y-(r.point.y-base.getPosition().y)*r.vector.x,0)).toBeCloseTo(0,13);
  });
  it('labels simultaneous certified landings as combined window impulses instead of claiming a precise impact split', () => {
    const scene=fixtureWorld({x:0,y:-10});
    scene.box('base',0,.5,4,1); scene.step();
    const balls=[-.5,.5].map((x,index)=>{
      const body=scene.world.createDynamicBody({position:{x,y:1.205},linearVelocity:{x:0,y:-1},allowSleep:false,bullet:true});
      body.createFixture(new Circle(.2),{density:1,friction:.5});
      body.setMassData({mass:1,center:{x:0,y:0},I:.02});
      scene.entries.push({body,definition:placeObject('circle',body.getPosition(),false,`ball${index}`)});
      return body;
    });
    const result=scene.step();
    expect(result.locked.size).toBe(3);
    expect(result.reactions).toEqual([]);
    expect(result.impulses.every(r=>r.source.startsWith('combined-contact:'))).toBe(true);
    for(const ball of balls)expect(result.impulses.filter(r=>r.body===ball).reduce((sum,r)=>sum+r.vector.y,0)).toBeCloseTo(1+10*dt,13);
  });
  it('does not capture an elastic normal impact as static rest', () => {
    const scene = fixtureWorld();
    const base = scene.box('base',0,.5,4,1);
    base.getFixtureList()!.setRestitution(1);
    const ball = scene.world.createDynamicBody({position:{x:0,y:1.5},linearVelocity:{x:0,y:-4},allowSleep:false});
    ball.createFixture(new Circle(.5),{density:1,friction:0,restitution:1});
    scene.entries.push({body:ball,definition:{...placeObject('circle',ball.getPosition(),false,'ball'),restitution:1}});
    const result=scene.step();
    expect(result.locked.has(ball)).toBe(false);
    expect(result.impulses).toEqual([]);
    expect(ball.getLinearVelocity().y).not.toBe(0);
  });
  it('keeps a ball on an initially balanced dynamic block fixed after every step', () => {
    const scene = fixtureWorld();
    const base = scene.box('base', 0, .5, 4, 1);
    const ball = scene.world.createDynamicBody({position: {x: .23, y: 1.5}, allowSleep: false});
    ball.createFixture(new Circle(.5), {density: 1 / (Math.PI * .25), friction: .5});
    scene.entries.push({body: ball, definition: placeObject('circle', ball.getPosition(), false, 'ball')});
    for (let i = 0; i < 1200; i++) {
      const solved = scene.step();
      expect(solved.locked.has(ball)).toBe(true);
      expect(ball.getPosition()).toEqual({x: .23, y: 1.5});
      expect(base.getPosition()).toEqual({x: 0, y: .5});
    }
  });
  it.each(['circle', 'box'] as const)('proves a centred %s supported by a circle while rejecting an eccentric load', kind => {
    for (const offset of [0, .1]) {
      const scene = fixtureWorld();
      const support = scene.world.createDynamicBody({position:{x:0,y:.5},allowSleep:false});
      support.createFixture(new Circle(.5),{density:1/(Math.PI*.25),friction:.5});
      scene.entries.push({body:support,definition:placeObject('circle',support.getPosition(),false,'support')});
      const top = scene.world.createDynamicBody({position:{x:offset,y:1.5},allowSleep:false});
      top.createFixture(kind==='circle'?new Circle(.5):new Box(.5,.5),{density:1,friction:.5});
      scene.entries.push({body:top,definition:placeObject(kind,top.getPosition(),false,'top')});
      const result = scene.step();
      expect(result.locked.has(top)).toBe(offset===0);
      if (offset===0) {
        for(let step=0;step<1200;step++)scene.step();
        expect(top.getPosition()).toEqual({x:0,y:1.5});
        expect(top.getLinearVelocity()).toEqual({x:0,y:0});
        expect(support.getPosition()).toEqual({x:0,y:.5});
      }
    }
  });
  it('keeps a ten-box tower at its authored geometry from the first solve', () => {
    const scene = fixtureWorld();
    const bodies = Array.from({length: 10}, (_, i) => scene.box(String(i), 0, i + .5));
    const bodyIndices = new Map(bodies.map((body, index) => [body, index]));
    for (let i = 0; i < 12000; i++) {
      const solved = scene.step();
      // Check every state at every step without creating hundreds of thousands
      // of matcher instances during concurrent module verification.
      if (solved.locked.size !== 10) {
        throw new Error(`firstMismatch at step ${i + 1}: expected 10 locked bodies, got ${solved.locked.size}`);
      }
      for (const [index, body] of bodies.entries()) {
        const position = body.getPosition(), velocity = body.getLinearVelocity();
        const angle = body.getAngle(), spin = body.getAngularVelocity();
        if (!Object.is(position.x, 0) || position.y !== index + .5 || !Object.is(angle, 0)
          || !Object.is(velocity.x, 0) || !Object.is(velocity.y, 0) || !Object.is(spin, 0)) {
          throw new Error(`firstMismatch at step ${i + 1}, body ${index}: ${JSON.stringify({position, angle, velocity, spin})}`);
        }
      }
      const loads = Array.from({length: 10}, () => ({x: 0, y: 0, torque: 0}));
      for (const reaction of solved.reactions) {
        const index = bodyIndices.get(reaction.body);
        if (index === undefined) continue;
        const position = bodies[index].getPosition(), load = loads[index];
        load.x += reaction.vector.x; load.y += reaction.vector.y;
        load.torque += (reaction.point.x - position.x) * reaction.vector.y - (reaction.point.y - position.y) * reaction.vector.x;
        const expected = reaction.vector.y > 0 ? (10 - index) * 9.81 : -(9 - index) * 9.81;
        if (reaction.kind !== 'normal' || !Number.isFinite(reaction.vector.y) || Math.abs(reaction.vector.y - expected) >= 5e-11) {
          throw new Error(`firstMismatch at step ${i + 1}, body ${index}: invalid reaction ${JSON.stringify(reaction.vector)}`);
        }
      }
      for (const [index, load] of loads.entries()) {
        if (load.x !== 0 || !Number.isFinite(load.y) || Math.abs(load.y - 9.81) >= 5e-11 || load.torque !== 0) {
          throw new Error(`firstMismatch at step ${i + 1}, body ${index}: unbalanced contact load ${JSON.stringify(load)}`);
        }
      }
    }
  });
  it('does not classify arbitrarily slow frictionless sliding as static', () => {
    for (const speed of [.005, .0001, 1e-12]) {
      const scene = fixtureWorld();
      const body = scene.box('b', 0, .5, 1, 1, speed, 0);
      for (let i = 0; i < 180; i++) {
        expect(scene.step().locked.has(body)).toBe(false);
        expect(body.getLinearVelocity().x).toBe(speed);
      }
    }
  });
  it('enters the static solution after a real inelastic landing', () => {
    const scene = fixtureWorld();
    const body = scene.box('b', 0, 2);
    let locked = false;
    for (let i = 0; i < 1200; i++) {
      if (scene.step().locked.has(body)) locked = true;
    }
    expect(locked).toBe(true);
    expect(body.getPosition().x).toBeCloseTo(0, 13);
    expect(body.getPosition().y).toBe(.5);
    expect(body.getLinearVelocity()).toEqual({x: 0, y: 0});
  });
  it('lets actual friction stop sliding before entering static equilibrium', () => {
    const scene = fixtureWorld();
    const body = scene.box('b', 0, .5, 1, 1, .2, .5);
    expect(scene.step().locked.has(body)).toBe(false);
    let locked = false;
    for (let i = 0; i < 1200; i++) {
      if (scene.step().locked.has(body)) locked = true;
    }
    expect(locked).toBe(true);
    expect(body.getPosition().x).toBeGreaterThan(0);
    expect(body.getPosition().y).toBe(.5);
    expect(body.getLinearVelocity()).toEqual({x: 0, y: 0});
  });
  it('rejects a body with its load outside the support polygon', () => {
    const scene = fixtureWorld();
    scene.box('base', 0, .5);
    const overhang = scene.box('overhang', .8, 1.5);
    expect(scene.step().locked.has(overhang)).toBe(false);
  });
  it('releases a static stack when a moving body hits it', () => {
    const scene = fixtureWorld();
    const base = scene.box('base', 0, .5);
    expect(scene.step().locked.has(base)).toBe(true);
    const striker = scene.box('striker', -1.1, .5, 1, 1, 10);
    let released = false;
    for (let i = 0; i < 10; i++) {
      const solved = scene.step();
      if (!solved.locked.has(base) && Math.abs(base.getLinearVelocity().x) > .1) released = true;
    }
    expect(released).toBe(true);
    expect(striker.getPosition().x).toBeGreaterThan(-1.1);
  });
  it('wakes and re-solves on changed loading rather than retaining stale support', () => {
    const scene = fixtureWorld();
    const body = scene.box('b', 0, .5);
    expect(scene.step().locked.has(body)).toBe(true);
    scene.solver.invalidate(); scene.world.setGravity({x: 20, y: -9.81});
    expect(scene.step().locked.has(body)).toBe(false);
    expect(body.getLinearVelocity().x).toBeGreaterThan(0);
  });
  it('proves rest under a constant downward external force with gravity disabled', () => {
    const scene = fixtureWorld({x: 0, y: 0});
    const body = scene.box('b', 0, .5);
    const solver = createStaticEquilibrium(scene.world, () => scene.entries, {
      load: candidate => candidate === body ? {force: {x: 0, y: -3}, torque: -.6} : {force: {x: 0, y: 0}, torque: 0},
    });
    for (let step = 0; step < 120; step++) {
      solver.beginStep();
      if (body.isAwake()) body.applyForce({x: 0, y: -3}, body.getWorldPoint({x: .2, y: 0}), true);
      scene.world.step(dt, 10, 6);
      const result = solver.finishStep();
      expect(result.locked.has(body)).toBe(true);
      expect(body.getPosition()).toEqual({x: 0, y: .5});
      expect(body.getLinearVelocity()).toEqual({x: 0, y: 0});
      const reaction = result.reactions.find(force => force.body === body && force.kind === 'normal')!;
      expect(reaction.vector.y).toBe(3);
      expect(reaction.point.x).toBeCloseTo(.2, 12);
    }
  });
  it('does not erase a tiny real force on a frictionless support', () => {
    const scene = fixtureWorld();
    const body = scene.box('b', 0, .5, 1, 1, 0, 0);
    const solver = createStaticEquilibrium(scene.world, () => scene.entries, {
      load: () => ({force: {x: 1e-15, y: 0}, torque: 0}),
    });
    solver.beginStep(); body.applyForceToCenter({x: 1e-15, y: 0}, true); scene.world.step(dt, 10, 6);
    expect(solver.finishStep().locked.has(body)).toBe(false);
    expect(body.getLinearVelocity().x).toBeGreaterThan(0);
  });
  it.each([.123, .5, .8])('supports static friction with a bitwise stable inclined-plane pose at slope %s', slope => {
    const world = new World({gravity: {x: 0, y: -9.81}});
    const angle = Math.atan(slope), normal = {x: -Math.sin(angle), y: Math.cos(angle)};
    const edge = new Edge({x: -5, y: -5 * slope}, {x: 5, y: 5 * slope}); edge.m_radius = 2e-8;
    world.createBody().createFixture(edge, {friction: 1});
    const shape = new Box(.5, .5); shape.m_radius = 2e-8;
    const body = world.createDynamicBody({position: {x: .217 + normal.x * .5, y: .217 * slope + normal.y * .5}, angle, allowSleep: false});
    body.createFixture(shape, {density: 1, friction: 1});
    const entries = [{body, definition: placeObject('box', body.getPosition(), false, 'b')}];
    const solver = createStaticEquilibrium(world, () => entries);
    let equilibrium: {position: {x: number; y: number}; angle: number} | undefined;
    for (let step = 0; step < 10000; step++) {
      solver.beginStep(); world.step(dt, 10, 6);
      const result = solver.finishStep();
      expect(result.locked.has(body)).toBe(true);
      const pose = {position: {...body.getPosition()}, angle: body.getAngle()};
      if (!equilibrium) equilibrium = pose;
      else expect(pose).toEqual(equilibrium);
      const reactions = result.reactions.filter(r => r.body === body);
      expect(reactions.some(r => r.kind === 'staticFriction')).toBe(true);
      expect(reactions.reduce((sum, r) => sum + r.vector.x, 0)).toBeCloseTo(0, 12);
      expect(reactions.reduce((sum, r) => sum + r.vector.y, 0)).toBeCloseTo(9.81, 12);
    }
  });
  it('does not mistake a rigid sphere that must roll down an incline for static equilibrium', () => {
    const world = new World({gravity: {x: 0, y: -9.81}});
    const angle = Math.atan(.5), normal = {x: -Math.sin(angle), y: Math.cos(angle)};
    const edge = new Edge({x: -5, y: -2.5}, {x: 5, y: 2.5}); edge.m_radius = 2e-8;
    world.createBody().createFixture(edge, {friction: 1});
    const body = world.createDynamicBody({position: {x: normal.x * .5, y: normal.y * .5}, allowSleep: false});
    body.createFixture(new Circle(.5), {density: 1, friction: 1});
    const solver = createStaticEquilibrium(world, () => [{body, definition: placeObject('circle', body.getPosition(), false, 'b')}]);
    solver.beginStep(); world.step(dt, 10, 6);
    expect(solver.finishStep().locked.has(body)).toBe(false);
  });
  it('recovers the exact physical support plane independently of collision skin', () => {
    const scene = fixtureWorld();
    const body = scene.box('b', 2, .5);
    scene.step();
    const plane = contactPlane(body, scene.world.getContactList()!)!;
    expect(plane.normal.x).toBeCloseTo(0, 15); expect(plane.normal.y).toBe(1);
    expect(plane.level).toBe(0); expect(plane.lowerOffset).toBe(-.5);
    expect(plane.tangentMin).toBe(-2.5); expect(plane.tangentMax).toBe(-1.5);
  });
});
