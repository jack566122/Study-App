import {describe,expect,it} from 'vitest';
import {solveOrdinary} from './ordinaryEquation';
import {createPlotRenderer} from './plotRenderer';
import type {EquationRequest} from './equationSolveTypes';

const solve=(equations:string[],options:Partial<EquationRequest>={})=>solveOrdinary({
 equations,variables:['x'],constants:{},domain:'real',representation:'algebraic',...options
});

describe('ordinary equations',()=>{
 it('draws the verified endpoints even when both intersections are in a single drawing cell',()=>{
  const graph=solve(['(x-.021)^2+(y-.027)^2=.000025','y=.027'],{variables:['x','y']}).graph!;
  expect(graph.points).toHaveLength(2);
  const camera={x:0,y:0,s:60},size={w:390,h:310};
  const frame=createPlotRenderer()({objects:graph.curves!.objects,anchors:graph.points,view:'2d',camera,size});
  for(const point of graph.points!){
   const target=[size.w/2+point.x*camera.s,size.h/2-point.y*camera.s];
   for(const path of Object.values(frame.paths)){
    const vertices=[...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)];
    expect(vertices.some(([,x,y])=>Math.hypot(+x-target[0],+y-target[1])<.08)).toBe(true);
   }
  }
 });
 it('samples through each verified zero of a steep explicit curve',()=>{
  const graph=solve(['(x-0.013)^2*1000000=0']).graph!;
  const camera={x:0,y:0,s:60},size={w:390,h:310};
  const frame=createPlotRenderer()({objects:graph.curves!.objects,anchors:graph.points,view:'2d',camera,size});
  expect(graph.points).toEqual([{x:.013,y:0}]);
  expect(frame.paths['equation-0']).toContain('195.78,155.00');
 });
 it('returns exact roots and distinguishes real and complex domains',()=>{
  expect(solve(['x²−4＝0']).solutions).toEqual(['x = -2','x = 2']);
  expect(solve(['x^2+1=0']).status).toBe('empty');
  expect(solve(['x^2+1e-20=0']).status).toBe('empty');
  const complex=solve(['x^2+1=0'],{domain:'complex',representation:'polar'});
  expect(complex.graph?.points).toEqual(expect.arrayContaining([expect.objectContaining({x:0,y:1}),expect.objectContaining({x:0,y:-1})]));
  expect(complex.solutions).toEqual(['x = 1 ∠ −90°','x = 1 ∠ 90°']);
  expect(solve(['x=0'],{domain:'complex',representation:'polar'}).solutions).toEqual(['x = 0']);
 });
 it('keeps parameter names and drops the degree after numerical substitution',()=>{
  expect(solve(['ax^2+bx+c=0']).note).toContain('a');
  expect(solve(['ax^2+bx+c=0'],{constants:{a:0,b:2,c:-6}}).solutions).toEqual(['x = 3']);
  expect(solve(['speed2^2=4'],{variables:['speed2']}).solutions).toEqual(['speed2 = -2','speed2 = 2']);
 });
 it('solves linear systems and distinguishes dependent and inconsistent equations',()=>{
  const variables=['x','y','z'];
  expect(solve(['x+y+z=6','x-y=0','z=2'],{variables}).solutions).toEqual(['x = 2，y = 2，z = 2']);
  expect(solve(['x+y+z=6','2x+2y+2z=12'],{variables}).status).toBe('family');
  expect(solve(['x+y+z=6','2x+2y+2z=13'],{variables}).status).toBe('empty');
 });
 it('finds all intersections of a circle with a line or a second circle',()=>{
  const variables=['x','y'];
  expect(solve(['x^2+y^2=2','x=y'],{variables}).solutions).toEqual(['x = -1，y = -1','x = 1，y = 1']);
  const result=solve(['x^2+y^2=1','(x-1)^2+y^2=1'],{variables});
  expect(result.graph?.points?.map(p=>p.x)).toEqual([.5,.5]);
  expect(result.graph?.points?.[0].y).toBeCloseTo(-Math.sqrt(3)/2);
 });
 it('returns the original relation for a two-dimensional solution set',()=>{
  const result=solve(['x^2+y^2=1'],{variables:['x','y']});
  expect(result.status).toBe('family');expect(result.graph?.curves?.dimension).toBe(2);
 });
 it('searches real transcendental roots in the configured interval without mistaking a pole for a root',()=>{
  const result=solve(['sin(x)=0'],{search:[-4,4]});
  expect(result.status).toBe('approximate');expect(result.graph?.points?.map(p=>p.x)).toHaveLength(3);
  expect(result.graph?.points?.[0].x).toBeCloseTo(-Math.PI,6);
  expect(solve(['1/(x-.13)=0'],{search:[-2,2]}).solutions).toHaveLength(0);
  expect(solve(['sin(x)^2+1e-12=0'],{search:[-4,4]}).solutions).toHaveLength(0);
 });
 it('handles numeric complex polynomial roots and infers degree after elimination',()=>{
  const result=solve(['x^4+1=0'],{domain:'complex'});
  expect(result.status).toBe('solved');expect(result.graph?.points).toHaveLength(4);
  expect(solve(['x^3+y+z=10','y=1','z=1'],{variables:['x','y','z']}).solutions).toEqual(['x = 2，y = 1，z = 1']);
 });
 it('keeps exact factorable higher-degree roots exact in real and complex domains',()=>{
  expect(solve(['x^3=1']).solutions).toEqual(['x = 1']);
  const cube=solve(['x^3=2']);expect(cube.status).toBe('solved');expect(cube.solutions[0]).not.toContain('≈');
  const negative=solve(['x^3=-2']);expect(negative.status).toBe('solved');expect(negative.graph?.points?.[0].x).toBeCloseTo(-Math.cbrt(2),12);
  expect(solve(['x^4-1=0']).solutions).toEqual(['x = -1','x = 1']);
  const cubic=solve(['x^3=1'],{domain:'complex'});
  expect(cubic.status).toBe('solved');expect(cubic.solutions).toHaveLength(3);
  expect(cubic.solutions.every(s=>s.includes(' = ')&&!s.includes('≈'))).toBe(true);
  expect(cubic.solutions.join(' ')).toContain('sqrt(3)');
  expect(solve(['x^3-3*x+1=0']).status).toBe('approximate');
 });
 it('keeps holes out of candidate solutions and finds a repeated root',()=>{
  expect(solve(['(x-1)^2/(x-1)=0']).solutions).toEqual([]);
  expect(solve(['(x-2)^6=0']).graph?.points?.[0].x).toBeCloseTo(2,6);
 });
});
