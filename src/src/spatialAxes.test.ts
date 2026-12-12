import {describe,it,expect} from 'vitest';
import {spatialAxisLayout} from './spatialAxes';
describe('adaptive 3D axes',()=>{
 it('extends with the viewport and keeps distinct ticks at any zoom',()=>{
  for(const height of [280,460,800])for(const distance of [1e-8,.01,15,1e5,1e100]){
   const a=spatialAxisLayout(distance,height)!;expect(a.ticks).toHaveLength(4);expect(new Set(a.ticks.map(v=>v.label)).size).toBe(4);
   expect(a.ticks.every(v=>!v.label.includes('NaN')&&!v.label.includes('Infinity'))).toBe(true);
   const pixels=a.extent/distance*height/(2*Math.tan(19*Math.PI/180));expect(pixels).toBeCloseTo(Math.min(185,height*.27));
  }
 });
 it('adjusts the tick spacing when zooming and rejects invalid numeric states',()=>{
  expect(spatialAxisLayout(150,800)!.step).toBeGreaterThan(spatialAxisLayout(15,800)!.step);
  expect(spatialAxisLayout(Infinity,800)).toBeNull();expect(spatialAxisLayout(0,800)).toBeNull();
 });
});
