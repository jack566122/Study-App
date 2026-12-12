import {Fragment} from 'react';
import {taylorDisplay,taylorKernelCoefficient} from '../taylorKernel';
import type {TaylorPolynomial} from '../expansionModel';
import {EquationMath} from './EquationMath';
import {MathText} from './MathText';

export function Sigma({from,to,children}:{from:string;to:string;children:React.ReactNode}){
 return <span className="expansion-sum"><span className="expansion-sigma"><span><MathText text={to}/></span><b>∑</b><span><MathText text={from}/></span></span><span>{children}</span></span>;
}

export function Binomial({value,index}:{value:string;index:string}){
 return <span className="expansion-binomial" aria-label={`${value} 取 ${index}`}>
  <span>(</span><span><EquationMath text={value} named/><span><MathText text={index}/></span></span><span>)</span>
 </span>;
}

export function TaylorPolynomialFormula({polynomial,variable,index}:{polynomial:TaylorPolynomial;variable:string;index:string}){
 const symbols=[...'tjkmlpqrsuwvabcdefgihoyz'].filter(letter=>letter!==variable&&letter!==index);
 const [t,...indices]=symbols;
 const math=(text:string)=><EquationMath text={taylorDisplay(text)} named/>;
 function render(node:TaylorPolynomial,withoutConstant=false,depth=0):React.ReactNode{
  if(node.kind==='polynomial'){
   const pieces=node.coefficients.flatMap((value,i)=>value==='0'||withoutConstant&&i===0?[]:[
    i===0?value:`(${value})*${t}${i===1?'':`^${i}`}`,
   ]);
   return math(pieces.join('+')||'0');
  }
  if(node.kind==='binary')return <span>({render(node.left,false,depth)}) {node.operation==='-'?'−':node.operation==='*'?'·':'+'} ({render(node.right,false,depth)})</span>;
  if(node.kind==='power')return <span>({render(node.base,false,depth)})<sup>{node.degree}</sup></span>;
  const k=indices[depth]??`J${depth}`,entry=taylorKernelCoefficient(node.kernel,k);
  const entryZero=taylorKernelCoefficient(node.kernel,'0',0);
  const constant=withoutConstant?'0':entryZero.coefficient;
  const startsWithConstant=constant!=='0';
  return <>
   {startsWithConstant&&<>{math(constant)} + </>}
   <Sigma from={`${k} = 1`} to={index}>
    {entry.binomial&&<Binomial value={taylorDisplay(entry.binomial)} index={k}/>}
    {math(entry.coefficient)}
    <span> ({render(node.inner,true,depth+1)}
     {node.constant!=='0'&&node.inner.kind!=='polynomial'&&node.inner.kind!=='composition'&&<> − ({math(node.constant)})</>}
    )<sup><MathText text={k}/></sup></span>
   </Sigma>
  </>;
 }
 // exp(a + Σ b_m t^m) = exp(a) ∏ exp(b_m t^m).
 if(polynomial.kind==='composition'&&polynomial.kernel.kind==='exp'&&polynomial.inner.kind==='polynomial'){
  const powers=polynomial.inner.coefficients.flatMap((value,degree)=>degree&&value!=='0'?[{value,degree}]:[]);
  if(powers.length>=2&&powers.length<=8){
   const names=indices.slice(0,powers.length);
   const condition=powers.map(({degree},i)=>`${degree===1?'':degree}${names[i]}`).join('+');
   const scale=polynomial.constant==='0'?null:math(`exp(${polynomial.constant})`);
   return <span aria-label="指数多项式的有限系数和">
    {scale}<Sigma from={`${condition}=${index}`} to={`${names.join(',')}≥0`}>
     {math(powers.map(({value},i)=>`(${value==='1'?'1':`(${value})^${names[i]}`}/${names[i]}!)`).join('*'))}
    </Sigma>
   </span>;
  }
 }
 return <Fragment>
  <span aria-label={`取 ${t} 的 ${index} 次幂系数`}>[<MathText text={t}/><sup><MathText text={index}/></sup>]</span>
  <span>({render(polynomial)})</span>
 </Fragment>;
}
