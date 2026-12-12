import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Solve';
import {calculusNumber} from './calculusEngine';
import {replaceVariables,scalarSource,substituteParameters} from './calculusInput';
import {freeVariables} from './expression';
import {casSource} from './plotAnalysis';
import {complex,subtract,divide,polar,magnitude,multiply,polynomialValue} from './expansionComplex';
import type {ComplexValue,ExpansionRequest,ExpansionResult} from './expansionModel';

const mathError='当前洛朗展开支持能验证极点的有理函数，请简化分子或分母。';
const variable='mslaurent';
const exact=(text:string)=>nerdamer(text).text('fractions');
const absTolerance=1e-7;

function complexNumber(text:string){
 const parts=['realpart','imagpart'].map(name=>Number(nerdamer(`${name}((${text}))`).evaluate().text('decimals')));
 if(!parts.every(Number.isFinite))throw Error(mathError);
 return complex(...parts as [number,number]);
}

function polynomial(text:string):ComplexValue[]{
 const coefficients=exact(`coeffs(expand(${text}),${variable})`).slice(1,-1).split(',');
 if(!coefficients.length||coefficients.length>17||coefficients.some(part=>!part||nerdamer(part).variables().length))throw Error(mathError);
 const expanded=coefficients.map((c,n)=>`(${c})*${variable}^${n}`).join('+');
 if(exact(`expand((${text})-(${expanded}))`)!=='0')throw Error(mathError);
 return coefficients.map(complexNumber);
}
function quotient(top:string,bottom:string){
 const [answer,remainder]=exact(`div(expand(${top}),expand(${bottom}))`).split(',');
 if(remainder!=='0')throw Error(mathError);
 return answer;
}

// Calculate polynomial poles and require the full root set. For repeated roots
// the square-free part provides the expected number without losing a pole.
function polynomialPoles(text:string,coefficients:ComplexValue[]){
 if(coefficients.length===1)return [];
 const derivative=nerdamer.diff(text,variable).text('fractions');
 const common=exact(`gcd((${text}),(${derivative}))`);
 const squareFree=common==='1'?text:quotient(text,common);
 const distinct=polynomial(squareFree);
 const output=exact(`solve(expand(${squareFree}),${variable})`);
 if(!/^\[.*\]$/.test(output))throw Error(mathError);
 const poles=output.slice(1,-1).split(',').filter(Boolean).map(complexNumber);
 if(poles.length!==distinct.length-1||poles.some(z=>magnitude(polynomialValue(distinct,z))>absTolerance*distinct.reduce((sum,c,n)=>sum+magnitude(c)*magnitude(z)**n,0)))throw Error(mathError);
 return poles;
}

