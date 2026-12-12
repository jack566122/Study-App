import {describe,it,expect} from 'vitest';
import {planSurface,surfaceTiles,sampleSurfaceTile,generateSurface,type SurfacePlan} from './surfaceLod';
import {compilePlot} from './plotRuntime';
import {SurfaceQueue} from './surfaceStream';
const object=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
const plan=(distance=16,target:[number,number,number]=[0,0,0],mobile=false)=>planSurface({target,distance,radius:distance*5,aspect:1.6,height:800,mobile,objects:1})!;
const finish=(expression:string,p:SurfacePlan)=>{const work=generateSurface(object(expression),p);let r=work.next();while(!r.done)r=work.next();return r.value;};
describe('3D multi-scale surface range',()=>{
 it('covers visible range, tracks translation and restores local resolution',()=>{
  const near=plan(),far=plan(1600,[3200,-4800,30]),back=plan();
  expect(far.unit).toBeGreaterThan(near.unit*50);expect(back).toEqual(near);
  const tiles=surfaceTiles(far);expect(tiles).toHaveLength(144);
  expect(Math.max(...tiles.flatMap(t=>t.x))).toBeGreaterThan(3200+1600*5);
  expect(Math.min(...tiles.flatMap(t=>t.y))).toBeLessThan(-4800-1600*5);
  expect(far.origin[0]).toBeCloseTo(3200, -Math.log10(far.unit));
 });
 it('does not regenerate on sub-grid target jitter and rejects numeric overflow',()=>{
  expect(plan(16,[.001,.001,0]).key).toBe(plan().key);
  expect(planSurface({target:[0,0,0],distance:Infinity,radius:1,aspect:1,height:1,mobile:true,objects:1})).toBeNull();
 });
 it('shares identical positions and normals at a near/far tile edge',()=>{
  const p=plan(),plot=compilePlot(object('x+y'),'3d');
  const a=sampleSurfaceTile(plot,{x:[0,p.unit],y:[0,p.unit]},p),b=sampleSurfaceTile(plot,{x:[p.unit,p.unit*2],y:[0,p.unit]},p);
  function edge(chunk:typeof a){const result=new Map<string,string>();for(let i=0;i<chunk.positions.length;i+=3)if(chunk.positions[i]===p.unit)result.set(Array.from(chunk.positions.slice(i,i+3)).join(','),Array.from(chunk.normals.slice(i,i+3)).join(','));return result;}
  expect(edge(a).size).toBeGreaterThan(3);expect(edge(a)).toEqual(edge(b));
 });
 it.each(['x^2+y^2','sin(x)+cos(y)','sin(x*y)','sin(sqrt(x^2+y^2))','1/(x^2+y^2)'])('evaluates real coordinates for %s at several scales',expression=>{
  const plot=compilePlot(object(expression),'3d');
  for(const distance of [2,16,160,1600]){
   const p=plan(distance),f=finish(expression,p);expect(f.positions.length+f.points.length).toBeGreaterThan(0);
   expect(f.positions.length/9).toBeLessThan(144*p.segments**2*4*2);
   expect(f.positions.every(Number.isFinite)).toBe(true);expect(f.normals.every(Number.isFinite)).toBe(true);
   for(let i=0;i<f.positions.length;i+=Math.max(3,Math.floor(f.positions.length/900)*3)){
    const [x,y,z]=[f.positions[i]+f.origin[0],f.positions[i+1]+f.origin[1],f.positions[i+2]+f.origin[2]];
    if(Math.abs(z-p.zMin)<p.unit*.001||Math.abs(z-p.zMax)<p.unit*.001)continue;
    expect(Math.abs(z-plot.value(x,y))).toBeLessThan(.002*Math.max(1,Math.abs(z))+(expression==='sin(x*y)'?Math.abs(x*y)*3e-7:0));
   }
  }
 });
 it('keeps the restored orbit mesh continuous without scatter fallback',()=>{
  const p=plan(10000),plot=compilePlot(object('sin(x*y)'),'3d'),tile={x:[10,20] as [number,number],y:[10,20] as [number,number]};
  const f=sampleSurfaceTile(plot,tile,p,[p.segments,p.segments],[(x,y=0)=>x*y]);
  expect(f.positions.length).toBeGreaterThan(0);expect(f.points.length).toBe(0);expect(f.limitedCells).toBe(0);
 });
 it('supports piecewise surface display labels without parsing them as a formula',()=>{
  const o={...object('分段平面'),plot:{kind:'piecewise' as const,branches:[{expression:'x^2+y^2',domain:'x<0'},{expression:'sin(x)+cos(y)',domain:'x>=0'}]}};
  const work=generateSurface(o,plan());let r=work.next();while(!r.done)r=work.next();expect(r.value.positions.length).toBeGreaterThan(100);
 });
 it('retains a detailed parabolic bowl at a distant camera instead of only a few triangles',()=>{
  const p=plan(1000),f=finish('x^2+y^2',p);let visible=0;
  for(let i=0;i<f.positions.length;i+=9){if([f.positions[i+2],f.positions[i+5],f.positions[i+8]].every(z=>z<1000))visible++;}
  expect(visible).toBeGreaterThan(1000);
 });
 it('accounts for continuous regions as checked mesh or explicitly limited samples',()=>{
  for(const expression of ['sin(x)+cos(y)','sin(x*y)','sin(sqrt(x^2+y^2))']){
   const p=plan(160),tile={x:[100,200] as [number,number],y:[100,200] as [number,number]},f=sampleSurfaceTile(compilePlot(object(expression),'3d'),tile,p);
   let area=0;for(let i=0;i<f.positions.length;i+=9){const a=f.positions.slice(i,i+3),b=f.positions.slice(i+3,i+6),c=f.positions.slice(i+6,i+9);area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;}
   expect(area+f.limitedArea).toBeCloseTo(10000,1);if(f.limitedArea>0)expect(f.points.length).toBeGreaterThan(0);
  }
 });
 it('clips steep regular surfaces instead of rejecting the visible whole cell',()=>{
  const p=plan(),plot=compilePlot(object('10000*x'),'3d');
  const data=sampleSurfaceTile(plot,{x:[-1,1],y:[-1,1]},p);
  expect(data.positions.length).toBeGreaterThan(0);
  const zs=Array.from(data.positions).filter((_,i)=>i%3===2);expect(Math.min(...zs)).toBe(p.zMin);expect(Math.max(...zs)).toBe(p.zMax);
 });
 it('does not connect the two sides of a reciprocal pole or cross an undefined domain',()=>{
  const p=plan();for(const expression of ['1/x','sqrt(x)']){
   const f=sampleSurfaceTile(compilePlot(object(expression),'3d'),{x:[-.9,1.1],y:[0,1]},p);
   expect(f.positions.length).toBeGreaterThan(0);
   for(let i=0;i<f.positions.length;i+=9){const xs=[f.positions[i],f.positions[i+3],f.positions[i+6]];if(expression==='1/x')expect(Math.min(...xs)<0&&Math.max(...xs)>0).toBe(false);else expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);}
  }
 });
 it('does not bridge off-lattice poles or finite step jumps',()=>{
  const p=plan();
  for(const pole of [.031,.094,.105]){
   const f=sampleSurfaceTile(compilePlot(object(`1/(x-${pole})`),'3d'),{x:[-.9,1.1],y:[0,1]},p);
   for(let i=0;i<f.positions.length;i+=9){const xs=[f.positions[i],f.positions[i+3],f.positions[i+6]];expect(Math.min(...xs)<pole&&Math.max(...xs)>pole).toBe(false);}
  }
  const f=sampleSurfaceTile(compilePlot(object('floor(x)'),'3d'),{x:[-.9,1.1],y:[0,1]},p);
  for(let i=0;i<f.positions.length;i+=9)expect(new Set([f.positions[i+2],f.positions[i+5],f.positions[i+8]]).size).toBe(1);
 });
 it('keeps an implicit sphere detailed while extending the surrounding volume',()=>{
  const f=finish('x^2+y^2+z^2=1',plan());expect(f.positions.length/9).toBeGreaterThan(100);
  for(let i=0;i<f.positions.length;i+=3)expect(Math.hypot(f.positions[i],f.positions[i+1],f.positions[i+2])).toBeCloseTo(1,3);
 });
 it('bounds mobile and multi-object tessellation independently of zoom range',()=>{
  for(const distance of [1e-3,1,1000,1e9])expect(plan(distance,[0,0,0],true).segments).toBe(6);
  const p=planSurface({target:[0,0,0],distance:16,radius:80,aspect:1,height:800,mobile:true,objects:16})!;
  expect(p.segments).toBe(2);
 });
});
describe('surface updates under continuous camera input',()=>{
 it('keeps one in flight, replaces pending with latest and ignores stale completions',()=>{
  const q=new SurfaceQueue(),a=plan(),b=plan(100),c=plan(1000);
  const first=q.request(a)!;expect(q.request(b)).toBeNull();expect(q.request(c)).toBeNull();expect(q.pending?.plan.key).toBe(c.key);
  expect(q.finish(999)).toBeNull();expect(q.running).toBe(first);
  const next=q.finish(first.id)!;expect(q.published).toBe(a.key);expect(next.plan.key).toBe(c.key);
  expect(q.finish(next.id)).toBeNull();expect(q.request(c)).toBeNull();
 });
});
