import nerdamer from 'nerdamer';
import {expressionTokens} from './expression';
import {taylorDisplay,taylorKernelCoefficient} from './taylorKernel';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {compileExpression} from './math';
import type {TaylorKernel,TaylorPolynomial,TaylorProof,TaylorScope} from './expansionModel';

export const taylorValue=(value:string)=>compileExpression(taylorDisplay(value))(0);
const fraction=/^-?\d+(?:\/\d+)?$/;
export class TaylorDomainError extends Error {}
class TaylorBudgetError extends Error {}

function algebra(limit:number){
 function simplify(text:string){
  if(--limit<0||text.length>5000)throw new TaylorBudgetError('符号级数超过计算预算。');
  const value=nerdamer(text).text('fractions');
  if(value.length>2000)throw new TaylorBudgetError('符号系数过长。');
  return value;
 }
 function add(a:string,b:string){return a==='0'?b:b==='0'?a:simplify(`(${a})+(${b})`);}
 function multiply(a:string,b:string){return a==='0'||b==='0'?'0':a==='1'?b:b==='1'?a:simplify(`(${a})*(${b})`);}
 function divide(a:string,b:string){return a==='0'?'0':b==='1'?a:simplify(`(${a})/(${b})`);}
 return {simplify,add,multiply,divide};
}

const entire:TaylorScope={kind:'entire'};
const local:TaylorScope={kind:'local'};

