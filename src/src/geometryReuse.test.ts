import {expect,it} from 'vitest';
import {addGeometryParts,geometryPartIds,replaceGeometryEdit} from './geometryDependencies';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const object=(type:string,values:Record<string,string>,id:string,dimension:'2d'|'3d'='2d'):GeometryObject=>({id,name:id,type,dimension,values:{...initialGeometryValues(type,dimension),...values},parameters:{},color:'#458',visible:true,transform:{x:0,y:0,z:0,scale:1}});
let serial=0;const id=()=>`part${++serial}`;
it('does not create endpoints again when selecting an existing segment',()=>{
 const scene=addGeometryParts(object('线段',{position:'(0,0)',end:'(4,0)'},'AB'),[],id);
 expect(addGeometryParts(scene[0],scene,id)).toEqual([scene[0]]);
});
it.each(['2d','3d'] as const)('reuses all points and edges when completing ABC in %s',dimension=>{
 const pos=(x:number,y:number)=>dimension==='2d'?`(${x},${y})`:`(${x},${y},1)`;
 let scene:GeometryObject[]=[];
 for(const [name,from,to] of [['AB',pos(0,0),pos(4,0)],['AC',pos(0,0),pos(0,3)],['BC',pos(4,0),pos(0,3)]])scene.push(...addGeometryParts(object(dimension==='2d'?'线段':'空间线段',{position:from,end:to},name,dimension),scene,id));
 expect(scene.filter(o=>o.type==='点'||o.type==='空间点')).toHaveLength(3);
 const vertices=scene.filter(o=>o.type==='点'||o.type==='空间点');
 const triangle={...object('三角形',{},'ABC',dimension),connections:vertices.map(p=>({id:p.id,name:p.name,position:buildGeometry(p,scene).point!}))};
 const added=addGeometryParts(triangle,scene,id);expect(added).toHaveLength(1);
 expect(new Set(added[0].parts?.edges)).toEqual(new Set(['AB','AC','BC']));
 const next=[...scene,...added];expect(geometryPartIds(scene.find(o=>o.id==='AC')!,next)).toHaveLength(2);
 const a=vertices[0],draft={...a,values:{...a.values,position:pos(1,1)}};
 const moved=replaceGeometryEdit(next,draft);
 for(const key of ['AB','AC','ABC'])expect(buildGeometry(moved.find(o=>o.id===key)!,moved).paths[0].points.some(p=>p[0]===1&&p[1]===1)).toBe(true);
});
it('reuses coordinates from precise polygon input and does not duplicate a reversed edge',()=>{
 let scene=addGeometryParts(object('线段',{position:'(0,0)',end:'(4,0)'},'AB'),[],id);
 const reversed=addGeometryParts(object('线段',{position:'(4,0)',end:'(0,0)'},'BA'),scene,id);expect(reversed).toEqual([scene[0]]);
 const added=addGeometryParts(object('三角形',{vertices:'(0,0),(4,0),(0,3)'},'ABC'),scene,id);
 expect(added.filter(o=>o.type==='点')).toHaveLength(1);expect(added[0].parts?.edges[0]).toBe('AB');
});
it('reuses an existing free point but keeps unrelated moving points distinct',()=>{
 const a=object('点',{position:'(0,0)'},'A');
 expect(addGeometryParts(object('点',{position:'(0,0)'},'A2'),[a],id)).toEqual([a]);
 const p=object('动点',{parameter:'0'},'P'),q={...p,id:'Q',name:'Q'};
 expect(addGeometryParts(q,[p],id)).toEqual([q]);
});
it('does not merge a static segment with a coincident moving-point segment',()=>{
 const p=object('动点',{parameter:'0',motion:JSON.stringify({mode:'equation',equations:[{id:'circle',expression:'x^2+y^2=1'}],conditions:[]})},'P'),b=object('点',{position:'(4,0)'},'B'),points=[p,b];
 const linked={...object('线段',{},'PB'),connections:points.map(o=>({id:o.id,name:o.name,position:buildGeometry(o,points).point!}))};
 const ends=buildGeometry(linked,[...points,linked]).paths[0].points;
 const added=addGeometryParts(object('线段',{position:`(${ends[0][0]},${ends[0][1]})`,end:'(4,0)'},'static'),[...points,linked],id);
 expect(added[0].id).toBe('static');expect(added.some(o=>o.type==='点')).toBe(true);
});
