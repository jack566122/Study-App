import {describe,it,expect} from 'vitest';
import {createPlotRenderer,plotSignature,reprojectFrame} from './plotRenderer';
import type {MathObject} from './model';
import {sampleProjectedArc} from './curveSampling';
const objects:MathObject[]=[{id:'f',name:'f',expression:'x^2',color:'#587bea',visible:true}];
describe('background plot frames',()=>{
 it('keeps a bounded periodic log equality visible as vertical and horizontal scales change',()=>{
  const render=createPlotRenderer(),size={w:390,h:560};
  for(const expression of ['sin(x)=ln(y)','exp(sin(x))','ln(y-2)=cos(2*x)']){
   const object={...objects[0],expression},offset=expression.includes('y-2')?2:0;
   for(const [s,sy] of [[35,2],[2,.1],[.05,24],[1e-11,24],[35,100]]){
    const camera={x:.73,y:offset+1,s,sy},frame=render({view:'2d',objects:[object],camera,size});
    expect(frame.errors).toEqual([]);
    expect(frame.periods.f).toBeCloseTo(offset?Math.PI:2*Math.PI);
    const top=size.h/2-(Math.E-1)*sy,bottom=size.h/2-(1/Math.E-1)*sy;
    const points=[...frame.paths.f.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[Number(x),Number(y)]);
    if(s>=2){
     expect(points.length).toBeGreaterThan(3);
     expect(Math.min(...points.map(p=>p[0]))).toBeLessThan(1);
     expect(Math.max(...points.map(p=>p[0]))).toBeGreaterThan(size.w-1);
     for(const [x,y] of points)expect(y,expression).toBeCloseTo(size.h/2-(Math.exp(offset?Math.cos(2*(camera.x+(x-size.w/2)/s)):Math.sin(camera.x+(x-size.w/2)/s))-1)*sy,0);
    }else{
     expect(frame.densities.f.length).toBeGreaterThan(0);
     for(const band of frame.densities.f){expect(band.top).toBeGreaterThanOrEqual(top-1.51);expect(band.bottom).toBeLessThanOrEqual(bottom+1.51);}
     expect(frame.coverages?.f).not.toBe(true);
    }
   }
  }
 });
 it('reduces only reversible equations and preserves the inverse domain',()=>{
  const render=createPlotRenderer(),camera={x:0,y:0,s:24,sy:24},size={w:390,h:560};
  const draw=(expression:string)=>render({view:'2d',objects:[{...objects[0],expression}],camera,size});
  const frame=draw('2*ln(y+1)=x');
  expect(frame.paths.f.length).toBeGreaterThan(0);
  for(const [,x,y] of frame.paths.f.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)){
   const worldY=(size.h/2-Number(y))/camera.sy;
   expect(worldY).toBeCloseTo(Math.exp((Number(x)-size.w/2)/(2*camera.s))-1,1);
  }
  expect(draw('exp(y)=-x^2').paths.f).toBe('');
  const logarithm=draw('exp(y)=x');
  const logPoints=[...logarithm.paths.f.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[(Number(x)-size.w/2)/camera.s,(size.h/2-Number(y))/camera.sy]);
  expect(logPoints.length).toBeGreaterThan(10);
  expect(logPoints.every(([x,y])=>x>=0&&Math.abs(x-Math.exp(y))<.001)).toBe(true);
  const twoBranches=draw('y^2=1+sin(x)');
  expect(twoBranches.paths.f).toMatch(/M.*M/);
 });
 it('keeps unresolved periodic implicit grids covered at every larger range',()=>{
  const render=createPlotRenderer(),size={w:390,h:560};
  for(const s of [.4,.1,.001,1e-8,1e-15])for(const [x,y] of [[0,0],[1e6,-2e6]]){
   const frame=render({view:'2d',objects:[{...objects[0],expression:'sin(x)=sin(y)'}],camera:{x,y,s},size});
   expect(frame.errors).toEqual([]);expect(frame.coverages?.f).toBe(true);
   expect(frame.regions.f).toContain('Z');expect(frame.paths.f).toBe('');
  }
 });
 it('keeps distinguishable periodic lines straight and does not fill other implicit curves',()=>{
  const render=createPlotRenderer(),size={w:390,h:560};
  const frame=render({view:'2d',objects:[{...objects[0],expression:'sin(x)=sin(y)'}],camera:{x:1.23,y:-.89,s:1},size});
  expect(frame.coverages?.f).not.toBe(true);expect(frame.paths.f.length).toBeGreaterThan(100);
  expect(frame.paths.f).not.toContain('NaN');
  for(const expression of ['sin(x)=sin(x)','sin(x^2)=sin(y)','x*y=0','sin(x)=sin(y)+1']){
   const other=render({view:'2d',objects:[{...objects[0],expression}],camera:{x:0,y:0,s:.1},size});
   expect(other.coverages?.f,expression).not.toBe(true);
  }
  const back=render({view:'2d',objects:[{...objects[0],expression:'sin(x)=sin(y)'}],camera:{x:0,y:0,s:40},size});
  expect(back.coverages?.f).not.toBe(true);expect(back.paths.f.length).toBeGreaterThan(100);
 });
 it('keeps a translated turning point connected when parameter terms oppose each other',()=>{
  const render=createPlotRenderer();
  const polynomial={...objects[0],expression:'ax²+bx+c',parameters:{a:-.48,b:-10,c:4.22}};
  for(const [size,camera] of [
   [{w:390,h:560},{x:-8,y:54,s:19,sy:65}],
   [{w:390,h:560},{x:-8,y:54,s:3,sy:65}],
   [{w:920,h:420},{x:-8,y:54,s:15,sy:55}],
  ] as const){
   const frame=render({view:'2d',objects:[polynomial],camera,size});
   expect(frame.errors).toEqual([]);
   const path=frame.paths.f;
   const points=[...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[Number(x),Number(y)]);
   const center=size.w/2+(-10/.96-camera.x)*camera.s;
   expect(path.match(/M/g)).toHaveLength(1);
   expect(points.some(([x,y])=>x<center&&y>=size.h)).toBe(true);
   expect(points.some(([x,y])=>x>center&&y>=size.h)).toBe(true);
   expect(Math.min(...points.map(([,y])=>y))).toBeCloseTo(size.h/2-(4.22+100/1.92-camera.y)*camera.sy,0);
  }
 });
 it('keeps independent paths while parameters cross zero and the slope reaches the slider limit',()=>{
  const render=createPlotRenderer(),camera={x:.35,y:.5,s:36,sy:70},size={w:390,h:480};
  const independent={...objects[0],id:'g',name:'g',expression:'cos(x)'};
  const baseline=render({view:'2d',objects:[independent],camera,size}).paths.g;
  for(const [a,b,c] of [[-.48,-10,4.22],[-.04,-10,4.22],[0,-10,4.22],[.04,-10,4.22],[.04,-9.98,4.22],[.04,-9.98,-4.22]]){
   const polynomial={...objects[0],expression:'f(x)=ax²+bx+c',parameters:{a,b,c}};
   const frame=render({view:'2d',objects:[polynomial,independent],camera,size});
   expect(frame.errors).toEqual([]);
   expect(frame.paths.f.match(/M/g)).toHaveLength(1);
   expect(frame.paths.g).toBe(baseline);
   const ys=[...frame.paths.f.matchAll(/[ML]-?[\d.]+,(-?[\d.]+)/g)].map(([,y])=>Number(y));
   expect(Math.min(...ys)).toBeLessThanOrEqual(0);
   expect(Math.max(...ys)).toBeGreaterThanOrEqual(size.h);
  }
 });
 it('renders analytic conics with continuous arcs, including at deep zoom and unequal axis scales',()=>{
  const render=createPlotRenderer();
  for(const expression of ['x²+y²=4','2*x²+x*y+3*y²=4','(x-1)^2+y^2>=4']){
   const frame=render({view:'2d',objects:[{...objects[0],expression}],camera:{x:2,y:0,s:10000,sy:7500},size:{w:900,h:600}});
   expect(frame.errors).toEqual([]);
   expect(frame.paths.f.match(/A/g)).toHaveLength(4);
   expect(frame.paths.f.match(/M/g)).toHaveLength(1);
   if(expression.includes('>='))expect(frame.regions.f).toContain(frame.paths.f);
  }
 });
 it('joins and refines a non-quadratic contour to subpixel accuracy',()=>{
  const camera={x:0,y:0,s:45},size={w:280,h:210};
  const frame=createPlotRenderer()({view:'2d',objects:[{...objects[0],expression:'x^4+y^4=1'}],camera,size});
  const path=frame.paths.f;
  expect(path.match(/M/g)).toHaveLength(1);
  const points=[...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[(Number(x)-140)/45,(105-Number(y))/45]);
  for(let i=1;i<points.length;i++){
   const [x,y]=points[i].map((value,axis)=>(value+points[i-1][axis])/2);
   const radial=Math.pow(x**4+y**4,-.25);
   expect(Math.hypot(x,y)*Math.abs(1-radial)*camera.s).toBeLessThan(.32);
  }
 });
 it('refines known curves in screen space without keeping a fixed angular step',()=>{
  const point=(t:number):[number,number]=>[Math.cos(t*Math.PI*2),Math.sin(t*Math.PI*2)];
  const zoomed=sampleProjectedArc(point,([x,y])=>[x*1200,y*1200]);
  const overview=sampleProjectedArc(point,([x,y])=>[x*12,y*12]);
  expect(zoomed.length).toBeGreaterThan(overview.length);
  for(let i=1;i<zoomed.length;i++){
   const mid=zoomed[i].map((value,axis)=>(value+zoomed[i-1][axis])/2);
   expect((1-Math.hypot(...mid))*1200).toBeLessThanOrEqual(.2);
  }
 });
 it('renders real explicit, implicit and region paths without coupling source to camera',()=>{
  const render=createPlotRenderer(),input={view:'2d' as const,objects,camera:{x:0,y:0,s:60},size:{w:800,h:600}};
  const frame=render(input);expect(frame.paths.f.length).toBeGreaterThan(100);expect(frame.errors).toEqual([]);
  const tangent=render({...input,objects:[{...objects[0],expression:'tan(x)'}]});expect(tangent.periods.f).toBeCloseTo(Math.PI);
  const shifted=render({...input,camera:{...input.camera,x:2}});expect(shifted.paths.f).not.toBe(frame.paths.f);expect(shifted.signature).toBe(frame.signature);
  for(const x of [0,1000,2000,2500,3000,4000,5000]){
   const path=render({...input,camera:{x,y:0,s:.0001}}).paths.f;
   const points=[...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[Number(x),Number(y)]);
   // A subpixel-width parabola needs only a few segments, but must retain
   // its vertex AND both visible arms (SVG character count is not accuracy).
   expect(points.some(p=>Math.abs(p[1]-300)<.6)).toBe(true);
   const axis=400-x*.0001;
   expect(points.some(p=>p[0]<axis&&p[1]<=0)).toBe(true);
   expect(points.some(p=>p[0]>axis&&p[1]<=0)).toBe(true);
  }
  const implicit=render({...input,objects:[{...objects[0],expression:'x^2+y^2=4'}]});expect(implicit.paths.f).toContain(' A');
  const region=render({...input,objects:[{...objects[0],expression:'x^2+y^2<=4'}]});expect(region.regions.f).toBe(region.paths.f);
 });
 it('invalidates sources/parameters/visibility but reuses geometry across color and selection settings',()=>{
  const signature=plotSignature(objects,'2d');expect(plotSignature([{...objects[0],color:'#ff0000',showFormula:false}],'2d')).toBe(signature);
  for(const change of [{expression:'sin(x)'},{parameters:{a:2}},{visible:false}])expect(plotSignature([{...objects[0],...change}],'2d')).not.toBe(signature);
 });
 it('draws the visible logarithmic branch continuously down the y-axis at deep pans and independent axis scales',()=>{
  const render=createPlotRenderer(),objectsWithLog=[{...objects[0],expression:'y=ln(x)'}];
  for(const camera of [{x:.37,y:-75,s:90,sy:390},{x:0,y:-150,s:56},{x:-.46,y:-500,s:160,sy:250}]){
   const frame=render({view:'2d',objects:objectsWithLog,camera,size:{w:390,h:844}});
   const path=frame.paths.f;
   expect(frame.errors).toEqual([]);
   expect(path).toMatch(/^M/);
   expect(path.match(/M/g)).toHaveLength(1);
   const points=[...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([,x,y])=>[Number(x),Number(y)]);
   const axis=195-camera.x*camera.s;
   expect(points.every(([x])=>Math.abs(x-axis)<.011)).toBe(true);
   expect(Math.min(...points.map(p=>p[1]))).toBeLessThanOrEqual(0);
   expect(Math.max(...points.map(p=>p[1]))).toBeGreaterThanOrEqual(844);
  }
 });
 it('reprojects previous frame geometry exactly during camera movement and resize',()=>{
  const old={camera:{x:2,y:-3,s:50},size:{w:800,h:600}},next={camera:{x:3,y:4,s:125},size:{w:390,h:844}},t=reprojectFrame(old,next);
  for(const [x,y] of [[0,0],[1.2,3.4],[-8,-4]]){
   const a=[old.size.w/2+(x-old.camera.x)*old.camera.s,old.size.h/2-(y-old.camera.y)*old.camera.s];
   expect(a[0]*t.scale+t.x).toBeCloseTo(next.size.w/2+(x-next.camera.x)*next.camera.s,10);
   expect(a[1]*t.scale+t.y).toBeCloseTo(next.size.h/2-(y-next.camera.y)*next.camera.s,10);
  }
 });
});
