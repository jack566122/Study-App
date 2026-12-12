import {compileComplex,isFiniteComplex,type ComplexEnvironment} from './complexExpression';
import {mappedCircle,mappedComplexRegionGeometry,type MappingCircle} from './complexImageRegion';
import {compileMappingObject,screenPoint,shapePaths,traceComplex,type PlaneSize} from './complexMapping';
import {compileMappingDefinition,type MappingDefinition} from './complexMappingDefinition';
import type {ComplexValue} from './expansionModel';
import {reprojectFrame,type ViewportCamera} from './viewport';
import type {PolarRegion,RegionAnalysis} from './complexRegionAlgebra';

export type ComplexMappingInput={source:string;definition:MappingDefinition;environment:ComplexEnvironment;definitionRevision?:number};
export type ComplexFrameInput=ComplexMappingInput&{camera:ViewportCamera;size:PlaneSize};
export type ComplexLayer={path:string;area:string;circle?:MappingCircle;polar?:PolarRegion};
export type ComplexFrame=Pick<ComplexFrameInput,'camera'|'size'>&{
 key:string;source:ComplexLayer;image:ComplexLayer;points:{source:ComplexValue;image?:ComplexValue}[];
 staticGeometry:boolean;empty:boolean;error?:string;analysis?:RegionAnalysis;
};

const padding=64;
const blankLayer={path:'',area:''};
export const complexDefinitionKey=(input:ComplexMappingInput)=>JSON.stringify([input.source,input.definitionRevision??input.definition]);
const frameKey=(input:ComplexMappingInput)=>JSON.stringify([input.source,input.definition,input.environment]);

export function reuseComplexFrame(frame:ComplexFrame,input:ComplexFrameInput){
 if(frame.key!==frameKey(input))return false;
 if(frame.staticGeometry)return true;
 const {scale,x,y}=reprojectFrame(frame,input);
 const buffer=12;
 return scale>=.92&&scale<=1.08&&x<=-buffer&&y<=-buffer&&
  x+frame.size.w*scale>=input.size.w+buffer&&y+frame.size.h*scale>=input.size.h+buffer;
}

function svgPath(paths:ComplexValue[][],camera:ViewportCamera,size:PlaneSize,close=false){
 const parts:string[]=[];
 for(const line of paths){
  if(close&&line.length<3)continue;
  const points=line.map(value=>screenPoint(value,camera,size));
  if(close&&points.some(p=>!isFiniteComplex(p)))continue;
  let connected=false;
  for(const point of points){
   if(!isFiniteComplex(point)){connected=false;continue;}
   parts.push((connected?'L':'M')+point.re.toFixed(2)+','+point.im.toFixed(2));
   connected=true;
  }
  if(close&&connected)parts.push('Z');
 }
 return parts.join('');
}

export function createComplexRenderer(){
 let sourceText:string|undefined,program:ReturnType<typeof compileComplex>|undefined;
 let definitionText:string|undefined,definition:ReturnType<typeof compileMappingDefinition>|undefined;
 let object:ReturnType<typeof compileMappingObject>|undefined;
 return (input:ComplexFrameInput):ComplexFrame=>{
  const {camera,environment}=input,size={w:input.size.w+2*padding,h:input.size.h+2*padding};
  const frame:ComplexFrame={key:frameKey(input),camera,size,source:blankLayer,image:blankLayer,points:[],staticGeometry:false,empty:false};
  if(input.source!==sourceText){
   sourceText=input.source;program=undefined;
   if(sourceText.trim())try{program=compileComplex(sourceText);}catch{/* The expression field reports syntax errors. */}
  }
  const key=JSON.stringify(input.definition),rows=[...input.definition.equations,...input.definition.constraints];
  if(key!==definitionText){
   definitionText=key;object=undefined;definition=undefined;
   if(rows.length===1)try{object=compileMappingObject(rows[0].expression,true);}catch{/* General relations use the definition parser. */}
  }
  if(!rows.some(row=>row.expression.trim()))return {...frame,staticGeometry:true};
  const context={...environment};
  const map=program&&Object.values(environment).every(isFiniteComplex)?
   (z:ComplexValue)=>{context.z=z;return program!.evaluate(context,true);}:undefined;
  const layer=(paths:ComplexValue[][],area:ComplexValue[][]):ComplexLayer=>({
   path:svgPath(paths,camera,size),area:svgPath(area,camera,size,true),
  });
  const pair=(source:ComplexValue)=>{
   const image=map?.(source).value;
   return {source,image:image&&isFiniteComplex(image)?image:undefined};
  };
  try{
   const shape=object?.evaluate(environment);
   if(shape?.kind==='point')return {...frame,points:[pair(shape.center)],staticGeometry:true};
   if(shape&&object?.relation){
    const circle={center:shape.center,radius:shape.width/2,relation:object.relation};
    frame.source={...blankLayer,circle};
    if(!map||!program)return {...frame,staticGeometry:true};
    const image=mappedCircle(circle,program,environment);
    if(image)return {...frame,image:{...blankLayer,circle:image},staticGeometry:true};
    const exterior=circle.relation==='>'||circle.relation==='≥';
    if(!exterior){
     const paths=shapePaths(shape,camera,size,undefined,true);
     const region=mappedComplexRegionGeometry(shape,program,environment,camera,size);
     return {...frame,image:{...layer(region.paths??traceComplex(paths,map,camera,size),region.area),polar:region.analysis?.polar},analysis:region.analysis};
    }
   }
   definition??=compileMappingDefinition(input.definition);
   const geometry=definition.geometry(environment,camera,size);
   frame.points=geometry.points.map(pair);
   frame.empty=!frame.points.length&&!geometry.paths.length&&!geometry.area.length;
   if(!frame.source.circle)frame.source=layer(geometry.paths,geometry.area);
   if(map&&program&&!frame.points.length){
    const lines=()=>traceComplex(geometry.paths.flatMap(path=>path.slice(1).map((end,i)=>(t:number)=>{
     const start=path[i];
     return {re:start.re+(end.re-start.re)*t,im:start.im+(end.im-start.im)*t};
    })),map,camera,size,1);
    const region=geometry.region?mappedComplexRegionGeometry(geometry.seed,program,environment,camera,size,geometry.contains,lines):undefined;
    frame.image={...layer(region?.paths??lines(),region?.area??[]),polar:region?.analysis?.polar};
    frame.analysis=region?.analysis;
   }
   return frame;
  }catch(error){
   return {...frame,error:(error as Error).message,staticGeometry:true};
  }
 };
}
