import {it,expect} from 'vitest';
import {generateSurface,planSurface} from './surfaceLod';
import {compilePlot} from './plotRuntime';
import {PerspectiveCamera} from 'three';
import {mathematicalSurfaceView,orbitSurfaceView} from './surfaceView';
const obj=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
const finish=(expression:string,p:NonNullable<ReturnType<typeof planSurface>>)=>{const g=generateSurface(obj(expression),p);let r=g.next();while(!r.done)r=g.next();return r.value;};
it.each(['x^2+y^2','x^2+y','sin(x)+cos(y)'])('restores continuous orbit mesh without point fallback: %s',expression=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.up.set(0,0,1);c.position.set(8,-10,8);c.lookAt(0,0,0);const view=orbitSurfaceView(c,{width:800,height:800},false,1,0),p=planSurface(view)!,f=finish(expression,p);
 expect(view.target).toEqual([0,0,0]);expect(view.projection).toBeUndefined();expect(f.positions.length).toBeGreaterThan(3000);expect(f.points.length).toBe(0);expect(f.positions.every(Number.isFinite)).toBe(true);
 // A bounded adaptive mesh now reports unresolved far-field curvature; this
 // is an accuracy flag, not a reason to replace a continuous graph with dots.
 if(expression==='sin(x)+cos(y)')expect(f.limitedCells).toBeGreaterThan(0);else expect(f.limitedCells).toBe(0);
});
it('retains double-precision function coordinates at a remote spectator location',()=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.position.set(1e6,2e6,30);c.lookAt(1e6,2e6,0);const o=obj('sin(x)+cos(y)'),plot=compilePlot(o,'3d'),p=planSurface(mathematicalSurfaceView(c,[plot],15,{width:800,height:800},false))!,f=finish(o.expression,p);
 expect(f.positions.length).toBeGreaterThan(1000);expect(f.points.length).toBe(0);
 for(let i=0;i<f.positions.length;i+=99){const x=f.positions[i]+f.origin[0],y=f.positions[i+1]+f.origin[1],z=f.positions[i+2]+f.origin[2];expect(Math.abs(z-plot.value(x,y))).toBeLessThan(.001);}
});
it('explicitly declines unresolved spectator oscillations without false faces or scatter',()=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.position.set(1e6,2e6,30);c.lookAt(1e6,2e6,0);const o=obj('sin(x*y)'),p=planSurface(mathematicalSurfaceView(c,[compilePlot(o,'3d')],15,{width:800,height:800},false))!,f=finish(o.expression,p);
 expect(f.limitedCells).toBeGreaterThan(0);expect(f.points.length).toBe(0);expect(f.positions.length).toBe(0);
});
