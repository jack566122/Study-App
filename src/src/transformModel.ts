import {infiniteLimit} from './calculusInput';
import {expressionTokens,freeVariables,isLetter} from './expression';
import {compileExpression} from './math';
import {diracNames,normalizeContinuousSignals} from './transformDistributionInput';

export type TransformKind = 'fourier' | 'laplace' | 'z' | 'convolution';
export type TransformPoint = {x: number; re: number; im: number; breakBefore?: boolean};
export class TransformError extends Error {
 constructor(readonly code:'divergent'|'unsupported'|'precision',message:string){super(message);}
}

export const transformInputFunctions=['u','step','rect','ramp','sinc','impulse','δ','delta','pv',...diracNames];
export function normalizeSequence(source:string){
 return source.replace(/([uδ]|impulse|step)\s*\[([^\[\]]+)\]/gu,(_,name,arg)=>`${name}(${arg})`).replace(/δ\s*\(/gu,'impulse(');
}
export function transformParameters(source:string,variable:string){
 if(infiniteLimit(source))return [];
 try{return [...new Set(expressionTokens(normalizeContinuousSignals(normalizeSequence(source.replace(/^\s*\p{L}\s*\(\s*\p{L}\s*\)\s*[=＝]\s*/u,''))),transformInputFunctions)
  .filter(t=>isLetter(t)&&![variable,'i','e'].includes(t)))];}catch{return [];}
}

export function transformNumber(source: string) {
 if (freeVariables(source, []).length) throw Error('请输入有限的实数，例如 2 或 π。');
 const value = compileExpression(source)(0);
 if (!Number.isFinite(value)) throw Error('请输入有限的实数。');
 return value;
}

export function transformBound(source: string, parameters:Record<string,string>={}) {
 const text = source.trim();
 if (infiniteLimit(text)) return /^[-−–]/.test(text) ? -Infinity : Infinity;
 return transformNumber(boundExpression(text,parameters));
}

export function boundExpression(source:string,parameters:Record<string,string>={}){
 // Substituting token by token keeps implicit multiplication and function names intact.
 const names=freeVariables(source,[]),values=new Map<string,string>();
 for(const name of names)if(Object.hasOwn(parameters,name)&&parameters[name].trim()){
  transformNumber(parameters[name]);values.set(name,`(${parameters[name]})`);
 }
 return expressionTokens(source).map(token=>values.get(token)??token).join(' ');
}

export type TransformRequest = {
 kind: TransformKind;
 inverse: boolean;
 source: string;
 second?: string;
 variable: string;
 target: string;
 interval?: {lower: string; upper: string; point?: string};
 output?: {lower:string; upper:string; point?:string; real?:string};
 sidedness?: 'one-sided'|'two-sided';
 roc?: string;
 parameters?: Record<string,string>;
 graph?: boolean;
 graphInput?:boolean;
 discrete?: boolean;
};

export type TransformResult = {
 meaning?:'ordinary'|'generalized'|'principal-value';
 distribution?:{regularExpression:string;impulses:TransformImpulse[];principalValues:TransformPV[];inputImpulses:TransformImpulse[];inputPrincipalValues:TransformPV[]};
 method: 'exact' | 'numeric';
 expression?: string;
 condition?: string;
 note?: string;
 specialFunction?: 'erf';
 outputRange?: [number, number];
 sampling?: {count:number; failed:number; maxError:number};
 sliceReal?: number;
 circleRadius?: number;
 terms?: string[];
 recurrence?: {numerator: string[]; denominator: string[]};
 value?: {re: number; im: number; error: number; point: number};
 interval?: [number, number];
 inputSamples?: TransformPoint[];
 samples?: TransformPoint[];
};
export type TransformImpulse={location:string;weight:string;order:number;position:number;re:number;im:number};
export type TransformPV={expression:string;singularities:number[]};
