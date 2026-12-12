import {Box, Circle, Edge, Settings, World, type Body} from 'planck';
import {expect, it} from 'vitest';
import {projectContactKick} from './contactKick';

function step(world: World, dt = .01) {
  const previous = Settings.linearSlop; Settings.linearSlop = 1e-8;
  try {world.step(dt, 10, 6);} finally {Settings.linearSlop = previous;}
}
function floorScene(friction = 0) {
  const world = new World({gravity:{x:0,y:-10}}), floor = world.createBody();
  const edge = new Edge({x:-10,y:0},{x:10,y:0}); edge.m_radius = 0;
  floor.createFixture(edge,{friction,restitution:0});
  const body = world.createDynamicBody({position:{x:0,y:.5},allowSleep:false});
  body.createFixture(new Circle(.5),{density:1,friction,restitution:0});
  body.setMassData({mass:1,center:{x:0,y:0},I:.125});
  return {world,floor,body};
}
function momentum(bodies: Body[]) {
  return bodies.reduce((sum,body)=>{
    const mass=body.getMass(), velocity=body.getLinearVelocity(), point=body.getWorldCenter();
    return {x:sum.x+mass*velocity.x,y:sum.y+mass*velocity.y,
      angular:sum.angular+body.getInertia()*body.getAngularVelocity()+point.x*mass*velocity.y-point.y*mass*velocity.x};
  },{x:0,y:0,angular:0});
}
it('projects the restored half gravity through actual contact impulses so total support is mg', () => {
  const {world,body}=floorScene(); let native = 0;
  world.on('post-solve',(_contact,impulse)=>{native+=impulse.normalImpulses.reduce((sum,value)=>sum+value,0);});
  body.setLinearVelocity({x:0,y:.05}); step(world);
  expect(native).toBeCloseTo(.05,14);
  body.applyLinearImpulse({x:0,y:-.05},body.getWorldCenter(),true);
  let added = 0;
  const result=projectContactKick([body],{onImpulse:reaction=>{if(reaction.body===body&&reaction.kind==='normal')added+=reaction.vector.y;}});
  expect(body.getLinearVelocity().y).toBe(0);
  expect(native+added).toBeCloseTo(.1,14);
  expect((native+added)/.01).toBeCloseTo(10,14);
  expect(result.maxClosingSpeed).toBeLessThan(1e-14);
});
it('preserves both dynamic bodies total linear and angular momentum at off-centre contact points', () => {
  const world = new World({gravity:{x:0,y:0}});
  const a=world.createDynamicBody({position:{x:-.5,y:0},allowSleep:false});
  const b=world.createDynamicBody({position:{x:.5,y:0},allowSleep:false});
  for(const [body,mass] of [[a,2],[b,3]] as const){
    const shape=new Box(.5,.5);shape.m_radius=0;body.createFixture(shape,{density:mass,friction:0});
    body.setMassData({mass,center:{x:0,y:0},I:mass/6});
  }
  step(world);a.applyLinearImpulse({x:.2,y:0},a.getWorldPoint({x:.5,y:.3}),true);
  const before=momentum([a,b]);let reactionX=0;
  const result=projectContactKick([a],{iterations:32,onImpulse:reaction=>{reactionX+=reaction.vector.x;}});
  const after=momentum([a,b]);
  expect(after.x).toBeCloseTo(before.x,14);expect(after.y).toBeCloseTo(before.y,14);
  expect(after.angular).toBeCloseTo(before.angular,14);expect(reactionX).toBeCloseTo(0,14);
  expect(result.maxClosingSpeed).toBeLessThan(1e-13);
});
it('never attracts separating bodies or applies friction without a new normal impulse', () => {
  const {world,body}=floorScene(.5);step(world);body.setLinearVelocity({x:1,y:.05});
  const before={...body.getLinearVelocity()};let calls=0;
  projectContactKick([body],{onImpulse:()=>calls++});
  expect(body.getLinearVelocity()).toEqual(before);expect(calls).toBe(0);
});
it('bounds added Coulomb friction by the added normal impulse and updates spin with the actual lever arm', () => {
  const {world,body}=floorScene(.4);step(world);body.setLinearVelocity({x:1,y:-.05});
  let normal=0,friction=0;
  projectContactKick([body],{onImpulse:reaction=>{if(reaction.body!==body)return;if(reaction.kind==='normal')normal+=reaction.vector.y;else friction+=reaction.vector.x;}});
  expect(normal).toBeCloseTo(.05,14);expect(friction).toBeCloseTo(-.02,14);
  expect(Math.abs(friction)).toBeLessThanOrEqual(.4*normal+1e-15);
  expect(body.getLinearVelocity().x).toBeCloseTo(.98,14);expect(body.getAngularVelocity()).toBeCloseTo(-.08,14);
});
it('does not traverse a common static floor into unrelated contact islands', () => {
  const {world,body}=floorScene();
  const other=world.createDynamicBody({position:{x:3,y:.5},allowSleep:false});other.createFixture(new Circle(.5),{density:1});
  step(world);body.setLinearVelocity({x:0,y:-.05});other.setLinearVelocity({x:0,y:-.05});
  projectContactKick([body]);
  expect(body.getLinearVelocity().y).toBe(0);expect(other.getLinearVelocity().y).toBe(-.05);
});
it('respects disabled collision contacts instead of reintroducing hidden seam forces', () => {
  const {world,body}=floorScene();step(world);body.setLinearVelocity({x:0,y:-.05});
  body.getContactList()!.contact.setEnabled(false);
  let calls=0;const result=projectContactKick([body],{onImpulse:()=>calls++});
  expect(result.contacts.size).toBe(0);expect(calls).toBe(0);expect(body.getLinearVelocity().y).toBe(-.05);
});
