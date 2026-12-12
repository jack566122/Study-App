import {expressionTokens,isLetter} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {add,complex,divide,magnitude,multiply,polar,subtract} from './expansionComplex';
import type {ComplexValue} from './expansionModel';
import {exactComplex,exactScalar,exactText,ExactDivisionByZero,integerFactorial,selections,type ExactComplex} from './complexExact';
import {formatNumeric} from './numericResult';

export const complexFunctions=['conj','re','im','arg','cis'];
export type ComplexEnvironment=Record<string,ComplexValue>;
export type ComplexEvent={kind:'cut'|'pole';argument:ComplexValue};
export type ComplexSample={value:ComplexValue;events:ComplexEvent[]};
export const isFiniteComplex=({re,im}:ComplexValue)=>Number.isFinite(re)&&Number.isFinite(im);
const invalid=complex(NaN,NaN);
const zero=({re,im}:ComplexValue)=>re===0&&im===0;
export const principalArgument=({re,im}:ComplexValue)=>Math.atan2(im||0,re);
const log=(z:ComplexValue)=>zero(z)?invalid:complex(Math.log(magnitude(z)),principalArgument(z));
const exp=(z:ComplexValue)=>polar(Math.exp(z.re),z.im);
const sin=(z:ComplexValue)=>complex(Math.sin(z.re)*Math.cosh(z.im),Math.cos(z.re)*Math.sinh(z.im));
const cos=(z:ComplexValue)=>complex(Math.cos(z.re)*Math.cosh(z.im),-Math.sin(z.re)*Math.sinh(z.im));
const negative=(z:ComplexValue)=>complex(-z.re,-z.im);
const note=(events:ComplexEvent[]|undefined,kind:ComplexEvent['kind'],argument:ComplexValue)=>{events?.push({kind,argument});};
function noteLogBoundary(events:ComplexEvent[]|undefined,argument:ComplexValue){
 note(events,'cut',argument);
 note(events,'pole',argument);
}
function quotient(a:ComplexValue,b:ComplexValue,events?:ComplexEvent[]){
 note(events,'pole',b);
 return zero(b)?invalid:divide(a,b);
}
function power(a:ComplexValue,b:ComplexValue,events?:ComplexEvent[]){
 const integer=b.im===0&&Number.isSafeInteger(b.re);
 if(integer){
  if(b.re<0)note(events,'pole',a);
  if(zero(a))return b.re>0?complex(0):invalid;
  if(a.im===0)return complex(a.re**b.re);
  let base=b.re<0?divide(complex(1),a):a,count=Math.abs(b.re),value=complex(1);
  while(count){
   if(count%2)value=multiply(value,base);
   count=Math.floor(count/2);
   if(count)base=multiply(base,base);
  }
  return value;
 }
 note(events,'cut',a);
 if(b.re<0||b.re===0&&b.im!==0)note(events,'pole',a);
 if(zero(a))return b.im===0&&b.re>0?complex(0):invalid;
 return exp(multiply(b,log(a)));
}
function sqrt(a:ComplexValue,events?:ComplexEvent[]){
 note(events,'cut',a);
 if(a.im===0)return a.re<0?complex(0,Math.sqrt(-a.re)):complex(Math.sqrt(a.re));
 const u=Math.sqrt(magnitude(a)/2+Math.abs(a.re)/2);
 return a.re>=0?complex(u,a.im/(2*u)):complex(Math.abs(a.im)/(2*u),Math.sign(a.im)*u);
}
type Evaluator=(environment:ComplexEnvironment,events?:ComplexEvent[])=>ComplexValue;

const scaled=(z:ComplexValue,k:number)=>complex(z.re*k,z.im*k);
const imaginary=complex(0,1),one=complex(1);
function inverseFunctions(){
 const arcsin=(z:ComplexValue):ComplexValue=>{
  if(z.im===0)return Math.abs(z.re)<=1?complex(Math.asin(z.re)):complex(Math.sign(z.re)*Math.PI/2,-Math.sign(z.re)*Math.acosh(Math.abs(z.re)));
  // Odd symmetry avoids subtraction of nearly equal terms in the upper half-plane.
  if(z.im>0)return negative(arcsin(negative(z)));
  return multiply(complex(0,-1),log(add(multiply(imaginary,z),sqrt(subtract(one,multiply(z,z))))));
 };
 return {
  arcsin,arccos:(z:ComplexValue)=>subtract(complex(Math.PI/2),arcsin(z)),
  arctan:(z:ComplexValue)=>z.im===0?complex(Math.atan(z.re)):multiply(complex(0,-.5),subtract(log(add(one,multiply(imaginary,z))),log(subtract(one,multiply(imaginary,z))))),
  arcsinh:(z:ComplexValue)=>z.im===0?complex(Math.asinh(z.re)):z.re<0?negative(log(add(negative(z),sqrt(add(one,multiply(z,z)))))):log(add(z,sqrt(add(one,multiply(z,z))))),
  arccosh:(z:ComplexValue)=>z.im===0?z.re>=1?complex(Math.acosh(z.re)):z.re>=-1?complex(0,Math.acos(z.re)):complex(Math.acosh(-z.re),Math.PI):log(add(z,multiply(sqrt(add(z,one)),sqrt(subtract(z,one))))),
  arctanh:(z:ComplexValue)=>z.im===0&&Math.abs(z.re)<1?complex(Math.atanh(z.re)):scaled(subtract(log(add(one,z)),log(subtract(one,z))),.5),
 };
}

