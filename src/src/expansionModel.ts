import type {SeriesData} from './calculus';

export type FourierForm='三角形式'|'复指数形式'|'正弦级数'|'余弦级数';
export type ExpansionRequest={
 kind:'taylor'|'fourier'|'laurent';source:string;variable:string;parameters:Record<string,number>;
 center:string;lower:string;upper:string;inner:string;outer:string;form:FourierForm;
};
export type ComplexValue={re:number;im:number};
export type ExpansionTerm=ComplexValue&{order:number;exact?:string};
export type ExactTaylorSum={start:number;term:string;constant?:string;binomial?:string;
 radius?:string;recurrence?:{numerator:string[];denominator:string[]}};
export type TaylorKernel=
 | {kind:'exp'|'sin'|'cos'|'sinh'|'cosh'|'atan';at:string}
 | {kind:'log';at:string;scale:string}
 | {kind:'binomial';at:string;alpha:string};
export type TaylorPolynomial=
 | {kind:'polynomial';coefficients:string[]}
 | {kind:'binary';operation:'+'|'-'|'*';left:TaylorPolynomial;right:TaylorPolynomial}
 | {kind:'power';base:TaylorPolynomial;degree:number}
 | {kind:'composition';inner:TaylorPolynomial;kernel:TaylorKernel;constant:string};
export type TaylorScope={kind:'entire'|'local'}|{kind:'radius';radius:string};
export type TaylorProof={polynomial:TaylorPolynomial;scope:TaylorScope};
export type ExpansionResult={
 kind:ExpansionRequest['kind'];variable:string;source:string;terms:ExpansionTerm[];finite?:boolean;
 center:ComplexValue;centerText:string;interval?:[number,number];annulus?:[number,number];poles?:ComplexValue[];
 rational?:{numerator:ComplexValue[];denominator:ComplexValue[]};
 frequency?:number;frequencyText?:string;form?:FourierForm;maxOrder:number;parameters:Record<string,number>;
 exactTaylorSum?:ExactTaylorSum;
 taylorProof?:TaylorProof;
};

export function taylorSumIndex(variable:string){return variable==='n'?'k':'n';}

export function normalizeTaylorSource(source:string){
 return source.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g,digits=>
  '^('+[...digits].map(digit=>'0123456789-+'['⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺'.indexOf(digit)]).join('')+')');
}

export function graphTermLimit(result:ExpansionResult){
 return result.kind==='fourier'?result.maxOrder:result.terms.filter(term=>term.re!==0||term.im!==0).length;
}
export function graphTerms(result:ExpansionResult,count:number){
 return result.terms.filter(term=>term.re!==0||term.im!==0)
  .sort((a,b)=>Math.abs(a.order)-Math.abs(b.order)).slice(0,count);
}
export function expansionPartial(result:ExpansionResult,count:number):SeriesData{
 if(result.kind==='taylor'){
  const last=graphTerms(result,count).at(-1)?.order??-1;
  return {coefficients:result.terms.slice(0,last+1).map(term=>term.re),center:result.center.re};
 }
 const terms=result.terms.slice(0,count+1);
 return {a0:2*(terms[0]?.re??0),a:terms.slice(1).map(term=>term.re),b:terms.slice(1).map(term=>term.im),
  frequency:result.frequency,center:result.center.re,interval:result.interval,extension:result.form==='正弦级数'?'odd':result.form==='余弦级数'?'even':'periodic'};
}
