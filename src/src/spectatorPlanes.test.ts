import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {flightVelocity,flightKey} from './spectator';
import {coordinatePlanePatches,planePaintOrder,gridPhase} from './coordinatePlaneModel';
describe('spectator movement',()=>{
 it('uses camera forward/right and world Z, with normalized diagonals',()=>{
  const dir=new THREE.Vector3(0,1,0);
  expect(flightVelocity(dir,['forward'],10,.02).toArray()).toEqual([0,.18,0]);
  expect(flightVelocity(dir,['right'],10,.02).toArray()).toEqual([.18,0,0]);
  expect(flightVelocity(new THREE.Vector3(1,0,0),['right'],10,.02).toArray()).toEqual([0,-.18,0]);
  expect(flightVelocity(new THREE.Vector3(1,0,0),['up'],10,.02).toArray()).toEqual([0,0,.18]);
  expect(flightVelocity(dir,['forward','right','up'],10,.02).length()).toBeCloseTo(.18);
  expect(flightVelocity(dir,['forward','backward'],10,.02).length()).toBe(0);
 });
 it('adapts speed to scale and frame time and caps background-tab jumps',()=>{
  const d=new THREE.Vector3(0,1,0);expect(flightVelocity(d,['forward'],100,.01).length()).toBeCloseTo(.9);expect(flightVelocity(d,['forward'],10,5).length()).toBeCloseTo(.45);expect(flightVelocity(d,['forward'],Infinity,.02).length()).toBe(0);
  expect(flightKey('Space')).toBe('up');expect(flightKey('ShiftLeft')).toBe('down');expect(flightKey('KeyX')).toBeUndefined();
 });
});
describe('mathematical coordinate planes',()=>{
 it('keeps exact normal coordinate zero while covering the camera far volume without unbounded triangles',()=>{
  for(const pos of [[8,-10,8],[1e9,-2e9,3e9],[-30,20,-10]] as [number,number,number][]){
   const patches=coordinatePlanePatches(pos,Math.max(180,...pos.map(Math.abs)),2);expect(patches.length).toBeLessThanOrEqual(7);expect(patches.length).toBeGreaterThan(0);
   for(const patch of patches){expect(patch.center[patch.axis]).toBe(0);expect(patch.size.every(v=>Number.isFinite(v)&&v>0)).toBe(true);}
  }
  expect(coordinatePlanePatches([0,0,0],Infinity,1)).toEqual([]);
 });
 it('uses a consistent global grid phase including negative and far coordinates',()=>{
  expect(gridPhase(-11,5)).toBeCloseTo(.8);expect(gridPhase(1e12+3,5)).toBeCloseTo(.6);expect(gridPhase(0,5)).toBe(0);
 });
 it('orders all crossed plane fragments back-to-front for rays in every camera octant',()=>{
  let tested=0,seed=12345;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/2**32;};
  for(let trial=0;trial<5000;trial++){
   const camera=[random()*20-10,random()*20-10,random()*20-10] as [number,number,number],direction=[random()*2-1,random()*2-1,random()*2-1],order=planePaintOrder(camera),hits:{t:number;rank:number}[]=[];
   for(let axis=0;axis<3;axis++){
    const t=-camera[axis]/direction[axis];if(!Number.isFinite(t)||t<=0)continue;const p=camera.map((v,i)=>v+t*direction[i]),sign=(v:number)=>v<0?'n':'p';
    const id=axis===0?'x':axis===1?`y${sign(p[0])}`:`z${sign(p[0])}${sign(p[1])}`;hits.push({t,rank:order.indexOf(id)});
   }
   hits.sort((a,b)=>b.t-a.t);for(let i=1;i<hits.length;i++){expect(hits[i].rank).toBeGreaterThan(hits[i-1].rank);tested++;}
  }
  expect(tested).toBeGreaterThan(1000);
 });
});
