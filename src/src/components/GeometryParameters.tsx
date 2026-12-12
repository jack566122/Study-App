import type {CSSProperties} from 'react';
import {ObjectParameters} from './ObjectParameters';
export function GeometryParameters({names,values,onChange,objectName='几何',color='var(--ui-accent-primary)'}:{names:string[];values:Record<string,string>;onChange:(name:string,value:string)=>void;objectName?:string;color?:string}){
 const parameters=Object.fromEntries(names.map(name=>[name,Number.isFinite(Number(values[name]??'1'))?Number(values[name]??'1'):1]));
 return <div className="geometry-shared-parameters" role="group" aria-label="可调参数" style={{'--object-color':color} as CSSProperties}>
  <ObjectParameters object={{id:objectName,name:objectName,expression:'',color,visible:true,parameters}} names={names} update={patch=>{
   for(const name of names){const next=patch.parameters?.[name];if(next!==undefined&&next!==parameters[name])onChange(name,String(next));}
  }}/>
 </div>;
}
