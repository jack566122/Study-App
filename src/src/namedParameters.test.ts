import {expect,it} from 'vitest';
import {synchronizeNamedParameters,synchronizeWorkspaceParameters} from './namedParameters';
import {emptyPage,type Workspace} from './model';
it('links only same-case, explicitly declared parameters and keeps unrelated objects stable',()=>{
 const old:{id:string;parameters:Record<string,number>}[]=[{id:'f',parameters:{a:1,b:3}},{id:'g',parameters:{a:1}},{id:'h',parameters:{A:5}}],next=synchronizeNamedParameters(old,[{...old[0],parameters:{a:4,b:3}},old[1],old[2]]);
 expect(next[1].parameters).toEqual({a:4});expect(next[2]).toBe(old[2]);expect(old[1].parameters.a).toBe(1);
});
it('inherits an existing value when adding an expression and preserves string-valued geometry scopes',()=>{
 const old=[{id:'one',parameters:{a:'7'}}],next=synchronizeNamedParameters(old,[...old,{id:'two',parameters:{a:'1',b:'2'}}]);
 expect(next[1].parameters).toEqual({a:'7',b:'2'});
 expect(synchronizeNamedParameters(next,[next[0],{...next[1],parameters:{a:'3',b:'2'}}])[0].parameters).toEqual({a:'3'});
});
it('does not distribute invalid drafts or leak values across module collections',()=>{
 const old=[{id:'one',parameters:{a:'2'}},{id:'two',parameters:{a:'2'}}];
 expect(synchronizeNamedParameters(old,[{...old[0],parameters:{a:''}},old[1]])[1]).toBe(old[1]);
 expect(synchronizeNamedParameters([],[{id:'other-module',parameters:{a:1}}])[0].parameters.a).toBe(1);
});
it('links function parameters across 2D/3D pages without mutating saved history',()=>{
 const f={id:'f',name:'f',expression:'a*x',parameters:{a:1},color:'#333',visible:true};
 const old:Workspace={...emptyPage(),version:1,id:'p',name:'p',view:'2d',objects:[f],pages:{'3d':{...emptyPage(),objects:[{...f,id:'g',expression:'a*x*y'}]}}};
 const next=synchronizeWorkspaceParameters(old,{...old,objects:[{...f,parameters:{a:6}}]});
 expect(next.pages?.['3d']?.objects[0].parameters?.a).toBe(6);expect(old.pages?.['3d']?.objects[0].parameters?.a).toBe(1);
 expect(next.objects[0].expression).toBe('a*x');
});
