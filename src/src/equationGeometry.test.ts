import {describe,it,expect} from 'vitest';
import {resolveEquationGeometry,type GeometryDefinition} from './equationGeometry';
import {compileExpression} from './math';

const def=(equations:string[],conditions:string[]=[],direction=''):GeometryDefinition=>({mode:'equation',dimension:'auto',equations:equations.map((expression,i)=>({id:`e${i}`,expression})),conditions:conditions.map((expression,i)=>({id:`c${i}`,expression})),direction});
const point=(p:ReturnType<typeof resolveEquationGeometry>['pieces'][number],...values:number[])=>p.coordinates.map(s=>compileExpression(s,Object.fromEntries(p.variables.map((v,i)=>[v,values[i]])))(0));
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const normal=(p:ReturnType<typeof resolveEquationGeometry>['pieces'][number],u:number,v:number)=>{const h=1e-5,a=point(p,u+h,v),b=point(p,u-h,v),c=point(p,u,v+h),d=point(p,u,v-h);return cross(a.map((n,i)=>(n-b[i])/(2*h)),c.map((n,i)=>(n-d[i])/(2*h)));};

describe('equation geometry analytic parameter domains',()=>{
 it('resolves translated circles and analytically clips a quarter',()=>{
  const full=resolveEquationGeometry(def(['(x-2)^2+(y+1)^2=9']), 'curve',false,{});
  expect(full.dimension).toBe(2);expect(full.pieces[0].ranges[0]).toEqual([0,2*Math.PI]);
  expect(3*(full.pieces[0].ranges[0][1]-full.pieces[0].ranges[0][0])).toBeCloseTo(6*Math.PI);
  const quarter=resolveEquationGeometry(def(['x^2+y^2=4'],['x>=0','y>=0'],'逆时针'),'curve',true,{});
  expect(quarter.pieces).toHaveLength(1);expect(quarter.pieces[0].ranges[0][0]).toBeCloseTo(0);expect(quarter.pieces[0].ranges[0][1]).toBeCloseTo(Math.PI/2);
 });
 it('preserves the full periodic domain when an inequality is tangent',()=>{
  const g=resolveEquationGeometry(def(['x^2+y^2=1'],['x<=1']),'curve',false,{});
  expect(g.pieces.reduce((s,p)=>s+p.ranges[0][1]-p.ranges[0][0],0)).toBeCloseTo(2*Math.PI);
 });
 it('lifts a cylinder intersection and satisfies both original equations',()=>{
  const g=resolveEquationGeometry(def(['x^2+y^2=4','z=x+y'],['x>=0'],'从 +z 看顺时针'),'curve',true,{});
  expect(g.dimension).toBe(3);expect(g.orientation).toBe(-1);
  for(const p of g.pieces)for(const t of [.1,.5,.9]){const a=p.ranges[0][0]+t*(p.ranges[0][1]-p.ranges[0][0]);const [x,y,z]=point(p,a);expect(x*x+y*y).toBeCloseTo(4);expect(z).toBeCloseTo(x+y);expect(x).toBeGreaterThanOrEqual(-1e-10);}
 });
 it('requests a viewing direction instead of parameterization for a known spatial circle',()=>{
  const g=def(['x^2+y^2=4','z=0']);
  expect(()=>resolveEquationGeometry(g,'curve',true,{})).toThrow(/^请选择.*\+Z.*积分方向$/);
 });
 it('resolves rotated ellipses and clips affine plane sections',()=>{
  const g=resolveEquationGeometry(def(['z=x','2*x^2+2*x*y+y^2=4'],['z>=0']),'curve',false,{});
  for(const p of g.pieces)for(const f of [.1,.5,.9]){
   const [a,b]=p.ranges[0],[x,y,z]=point(p,a+f*(b-a));
   expect(2*x*x+2*x*y+y*y).toBeCloseTo(4);expect(z).toBeCloseTo(x);expect(z).toBeGreaterThanOrEqual(-1e-10);
  }
 });
 it('clips a polynomial graph using a compound interval and directed endpoints',()=>{
  const a=resolveEquationGeometry(def(['y=x^2'],['0<=x<=2']),'curve',false,{});expect(a.pieces[0].ranges).toEqual([[0,2]]);
  const d=def(['y=x^2'],[],'起点到终点');d.start='(2,4)';d.end='(0,0)';const b=resolveEquationGeometry(d,'curve',true,{});expect(b.orientation).toBe(-1);expect(b.pieces[0].ranges).toEqual([[0,2]]);
 });
 it('creates an outward upper hemisphere with exact latitude limits',()=>{
  const g=resolveEquationGeometry(def(['x^2+y^2+z^2=9'],['z>=0'],'向外'),'surface',true,{});
  expect(g.pieces).toHaveLength(1);expect(g.pieces[0].ranges[1]).toEqual([0,Math.PI/2]);
  for(const p of g.pieces){const xyz=point(p,.7,.6),[x,y,z]=xyz;expect(x*x+y*y+z*z).toBeCloseTo(9);expect(z).toBeGreaterThan(0);expect(normal(p,.7,.6).reduce((s,n,i)=>s+n*xyz[i],0)).toBeGreaterThan(0);}
 });
 it('triangulates a bounded convex graph domain without a bounding-box approximation',()=>{
  const g=resolveEquationGeometry(def(['z=x+y'],['x>=0','y>=0','x+y<=1'],'向上'),'surface',true,{});
  expect(g.pieces).toHaveLength(1);
  const p=g.pieces[0];expect(p.ranges).toEqual([[0,1],[0,1]]);
  expect(normal(p,.4,.3)[2]).toBeGreaterThan(0);
  for(const u of [0,.2,.8,1])for(const v of [0,.3,1]){const [x,y,z]=point(p,u,v);expect(x).toBeGreaterThanOrEqual(-1e-10);expect(y).toBeGreaterThanOrEqual(-1e-10);expect(x+y).toBeLessThanOrEqual(1+1e-10);expect(z).toBeCloseTo(x+y);}
 });
 it('covers a rectangle exactly once across its two triangle maps',()=>{
  const g=resolveEquationGeometry(def(['z=0'],['0<=x<=2','0<=y<=3'],'向下'),'surface',true,{});
  expect(g.pieces).toHaveLength(2);expect(g.orientation).toBe(-1);
  // Triangle Jacobians are linear in u, so the midpoint gives exact projected area.
  expect(g.pieces.reduce((s,p)=>s+normal(p,.5,.5)[2],0)).toBeCloseTo(6,7);
 });
 it('substitutes affine lifted z conditions before clipping the circle',()=>{
  const g=resolveEquationGeometry(def(['z=x+y','x^2+y^2=1'],['z>=0']),'curve',false,{});
  expect(g.pieces.reduce((s,p)=>s+p.ranges[0][1]-p.ranges[0][0],0)).toBeCloseTo(Math.PI);
  for(const p of g.pieces){const t=(p.ranges[0][0]+p.ranges[0][1])/2;expect(point(p,t)[2]).toBeGreaterThanOrEqual(-1e-10);}
 });
 it('accepts an octant and a translated spherical cap without choosing a branch',()=>{
  const octant=resolveEquationGeometry(def(['x^2+y^2+z^2=1'],['x>=0','y>=0','z>=0']),'surface',false,{});
  expect(octant.pieces[0].ranges[0][1]).toBeCloseTo(Math.PI/2);
  const cap=resolveEquationGeometry(def(['(x-1)^2+(y-2)^2+(z-3)^2=4'],['z>=4']),'surface',false,{});
  expect(cap.pieces[0].ranges[1][0]).toBeCloseTo(Math.PI/6);
 });
 it('requires known finite constants rather than silently using one',()=>{
  expect(()=>resolveEquationGeometry(def(['x^2+y^2=r^2']),'curve',false,{})).toThrow(/参数法/);
  expect(resolveEquationGeometry(def(['x^2+y^2=r^2']),'curve',false,{r:2}).pieces[0].coordinates[0]).toContain('2');
 });
 it.each([
  [def(['x^2+y^2=1','2*x^2+2*y^2=2']),'curve'],
  [def(['x^2+y^2=0']),'curve'],
  [def(['y^2=x']),'curve'],
  [def(['x=0','x=1']),'curve'],
  [def(['x^2+y^2=1'],['x>=2']),'curve'],
  [def(['x^2+y^2=1'],['x=0']),'curve'],
  [def(['x^2+y^2=1'],['x>=1']),'curve'],
  [def(['x^2+y^2=1'],['-0.5<=x<=0.5']),'curve'],
  [def(['x^2+y^2+z^2=1'],['x>=0.3']),'surface'],
  [def(['z=x+y'],['x>=0','y>=0']),'surface'],
  [def(['z=x+y'],['x>=0','y>=0','x+y<=0']),'surface'],
  [def(['y=1/x'],['-1<=x<=1']),'curve'],
  [def(['x^2+y^2=1','z=x^2'],['z>=0.5']),'curve'],
  [def(['z=x^2+y^2'],['z<=1']),'surface'],
  [def(['x^2+y^2+z^2=1'],[]),'surface',true],
  [def(['y=x'],['0<x<1']),'curve',true],
  [def(['x^2+y^2=1'],['x>=0,y>=0']),'curve'],
  [def(['1e-300*x^2+1e-300*y^2=1e300']),'curve'],
 ] as const)('explicitly rejects unsupported, singular, empty or ambiguous geometry %#',(d,kind,oriented:boolean=false)=>{
  expect(()=>resolveEquationGeometry(d,kind,oriented,{})).toThrow(/参数法/);
 });
});
