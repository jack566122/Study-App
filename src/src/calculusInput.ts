import {formatNumeric,type NumericalEvidence} from './numericResult';
import {canonicalExpression,expressionTokens,freeVariables,isLetter} from './expression';
import type {MathObject} from './model';

export const calculusOperations=[
 '不定积分','定积分','求导',
 '二重积分','三重积分','第一类曲线积分','第二类曲线积分','第一类曲面积分','第二类曲面积分',
 '零点','极限','驻点','偏导',
] as const;
export type CalculusOperation=typeof calculusOperations[number];
export type CalculusRequest={operation:CalculusOperation;expression:string;parameters:Record<string,string>;constants:Record<string,number>;geometry?:import('./equationGeometry').GeometryDefinition;preview?:boolean};
export type CalculusGraph={dimension:2|3;objects:MathObject[];bounds?:[number,number];variable?:string;note?:string};
export type CalculusResult={source:string;operation:CalculusOperation;expression?:string;value?:number;display?:string;boundVariable?:string;errorEstimate?:number;precision?:NumericalEvidence|{kind:'exact';expression:string};points?:{x:number;y:number}[];note:string;verification?:'symbolic'|'sampled';derivativeCheck?:'consistent'|'inconclusive';graph?:CalculusGraph};

export const infiniteLimit=(text:string)=>/^[+−–-]?(?:∞|inf(?:inity)?)$/i.test(text.trim());
export function integralBoundVariable(lower:string,upper:string,variable:string,constants:readonly string[]=[]){
 for(const bound of [upper,lower]){
  if(infiniteLimit(bound))continue;
  try{
   const names=freeVariables(scalarSource(bound),[]).filter(name=>!constants.includes(name));
   const selected=['x','y','z','t','u','v','s','r','θ',variable].find(name=>names.includes(name));
   if(selected)return selected;
  }catch{/* The actual integral request reports invalid bound syntax. */}
 }
}

export function scalarSource(input:string){
 if(input.length>700)throw Error('表达式过长，请简化到 700 个字符以内');
 const source=input.trim().replace(/^\s*[A-Za-z]\s*\(\s*[\p{L},，\s]+\)\s*[=＝]\s*/u,'').replace(/^\s*[fyz]\s*[=＝]\s*/,'');
 if(/[=＝<>≤≥;]/.test(source))throw Error('请输入函数表达式，不要输入方程或不等式');
 return canonicalExpression(source).replace(/(^|[^\d])\.(\d)/g,(_,prefix,digit)=>`${prefix}0.${digit}`);
}
export function splitComponents(input:string){
 let source=input.trim().replace(/^r\s*\([^)]*\)\s*[=＝]\s*/,'');
 if(source[0]==='['&&source.at(-1)===']'||source[0]==='('&&source.at(-1)===')'){
  let depth=0,outer=true;for(let i=0;i<source.length-1;i++){if('(['.includes(source[i]))depth++;if(')]'.includes(source[i]))depth--;if(depth===0){outer=false;break;}}
  if(outer)source=source.slice(1,-1);
 }
 let depth=0,start=0;const parts:string[]=[];
 for(let i=0;i<source.length;i++){if('(['.includes(source[i]))depth++;if(')]'.includes(source[i]))depth--;if(depth<0)throw Error('括号不匹配');if(depth===0&&/[,，;]/.test(source[i])){parts.push(source.slice(start,i));start=i+1;}}
 if(depth!==0)throw Error('括号不匹配');parts.push(source.slice(start));
 return parts.map(scalarSource);
}
export function variableList(value:string,count?:number){
 const names=value.split(/[,，、\s]+/u).filter(Boolean);
 if(!names.length||names.some(name=>!isLetter(name)||name==='e')||new Set(names).size!==names.length||count!==undefined&&names.length!==count)throw Error(`请填写${count??'不同的'}个单字母变量，用逗号分隔；e 保留为常数`);
 return names;
}
export function replaceVariables(source:string,replacements:Record<string,string>){return expressionTokens(source).map(t=>replacements[t]??t).join('');}
export function substituteParameters(source:string,constants:Record<string,number>){return replaceVariables(source,Object.fromEntries(Object.entries(constants).map(([n,value])=>[n,`(${value})`])));}
export function inputVariables(input:string){
 const declared=input.match(/^\s*[A-Za-z]\s*\(([^)]+)\)\s*[=＝]/);
 if(declared)return variableList(declared[1]);
 const names=[...new Set(splitComponents(input).flatMap(s=>freeVariables(s,[])))];
 const coordinates=names.filter(n=>['x','y','z','t','u','v'].includes(n));
 return coordinates.length?coordinates:[names[0]??'x'];
}
export function numberText(value:number){return value===Infinity?'+∞':value===-Infinity?'−∞':formatNumeric(value);}