export function compileComplex(raw:string,options:{scientific?:boolean;degrees?:boolean}={}){
 const {scientific,degrees}=options;
 const source=raw.trim().replace(/^\s*(?:w|f\s*\(\s*z\s*\)|z\s*\(\s*t\s*\))\s*[=＝]\s*/u,'');
 if(!source)throw Error('请输入复数表达式。');
 if(/[=＝]/u.test(source))throw Error('请输入表达式，例如 z²、1/z 或 exp(z)。');
 const functions=scientific?[...complexFunctions,'npr','ncr']:complexFunctions;
 // Keep π a constant when it is adjacent to i or a variable.
 const tokens=expressionTokens(source.replace(/π/g,'(pi)'),functions,scientific);
 let node:DisplayNode;
 try{node=parseDisplayExpression(tokens,false,functions);}
 catch{throw Error('表达式未完成，请检查括号和运算符。');}
 const names=[...new Set(tokens.filter(t=>isLetter(t)&&t!=='i'&&t!=='e'))].sort();
 const realInteger=(z:ComplexValue)=>z.im===0?z.re:NaN;
 const angle=degrees?Math.PI/180:1;
 const divideChecked=(a:ComplexValue,b:ComplexValue,events?:ComplexEvent[])=>{
  if(scientific&&zero(b))throw Error('不能除以零。');
  return scientific&&a.im===0&&b.im===0?complex(a.re/b.re):quotient(a,b,events);
 };
 const unary:Record<string,(a:ComplexValue,events?:ComplexEvent[])=>ComplexValue>={
  exp,sin,cos,sqrt,
  tan:(a,events)=>quotient(sin(a),cos(a),events),
  sinh:a=>complex(Math.sinh(a.re)*Math.cos(a.im),Math.cosh(a.re)*Math.sin(a.im)),
  cosh:a=>complex(Math.cosh(a.re)*Math.cos(a.im),Math.sinh(a.re)*Math.sin(a.im)),
  ln:(a,events)=>{noteLogBoundary(events,a);return log(a);},
  abs:a=>complex(magnitude(a)),conj:a=>complex(a.re,-a.im),re:a=>complex(a.re),im:a=>complex(a.im),
  arg:(a,events)=>{noteLogBoundary(events,a);return zero(a)?invalid:complex(principalArgument(a));},
  cis:a=>exp(multiply(complex(0,1),a)),
 };
 if(scientific){
  const {arcsin,arccos,arctan,...hyperbolic}=inverseFunctions();
  const quadrant=(z:ComplexValue)=>{
   const quarter=degrees?90:Math.PI/2,count=Math.round(z.re/quarter);
   return z.im===0&&Math.abs(count)<1e9&&z.re===count*quarter?(count%4+4)%4:undefined;
  };
  const trigSin=(z:ComplexValue)=>{const q=quadrant(z);return q===undefined?sin(scaled(z,angle)):complex([0,1,0,-1][q]);};
  const trigCos=(z:ComplexValue)=>{const q=quadrant(z);return q===undefined?cos(scaled(z,angle)):complex([1,0,-1,0][q]);};
  Object.assign(unary,hyperbolic,{
   sin:trigSin,cos:trigCos,tan:(z:ComplexValue)=>{
    const c=trigCos(z);
    if(zero(c))throw Error('正切在这个角度无定义。');
    return divideChecked(trigSin(z),c);
   },cot:(z:ComplexValue)=>divideChecked(trigCos(z),trigSin(z)),
   arcsin:(z:ComplexValue)=>scaled(arcsin(z),1/angle),arccos:(z:ComplexValue)=>scaled(arccos(z),1/angle),arctan:(z:ComplexValue)=>scaled(arctan(z),1/angle),
   arcsec:(z:ComplexValue)=>scaled(arccos(divideChecked(one,z)),1/angle),
   arccsc:(z:ComplexValue)=>scaled(arcsin(divideChecked(one,z)),1/angle),
   arccot:(z:ComplexValue)=>scaled(zero(z)?complex(Math.PI/2):arctan(divideChecked(one,z)),1/angle),
   arg:(z:ComplexValue)=>zero(z)?invalid:complex(principalArgument(z)/angle),cis:(z:ComplexValue)=>exp(multiply(imaginary,scaled(z,angle))),
   cbrt:(z:ComplexValue)=>power(z,complex(1/3)),factorial:(z:ComplexValue)=>complex(Number(integerFactorial(realInteger(z)))),
  });
  for(const [name,fn] of [['sec','cos'],['csc','sin'],['sech','cosh'],['csch','sinh'],['coth','tanh']] as const){
   unary[name]=z=>divideChecked(one,unary[fn](z));
  }
  unary.tanh=z=>z.im===0?complex(Math.tanh(z.re)):divideChecked(unary.sinh(z),unary.cosh(z));
 }
 function build(n:DisplayNode):Evaluator{
  if(n.kind==='atom'){
   if(n.text==='i')return ()=>complex(0,1);
   if(n.text==='e'||n.text==='pi'||/^[\d.]/.test(n.text)){
    const value=complex(n.text==='e'?Math.E:n.text==='pi'?Math.PI:Number(n.text));
    return ()=>value;
   }
   return env=>Object.hasOwn(env,n.text)?env[n.text]:invalid;
  }
  if(n.kind==='negative'){
   const child=build(n.child);
   return (env,events)=>negative(child(env,events));
  }
  if(n.kind==='binary'){
   const left=build(n.left),right=build(n.right);
   const operation={'+':add,'-':subtract,'*':multiply,'/':divideChecked,'^':power}[n.text];
   if(operation)return (env,events)=>operation(left(env,events),right(env,events),events);
  }
  if(scientific&&n.kind==='factorial'){
   const child=build(n.child);
   return (env,events)=>n.text==='%'?scaled(child(env,events),.01):unary.factorial(child(env,events));
  }
  if(n.kind==='call'){
   const args=n.args.map(build);
   if(scientific&&(n.text==='npr'||n.text==='ncr')&&args.length===2)return (env,events)=>complex(Number(selections(realInteger(args[0](env,events)),realInteger(args[1](env,events)),n.text==='npr')));
   if(args.length===1&&Object.hasOwn(unary,n.text))return (env,events)=>unary[n.text](args[0](env,events),events);
   if(n.text==='log'&&args.length<=2||['log2','log10'].includes(n.text)&&args.length===1){
    return (env,events)=>{
     const a=args[0](env,events),b=args[1]?.(env,events)??complex(n.text==='log2'?2:10);
     noteLogBoundary(events,a);noteLogBoundary(events,b);
     if(scientific&&(zero(a)||zero(b)||zero(subtract(b,one))))throw Error('对数的真数为零或底数无效。');
     return quotient(log(a),log(b),events);
    };
   }
   if((n.text==='root'||n.text==='pow')&&args.length===2)return (env,events)=>{
    const base=args[0](env,events),exponent=args[1](env,events);
    if(n.text==='root'){
     if(exponent.im!==0||!Number.isSafeInteger(exponent.re)||exponent.re<1)return invalid;
     return exponent.re===2?sqrt(base,events):power(base,complex(1/exponent.re),events);
    }
    return power(base,exponent,events);
   };
   throw Error('暂不支持这个复数函数或参数数量：'+n.text+'。');
  }
  throw Error('此运算暂不支持复数。');
 }
 const evaluate=build(node);
 return {
  names,tree:node,
  evaluate(environment:ComplexEnvironment={},track=false):ComplexSample{
   const events:ComplexEvent[]=[];
   return {value:evaluate(environment,track?events:undefined),events};
  },
  exact(environment:Record<string,string|ExactComplex>={}):ExactComplex|undefined{
   try{return exactComplex(node,name=>{
    if(!Object.hasOwn(environment,name))return;
    const value=environment[name];
    if(typeof value!=='string')return value;
    return /^[+-]?[\d.]+(?:e[+-]?\d+)?$/i.test(value)?exactScalar(value):compileComplex(value).exact();
   });}catch(error){if(scientific&&error instanceof ExactDivisionByZero)throw error;return undefined;}
  },
 };
}
export const complexText=(value:ExactComplex)=>exactText(value);
export const decimalText=(n:number)=>formatNumeric(n,8);
export function algebraicText({re,im}:ComplexValue){
 const a=decimalText(re),b=decimalText(Math.abs(im));
 if(!im)return a;
 return (re?a+(im<0?'-':'+'):im<0?'-':'')+(b==='1'?'':b+'*')+'i';
}
export function editableComplex({re,im}:ComplexValue){
 // Keep drag values in a stable decimal grid without rounding calculated values.
 return algebraicText(complex(Math.round(re*1e5)/1e5,Math.round(im*1e5)/1e5));
}
