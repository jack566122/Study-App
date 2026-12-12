import {Fragment} from 'react';
import {EquationMath} from './EquationMath';
import type {ComplexValue,ExpansionResult,ExpansionTerm} from '../expansionModel';
import {taylorSumIndex} from '../expansionModel';
import {Binomial,Sigma,TaylorPolynomialFormula} from './TaylorPolynomialFormula';
import {formatNumeric} from '../numericResult';

const number=(value:number)=>formatNumeric(value,8);
const shown=(value:number)=>value!==0;
function complexText({re,im}:ComplexValue){
 return shown(im)?`${shown(re)?number(re)+(im>0?'+':'-'):im<0?'-':''}${Math.abs(im)===1?'':number(Math.abs(im))}i`:number(re);
}
function offset(result:ExpansionResult){
 const {center,centerText,variable}=result;
 if(center.re===0&&center.im===0)return variable;
 return center.im===0&&centerText.startsWith('-')?`(${variable}+${centerText.slice(1)})`:`(${variable}-(${centerText}))`;
}
function power(result:ExpansionResult,order:number){
 const x=offset(result);
 return order===0?'':order===1?x:`${x}^(${order})`;
}
function signed(parts:string[]){
 return parts.length?parts.join('+').replace(/\+\s*-/g,'-'):'0';
}
function coefficient(exact:string,factor:string){
 if(!factor)return exact;
 return exact==='1'?factor:exact==='-1'?'-'+factor:`(${exact})*${factor}`;
}
function fourierTerm(result:ExpansionResult,{order,re,im}:ExpansionTerm){
 if(!order)return number(re);
 const x=offset(result),phase=result.frequencyText==='1'?`${order===1?'':order+'*'}${x}`:`${order===1?'':order+'*'}(${result.frequencyText})*${x}`;
 const parts=[shown(re)?coefficient(number(re),`cos(${phase})`):'',shown(im)?coefficient(number(im),`sin(${phase})`):''].filter(Boolean);
 if(result.form!=='复指数形式')return signed(parts);
 return signed([-order,order].map(k=>coefficient(complexText({re:re/2,im:k<0?im/2:-im/2}),`exp(${k<0?'-':''}i*${phase})`)));
}
function explicit(result:ExpansionResult){
 const terms=result.terms.filter(t=>result.kind==='taylor'?t.exact!=='0':shown(t.re)||shown(t.im));
 const continued=!result.finite&&(result.kind!=='taylor'||Boolean(result.taylorProof||result.exactTaylorSum));
 if(!terms.length&&continued)return {sum:'',left:false,right:true};
 const negativeCount=terms.filter(t=>t.order<0).length;
 const negativeTail=result.kind==='laurent'&&negativeCount>3;
 const visible=result.kind==='laurent'?terms.filter(t=>t.order<0).slice(-3).concat(terms.filter(t=>t.order>=0).slice(0,4)):terms.slice(0,4);
 const sum=signed(visible.map(t=>result.kind==='fourier'?fourierTerm(result,t):coefficient(t.exact??complexText(t),power(result,t.order))));
 const right=result.kind==='laurent'?terms.filter(t=>t.order>=0).length>4||terms.some(t=>t.order===result.maxOrder):
  terms.length>0&&(continued||visible.length<terms.length);
 return {sum,left:negativeTail,right};
}
export function ExpansionConvergence({result}:{result?:ExpansionResult}){
 if(result?.kind!=='taylor')return null;
 const scope=result.taylorProof?.scope;
 return <span className="expansion-convergence">
  {scope?.kind==='entire'?'收敛半径 R = ∞':scope?.kind==='radius'?<>收敛半径 R = <EquationMath text={scope.radius} named/></>:'收敛半径未确定'}
 </span>;
}

