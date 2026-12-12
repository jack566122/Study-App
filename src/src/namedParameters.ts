import type {Workspace} from './model';
type Value=string|number;
type ParameterObject={id:string;parameters?:Record<string,Value>};
const finite=(value:Value|undefined)=>value!==undefined&&String(value).trim()!==''&&Number.isFinite(Number(value));
export function collectNamedParameters(objects:ParameterObject[]){
 const values=Object.create(null) as Record<string,number>;
 for(const object of objects)for(const [name,value] of Object.entries(object.parameters??{}))if(finite(value)&&!(name in values))values[name]=Number(value);
 return values;
}
/** One value per name within the supplied module collection. Existing values
 * win for newly declared parameters; explicit edits update every consumer. */
export function synchronizeNamedParameters<T extends ParameterObject>(previous:T[],next:T[]):T[]{
 const values=collectNamedParameters(previous),byId=new Map(previous.map(o=>[o.id,o]));
 for(const object of next){
  const old=byId.get(object.id);
  for(const [name,value] of Object.entries(object.parameters??{}))if(finite(value)){
   if(!(name in values)||old?.parameters?.[name]!==undefined&&Number(old.parameters[name])!==Number(value))values[name]=Number(value);
  }
 }
 return next.map(object=>{
  let parameters=object.parameters;
  for(const [name,value] of Object.entries(object.parameters??{}))if(finite(value)&&name in values&&Number(value)!==values[name]){
   if(parameters===object.parameters)parameters={...parameters};
   parameters![name]=typeof value==='string'?String(values[name]):values[name];
  }
  return parameters===object.parameters?object:{...object,parameters};
 });
}
export function synchronizeWorkspaceParameters(previous:Workspace,next:Workspace):Workspace{
 const all=(workspace:Workspace)=>[...workspace.objects,...Object.entries(workspace.pages??{}).flatMap(([view,page])=>view===workspace.view?[]:page?.objects??[])];
 const objects=new Map(synchronizeNamedParameters(all(previous),all(next)).map(o=>[o.id,o]));
 const resolve=(source:Workspace['objects'])=>{const result=source.map(o=>objects.get(o.id)??o);return result.some((o,i)=>o!==source[i])?result:source;};
 const active=resolve(next.objects);
 let pages=next.pages;
 for(const [view,page] of Object.entries(next.pages??{}))if(page&&view!==next.view){
  const linked=resolve(page.objects);if(linked!==page.objects){if(pages===next.pages)pages={...pages};pages![view as keyof NonNullable<Workspace['pages']>]={...page,objects:linked};}
 }
 return active===next.objects&&pages===next.pages?next:{...next,objects:active,pages};
}
