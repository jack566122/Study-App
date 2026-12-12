import {afterEach,expect,it,vi} from 'vitest';
import {loadWorkspaceCollection,storageKey} from './storage';
import {initialWorkspace} from './model';
afterEach(()=>vi.unstubAllGlobals());
it('creates a blank first workspace without clearing existing saved mathematics',()=>{
 const saved=new Map<string,string>();
 vi.stubGlobal('localStorage',{getItem:(key:string)=>saved.get(key)??null,setItem:(key:string,value:string)=>saved.set(key,value)});
 expect(loadWorkspaceCollection().projects[0].objects).toEqual([]);
 const project={...structuredClone(initialWorkspace),id:'my-work',objects:[{id:'own',name:'f',expression:'sin(x)',color:'#587bea',visible:true}]};
 saved.set(storageKey,JSON.stringify([project]));
 const restored=loadWorkspaceCollection().projects[0];
 expect(restored.objects).toHaveLength(1);expect(restored.objects[0]).toMatchObject(project.objects[0]);
});