function TaylorSum({result}:{result:ExpansionResult}){
 const {maxOrder,finite,terms,exactTaylorSum:exact,taylorProof:proof}=result;
 const n=taylorSumIndex(result.variable);
 if(proof&&!finite&&(!exact||exact.recurrence))return <>
  <Sigma from={`${n} = 0`} to="∞">
   <TaylorPolynomialFormula polynomial={proof.polynomial} variable={result.variable} index={n}/>
   <EquationMath text={`${offset(result)}^${n}`} named/>
  </Sigma>
 </>;
 if(exact){
  const {binomial,constant,recurrence,start,term}=exact;
  return <>
   {constant&&constant!=='0'&&<><EquationMath text={constant} named/> + </>}
   <Sigma from={`${n} = ${start}`} to="∞">
    {binomial&&<Binomial value={binomial} index={n}/>}
    <EquationMath text={term} named/>
   </Sigma>
   {recurrence&&<span className="expansion-recurrence">
    {', '}c<sub>{n}</sub>{' = ['}{recurrence.numerator.map((value,i)=><Fragment key={i}>
     {i?', ':null}<EquationMath text={value} named/>
    </Fragment>)}{', 0, …]'}<sub>{n}</sub>
    {recurrence.denominator.map((value,i)=>{
     if(value==='0')return null;
     const negative=/^-\d+(?:\/\d+)?$/.test(value),magnitude=negative?value.slice(1):value;
     const simple=/^\d+(?:\/\d+)?$/.test(magnitude);
     return <Fragment key={i}>{negative?' − ':' + '}
      {magnitude==='1'?null:<>{simple?null:'('}<EquationMath text={magnitude} named/>{simple?null:')'}</>}
      c<sub>{n} − {i+1}</sub>
     </Fragment>;
    })}
    {', '}c<sub>j</sub>{' = 0 (j < 0)'}
   </span>}
   {recurrence&&<span className="expansion-series-status">精确递推</span>}
  </>;
 }
 return <>{!finite&&<span className="expansion-series-status expansion-series-status-prefix">有限阶泰勒多项式 · 无穷级数未核实</span>}
  <Sigma from={`${n} = 0`} to={String(maxOrder)}>
   <span className="equation-notation">[{terms.map(({order,exact,re},index)=><Fragment key={order}>
    {index>0?', ':null}<EquationMath text={exact??number(re)} named/>
   </Fragment>)}]<sub>{n}</sub></span><EquationMath text={`${offset(result)}^${n}`} named/>
 </Sigma></>;
}

export function ExpansionFormula({result}:{result:ExpansionResult}){
 const {kind,form,finite,maxOrder}=result,{sum,left,right}=explicit(result);
 const x=offset(result);
 const phase=`n*${result.frequencyText==='1'?'':`(${result.frequencyText})*`}${x}`;
 const fourier=form==='正弦级数'?`bₙ*sin(${phase})`:form==='余弦级数'?`aₙ*cos(${phase})`:form==='复指数形式'?`cₙ*exp(i*${phase})`:`aₙ*cos(${phase})+bₙ*sin(${phase})`;
 const upper=finite?String(kind==='laurent'?Math.max(0,...result.terms.filter(t=>shown(t.re)||shown(t.im)).map(t=>t.order)):maxOrder):'∞';
 const start=kind==='laurent'&&!finite||kind==='fourier'&&form==='复指数形式'?'n = −∞':kind==='fourier'?'n = 1':'n = 0';
 return <div className="expansion-formulas">
  <div className="expansion-formula math" aria-label="求和式">
   {kind==='taylor'?<TaylorSum result={result}/>:<>
    {kind==='fourier'&&form!=='正弦级数'&&form!=='复指数形式'&&<><EquationMath text="a₀/2" named/> + </>}
    <Sigma from={start} to={upper}>
     {kind==='fourier'&&form==='三角形式'?<>(<EquationMath named text={fourier}/>)</>:<EquationMath named text={kind==='laurent'?`cₙ*${x}^n`:fourier}/>}
    </Sigma>
   </>}
  </div>
  <div className="expansion-formula math expansion-terms" aria-label="逐项展开式">
   {kind!=='taylor'&&<span aria-label="数值近似">≈ </span>}{left?'… + ':null}<EquationMath text={sum} named/>{right?sum?' + …':'…':null}
  </div>
 </div>;
}
