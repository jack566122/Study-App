import {describe,it,expect} from 'vitest';
import {zoomViewport,gridStep,gridTicks,formatTick,perspectiveClip} from './viewport';
import {compilePlot,sampleCurve} from './plotRuntime';
describe('continuous graph zoom',()=>{
 it('continues beyond former limits in both directions and preserves the cursor anchor',()=>{
  let camera={x:1.5,y:-2,s:60};const size={w:800,h:600},anchor={x:611,y:173};
  const world=()=>[camera.x+(anchor.x-size.w/2)/camera.s,camera.y+(size.h/2-anchor.y)/camera.s];const before=world();
  for(let i=0;i<80;i++)camera=zoomViewport(camera,Math.log(1.25),size,anchor);
  expect(camera.s).toBeGreaterThan(1e9);expect(world()[0]).toBeCloseTo(before[0],10);expect(world()[1]).toBeCloseTo(before[1],10);
  camera={x:0,y:0,s:60};for(let i=0;i<120;i++)camera=zoomViewport(camera,-Math.log(1.25),size);
  expect(camera.s).toBeLessThan(1e-8);expect(Object.values(camera).every(Number.isFinite)).toBe(true);
 });
 it('adapts ticks at very small and large scales without repeating labels or flooding the canvas',()=>{
  for(const scale of [1e-100,1e-8,.01,60,1e6,1e100]){
   const step=gridStep(scale),ticks=gridTicks(-400/scale,400/scale,step),labels=ticks.map(x=>formatTick(x,step));
   expect(step*scale).toBeGreaterThanOrEqual(40);expect(ticks.length).toBeGreaterThan(3);expect(ticks.length).toBeLessThan(25);
   expect(new Set(labels).size).toBe(labels.length);expect(labels.every(s=>!s.includes('NaN')&&!s.includes('Infinity'))).toBe(true);
  }
 });
 it('samples large-coordinate lines in screen space',()=>{
  const plot=compilePlot({id:'f',name:'f',expression:'x',color:'#587bea',visible:true},'2d');
  const lines=sampleCurve(plot,[-1e12,1e12],200,.6,p=>[p[0]*1e-10,p[1]*1e-10,0]);
  expect(lines.length).toBe(1);expect(lines[0][0][0]).toBe(-1e12);expect(lines[0].at(-1)![0]).toBe(1e12);expect(lines[0].length).toBeLessThan(1000);
 });
 it('keeps 3D clipping planes valid when moving far beyond old camera distances',()=>{
  for(const distance of [1e-8,.001,15,1e8,1e100]){const clip=perspectiveClip(distance);expect(clip.near).toBeGreaterThan(0);expect(clip.near).toBeLessThan(distance);expect(clip.far).toBeGreaterThan(distance);expect(Number.isFinite(clip.far)).toBe(true);}
 });
 it('keeps enough depth precision to distinguish intersecting 3D surfaces at every zoom',()=>{
  for(const distance of [1e-8,.01,15,1e5,1e100]){const {near,far}=perspectiveClip(distance);expect(far/near).toBeLessThanOrEqual(1000);}
 });
 it('never publishes non-finite state for pathological wheel events',()=>{
  const camera={x:0,y:0,s:60};for(const delta of [Infinity,-Infinity,NaN,1e100,-1e100])expect(Object.values(zoomViewport(camera,delta,{w:800,h:600})).every(Number.isFinite)).toBe(true);
 });
});
