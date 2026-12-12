import {describe,expect,it} from 'vitest';
import {detectGeometryParameters,GEOMETRY_EXPRESSION} from './geometryUi';
describe('geometry parameter metadata without solving',()=>{
 it('distinguishes coefficients from coordinates and known functions',()=>{
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'x^2+y^2=a^2'})).toEqual({names:['a'],complete:true});
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'y=a*sin(x)+b+pi+e'})).toEqual({names:['a','b'],complete:true});
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'3d',{expression:'z=a*x+b*y+c'})).toEqual({names:['a','b','c'],complete:true});
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'f(t)=a*cos(t)+b'})).toEqual({names:['a','b'],complete:true});
 });
 it('supports implicit multiplication, Unicode notation and both equation sides',()=>{
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'x²+y²＝r²+2h'}).names).toEqual(['h','r']);
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'x+y<=a'}).names).toEqual(['a']);
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'sin(x)+cos(y)+π'})).toEqual({names:[],complete:true});
 });
 it('reads shape formulas without treating point labels or default states as parameters',()=>{
  expect(detectGeometryParameters('三角形','2d',{vertices:'A(h,0), B(1,k), C(0,2)',edge:'AB=a',angle:'不约束',constraint:'无约束'})).toEqual({names:['a','h','k'],complete:true});
  expect(detectGeometryParameters('圆形','2d',{position:'(h,k)',radius:'a'}).names).toEqual(['a','h','k']);
  expect(detectGeometryParameters('正方体','3d',{position:'(0,0,0)',size:'2',rotation:'(0°,0°,0°)'})).toEqual({names:[],complete:true});
 });
 it('does not claim unsupported notation has no parameters',()=>{
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:'foo(x)+a'}).complete).toBe(false);
  expect(detectGeometryParameters(GEOMETRY_EXPRESSION,'2d',{expression:''}).complete).toBe(false);
 });
});
