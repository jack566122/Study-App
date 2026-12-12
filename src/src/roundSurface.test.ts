import {PerspectiveCamera,Vector3} from 'three';
import {describe,expect,it} from 'vitest';
import {compilePlot} from './plotRuntime';
import {roundSurface,updateRoundSurfaceClipping,visibleHeightRange} from './roundSurface';

const object=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
const mesh=(expression:string,parameters={})=>{
 const o={...object(expression),parameters};return roundSurface(o,compilePlot(o,'3d'));
};

describe('round surfaces in world coordinates',()=>{
 it('uses indexed, smooth normals on an exact translated sphere with parameters',()=>{
  const sphere=mesh('(x-a)^2+(y+2)^2+(z-1)^2=r^2',{a:120,r:3})!;
  expect(sphere.kind).toBe('sphere');expect(sphere.center).toEqual([120,-2,1]);
  expect(sphere.geometry.getIndex()?.count).toBeGreaterThan(10000);
  const vertices=sphere.geometry.getAttribute('position'),normals=sphere.geometry.getAttribute('normal');
  for(let i=0;i<vertices.count;i++){
   const p=new Vector3().fromBufferAttribute(vertices,i),n=new Vector3().fromBufferAttribute(normals,i);
   expect(p.length()).toBeCloseTo(3,5);expect(p.normalize().dot(n)).toBeCloseTo(1,5);
  }
 });

 it('keeps a circle equation open along z and the same radius above the origin',()=>{
  const cylinder=mesh('(x-2)^2+(y+1)^2=9')!;
  expect(cylinder.kind).toBe('cylinder');expect(cylinder.center).toEqual([2,-1,0]);
  const positions=cylinder.geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++)expect(Math.hypot(positions.getX(i),positions.getY(i))).toBeCloseTo(3,5);
  const camera=new PerspectiveCamera(38,1,.2,120);camera.up.set(0,0,1);
  camera.position.set(12,-12,420);camera.lookAt(2,-1,420);camera.updateMatrixWorld();
  const [min,max]=visibleHeightRange(camera);expect(min).toBeLessThan(420);expect(max).toBeGreaterThan(420);
  expect((min+max)/2).toBeCloseTo(420,7);
 });

 it('includes a distant visible sphere without changing the observer pose',()=>{
  const sphere=mesh('x^2+y^2+z^2=9')!;
  const camera=new PerspectiveCamera(38,1,.2,120);camera.position.set(400,0,10);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const eye=camera.position.clone(),orientation=camera.quaternion.clone();
  updateRoundSurfaceClipping(camera,[sphere]);
  expect(camera.far).toBeGreaterThan(eye.length()+sphere.radius);
  expect(camera.position.equals(eye)).toBe(true);expect(camera.quaternion.equals(orientation)).toBe(true);
  camera.far=120;camera.updateProjectionMatrix();camera.lookAt(400,400,10);camera.updateMatrixWorld();
  updateRoundSurfaceClipping(camera,[sphere]);expect(camera.far).toBe(120);
 });

 it('keeps unsupported, restricted and non-round definitions on the existing path',()=>{
  expect(mesh('x^2+y^2+2z^2=9')).toBeNull();expect(mesh('sin(x)+cos(y)')).toBeNull();
  expect(mesh('x^2+y^2+z^2<9')).toBeNull();expect(mesh('x^2+y^2+z^2=-1')).toBeNull();
  const restricted={...object('x^2+y^2+z^2=9'),restrictions:[{expression:'x'}]};
  expect(roundSurface(restricted,compilePlot(restricted,'3d'))).toBeNull();
 });
});
