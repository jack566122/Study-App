import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import {parseDisplayExpression} from './expressionDisplay';
import {compileExpression, factorial} from './math';
import {expArgument, factors, splitTerms, stringify} from './transformExpression';

const cast=(source:string)=>nerdamer(source).text('fractions');
const expand=(source:string)=>nerdamer(source).expand().text('fractions');
const product=(a:string,b:string)=>`(${a})*(${b})`;
const quotient=(a:string,b:string)=>`(${a})/(${b})`;
const real=(source:string)=>compileExpression(source.replace(/\blog\(/g,'ln('),{})(0);
const difference=(a:string,b:string)=>`(${a})-(${b})`;
const monomial=(order:number,variable:string)=>order===0?'1':order===1?variable:`${variable}^${order}`;
const polynomial=(coefficients:string[],variable:string)=>coefficients.map((c,k)=>product(c,monomial(k,variable))).join('+');

function parse(source:string){
 const tokens=source.match(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*|[(),+*/^-]/gu)??[];
 if(tokens.length>400||tokens.join('')!==source)throw Error();
 return parseDisplayExpression(tokens,true);
}

function coefficients(source:string,variable:string,maximum:number){
 const normalized=expand(source);
 if(!nerdamer(normalized).variables().includes(variable))return [normalized];
 const vector=cast(`coeffs((${normalized}),${variable})`);
 if(!vector.startsWith('[')||!vector.endsWith(']'))throw Error();
 const values=vector.slice(1,-1).split(',');
 if(values.length>maximum+1||values.some(c=>nerdamer(c).variables().length)||expand(difference(normalized,polynomial(values,variable)))!=='0')throw Error();
 return values;
}

function factorEvenQuartic([c,odd1,b,odd3]:string[],variable:string){
 if(odd1!=='0'||odd3!=='0')throw Error();
 const discriminant=cast(`(${b})^2-4*(${c})`);
 const sign=real(discriminant);
 let parts:string[][];
 if(sign>=0){
  const spread=cast(`sqrt(${discriminant})`);
  parts=[1,-1].map(direction=>[cast(`((${b})+(${direction})*(${spread}))/2`),'0','1']);
 }else{
  const root=cast(`sqrt(${c})`),slope=cast(`sqrt(2*(${root})-(${b}))`);
  parts=[1,-1].map(direction=>[root,cast(product(String(direction),slope)),'1']);
 }
 const [left,right]=parts.map(part=>polynomial(part,variable));
 if(expand(difference(product(left,right),polynomial([c,odd1,b,odd3,'1'],variable)))!=='0')throw Error();
 return parts;
}

function factorBinomialCubic([c,b,a]:string[],variable:string){
 const sign=Math.sign(real(c));
 if(b!=='0'||a!=='0'||!sign)throw Error();
 const magnitude=cast(`(${sign>0?c:`-(${c})`})^(1/3)`);
 const root=sign>0?cast(`-(${magnitude})`):magnitude;
 const linear=[cast(`-(${root})`),'1'],quadratic=[cast(`(${root})^2`),root,'1'];
 const reconstructed=product(polynomial(linear,variable),polynomial(quadratic,variable));
 if(expand(difference(reconstructed,polynomial([c,b,a,'1'],variable)))!=='0')throw Error();
 return {root,frequency:cast(product('sqrt(3)/2',magnitude))};
}

export function higherOrderBasis(operator:string[],variable:string,complexExponential:boolean):string[]|undefined{
 try{
  if(operator.length<2||operator.length>7||operator.at(-1)==='0')return;
  const spectral='r';
  const characteristic=expand(polynomial(operator.map(coefficient=>cast(quotient(coefficient,operator.at(-1)!))),spectral));
  const factored=cast(`factor(${characteristic})`);
  if(expand(difference(factored,characteristic))!=='0')return;
  const multiplicities=new Map<string,{center:string; spread:string; complex:boolean; order:number}>();
  const merge=(center:string,spread:string,complex:boolean,order:number)=>{
   const key=`${center};${spread};${complex}`;
   const before=multiplicities.get(key);
   multiplicities.set(key,{center,spread,complex,order:(before?.order??0)+order});
  };
  for(const node of factors(parse(factored))){
   if(!nerdamer(stringify(node)).variables().includes(spectral))continue;
   const power=node.kind==='binary'&&node.text==='^'?node:undefined;
   const multiplicity=power?real(stringify(power.right)):1;
   if(!Number.isInteger(multiplicity)||multiplicity<1||multiplicity>6)return;
   const values=coefficients(stringify(power?.left??node),spectral,4);
   const monic=values.map(value=>cast(quotient(value,values.at(-1)!)));
   if(monic.length===4){
    const {root,frequency}=factorBinomialCubic(monic,spectral);
    merge(root,'0',false,multiplicity);
    merge(cast(`-(${root})/2`),frequency,true,multiplicity);
    continue;
   }
   const polynomials=monic.length===5?factorEvenQuartic(monic,spectral):[monic];
   for(const [c,b,...remaining] of polynomials){
    if(!b||remaining.length>1)return;
    if(!remaining.length){merge(cast(`-(${c})`),'0',false,multiplicity);continue;}
    const center=cast(`-(${b})/2`),disc=cast(`(${b})^2-4*(${c})`),approximate=real(disc);
    if(!Number.isFinite(approximate)||(disc!=='0'&&!approximate))return;
    if(disc==='0'){merge(center,'0',false,multiplicity*2);continue;}
    const spread=cast(`sqrt(${approximate<0?`-(${disc})`:disc})/2`);
    if(approximate>0)for(const sign of [1,-1])merge(cast(`(${center})+(${sign})*(${spread})`),'0',false,multiplicity);
    else merge(center,spread,true,multiplicity);
   }
  }
  const basis=[...multiplicities.values()].flatMap(({center,spread,complex,order})=>{
   const exponential=(rate:string)=>rate==='0'?'1':`exp(${product(rate,variable)})`;
   const modes= !complex ? [exponential(center)] : complexExponential
    ? [1,-1].map(sign=>exponential(`(${center})+(${sign})*i*(${spread})`))
    : ['cos','sin'].map(fn=>product(exponential(center),`${fn}(${product(spread,variable)})`));
   return Array.from({length:order},(_,m)=>m).flatMap(m=>modes.map(mode=>cast(product(monomial(m,variable),mode))));
  });
  return basis.length===operator.length-1?basis:undefined;
 }catch{return;}
}

type Complex=[real:string,imaginary:string];
const zero:Complex=['0','0'];
const empty=([re,im]:Complex)=>re==='0'&&im==='0';
const add=([a,b]:Complex,[c,d]:Complex):Complex=>[cast(`(${a})+(${c})`),cast(`(${b})+(${d})`)];
const scale=([a,b]:Complex,c:string):Complex=>[cast(product(a,c)),cast(product(b,c))];
const multiply=([a,b]:Complex,[c,d]:Complex):Complex=>[cast(difference(product(a,c),product(b,d))),cast(`${product(a,d)}+${product(b,c)}`)];
const divide=([a,b]:Complex,[c,d]:Complex):Complex=>{
 const denominator=cast(`(${c})^2+(${d})^2`);
 if(denominator==='0')throw Error();
 return scale(multiply([a,b],[c,cast(`-(${d})`)]),cast(`1/(${denominator})`));
};

function shiftedOperator(operator:string[],rate:Complex){
 // Construct P(D+λ) by Horner's method, keeping real and imaginary algebra separate.
 let rows:Complex[]=[];
 for(let i=operator.length-1;i>=0;i--){
  const next:Complex[]=[];
  for(let k=0;k<=rows.length;k++)next.push(add(multiply(rows[k]??zero,rate),k===0?[operator[i],'0']:rows[k-1]));
  rows=next;
 }
 return rows;
}

function trialPolynomial(right:string[],operator:Complex[]){
 const offset=operator.findIndex(c=>!empty(c));
 if(offset<0)throw Error();
 const trial:Complex[]=Array.from({length:right.length+offset},()=>zero);
 // D^j x^(k+j) contributes (k+j)!/k! times its coefficient to x^k.
 const falling=(k:number,j:number)=>String(factorial(k+j)/factorial(k));
 for(let k=right.length-1;k>=0;k--){
  let residual:Complex=[right[k],'0'];
  for(let j=offset+1;j<operator.length&&k+j<trial.length;j++){
   residual=add(residual,scale(multiply(operator[j],trial[k+j]),`-${falling(k,j)}`));
  }
  trial[k+offset]=divide(residual,scale(operator[offset],falling(k,offset)));
 }
 return trial;
}

function integratePureDerivative(right:string,operator:string[],variable:string){
 const order=operator.length-1;
 if(order<1||order>6||right.length>120||operator.slice(0,-1).some(coefficient=>coefficient!=='0'))return;
 let current=cast(quotient(right,operator.at(-1)!));
 for(let k=0;k<order;k++){
  const primitive=nerdamer.integrate(current,variable).text('fractions');
  if(primitive.length>400||/\b(?:integrate|defint|diff)\(/.test(primitive))return;
  if(expand(difference(nerdamer.diff(primitive,variable).text('fractions'),current))!=='0')return;
  current=primitive;
 }
 return current;
}

export function higherOrderParticular(right:string,operator:string[],variable:string):string|undefined{
 if(right==='0')return '0';
 try{
  const terms=splitTerms(parse(expand(right)));
  if(terms.length>12||operator.length>7)return;
  const result=terms.map(({sign,node})=>{
   let rate='0',phase='0',frequency='0',wave:string|undefined;
   const polynomialFactors:string[]=[String(sign)];
   for(const factor of factors(node)){
    const exponential=expArgument(factor);
    if(exponential!==undefined){
     const [constant,slope='0']=coefficients(exponential,variable,1);
     rate=cast(`(${rate})+(${slope})`);
     if(constant!=='0')polynomialFactors.push(`exp(${constant})`);
    }else if(!wave&&factor.kind==='call'&&['sin','cos'].includes(factor.text)){
     phase=stringify(factor.args[0]);
     frequency=coefficients(phase,variable,1)[1]??'0';
     wave=factor.text;
    }else polynomialFactors.push(stringify(factor));
   }
   const trial=trialPolynomial(coefficients(polynomialFactors.join('*'),variable,8),shiftedOperator(operator,[rate,frequency]));
   const u=cast(polynomial(trial.map(c=>c[0]),variable)),v=cast(polynomial(trial.map(c=>c[1]),variable));
   const envelope=rate==='0'?'1':`exp(${product(rate,variable)})`;
   const combined=wave==='cos'?difference(product(u,`cos(${phase})`),product(v,`sin(${phase})`))
    :wave==='sin'?`${product(u,`sin(${phase})`)}+${product(v,`cos(${phase})`)}`:u;
   return product(envelope,combined);
  });
  return cast(result.join('+'));
 }catch{
  try{return integratePureDerivative(right,operator,variable);}catch{return;}
 }
}

export function eulerOperator(operator:string[],variable:string):string[]|undefined{
 try{
  const order=operator.length-1;
  const leading=operator.at(-1)!;
  if(order<1||order>6||leading==='0'||operator.every(c=>!nerdamer(c).variables().length))return;
  const normalized=operator.map((coefficient,k)=>cast(quotient(product(coefficient,monomial(order-k,variable)),leading)));
  if(normalized.some(c=>nerdamer(c).variables().length))return;
  // On either half-axis, x^k y^(k) corresponds to D(D-1)...(D-k+1) in log|x|.
  const spectral='r';
  const power=normalized.map((c,k)=>product(c,Array.from({length:k},(_,i)=>`(${spectral}-${i})`).join('*')||'1')).join('+');
  const constant=coefficients(power,spectral,order);
  return constant.length===operator.length?constant:undefined;
 }catch{return;}
}

export function eulerForcing(right:string,operator:string[],variable:string,side:1|-1):string{
 const normalized=cast(quotient(product(right,monomial(operator.length-1,variable)),operator.at(-1)!));
 return cast(nerdamer(normalized).sub(variable,side===1?`exp(${variable})`:`-exp(${variable})`).text('fractions'));
}
