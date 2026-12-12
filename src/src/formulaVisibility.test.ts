import {expect,it} from 'vitest';
import {initialWorkspace,parseProject,switchPage} from './model';
it('keeps formula label preference independent of plot visibility and across pages/export',()=>{
 const project=structuredClone(initialWorkspace);project.objects[0].showFormula=false;
 const restored=parseProject(JSON.stringify(switchPage(switchPage(project,'3d'),'2d')));
 expect(restored.objects[0].showFormula).toBe(false);expect(restored.objects[0].visible).toBe(true);
 expect(restored.objects[1].showFormula).toBeUndefined();
});
it('accepts legacy objects without label preference and rejects nonboolean preferences',()=>{
 expect(parseProject(JSON.stringify(initialWorkspace)).objects[0].showFormula).toBeUndefined();
 expect(()=>parseProject(JSON.stringify({...initialWorkspace,objects:[{...initialWorkspace.objects[0],showFormula:'false'}]}))).toThrow();
});
