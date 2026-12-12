import { describe,it,expect } from 'vitest';
import { modules,operations,inputFields,geometryFields } from './moduleCatalog';
describe('module navigation and input schemas',()=>{
 it('exposes all nine workbenches as peer modules',()=>{
  expect(modules.map(m=>m.label)).toEqual(['函数与方程','几何与向量','数列与级数','微积分','科学计算','方程求解','复平面','函数展开','数学变换']);
  expect(operations['积分计算器']).toHaveLength(6);expect(operations['数学变换']).toHaveLength(7);
  expect(operations.geometry2d).toContain('二维向量');expect(operations.geometry3d).toContain('空间向量');
 });
 it('requests appropriate domains, bounds and expansion parameters',()=>{
  expect(inputFields('不定积分').map(f=>f.key)).toEqual(['expression','variable']);
  expect(inputFields('定积分').map(f=>f.key)).toEqual(['expression','variable','lower','upper']);
  expect(inputFields('二重积分').find(f=>f.key==='domain')?.initial).toContain('x^2+y^2');
  expect(inputFields('三重积分').find(f=>f.key==='variable')?.initial).toBe('x, y, z');
  expect(inputFields('麦克劳林展开').some(f=>f.key==='center')).toBe(false);
  expect(inputFields('卷积').some(f=>f.key==='second')).toBe(true);
  expect(inputFields('复积分').some(f=>f.key==='path')).toBe(true);
 });
 it('defines input for every computation family without duplicate field keys',()=>{
  for(const name of ['普通计算器','积分计算器','级数展开','数学变换','复数','复函数','复分析','functions2d','functions3d'])for(const op of operations[name]){
   const fields=inputFields(op);expect(fields.length).toBeGreaterThan(0);expect(new Set(fields.map(f=>f.key)).size).toBe(fields.length);
  }
  expect(geometryFields('圆形','2d').map(f=>f.key)).toContain('radius');
  expect(geometryFields('正方体','3d').map(f=>f.key)).toContain('rotation');
 });
});
