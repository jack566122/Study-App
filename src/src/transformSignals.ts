import nerdamer from 'nerdamer';
import type {DisplayNode} from './expressionDisplay';
import {casNumber,exact,expArgument,factors,isSignal,parse,polynomial,signalFunctions,splitTerms,stringify} from './transformExpression';
import {laplace,laplaceForward} from './transformRational';

export const containsSignal=(source:string)=>/\b(?:step|rect|ramp|sinc)\(/u.test(source);

export function affine(source:string){
 try{
  if(containsSignal(source))throw Error();
  const [offset,slope='0']=polynomial(source,'x',1);
  const rate=casNumber(slope);
  return {offset,slope,rate,center:rate?exact(`-(${offset})/(${slope})`):'0'};
 }catch{throw Error('阶跃、斜坡或脉冲的自变量须为一次式，例如 u(t−2)。');}
}

export function edges(signal:Extract<DisplayNode,{kind:'call'}>){
 const arg=affine(stringify(signal.args[0]));
 if(!arg.rate)return [];
 if(signal.text!=='rect')return [arg.center];
 const half=exact(`1/(2*abs(${arg.slope}))`);
 return [exact(`(${arg.center})-${half}`),exact(`(${arg.center})+${half}`)];
}

export function signalBreaks(source:string){
 if(!containsSignal(source))return [];
 const cuts:number[]=[];
 function collect(node:DisplayNode){
  if(node.kind==='call'){
   if(isSignal(node.text)&&node.text!=='sinc')cuts.push(...edges(node).map(casNumber));
   node.args.forEach(collect);
  }else if(node.kind==='binary'){collect(node.left);collect(node.right);}
  else if(node.kind==='negative'||node.kind==='factorial')collect(node.child);
 }
 collect(parse(source));
 return [...new Set(cuts)].sort((a,b)=>a-b);
}

export function signalTerm(node:DisplayNode){
 const parts=factors(node);
 const calls=parts.filter((part):part is Extract<DisplayNode,{kind:'call'}>=>part.kind==='call'&&isSignal(part.text));
 const rest=parts.filter(part=>!(part.kind==='call'&&isSignal(part.text))).map(stringify).join('*')||'1';
 if(calls.length>1||containsSignal(rest))throw Error('多个信号函数的乘积或嵌套暂不支持符号变换。');
 return {signal:calls[0],rest};
}

export function laplaceSignal(source:string,target:string){
 let boundary:string|undefined;
 const tail=(body:string,from='0')=>{
  const delay=casNumber(from)>0?from:'0';
  const shifted=delay==='0'?body:nerdamer(body).sub('x',`x+(${delay})`).text('fractions');
  const transformed=laplaceForward(shifted);
  if(transformed.boundary!==undefined&&(boundary===undefined||casNumber(transformed.boundary)>casNumber(boundary)))boundary=transformed.boundary;
  return `(exp(-(${delay})*x)*(${transformed.expression}))`;
 };
 const terms=splitTerms(parse(source)).map(({sign,node})=>{
  const {signal,rest}=signalTerm(node);
  if(!signal)return `${sign}*${tail(rest)}`;
  if(signal.text==='sinc')throw Error('sinc 的拉普拉斯符号变换暂不支持。');
  const argument=stringify(signal.args[0]),arg=affine(argument);
  if(!arg.rate){
   const value=signalFunctions[signal.text](casNumber(arg.offset));
   const coefficient=signal.text==='ramp'&&value>0?arg.offset:String(value);
   return `${sign}*${tail(`(${rest})*(${coefficient})`)}`;
  }
  if(signal.text==='rect'){
   const [lo,hi]=edges(signal);
   return `${sign}*(${tail(rest,lo)}-${tail(rest,hi)})`;
  }
  const body=signal.text==='ramp'?`(${rest})*${argument}`:rest;
  const delayed=tail(body,arg.center);
  return arg.rate>0?`${sign}*${delayed}`:`${sign}*(${tail(body)}-${delayed})`;
 });
 const expression=exact(terms.join('+'));
 return {expression,condition:boundary!==undefined&&expression!=='0'?`充分收敛条件 Re(${target}) > ${boundary}`:undefined};
}

export function inverseLaplaceDelay(source:string,input:string,target:string){
 if(!/\b(?:e|exp)\b/u.test(source))return;
 const parts=factors(parse(exact(source))),phase=parts.find(part=>expArgument(part)!==undefined);
 if(!phase)return;
 const {offset,rate,slope}=affine(expArgument(phase)!);
 if(!(rate<0))return;
 const delay=exact(`-(${slope})`);
 const rest=parts.filter(part=>part!==phase).map(stringify).join('*')||'1';
 const result=laplace(`exp(${offset})*(${rest})`,true,input,target);
 const shifted=nerdamer(result.expression!).sub('x',`x-(${delay})`).text('fractions');
 return {...result,expression:`(${shifted})*step(x-(${delay}))`};
}

export function fourierSignal(source:string,inverse:boolean){
 const sign=inverse?'i':'-i';
 return splitTerms(parse(source)).map(term=>{
  const {signal,rest}=signalTerm(term.node);
  if(!signal||nerdamer(rest).variables().length)throw Error('未找到可靠的含信号函数的傅里叶精确式。');
  if(signal.text==='step'||signal.text==='ramp')throw Error('单独的阶跃或斜坡的全域傅里叶变换涉及广义函数。可调节上下限，计算有限区间。');
  const {center,slope,rate}=affine(stringify(signal.args[0]));
  if(!rate)throw Error('请为脉冲或 sinc 输入含变量的一次式。');
  const phase=center==='0'?'':`*exp(${exact(`${sign}*(${center})*x`)})`,scale=exact(`abs(${slope})`);
  const weight=exact(`(${term.sign})*(${rest})*(${signal.text==='sinc'?'pi':'1'})/((${inverse?'2*pi':'1'})*(${scale}))`);
  const argument=exact(`x/(2*(${scale}))`);
  return `(${weight})*${signal.text==='rect'?'sinc':'rect'}(${argument})${phase}`;
 }).join('+');
}