export function calculateLaurent(input:ExpansionRequest,source:string):ExpansionResult{
 const inner=calculusNumber(input.inner,input.parameters),outer=/^(?:\+?∞|inf(?:inity)?)$/i.test(input.outer.trim())?Infinity:calculusNumber(input.outer,input.parameters);
 if(inner<0||outer<=inner)throw Error('收敛环域须满足 0 ≤ 内半径 < 外半径。');
 const centerSource=scalarSource(input.center);
 const missing=freeVariables(centerSource,['i']).filter(key=>input.parameters[key]===undefined);
 if(missing.length)throw Error('展开中心须为有限复数。');
 const centerText=exact(casSource(substituteParameters(centerSource,input.parameters))),center=complexNumber(centerText);
 let numerator:ComplexValue[],denominator:ComplexValue[],poles:ComplexValue[];
 try{
  const mapped=replaceVariables(substituteParameters(source,input.parameters),{[input.variable]:'x'});
  const encoded=casSource(mapped).replace(/\bx\b/g,variable);
  // A verified numerator and denominator avoid CAS rationalize dropping a reciprocal.
  const expr=nerdamer(encoded) as ReturnType<typeof nerdamer>&{numerator:()=>ReturnType<typeof nerdamer>;denominator:()=>ReturnType<typeof nerdamer>};
  let top=expr.numerator().text('fractions'),bottom=expr.denominator().text('fractions');
  try{numerator=polynomial(top);denominator=polynomial(bottom);}
  catch{
   const common=nerdamer(`rationalize((${encoded}))`) as typeof expr;
   top=common.numerator().text('fractions');bottom=common.denominator().text('fractions');
   if(exact(`expand((${encoded})*(${bottom})-(${top}))`)!=='0')throw Error(mathError);
   numerator=polynomial(top);denominator=polynomial(bottom);
  }
  if(denominator.every(c=>magnitude(c)===0))throw Error(mathError);
  // Cancel a verified common polynomial factor before identifying singularities.
  const common=numerator.length===1||denominator.length===1?'1':exact(`gcd(expand(${top}),expand(${bottom}))`);
  if(polynomial(common).length>1){
   const reducedTop=quotient(top,common),reducedBottom=quotient(bottom,common);
   if(exact(`expand((${reducedTop})*(${bottom})-(${reducedBottom})*(${top}))`)!=='0')throw Error(mathError);
   numerator=polynomial(reducedTop);bottom=reducedBottom;denominator=polynomial(bottom);
  }
  poles=polynomialPoles(bottom,denominator);
 }catch{throw Error(mathError);}
 if(poles.some(pole=>{
  const r=magnitude(subtract(pole,center));
  const innerTolerance=absTolerance*Math.max(inner,r),outerTolerance=Number.isFinite(outer)?absTolerance*Math.max(outer,r):0;
  return r>inner+innerTolerance&&r<outer-outerTolerance;
 }))throw Error('所选环域内部有极点，请把内半径或外半径移到极点所在圆上。');
 const middle=Number.isFinite(outer)?inner>0?Math.sqrt(inner)*Math.sqrt(outer):outer*.5:Math.max(1,inner*2);
 const nearby=Number.isFinite(outer)?middle+.13*(outer-middle):middle*1.15;
 const maxOrder=16;
 function coefficients(radius:number){
  const count=1024,terms=Array.from({length:maxOrder*2+1},(_,i)=>({order:i-maxOrder,re:0,im:0}));
  for(let j=0;j<count;j++){
   const angle=2*Math.PI*(j+.5)/count,delta=polar(radius,angle),z=complex(center.re+delta.re,center.im+delta.im);
   const value=divide(polynomialValue(numerator,z),polynomialValue(denominator,z));
   const phase=polar(1,-angle);
   let phaseN=polar(1,maxOrder*angle);
   for(const term of terms){
    const projected=multiply(value,phaseN);term.re+=projected.re/count;term.im+=projected.im/count;
    phaseN=multiply(phaseN,phase);
   }
  }
  return terms.map(t=>{const scale=radius**t.order;return {...t,re:t.re/scale,im:t.im/scale};});
 }
 const first=coefficients(middle),second=coefficients(nearby);
 const signal=Math.max(...first.map(t=>magnitude(t)*middle**t.order));
 for(const [i,term] of first.entries()){
  const scale=middle**term.order,a=term.re*scale,b=term.im*scale,c=second[i].re*scale,d=second[i].im*scale;
  if(![a,b,c,d,signal].every(Number.isFinite)||Math.hypot(a-c,b-d)>2e-6*Math.max(signal,Math.hypot(a,b)))throw Error('所选环域的洛朗系数未达到数值精度，请调整环域。');
  if(Math.max(Math.abs(a),Math.abs(c))<=signal*1e-12)term.re=0;
  if(Math.max(Math.abs(b),Math.abs(d))<=signal*1e-12)term.im=0;
 }
 const finite=denominator.length===1&&numerator.length<=maxOrder+1;
 if(!first.some(t=>t.re||t.im)&&numerator.some(t=>t.re||t.im))throw Error('前后 16 阶内未获得可显示的洛朗项，请调整展开中心或函数。');
 return {kind:'laurent',source,variable:input.variable,center,centerText,annulus:[inner,outer],poles,
  rational:{numerator,denominator},terms:first,finite,maxOrder,parameters:input.parameters};
}
