import {describe,it,expect} from 'vitest';
import {CameraRig,panOrbit} from './cameraRig';
import {Vector3} from 'three';
import {mathematicalSurfaceView} from './surfaceView';
import {compilePlot} from './plotRuntime';
import {planSurface} from './surfaceLod';
const object=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
describe('independent camera states',()=>{
 it('keeps orbit pan in projection and restores it independently of spectator state',()=>{
  const rig=new CameraRig(),original=rig.orbit.position.clone(),delta=new Vector3(2,1,0);rig.orbit.position.add(delta);panOrbit(rig.orbit,delta);
  expect(rig.orbit.position.toArray()).toEqual(original.toArray());expect(rig.orbit.view?.enabled).toBe(true);
  const saved=rig.snapshot();rig.switch('spectator');expect(rig.spectator.view).toBeNull();rig.spectator.position.set(100,200,50);rig.switch('orbit');expect(rig.snapshot().orbit).toEqual(saved.orbit);
  const copy=new CameraRig(saved);expect(copy.snapshot().orbit).toEqual(saved.orbit);copy.resize(2);expect(copy.snapshot().orbit.pan).toEqual(saved.orbit.pan);
 });
 it('restores orbit exactly after repeated remote spectator flights',()=>{
  const rig=new CameraRig();rig.orbit.position.set(10,-20,8);rig.orbit.lookAt(0,0,0);const before=rig.snapshot().orbit;
  for(let cycle=0;cycle<8;cycle++){
   rig.switch('spectator');rig.spectator.position.set(1000+cycle,2000,500);rig.spectator.lookAt(1000,2001,500);
   rig.switch('orbit');expect(rig.snapshot().orbit).toEqual(before);
  }
 });
 it('restores spectator pose at a fixed field of view after renderer reinitialization',()=>{
  const rig=new CameraRig();rig.switch('spectator');rig.spectator.position.set(100,200,50);
  const saved=rig.snapshot(),oldSnapshot={...saved,spectator:{...saved.spectator,zoom:2}},copy=new CameraRig(oldSnapshot);
  expect(copy.snapshot()).toEqual(saved);copy.switch('orbit');copy.switch('spectator');expect(copy.spectator.position.toArray()).toEqual([100,200,50]);expect(copy.spectator.zoom).toBe(1);
 });
 it('resets a remote spectator to a known visible starting pose independently of orbit',()=>{
  const rig=new CameraRig(),home=rig.spectator.position.clone();rig.orbit.position.multiplyScalar(5);
  const orbit=rig.snapshot().orbit,camera=rig.switch('spectator');camera.position.set(120,240,80);camera.lookAt(200,240,80);
  rig.resetSpectator();
  expect(camera.position.equals(home)).toBe(true);
  expect(camera.getWorldDirection(new Vector3()).distanceTo(home.clone().normalize().negate())).toBeLessThan(1e-12);
  expect(rig.speedScale).toBeCloseTo(home.length());expect(rig.mode).toBe('spectator');expect(rig.snapshot().orbit).toEqual(orbit);
 });
});
describe('one mathematical view in both navigation modes',()=>{
 it('follows the actual visible surface height instead of spectator look-ahead Z',()=>{
  const rig=new CameraRig(),camera=rig.switch('spectator');camera.position.set(1000,2000,500);camera.lookAt(1000,2000,0);
  const plots=[compilePlot(object('sin(x)+cos(y)'),'3d')],position=camera.position.toArray();const view=mathematicalSurfaceView(camera,plots,15,{width:800,height:600},false,1),p=planSurface(view)!;
  expect(camera.position.toArray()).toEqual(position);expect(Math.abs(view.target[2])).toBeLessThan(3);expect(p.zMin).toBeLessThan(0);expect(p.zMax).toBeGreaterThan(1);expect(p.origin[0]).toBeGreaterThan(900);
 });
 it('updates sampling coverage on viewport resize with the same observer position and vertical field of view',()=>{
  const rig=new CameraRig(),c=rig.switch('spectator');c.position.set(1000,2000,30);c.lookAt(1000,2000,0);const plots=[compilePlot(object('sin(x)+cos(y)'),'3d')];
  rig.resize(1);const a=mathematicalSurfaceView(c,plots,15,{width:600,height:600},false),position=c.position.toArray();
  rig.resize(2);const b=mathematicalSurfaceView(c,plots,15,{width:1200,height:600},false);
  expect(c.position.toArray()).toEqual(position);expect(b.fov).toBe(a.fov);expect(b.radius).toBeGreaterThan(a.radius);
 });
});
