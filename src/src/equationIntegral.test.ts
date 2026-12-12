import {describe,it,expect} from 'vitest';
import {calculateCalculus} from './calculusEngine';
import type {GeometryDefinition} from './equationGeometry';
import {compileExpression} from './math';
const geometry=(eq:string[],conditions:string[]=[],direction=''):GeometryDefinition=>({mode:'equation',dimension:'auto',equations:eq.map((expression,i)=>({id:`e${i}`,expression})),conditions:conditions.map((expression,i)=>({id:`c${i}`,expression})),direction});
const run=(operation:'第一类曲线积分'|'第二类曲线积分'|'第一类曲面积分'|'第二类曲面积分',expression:string,g:GeometryDefinition,preview=false)=>calculateCalculus({operation,expression,geometry:g,parameters:{},constants:{},preview});
describe('shared equation preview and integral objects',()=>{
 it('honors explicit dimensions in parameter mode',()=>{const request={operation:'第一类曲线积分' as const,expression:'1',constants:{},parameters:{curveDimension:'2d',path:'(cos(t),sin(t),0)',interval:'0<=t<=2*pi'}};expect(calculateCalculus(request).graph?.dimension).toBe(2);expect(()=>calculateCalculus({...request,parameters:{...request.parameters,path:'(cos(t),sin(t),t)'}})).toThrow(/3D/);});
 it('integrates a quarter circle and previews the same interval',()=>{const g=geometry(['x^2+y^2=4'],['x>=0','y>=0']);expect(run('第一类曲线积分','1',g).value).toBeCloseTo(Math.PI,6);const a=run('第一类曲线积分','1',g),p=run('第一类曲线积分','',g,true);expect(a.graph!.objects[0].plot).toEqual(p.graph!.objects[0].plot);});
 it('integrates the oriented spatial intersection without projecting away height',()=>{const g=geometry(['x^2+y^2=1','z=x+y'],[],'从 +z 看逆时针');expect(run('第二类曲线积分','(-y,x,0)',g).value).toBeCloseTo(2*Math.PI,6);g.direction='从 +z 看顺时针';expect(run('第二类曲线积分','(-y,x,0)',g).value).toBeCloseTo(-2*Math.PI,6);expect(run('第二类曲线积分','',g,true).graph!.objects.some(o=>o.id.startsWith('arrow-'))).toBe(true);});
 it.each([['从 +Z 方向看逆时针',1],['从 +Z 方向看顺时针',-1],['逆时针',1]] as const)('integrates the XY circle with %s and matches its arrow', (direction,sign)=>{
  const g={...geometry(['x²+y²=4','z=0'],[],direction),dimension:'3d' as const};
  const result=run('第二类曲线积分','(-y,x,0)',g);
  expect(result.value).toBeCloseTo(sign*8*Math.PI,7);
  expect(run('第二类曲线积分','(x,x²,y)',g).value).toBeCloseTo(0,8);
  expect(run('第一类曲线积分','1',g).value).toBeCloseTo(4*Math.PI,7);
  const preview=run('第二类曲线积分','',g,true);
  expect(preview.graph?.objects).toEqual(result.graph?.objects);
  const arrow=preview.graph?.objects.find(o=>o.id==='arrow-0-0')?.plot;
  if(arrow?.kind!=='parametric')throw Error('Missing path direction arrow');
  const at=(t:number)=>arrow.expressions.map(s=>compileExpression(s,{t})(0));
  const [x,y]=at(0),[endX,endY]=at(1);
  expect(Math.sign(x*endY-y*endX)).toBe(sign);
 });
 it('integrates an elliptic cylinder section and an oblique plane section of a sphere',()=>{
  const ellipse=geometry(['x^2/4+y^2=1','z=2'],[],'从 +Z 方向看逆时针');
  expect(run('第二类曲线积分','(-y,x,0)',ellipse).value).toBeCloseTo(4*Math.PI,7);
  const section=geometry(['x^2+y^2+z^2=4','z=x'],[],'从 +Z 方向看逆时针');
  expect(run('第二类曲线积分','(-y,x,0)',section).value).toBeCloseTo(4*Math.sqrt(2)*Math.PI,7);
 });
 it('integrates a bounded line between two planes in the order of its endpoints',()=>{
  const g=geometry(['z=0','y=x'],['0<=x<=2'],'起点到终点');
  expect(run('第一类曲线积分','1',g).value).toBeCloseTo(2*Math.sqrt(2),7);
  g.start='(2,2,0)';g.end='(0,0,0)';
  expect(run('第二类曲线积分','(1,0,0)',g).value).toBeCloseTo(-2,7);
  g.end='(0,1,0)';expect(()=>run('第二类曲线积分','(1,0,0)',g)).toThrow(/端点不在/);
 });
 it('integrates clipped explicit surfaces and spherical area/flux with the correct normal',()=>{expect(run('第一类曲面积分','1',geometry(['z=x+y'],['x>=0','y>=0','x+y<=1'])).value).toBeCloseTo(Math.sqrt(3)/2,6);const g=geometry(['x^2+y^2+z^2=9'],['z>=0'],'向外');expect(run('第一类曲面积分','1',g).value).toBeCloseTo(18*Math.PI,5);expect(run('第二类曲面积分','(x,y,z)',g).value).toBeCloseTo(54*Math.PI,5);g.direction='向内';expect(run('第二类曲面积分','(x,y,z)',g).value).toBeCloseTo(-54*Math.PI,5);});
 it('previews undirected geometry but never computes oriented integrals with unspecified direction',()=>{const g=geometry(['x^2+y^2=1']);expect(run('第二类曲线积分','',g,true).graph).toBeDefined();expect(()=>run('第二类曲线积分','(-y,x,0)',g)).toThrow();});
});
