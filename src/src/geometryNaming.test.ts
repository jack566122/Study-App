import {expect,it} from 'vitest';
import {nextGeometryPointName,geometryNameLabel} from './geometryNaming';
it('uses letters and reserves P/Q for special points',()=>{
 const names:string[]=[];for(let i=0;i<25;i++)names.push(nextGeometryPointName(names));
 expect(names.slice(0,3)).toEqual(['A','B','C']);expect(names).not.toContain('P');expect(names).not.toContain('Q');expect(names[24]).toBe('A1');
});
it('uses independent collision-safe P and Q families',()=>{
 const used=['P','P1','Q','Q1','A'];expect(nextGeometryPointName(used,'moving')).toBe('P2');expect(nextGeometryPointName(used,'intersection')).toBe('Q2');expect(nextGeometryPointName(used)).toBe('B');
});
it('formats suffixes as subscripts without altering stored names or custom labels',()=>{
 expect(geometryNameLabel('P12')).toBe('P₁₂');expect(geometryNameLabel('A1')).toBe('A₁');expect(geometryNameLabel('线段 1')).toBe('线段 1');
});
