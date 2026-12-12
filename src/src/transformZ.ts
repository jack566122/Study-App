import nerdamer from 'nerdamer';
import {casNumber,evaluator,exact,parse,polynomial,splitTerms,stringify} from './transformExpression';
import {discreteForward,inverseZAtRadius,unilateralZInverse,type ExactResult} from './transformRational';
import {affine,signalTerm} from './transformSignals';
import {TransformError,transformNumber,type TransformRequest} from './transformModel';
import {add,complex,multiply,polar} from './expansionComplex';
import type {DisplayNode} from './expressionDisplay';

type SequencePart = {body:string; edge:number};
const shifted=(body:string,at:string)=>nerdamer(body).sub('x',at).text('fractions');

export function solveZ(source:string,request:TransformRequest):ExactResult{
 const {inverse,target}=request, bilateral=request.sidedness==='two-sided';
 if(inverse){
  if(!bilateral)return unilateralZInverse(source,target);
  if(!request.roc?.trim())throw Error('双边 Z 逆变换需要输入收敛域内的参考半径。');
  const radius=transformNumber(request.roc);
  if(!(radius>0))throw Error('ROC 参考半径须为正实数。');
  try{return inverseZAtRadius(source,radius,request.variable);}
  catch(error){
   if(error instanceof Error&&error.message.includes('极点圆'))throw error;
   throw new TransformError('unsupported','当前双边 Z 逆变换支持可分解为实极点的低阶有理式。');
  }
 }
 const right:SequencePart[]=[],left:SequencePart[]=[],finite:string[]=[];
 let excludesZero=false;
 try{
  for(const {node,sign} of splitTerms(parse(source))){
   const {signal,rest}=signalTerm(node);
   const body=`(${sign})*(${rest})`;
   if(!signal){right.push({body,edge:0});if(bilateral)left.push({body,edge:-1});continue;}
   if(!['step','impulse'].includes(signal.text))throw Error();
   const {center,rate,offset}=affine(stringify(signal.args[0]));
   const turn=casNumber(center);
   if(!rate){
    const offsetValue=casNumber(offset),value=signal.text==='impulse'?(offsetValue===0?1:0):(offsetValue>=0?1:0);
    if(value){right.push({body,edge:0});if(bilateral)left.push({body,edge:-1});}continue;
   }
   if(signal.text==='impulse'){
    if(!Number.isInteger(rate)||!Number.isInteger(casNumber(offset)))throw Error('离散冲激的索引需要整数系数。');
    if(Number.isInteger(turn)&&(bilateral||turn>=0)){
     if(Math.abs(turn)>1024)throw Error();
     const weight=exact(shifted(body,String(turn)));
     if(weight!=='0'){finite.push(`(${weight})*x^(${-turn})`);excludesZero ||= turn>0;}
    }
   }else if(rate>0)right.push({body,edge:bilateral?Math.ceil(turn):Math.max(0,Math.ceil(turn))});
   else if(bilateral)left.push({body,edge:Math.floor(turn)});
   else for(let n=0,end=Math.floor(turn);n<=end;n++){
    if(n>64)throw Error();
    const weight=exact(shifted(body,String(n)));
    if(weight!=='0'){finite.push(`(${weight})*x^(${-n})`);excludesZero ||= n>0;}
   }
  }
  const tail=(parts:SequencePart[],direction:1|-1)=>{
   if(!parts.length)return;
   const cut=direction*Math.max(...parts.map(p=>direction*p.edge));
   for(const {body,edge} of parts){
    if(Math.abs(cut-edge)>64||Math.abs(cut)>1024)throw Error();
    for(let n=edge;n!==cut;n+=direction){
     const weight=exact(shifted(body,String(n)));
     if(weight!=='0'){finite.push(`(${weight})*x^(${-n})`);excludesZero ||= n>0;}
    }
   }
   const combined=exact(parts.map(p=>p.body).join('+'));
   if(combined==='0')return;
   const transformed=discreteForward(shifted(combined,`${cut}+(${direction})*x`),target);
   const expression=direction===1?transformed.expression!:shifted(transformed.expression!,'1/x');
   finite.push(`x^(${-cut})*(${expression})`);
   if(transformed.radius==='0'){
    excludesZero ||= cut>0;
    return;
   }
   // Reflection changes A^n to (1/A)^m. The inside radius is the reciprocal.
   return direction===1?transformed.radius:exact(`1/(${transformed.radius})`);
  };
  const inner=tail(right,1),outer=tail(left,-1);
  if(inner&&outer&&casNumber(inner)>=casNumber(outer))throw new TransformError('divergent','双边 Z 变换不收敛：两侧所需的收敛域没有交集。');
  const expression=exact(finite.join('+')||'0');
  if(expression==='0')return {expression};
  const axis=`|${target}|`;
  return {expression,condition:[inner||excludesZero?`${axis} > ${inner??'0'}`:'',outer?`${axis} < ${outer}`:''].filter(Boolean).join('，')||undefined,
   zRegion:{inner:inner?casNumber(inner):0,outer:outer?casNumber(outer):Infinity}};
 }catch(error){
  if(error instanceof TransformError)throw error;
  throw new TransformError('unsupported','当前 Z 正变换支持有限冲激及分段的多项式、指数和三角序列；无法确认此表达式的解析式或收敛域。');
 }
}

function boundedSequence(node:DisplayNode):number{
 if(node.kind==='negative')return boundedSequence(node.child);
 if(node.kind==='call'&&['sin','cos'].includes(node.text)){
  const coefficients=polynomial(stringify(node.args[0]),'x',8);
  if(!coefficients.every(c=>Number.isFinite(casNumber(c))))throw Error();
  return 1;
 }
 if(node.kind==='binary'&&['+','-','*'].includes(node.text)){
  const a=boundedSequence(node.left),b=boundedSequence(node.right);
  return node.text==='*'?a*b:a+b;
 }
 return Math.abs(casNumber(stringify(node)));
}

export function zCircleEvaluator(source:string,request:TransformRequest){
 if(request.inverse||request.sidedness==='two-sided')return;
 let bound:number;
 try{bound=boundedSequence(parse(source));}catch{return;}
 if(!Number.isFinite(bound))return;
 const radius=transformNumber(request.roc?.trim()||'2');
 if(radius<=1)throw new TransformError('precision','此序列目前只在 |z| > 1 有可确认的数值求和误差界。');
 const cutoff=Math.max(0,Math.ceil((Math.log(bound)-Math.log(radius-1)-Math.log(1e-9))/Math.log(radius)));
 if(cutoff>2048)throw new TransformError('precision','当前半径太接近收敛边界，求和预算内无法达到所需精度。');
 const evaluate=evaluator(source);
 const values=Array.from({length:cutoff+1},(_,n)=>evaluate(n));
 if(values.some(v=>!Number.isFinite(v.re)||!Number.isFinite(v.im)))throw new TransformError('precision','序列采样存在无定义项或数值溢出。');
 const tail=bound*Math.exp(-cutoff*Math.log(radius))/(radius-1);
 return {radius,at:(angle:number)=>{
  const ratio=polar(1/radius,-angle);
  let value=complex(0);
  for(let n=values.length-1;n>=0;n--)value=add(values[n],multiply(ratio,value));
  return {...value,error:tail+8*Number.EPSILON*values.length*(bound/(1-1/radius))};
 }};
}
