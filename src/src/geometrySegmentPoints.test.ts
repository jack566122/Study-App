import {expect,it} from 'vitest';
import {addSegmentPoints,syncSegmentPoints} from './geometrySegmentPoints';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const segment=(spatial=false):GeometryObject=>({id:'s',name:'线段 1',type:spatial?'空间线段':'线段',dimension:spatial?'3d':'2d',values:{...initialGeometryValues(spatial?'空间线段':'线段',spatial?'3d':'2d'),position:spatial?'(0,0,1)':'(0,0)',end:spatial?'(2,0,3)':'(2,0)'},parameters:{},visible:true,color:'#456',transform:{x:0,y:0,z:0,scale:1}});
function scene(spatial=false){let n=0;return addSegmentPoints(segment(spatial),[],()=>`p${n++}`);}
it.each([false,true])('creates real selectable endpoint objects in 3D=%s',spatial=>{
 const objects=scene(spatial);expect(objects).toHaveLength(3);
 expect(objects.slice(1).map(point=>point.name)).toEqual(['A','B']);
 const ends=buildGeometry(objects[0],objects).paths[0].points;
 expect(objects.slice(1).map(p=>buildGeometry(p,objects).point)).toEqual(ends);
});
it('allocates short unique names across segments and existing objects',()=>{
 const old=scene();let n=0;
 const separate={...segment(),id:'s2',values:{...segment().values,position:'(3,1)',end:'(5,1)'}};
 const next=addSegmentPoints(separate,old,()=>`q${n++}`);
 expect(next.slice(1).map(point=>point.name)).toEqual(['C','D']);
 const occupied=Array.from({length:26},(_,i)=>({...old[1],id:`existing${i}`,name:String.fromCharCode(65+i)}));
 expect(addSegmentPoints(separate,occupied,()=>`r${n++}`).slice(1).map(point=>point.name)).toEqual(['A1','B1']);
});
it('keeps endpoint positions synchronized with segment rotation and translation',()=>{
 const old=scene(),next=syncSegmentPoints(old,old.map(o=>o.id==='s'?{...o,transform:{x:3,y:2,z:0,scale:2,rotation:90}}:o));
 expect(next.slice(1).map(p=>buildGeometry(p,next).point)).toEqual(buildGeometry(next[0],next).paths[0].points);
});
it('updates the segment when either or both endpoint points are precisely edited',()=>{
 const old=scene(),next=syncSegmentPoints(old,old.map((o,i)=>i?{...o,values:{...o.values,position:i===1?'(1,2)':'(4,6)'}}:o));
 expect(buildGeometry(next[0],next).paths[0].points).toEqual([[1,2,0],[4,6,0]]);
});
it('preserves endpoints when removing a line and reconnects on undo',()=>{
 const old=scene(),remaining=syncSegmentPoints(old,old.slice(1));expect(remaining.map(p=>buildGeometry(p,remaining).point)).toEqual([[0,0,0],[2,0,0]]);
 const restored=syncSegmentPoints(remaining,[{...old[0],values:{...old[0].values,end:'(5,0)'}},...remaining]);
 expect(buildGeometry(restored[2],restored).point).toEqual([5,0,0]);
});
it('does not duplicate referenced existing points',()=>{
 const s=segment();s.connections=[{id:'a',name:'A',position:[0,0,0]},{id:'b',name:'B',position:[2,0,0]}];
 expect(addSegmentPoints(s,[],()=>{throw Error('must reuse points');})).toEqual([s]);
});
