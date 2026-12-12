import {expect,it} from 'vitest';
import {geometryInputKind,updateGeometryInput} from './geometryInputRows';
it.each(['x^2+y^2=4','z=x+y','x=0',''])('routes equation input %s',s=>expect(geometryInputKind(s)).toBe('equations'));
it.each(['y≥0','0<=x<=2','x>0&&y<2','x≠1'])('routes constraint input %s',s=>expect(geometryInputKind(s)).toBe('conditions'));
it('reclassifies edited rows without losing identities, expressions or other rows',()=>{
 const input={equations:[{id:'a',expression:'x^2+y^2=4'},{id:'b',expression:''}],conditions:[]};
 const constrained=updateGeometryInput(input,'b','0≤x≤2');
 expect(constrained.conditions).toEqual([{id:'b',expression:'0≤x≤2'}]);
 expect(constrained.equations).toEqual([input.equations[0]]);
 const changed=updateGeometryInput(constrained,'b','z=0');
 expect(changed.conditions).toEqual([]);expect(changed.equations[1]).toEqual({id:'b',expression:'z=0'});
 expect(input.equations[1].expression).toBe('');
});
