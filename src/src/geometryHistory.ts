export function createGeometryHistory<T>(limit=60){
 let entries:{value:T;group:string}[]=[];
 return {
  record(value:T,group:string){if(entries.at(-1)?.group!==group){entries.push({value,group});if(entries.length>limit)entries.shift();}},
  pop(){return entries.pop()?.value;},
  drop(predicate:(value:T)=>boolean){entries=entries.filter(entry=>!predicate(entry.value));},
  get available(){return entries.length>0;},
 };
}
