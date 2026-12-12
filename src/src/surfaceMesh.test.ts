import {describe,it,expect} from 'vitest';
import {surfaceMesh} from './surfaceMesh';
const object=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
describe('camera-sized surface generation',()=>{
 it('samples new world coordinates outside the original four-unit square',()=>{
  const data=surfaceMesh(object('sin(x)+cos(y)'),{x:[20,40],y:[-10,10],segments:12});
  expect(Math.max(...data.positions.filter((_,i)=>i%3===0))).toBe(40);
  expect(Math.min(...data.positions.filter((_,i)=>i%3===0))).toBe(20);
 });
 it('does not discard regular vertices above forty',()=>{
  const data=surfaceMesh(object('x^2+y^2'),{x:[8,10],y:[8,10],segments:12});
  expect(data.positions.length).toBeGreaterThan(0);
  expect(Math.max(...data.positions.filter((_,i)=>i%3===2))).toBe(200);
 });
});
