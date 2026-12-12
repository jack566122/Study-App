import {compileExpression,realPower} from './math';
import {expressionTokens,isLetter,type ParameterValues} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';

export type CurveBounds={lo:number;hi:number;continuous:boolean};
export type CurveBounder={ (lo:number,hi:number):CurveBounds; slope?:CurveBounder };
const whole=():CurveBounds=>({lo:-Infinity,hi:Infinity,continuous:false});
const empty=():CurveBounds=>({lo:Infinity,hi:-Infinity,continuous:false});
const valid=(a:CurveBounds)=>a.lo<=a.hi;
// Expand rounded endpoints, rather than treating floating point bounds as exact.
function bounds(lo:number,hi:number,continuous=true,positive=false):CurveBounds{
 if(Number.isNaN(lo)||Number.isNaN(hi))return whole();
 const down=(x:number)=>Number.isFinite(x)?x-Math.max(Number.MIN_VALUE,Math.abs(x)*Number.EPSILON*8):x;
 const up=(x:number)=>Number.isFinite(x)?x+Math.max(Number.MIN_VALUE,Math.abs(x)*Number.EPSILON*8):x;
 return {lo:positive?Math.max(0,down(lo)):down(lo),hi:up(hi),continuous};
}
function product(a:CurveBounds,b:CurveBounds):CurveBounds{
 if(!valid(a)||!valid(b))return empty();
 const v=[a.lo*b.lo,a.lo*b.hi,a.hi*b.lo,a.hi*b.hi];
 return bounds(Math.min(...v),Math.max(...v),a.continuous&&b.continuous);
}
const constant=(n:number):CurveBounds=>({lo:n,hi:n,continuous:true});
const negate=(a:CurveBounds):CurveBounds=>({lo:-a.hi,hi:-a.lo,continuous:a.continuous});
const sum=(a:CurveBounds,b:CurveBounds)=>bounds(a.lo+b.lo,a.hi+b.hi,a.continuous&&b.continuous);
function reciprocal(a:CurveBounds):CurveBounds{
 if(!valid(a))return empty();
 if(a.lo===0&&a.hi===0)return empty();
 if(a.lo<0&&a.hi>0)return whole();
 if(a.lo===0)return bounds(1/a.hi,Infinity,false,true);
 if(a.hi===0)return bounds(-Infinity,1/a.lo,false);
 return bounds(1/a.hi,1/a.lo,a.continuous);
}
function power(a:CurveBounds,n:number):CurveBounds{
 if(!valid(a))return empty();
 if(n===0)return {lo:1,hi:1,continuous:a.continuous};
 if(n<0)return reciprocal(power(a,-n));
 const negative=realPower(-1,n),even=negative===1;
 if(Number.isNaN(negative)&&a.hi<0)return empty();
 const domainBoundary=Number.isNaN(negative)&&a.lo<0;
 const p=realPower(domainBoundary?0:a.lo,n),q=realPower(a.hi,n);
 return bounds(even&&a.lo<=0&&a.hi>=0?0:Math.min(p,q),Math.max(p,q),a.continuous&&!domainBoundary,a.lo>=0||even||domainBoundary);
}
function trig(a:CurveBounds,cosine=false):CurveBounds{
 if(!valid(a))return empty();
 const lo=a.lo+(cosine?Math.PI/2:0),hi=a.hi+(cosine?Math.PI/2:0);
 if(!Number.isFinite(lo+hi)||hi-lo>=2*Math.PI||Math.max(Math.abs(lo),Math.abs(hi))>1e14)return {lo:-1,hi:1,continuous:a.continuous};
 const fn=cosine?Math.cos:Math.sin;
 let min=Math.min(fn(a.lo),fn(a.hi)),max=Math.max(fn(a.lo),fn(a.hi));
 if(Math.ceil((lo-Math.PI/2)/(2*Math.PI))<=Math.floor((hi-Math.PI/2)/(2*Math.PI)))max=1;
 if(Math.ceil((lo+Math.PI/2)/(2*Math.PI))<=Math.floor((hi+Math.PI/2)/(2*Math.PI)))min=-1;
 const margin=16*Number.EPSILON*Math.max(1,Math.abs(lo),Math.abs(hi));
 return bounds(Math.max(-1,min-margin),Math.min(1,max+margin),a.continuous);
}
// Conservative interval evaluation is a rendering aid, not a replacement for
// the mathematical evaluator. Unsupported syntax keeps its established path.
function sourceOf(node:DisplayNode):string{
 if(node.kind==='atom')return node.text;
 if(node.kind==='negative')return `(-${sourceOf(node.child)})`;
 if(node.kind==='binary')return `(${sourceOf(node.left)}${node.text}${sourceOf(node.right)})`;
 if(node.kind==='call')return `${node.text}(${node.args.map(sourceOf).join(',')})`;
 throw Error();
}
export function compileCurveBounds(source:string,parameters:ParameterValues={},withSlope=false):CurveBounder|undefined{
 function compile(node:DisplayNode):CurveBounder{
  if(node.kind==='atom'){
   if(node.text==='x')return (lo,hi)=>({lo,hi,continuous:true});
   const t=node.text,v=t==='pi'?Math.PI:t==='e'?Math.E:isLetter(t)?parameters[t]??(t==='y'||t==='z'?0:1):Number(t);
   if(!Number.isFinite(v))throw Error();
   return ()=>({lo:v,hi:v,continuous:true});
  }
  if(node.kind==='negative'){const f=compile(node.child);return (lo,hi)=>negate(f(lo,hi));}
  if(node.kind==='binary'){
   const f=compile(node.left),op=node.text;
   if(op==='^'){
    const text=sourceOf(node.right);
    if(expressionTokens(text).includes('x')){
     // Positive constant bases, including e^g(x), share exp/log interval rules.
     const baseText=sourceOf(node.left);if(expressionTokens(baseText).includes('x'))throw Error();
     const base=compileExpression(baseText,parameters)(0);if(!(base>0))throw Error();
     const g=compile(node.right),log=Math.log(base);
     return (lo,hi)=>{const b=g(lo,hi);if(!valid(b))return empty();const c=product({lo:log,hi:log,continuous:true},b);return bounds(Math.exp(c.lo),Math.exp(c.hi),c.continuous,true);};
    }
    const exponent=compileExpression(text,parameters)(0);if(!Number.isFinite(exponent))throw Error();
    return (lo,hi)=>power(f(lo,hi),exponent);
   }
   if(!['+','-','*','/'].includes(op))throw Error();
   const g=compile(node.right);
   return (lo,hi)=>{const a=f(lo,hi),b=g(lo,hi);if(!valid(a)||!valid(b))return empty();
    if(op==='*')return product(a,b);if(op==='/')return product(a,reciprocal(b));
    return sum(a,op==='+'?b:negate(b));
   };
  }
  if(node.kind==='call'&&node.args.length===1){
   const f=compile(node.args[0]),name=node.text;
   if(!['sin','cos','tan','sec','csc','cot','exp','ln','log','log2','log10','sqrt','abs','sinh','cosh','tanh'].includes(name))throw Error();
   return (lo,hi)=>{const a=f(lo,hi);if(!valid(a))return empty();
    if(name==='sin'||name==='cos')return trig(a,name==='cos');
    if(name==='sec'||name==='csc')return reciprocal(trig(a,name==='sec'));
    if(name==='tan'||name==='cot')return product(trig(a,name==='cot'),reciprocal(trig(a,name==='tan')));
    if(name==='exp')return bounds(Math.exp(a.lo),Math.exp(a.hi),a.continuous,true);
    if(name==='abs')return bounds(a.lo<=0&&a.hi>=0?0:Math.min(Math.abs(a.lo),Math.abs(a.hi)),Math.max(Math.abs(a.lo),Math.abs(a.hi)),a.continuous,true);
    if(name==='sqrt')return a.hi<0?empty():bounds(Math.sqrt(Math.max(0,a.lo)),Math.sqrt(a.hi),a.continuous&&a.lo>=0,true);
    if(['ln','log','log2','log10'].includes(name)){
     if(a.hi<=0)return empty();const base=name==='ln'?1:name==='log2'?Math.LN2:Math.LN10;
     return bounds(a.lo<=0?-Infinity:Math.log(a.lo)/base,Math.log(a.hi)/base,a.continuous&&a.lo>0);
    }
    if(name==='cosh')return bounds(a.lo<=0&&a.hi>=0?1:Math.min(Math.cosh(a.lo),Math.cosh(a.hi)),Math.max(Math.cosh(a.lo),Math.cosh(a.hi)),a.continuous,true);
    const fn=name==='sinh'?Math.sinh:Math.tanh;return bounds(fn(a.lo),fn(a.hi),a.continuous);
   };
  }
  throw Error();
 }
 // Derivative intervals bound chord error even when independently enclosed
 // terms cancel. Unsupported derivatives keep the original domain guard.
 function compileSlope(node:DisplayNode):CurveBounder{
  if(node.kind==='atom')return ()=>constant(node.text==='x'?1:0);
  if(node.kind==='negative'){const df=compileSlope(node.child);return (lo,hi)=>negate(df(lo,hi));}
  if(node.kind==='binary'){
   const op=node.text;
   if(op==='^'){
    const exponent=sourceOf(node.right);
    if(!expressionTokens(exponent).includes('x')){
     const n=compileExpression(exponent,parameters)(0);
     if(n===0)return ()=>constant(0);
     const f=compile(node.left),df=compileSlope(node.left);
     if(n===1)return df;
     return (lo,hi)=>product(product(constant(n),power(f(lo,hi),n-1)),df(lo,hi));
    }
    const base=sourceOf(node.left);
    if(expressionTokens(base).includes('x'))throw Error();
    const rate=Math.log(compileExpression(base,parameters)(0)),f=compile(node),dg=compileSlope(node.right);
    return (lo,hi)=>product(product(constant(rate),f(lo,hi)),dg(lo,hi));
   }
   const df=compileSlope(node.left),dg=compileSlope(node.right);
   if(op==='+'||op==='-')return (lo,hi)=>sum(df(lo,hi),op==='+'?dg(lo,hi):negate(dg(lo,hi)));
   const f=compile(node.left),g=compile(node.right);
   return (lo,hi)=>{
    const a=f(lo,hi),b=g(lo,hi),left=product(df(lo,hi),b),right=product(a,dg(lo,hi));
    return op==='*'?sum(left,right):product(sum(left,negate(right)),reciprocal(power(b,2)));
   };
  }
  if(node.kind==='call'&&node.args.length===1){
   const factors:Record<string,(a:CurveBounds)=>CurveBounds>={
    sin:a=>trig(a,true),cos:a=>negate(trig(a)),exp:a=>bounds(Math.exp(a.lo),Math.exp(a.hi),a.continuous,true),
    ln:reciprocal,log:a=>reciprocal(product(a,constant(Math.LN10))),log10:a=>reciprocal(product(a,constant(Math.LN10))),
    log2:a=>reciprocal(product(a,constant(Math.LN2))),sqrt:a=>product(constant(.5),power(a,-.5)),
   };
   const factor=factors[node.text];
   if(factor){const f=compile(node.args[0]),df=compileSlope(node.args[0]);return (lo,hi)=>product(factor(f(lo,hi)),df(lo,hi));}
  }
  throw Error();
 }
 try{
  const node=parseDisplayExpression(expressionTokens(source)),evaluate=compile(node);
  if(withSlope)try{evaluate.slope=compileSlope(node);}catch{/* The interval guard still handles unsupported derivatives. */}
  return evaluate;
 }catch{return undefined;}
}