export function deriveTaylorProof(source:string,variable:string,center:string):TaylorProof|undefined{
 const {simplify,add,multiply}=algebra(240);
 let remaining=45;
 type Built={polynomial:TaylorPolynomial;constant:string;scope:TaylorScope};
 function polynomial(coefficients:string[]):Built{
  while(coefficients.length>1&&coefficients.at(-1)==='0')coefficients.pop();
  return {polynomial:{kind:'polynomial',coefficients},constant:coefficients[0],scope:entire};
 }
 function constant(value:string){return polynomial([value]);}
 function polynomialProduct(left:string[],right:string[]){
  const values=Array<string>(left.length+right.length-1).fill('0');
  left.forEach((a,i)=>right.forEach((b,j)=>{values[i+j]=add(values[i+j],multiply(a,b));}));
  return values;
 }
 function combine(operation:'+'|'-'|'*',left:Built,right:Built):Built{
  if(left.polynomial.kind==='polynomial'&&right.polynomial.kind==='polynomial'){
   const a=left.polynomial.coefficients,b=right.polynomial.coefficients;
   if(operation!=='*')return polynomial(Array.from({length:Math.max(a.length,b.length)},(_,i)=>
    add(a[i]??'0',operation==='+'?b[i]??'0':multiply('-1',b[i]??'0'))));
   if(a.length+b.length<=18)return polynomial(polynomialProduct(a,b));
  }
  if(operation==='*'&&left.polynomial.kind==='polynomial'&&left.polynomial.coefficients.join()==='1')return right;
  if(operation==='*'&&right.polynomial.kind==='polynomial'&&right.polynomial.coefficients.join()==='1')return left;
  const value=simplify(`(${left.constant})${operation}(${right.constant})`);
  const scope=left.scope.kind==='entire'&&right.scope.kind==='entire'?entire:local;
  return {polynomial:{kind:'binary',operation,left:left.polynomial,right:right.polynomial},constant:value,scope};
 }
 function compose(inner:Built,kernel:TaylorKernel,value:string,outerEntire=false):Built{
  if(inner.polynomial.kind==='polynomial'&&inner.polynomial.coefficients.length===1)return constant(value);
  return {polynomial:{kind:'composition',inner:inner.polynomial,kernel,constant:inner.constant},constant:value,
   scope:outerEntire&&inner.scope.kind==='entire'?entire:local};
 }
 function logarithm(inner:Built,scale='1'){
  if(taylorValue(inner.constant)<=0)throw new TaylorDomainError('对数在展开中心不满足解析条件。');
  return compose(inner,{kind:'log',at:inner.constant,scale},simplify(`(${scale})*log(${inner.constant})`));
 }
 function fixedPower(base:Built,alpha:string):Built{
  if(/^\d+$/.test(alpha)){
   const degree=Number(alpha);
   if(degree>256)throw new TaylorBudgetError('多项式幂次过大。');
   if(!degree)return constant('1');
   if(degree===1)return base;
   const value=simplify(`(${base.constant})^${degree}`);
   if(base.polynomial.kind==='polynomial'){
    const p=base.polynomial.coefficients;
    if(p.length===1)return constant(value);
    if((p.length-1)*degree<=16){
     let result=['1'];
     for(let j=0;j<degree;j++)result=polynomialProduct(result,p);
     return polynomial(result);
    }
   }
   return {polynomial:{kind:'power',base:base.polynomial,degree},constant:value,scope:base.scope};
  }
  const value=taylorValue(base.constant);
  if(value===0)throw new TaylorDomainError('展开中心处存在零底数的非整数幂或倒数，无法确认解析性。');
  if(value<0&&!/^-\d+$/.test(alpha)){
   const rational=/^-?\d+\/(\d+)$/.exec(alpha);
   if(!rational||BigInt(rational[1])%2n===0n)throw new TaylorDomainError('该实数幂在展开中心不满足解析条件。');
   const sign=BigInt(alpha.split('/')[0])%2n===0n?'1':'-1';
   return combine('*',constant(sign),fixedPower(combine('*',constant('-1'),base),alpha));
  }
  return compose(base,{kind:'binomial',at:base.constant,alpha},simplify(`(${base.constant})^(${alpha})`));
 }
 function exponential(inner:Built){return compose(inner,{kind:'exp',at:inner.constant},simplify(`exp(${inner.constant})`),true);}
 function trig(kind:'sin'|'cos'|'sinh'|'cosh',inner:Built){
  return compose(inner,{kind,at:inner.constant},simplify(`${kind}(${inner.constant})`),true);
 }
 function varyingPower(base:Built,exponent:Built){
  return exponent.polynomial.kind==='polynomial'&&exponent.polynomial.coefficients.length===1?
   fixedPower(base,exponent.constant):exponential(combine('*',exponent,logarithm(base)));
 }
 function build(node:DisplayNode):Built{
  if(--remaining<0)throw new TaylorBudgetError('表达式结构过长。');
  if(node.kind==='atom'){
   if(node.text===variable)return polynomial([center,'1']);
   if(node.text==='pi'||node.text==='e'||/^\d|^\./.test(node.text))return constant(simplify(node.text));
  }
  if(node.kind==='negative')return combine('*',constant('-1'),build(node.child));
  if(node.kind==='binary'){
   const left=build(node.left),right=build(node.right);
   if(node.text==='^')return node.left.kind==='atom'&&node.left.text==='e'?exponential(right):varyingPower(left,right);
   if(node.text==='/')return combine('*',left,fixedPower(right,'-1'));
   if(node.text==='+'||node.text==='-'||node.text==='*')return combine(node.text,left,right);
  }
  if(node.kind==='call'){
   const arg=build(node.args[0]);
   const op=node.text;
   if(op==='exp')return exponential(arg);
   if(op==='sin'||op==='cos'||op==='sinh'||op==='cosh')return trig(op,arg);
   if(op==='tan'||op==='tanh'||op==='cot'||op==='coth'||op==='sec'||op==='csc'||op==='sech'||op==='csch'){
    const hyperbolic=op.endsWith('h'),sin=hyperbolic?'sinh':'sin',cos=hyperbolic?'cosh':'cos';
    const denominator=trig(/^(tan|sec)/.test(op)?cos:sin,arg);
    const reciprocal=fixedPower(denominator,'-1');
    if(/^(sec|csc)/.test(op))return reciprocal;
    return combine('*',trig(op.startsWith('tan')?sin:cos,arg),reciprocal);
   }
   if(op==='ln')return logarithm(arg);
   if(op==='log'||op==='log2'||op==='log10'){
    if(!node.args[1])return logarithm(arg,simplify(`1/log(${op==='log2'?2:10})`));
    return combine('*',logarithm(arg),fixedPower(logarithm(build(node.args[1])),'-1'));
   }
   if(op==='sqrt'||op==='cbrt')return fixedPower(arg,op==='sqrt'?'1/2':'1/3');
   if(op==='pow')return varyingPower(arg,build(node.args[1]));
   if(op==='root')return varyingPower(arg,fixedPower(build(node.args[1]),'-1'));
   if(op==='arctan'&&arg.constant==='0')return compose(arg,{kind:'atan',at:'0'},'0');
  }
  throw new TaylorBudgetError('没有对应的解析级数规则。');
 }
 try{
  const {polynomial:formula,scope}=build(parseDisplayExpression(expressionTokens(source)));
  return {polynomial:formula,scope};
 }catch(error){
  if(error instanceof TaylorDomainError)throw error;
  return undefined;
 }
}

