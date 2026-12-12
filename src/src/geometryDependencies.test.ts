import {describe,it,expect} from 'vitest';
import {addGeometryParts,connectedEditingDraft,dependentEdgeIds,replaceGeometryEdit,syncPartColors} from './geometryDependencies';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const make=(type:string,values:Record<string,string>={},id=type):GeometryObject=>({id,name:id,type,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},color:'#458',visible:true,transform:{x:0,y:0,z:0,scale:1}});
let serial=0;const id=()=>`node${serial++}`;
const triangle=()=>addGeometryParts(make('三角形',{vertices:'(0,0), (4,0), (0,3)'},'triangle'),[],id);
const shape=(scene:GeometryObject[],id:string)=>buildGeometry(scene.find(o=>o.id===id)!,scene);
describe('shared editable geometry components',()=>{
 it('creates real triangle vertices and edges sharing point IDs',()=>{
  const scene=triangle(),parent=scene[0];expect(scene).toHaveLength(7);
  expect(scene.slice(1,4).map(o=>o.name)).toEqual(['A','B','C']);expect(scene.slice(4).map(o=>o.name)).toEqual(['AB','BC','CA']);
  expect(scene[4].connections?.map(p=>p.id)).toEqual(parent.parts!.vertices.slice(0,2));
 });
 it('editing a vertex updates the triangle and its two incident edges',()=>{
  const old=triangle(),point=old[1],c=old[3],next=replaceGeometryEdit(old,{...point,values:{...point.values,position:'(1,1)'}});
  expect(shape(next,old[0].id).paths[0].points[0]).toEqual([1,1,0]);
  expect(shape(next,old[4].id).paths[0].points[0]).toEqual([1,1,0]);
  expect(shape(next,old[6].id).paths[0].points[1]).toEqual([1,1,0]);
  expect(shape(next,c.id).point).toEqual([0,3,0]);expect(shape(old,point.id).point).toEqual([0,0,0]);
 });
 it('editing AB moves its shared endpoints and the triangle while keeping C fixed',()=>{
  const old=triangle(),edge=old[4],next=replaceGeometryEdit(old,{...edge,connections:undefined,values:{...edge.values,position:'(1,2)',end:'(5,2)'}});
  expect(shape(next,old[0].id).paths[0].points).toEqual([[1,2,0],[5,2,0],[0,3,0]]);
  expect(shape(next,old[5].id).paths[0].points).toEqual([[5,2,0],[0,3,0]]);
 });
 it('editing a whole triangle moves the same point objects and all edges',()=>{
  const old=triangle(),parent=old[0],snapshot=connectedEditingDraft(parent,old);
  const next=replaceGeometryEdit(old,{...parent,...snapshot,connections:undefined,values:{...snapshot.values,vertices:'(2,1), (6,1), (2,4)'}});
  expect(shape(next,old[1].id).point).toEqual([2,1,0]);expect(shape(next,old[4].id).paths[0].points).toEqual([[2,1,0],[6,1,0]]);
  expect(next.map(o=>o.id)).toEqual(old.map(o=>o.id));expect(next[0].connections?.map(p=>p.id)).toEqual(parent.connections?.map(p=>p.id));
 });
 it('reuses a pre-existing line AB and keeps its original endpoint synchronization',()=>{
  const line=addGeometryParts(make('线段',{position:'(0,0)',end:'(4,0)'},'line'),[],id),c=make('点',{position:'(0,3)'},'C');
  const poly={...make('三角形',{},'triangle'),connections:[line[1],line[2],c].map(o=>({id:o.id,name:o.name,position:buildGeometry(o,[...line,c]).point!}))};
  const parts=addGeometryParts(poly,[...line,c],id),scene=[...line,c,...parts];expect(parts[0].parts!.edges[0]).toBe(line[0].id);
  const next=replaceGeometryEdit(scene,{...line[1],values:{...line[1].values,position:'(1,1)'}});
  expect(shape(next,'line').paths[0].points[0]).toEqual([1,1,0]);expect(shape(next,'triangle').paths[0].points[0]).toEqual([1,1,0]);
 });
 it('prepares a 3D triangle in its real construction plane and preserves world coordinates',()=>{
  const source={...make('三角形',{vertices:'(0,0,1), (4,0,1), (0,3,1)'},'triangle'),dimension:'3d' as const},old=addGeometryParts(source,[],id),snapshot=connectedEditingDraft(old[0],old);
  expect(snapshot.plane).toBeDefined();
  const next=replaceGeometryEdit(old,{...old[0],...snapshot,connections:undefined});
  expect(shape(next,'triangle').paths[0].points).toEqual(shape(old,'triangle').paths[0].points);
 });
 it('does not detach a moving point when a connected edge asks it to leave its path',()=>{
  const p=make('动点',{parameter:'0',motion:JSON.stringify({mode:'equation',equations:[{id:'circle',expression:'x^2+y^2=1'}],conditions:[]})},'P'),b=make('点',{position:'(4,0)'},'B'),edge={...make('线段',{},'edge'),connections:[p,b].map(o=>({id:o.id,name:o.name,position:buildGeometry(o,[p,b]).point!}))};
  expect(()=>replaceGeometryEdit([p,b,edge],{...edge,connections:undefined,values:{position:'(3,3)',end:'(4,0)'}})).toThrow(/轨迹约束/);
 });
 it('resolves moving points after updating the free points defining their path',()=>{
  const line=addGeometryParts(make('线段',{position:'(0,0)',end:'(4,0)'},'line'),[],id),a=line[1],c=make('点',{position:'(0,3)'},'C');
  const p=make('动点',{parameter:'.5',motion:JSON.stringify({mode:'object',objectId:'line',name:'line',snapshot:buildGeometry(line[0],line)})},'P');
  const poly={...make('三角形',{},'triangle'),connections:[p,a,c].map(o=>({id:o.id,name:o.name,position:buildGeometry(o,[...line,p,c]).point!}))};
  const old=[...line,p,c,poly],next=replaceGeometryEdit(old,{...poly,connections:undefined,values:{vertices:'(3,0), (1,0), (1,3)'}});
  expect(shape(next,'P').point![0]).toBeCloseTo(3,6);expect(shape(next,'triangle').paths[0].points[0][0]).toBeCloseTo(3,6);
  expect(JSON.parse(next.find(o=>o.id==='P')!.values.motion).objectId).toBe('line');
 });
 it('retains constrained rectangles as rectangles rather than free polygon components',()=>{expect(addGeometryParts(make('矩形'),[],id)).toHaveLength(1);});
 it('keeps a component point expression and parameter-driven line updates intact',()=>{
  const old=addGeometryParts(make('线段',{position:'(0,0)',end:'(4,0)'},'line'),[],id),a=old[1];
  const next=replaceGeometryEdit(old,{...a,values:{...a.values,position:'(k,0)'},parameters:{k:'1'}});
  expect(next[1].values.position).toBe('(k,0)');expect(shape(next,'line').paths[0].points[0]).toEqual([1,0,0]);
  const updated=replaceGeometryEdit(next,{...next[1],parameters:{k:'2'}});
  expect(updated[1].values.position).toBe('(k,0)');expect(shape(updated,'line').paths[0].points[0]).toEqual([2,0,0]);
  expect(()=>replaceGeometryEdit(updated,{...updated[0],values:{...updated[0].values,position:'(3,0)'}})).toThrow(/参数表达式控制/);
 });
 it('keeps inherited part colors synchronized while retaining individually colored edges',()=>{
  const old=triangle(),custom=old.map(o=>o.id===old[4].id?{...o,color:'#123'}:o);
  const next=syncPartColors(custom,custom.map(o=>o.id===old[0].id?{...o,color:'#abc'}:o));
  expect(next[4].color).toBe('#123');expect(next[5].color).toBe('#abc');
  expect(dependentEdgeIds(old[0],old)).toHaveLength(3);
 });
});
