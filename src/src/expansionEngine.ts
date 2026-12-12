import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import 'nerdamer/Solve';
import {calculusNumber} from './calculusEngine';
import {scalarSource,substituteParameters} from './calculusInput';
import {expressionTokens,freeVariables,functionNames,restoreInverseFunctionNames} from './expression';
import {compileExpression} from './math';
import {casSource} from './plotAnalysis';
import {calculateLaurent} from './laurentExpansion';
import {exactTaylorSum} from './taylorExactSum';
import {deriveTaylorProof,evaluateTaylorPolynomial,taylorValue,verifyTaylorCoefficient} from './taylorSeries';
import {normalizeTaylorSource} from './expansionModel';
import type {ExpansionRequest,ExpansionResult,TaylorProof} from './expansionModel';
import {CompensatedSum} from './numericResult';

export const expansionValueError='函数在所需范围内无定义或数值超出范围。';
const name='msexpandvar';
const exact=(value:string)=>nerdamer(value).text('fractions');
const publicText=(value:string)=>restoreInverseFunctionNames(value).replace(/\blog\(/g,'ln(');

function evaluateAt(source:string,variable:string,parameters:Record<string,number>){
 const context={...parameters},fn=compileExpression(source,context);
 return (x:number)=>{
  context[variable]=x;
  return fn(variable==='x'?x:context.x??0,context.y??0,context.z??0);
 };
}

function derivativeCoefficients(encoded:string,point:string,limit:number){
 let derivative=nerdamer(encoded),factorial=1,finite=false;
 const coefficients:string[]=[];
 for(let order=0;order<=limit;order++){
  const text=derivative.text('fractions');
  if(order&&text==='0'){finite=true;break;}
  if(text.length>4200)break;
  try{
   const coefficient=exact(`(${derivative.sub(name,point).text('fractions')})/${factorial}`);
   if(nerdamer(coefficient).variables().length||/\bi\b|undefined|infinity|diff\(/i.test(coefficient)||!Number.isFinite(taylorValue(coefficient)))break;
   coefficients.push(coefficient);
  }catch{break;}
  if(order===limit)break;
  try{derivative=nerdamer.diff(derivative,name);}catch{break;}
  if(derivative.text('fractions')==='0'){finite=true;break;}
  factorial*=order+1;
 }
 return {coefficients,finite};
}

function verifiedProof(candidate:TaylorProof,encoded:string,point:string){
 const check=derivativeCoefficients(encoded,point,6);
 if(!check.finite&&check.coefficients.length<4)return;
 const agrees=(coefficients:string[])=>check.coefficients.every((value,n)=>verifyTaylorCoefficient(value,coefficients[n]??'0'));
 // Check against derivatives before committing to the higher-order preview.
 let preview=evaluateTaylorPolynomial(candidate.polynomial,Math.min(6,check.coefficients.length-1));
 if(!agrees(preview))return;
 const finite=candidate.polynomial.kind==='polynomial';
 try{
  const more=evaluateTaylorPolynomial(candidate.polynomial,candidate.polynomial.kind==='polynomial'?candidate.polynomial.coefficients.length-1:16);
  if(more.some(value=>!Number.isFinite(taylorValue(value))))throw Error('高阶系数无法数值化。');
  preview=more;
 }
 catch{if(finite)return;}
 return {coefficients:preview,finite};
}

function taylor(input:ExpansionRequest,source:string):ExpansionResult{
 const centerSource=substituteParameters(scalarSource(input.center),input.parameters);
 const center=calculusNumber(centerSource),point=exact(casSource(centerSource));
 const raw=substituteParameters(source,input.parameters),fn=evaluateAt(raw,input.variable,{});
 const valueAtCenter=fn(center);
 if(!Number.isFinite(valueAtCenter))throw Error('函数在展开中心无定义，请更换展开中心。');
 if(expressionTokens(raw).some(t=>['abs','floor','ceil','round','trunc','sign','min','max','factorial','!'].includes(t))){
  throw Error('此表达式含分段或非光滑运算，当前无法确认展开中心处解析。');
 }
 const encoded=casSource(raw).replace(new RegExp(`(?<![\\p{L}])${input.variable}(?![\\p{L}])`,'gu'),name);
 const candidate=deriveTaylorProof(raw,input.variable,point);
 let proved:ReturnType<typeof verifiedProof>;
 if(candidate)try{proved=verifiedProof(candidate,encoded,point);}catch{/* Keep the independent finite expansion if verification is inconclusive. */}
 const proof=proved?candidate:undefined;
 const {coefficients,finite}=proved??derivativeCoefficients(encoded,point,16);
 const terms=coefficients.map((coefficient,order)=>({order,re:taylorValue(coefficient),im:0,exact:publicText(coefficient)}));
 if(!terms.length||!finite&&terms.length<3)throw Error('无法可靠生成展开式，请简化函数。');
 const resolution=Math.abs(center)*Number.EPSILON*32;
 const steps=proof?[1e-5,1e-6,1e-7,1e-8]:[1e-5];
 const valid=steps.some(step=>[-1,1].every(sign=>{
  const x=center+sign*Math.max(step,resolution),offset=x-center;
  const value=fn(x),prediction=terms.reduceRight((sum,term)=>sum*offset+term.re,0);
  return Number.isFinite(value)&&Number.isFinite(prediction)&&
   Math.abs(value-prediction)<=2e-6*Math.abs(value-valueAtCenter)+2e-10*Math.max(1,Math.abs(valueAtCenter));
 }));
 if(!valid)throw Error('中心附近的函数值未通过泰勒系数校验，请更换展开中心。');
 const compact=finite?undefined:exactTaylorSum(raw,input.variable,point,name,terms.map(term=>term.re));
 const exactSum=proof||compact?.recurrence?compact:undefined;
 if(proof&&exactSum?.radius)proof.scope={kind:'radius',radius:exactSum.radius};
 return {kind:'taylor',variable:input.variable,source,center:{re:center,im:0},centerText:publicText(point),terms,finite,maxOrder:terms.length-1,
  exactTaylorSum:exactSum,taylorProof:proof,parameters:input.parameters};
}

function fourier(input:ExpansionRequest,source:string):ExpansionResult{
 const lower=calculusNumber(input.lower,input.parameters),upper=calculusNumber(input.upper,input.parameters);
 const span=upper-lower,half=input.form==='正弦级数'||input.form==='余弦级数',odd=input.form==='正弦级数';
 if(!(span>0&&Number.isFinite(span)))throw Error('傅里叶展开区间的上限必须大于下限。');
 const center=half?lower:0,frequency=(half?Math.PI:2*Math.PI)/span;
 const symbolicSpan=exact(`(${casSource(substituteParameters(scalarSource(input.upper),input.parameters))})-(${casSource(substituteParameters(scalarSource(input.lower),input.parameters))})`);
 const frequencyText=publicText(exact(`(${half?'pi':'2*pi'})/(${symbolicSpan})`));
 const fn=evaluateAt(source,input.variable,input.parameters),maxOrder=32;
 // Independent midpoint partitions catch aliasing. Shared samples serve all
 // harmonics, so changing the graph truncation never repeats integration.
 function sample(count:number){
  const sums=Array.from({length:maxOrder+1},()=>({re:new CompensatedSum(),im:new CompensatedSum()}));
  for(let j=0;j<count;j++){
   const x=lower+(j+.5)/count*span,value=fn(x);
   if(!Number.isFinite(value))throw Error(expansionValueError);
   const angle=frequency*(x-center),cos=Math.cos(angle),sin=Math.sin(angle);
   if(!odd)sums[0].re.add(value/count);
   let c=cos,s=sin;
   for(let k=1;k<=maxOrder;k++){
    if(!odd)sums[k].re.add(2*value*c/count);
    if(input.form!=='余弦级数')sums[k].im.add(2*value*s/count);
    const rotated=c*cos-s*sin;s=s*cos+c*sin;c=rotated;
   }
  }
  return sums.map((term,order)=>({order,re:term.re.value,im:term.im.value}));
 }
 let previous=sample(1024);
 for(const count of [2049,4096,8193,16384]){
  const next=sample(count);
  const signal=Math.max(...next.map(t=>Math.hypot(t.re,t.im)),...previous.map(t=>Math.hypot(t.re,t.im)));
  if(next.every(({re,im},k)=>Number.isFinite(re)&&Number.isFinite(im)&&Math.hypot(re-previous[k].re,im-previous[k].im)<=2e-5*signal)){
   // Small coefficients may be real harmonics. Preserve the computed value;
   // a convergence test against the total signal is not proof of exact zero.
   return {kind:'fourier',source,variable:input.variable,terms:next,center:{re:center,im:0},centerText:half?input.lower:'0',
    interval:[lower,upper],frequency,frequencyText,form:input.form,maxOrder,parameters:input.parameters};
  }
  previous=next;
 }
 throw Error('傅里叶系数未达到数值精度，可能存在奇点或振荡过快。');
}

export function calculateExpansion(input:ExpansionRequest):ExpansionResult{
 const normalized=input.kind==='taylor'?normalizeTaylorSource(input.source):input.source;
 const source=scalarSource(normalized),variable=input.variable.trim();
 if(!/^\p{L}$/u.test(variable)||['e','i'].includes(variable)||functionNames.includes(variable))throw Error('请输入一个有效的展开变量。');
 const missing=freeVariables(source,[variable,...(input.kind==='laurent'?['i']:[])]).filter(n=>!Number.isFinite(input.parameters[n]));
 if(missing.length)throw Error(`请先填写参数 ${missing.join('、')} 的数值。`);
 if(input.kind==='taylor')return taylor({...input,variable},source);
 if(input.kind==='fourier')return fourier({...input,variable},source);
 return calculateLaurent({...input,variable},source);
}