const maxEvaluationOrder=64;
export function evaluateTaylorPolynomial(formula:TaylorPolynomial,order:number):string[]{
 if(!Number.isInteger(order)||order<0||order>maxEvaluationOrder)throw new TaylorBudgetError('指定阶数超出当前符号求值预算。');
 const {simplify,add,multiply,divide}=algebra(6200);
 const unit=['1'];
 function sum(terms:string[]){
  const values=terms.filter(value=>value!=='0');
  if(values.length===0)return '0';
  if(values.length===1)return values[0];
  return simplify(values.map(value=>`(${value})`).join('+'));
 }
 function product(a:string[],b:string[]){
  return Array.from({length:Math.min(order+1,a.length+b.length-1)},(_,n)=>{
   const terms:string[]=[];
   for(let i=Math.max(0,n-b.length+1);i<a.length&&i<=n;i++){
    if(a[i]!=='0'&&b[n-i]!=='0')terms.push(a[i]==='1'?b[n-i]:b[n-i]==='1'?a[i]:`(${a[i]})*(${b[n-i]})`);
   }
   return terms.length===1&&terms[0].includes('*')?simplify(terms[0]):sum(terms);
  });
 }
 function raise(base:string[],degree:number):string[]{
  if(degree===0)return unit;
  if(degree===1)return base;
  const half=raise(base,Math.floor(degree/2)),square=product(half,half);
  return degree%2?product(square,base):square;
 }
 function evaluate(node:TaylorPolynomial):string[]{
  if(node.kind==='polynomial')return node.coefficients.slice(0,order+1);
  if(node.kind==='power')return raise(evaluate(node.base),node.degree);
  if(node.kind==='binary'){
   const left=evaluate(node.left),right=evaluate(node.right);
   if(node.operation==='*')return product(left,right);
   return Array.from({length:Math.max(left.length,right.length)},(_,n)=>
    add(left[n]??'0',node.operation==='+'?right[n]??'0':multiply('-1',right[n]??'0')));
  }
  // Work modulo t^(order+1). Since delta has zero constant term, powers
  // higher than order/valuation cannot contribute to the requested coefficient.
  const delta=evaluate(node.inner);delta[0]='0';
  const first=delta.findIndex(value=>value!=='0');
  const terms:string[][]=Array.from({length:order+1},()=>[]);
  let power=unit,binomial='1';
  const limit=first<1?0:Math.floor(order/first);
  for(let k=0;k<=limit;k++){
   const entry=taylorKernelCoefficient(node.kernel,String(k),k);
   if(entry.binomial&&k)binomial=divide(multiply(binomial,simplify(`(${entry.binomial})-${k-1}`)),String(k));
   const weight=multiply(binomial,simplify(entry.coefficient));
   if(weight!=='0')power.forEach((value,n)=>{if(value!=='0')terms[n].push(multiply(weight,value));});
   if(k<limit)power=product(power,delta);
  }
  return terms.map(sum);
 }
 const coefficients=evaluate(formula);
 return Array.from({length:order+1},(_,n)=>coefficients[n]??'0');
}

export function taylorCoefficient(formula:TaylorPolynomial,order:number){
 return taylorDisplay(evaluateTaylorPolynomial(formula,order)[order]);
}

export function verifyTaylorCoefficient(a:string,b:string){
 if(a===b)return true;
 if(fraction.test(a)&&fraction.test(b)){
  const [p,q=1n]=a.split('/').map(BigInt),[u,v=1n]=b.split('/').map(BigInt);
  return p*v===u*q;
 }
 const x=taylorValue(a),y=taylorValue(b);
 return Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=2e-10*Math.max(1,Math.abs(x),Math.abs(y));
}
