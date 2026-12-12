import {expect,it} from 'vitest';
import {compileMappingDefinition} from './complexMappingDefinition';
const camera={x:0,y:0,s:30},size={w:240,h:240};
it.each(['Rez>0','Re z > 0','Re(z)>0','rez>0','Imz>0','Im z > 0','Im(z)>0'])('recognizes %s in the same input list as a region',expression=>{
 const program=compileMappingDefinition({equations:[{id:'region',expression:'|z|<2'},{id:'clip',expression}],constraints:[]});
 expect(program.errors).toEqual({});expect(program.names).toEqual([]);
 const geometry=program.geometry({},camera,size);
 expect(geometry.contains({re:1,im:1})).toBe(true);
 expect(geometry.contains({re:-1,im:-1})).toBe(false);
});
it('accepts a half-plane as the first row and detects parameters in a chained constraint',()=>{
 const program=compileMappingDefinition({equations:[{id:'only',expression:'0<Rez<a'},{id:'clip',expression:'Imz>=0'}],constraints:[]});
 expect(program.errors).toEqual({});expect(program.names).toEqual(['a']);
 const geometry=program.geometry({a:{re:2,im:0}},camera,size);
 expect(geometry.region).toBe(true);expect(geometry.contains({re:1,im:1})).toBe(true);expect(geometry.contains({re:3,im:1})).toBe(false);
});
