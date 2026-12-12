import nerdamer from 'nerdamer';
import {expressionTokens,restoreInverseFunctionNames} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {compileExpression} from './math';
import {casSource} from './plotAnalysis';
import {taylorSumIndex,type ExactTaylorSum} from './expansionModel';

type CasExpression=ReturnType<typeof nerdamer>;
const delta='msseriesdelta';
const exact=(source:string)=>nerdamer(source).text('fractions');
const math=(source:string)=>restoreInverseFunctionNames(source).replace(/\blog\(/g,'ln(');

function serialize(node:DisplayNode):string{
 if(node.kind==='atom')return node.text;
 if(node.kind==='call')return `${node.text}(${node.args.map(serialize).join(',')})`;
 if(node.kind==='binary')return `(${serialize(node.left)})${node.text}(${serialize(node.right)})`;
 return node.kind==='negative'?`-(${serialize(node.child)})`:`(${serialize(node.child)})!`;
}

function polynomial(source:string):string[]|undefined{
 const expanded=exact(`expand((${source}))`);
 const output=exact(`coeffs((${expanded}),${delta})`);
 if(!/^\[.*\]$/.test(output))return;
 const values=output.slice(1,-1).split(',');
 if(values.length>17||values.some(value=>!value||nerdamer(value).variables().length))return;
 const rebuilt=values.map((value,i)=>`(${value})*${delta}^${i}`).join('+');
 if(exact(`expand((${expanded})-(${rebuilt}))`)!=='0')return;
 return values;
}

export function exactTaylorSum(source:string,variable:string,center:string,alias:string,verifiedValues:number[]):ExactTaylorSum|undefined{
 if(source.length>180||/\^\(?\d{2,}/.test(source))return;
 const n=taylorSumIndex(variable);
 const h=center==='0'?variable:center.startsWith('-')?`(${variable}+${math(center.slice(1))})`:`(${variable}-(${math(center)}))`;
 const shifted=(value:string)=>{
  const encoded=casSource(value).replace(new RegExp(`(?<![\\p{L}])${variable}(?![\\p{L}])`,'gu'),alias);
  return nerdamer(encoded).sub(alias,`(${center})+${delta}`);
 };
 try{
  function asMonomial(item:DisplayNode){
   try{
    const coefficients=polynomial(shifted(serialize(item)).text('fractions'));
    const nonzero=coefficients?.flatMap((value,degree)=>value==='0'?[]:[{value,degree}]);
    if(nonzero?.length===1)return nonzero[0];
   }catch{/* The factor is not a verified monomial. */}
  }
  let node=parseDisplayExpression(expressionTokens(source)),shift=0,scale='1';
  while(node.kind==='binary'&&node.text==='*'){
   const left=asMonomial(node.left),monomial=left??asMonomial(node.right);
   if(!monomial)break;
   scale=exact(`(${scale})*(${monomial.value})`);
   shift+=monomial.degree;
   node=left?node.right:node.left;
  }
  const pow=(order:string,m=1)=>{
   const grouped=m===1?order:`${m}*(${order})`;
   return `${h}^(${grouped}${shift?'+'+shift:''})`;
  };
  function result(factor:string,order:string,m=1,start=0,constant?:string,binomial?:string):ExactTaylorSum{
   const scope={[n]:0},weight=compileExpression(`(${math(scale)})*(${factor})`,scope);
   const degree=compileExpression(`(${order})*${m}+${shift}`,scope);
   const alpha=binomial?compileExpression(binomial)(0):undefined;
   const preview=verifiedValues.slice(0,9).map((_,i)=>i===0&&constant?compileExpression(constant)(0):0);
   // For compact rules the power increases with the index. Check each displayed
   // coefficient, including sparse powers, against the verified series.
   let choose=1;
   for(let k=0;k<preview.length;k++){
    scope[n]=k;
    if(alpha!==undefined&&k)choose*= (alpha-k+1)/k;
    if(k<start)continue;
    const offset=degree(0);
    if(!Number.isInteger(offset)||offset<0)throw Error('无效的紧凑通项。');
    if(offset>=preview.length)break;
    preview[offset]+=choose*weight(0);
   }
   if(preview.some((value,i)=>!Number.isFinite(value)||Math.abs(value-verifiedValues[i])>2e-10*Math.max(1,Math.abs(verifiedValues[i])))){
    throw Error('紧凑通项未通过系数验证。');
   }
   return {start,term:`(${math(scale)})*(${factor})*${pow(order,m)}`,constant,binomial};
  }
  const radius=(a:string,b:string,m:number)=>math(exact(`abs((${a})/(${b}))^(1/${m})`));
  let operation='',base:DisplayNode|undefined,exponent:DisplayNode|undefined;
  if(node.kind==='call'){
   operation=node.text;
   [base,exponent]=node.args;
  }else if(node.kind==='binary'&&node.text==='^'){
   if(node.left.kind==='atom'&&node.left.text==='e'){operation='exp';base=node.right;}
   else{operation='pow';base=node.left;exponent=node.right;}
  }
  const named=['sin','cos','exp','ln','log','log2','log10','sqrt','cbrt','root','pow','arctan'];
  const p=base&&named.includes(operation)?polynomial(shifted(serialize(base)).text('fractions')):undefined;
  if(p){
   const [a]=p,orders=p.flatMap((c,i)=>i>0&&c!=='0'?[i]:[]);
   if(orders.length===1){
    const [m]=orders,b=p[m];
    const bPower=(order:string)=>b==='1'?'1':`(${math(b)})^(${order})`;
    if(operation==='exp')return result(`(${math(exact(`exp(${a})`))})*${bPower(n)}/${n}!`,n,m);
    if(operation==='sin'||operation==='cos'){
     if(a==='0'){
      const order=operation==='sin'?`2*${n}+1`:`2*${n}`;
      return result(`(-1)^${n}*${bPower(order)}/((${order})!)`,order,m);
     }
     return result(`${operation}((${math(a)})+${n}*pi/2)*${bPower(n)}/${n}!`,n,m);
    }
    if(operation==='arctan'&&a==='0'){
     const order=`2*${n}+1`;
     return {...result(`(-1)^${n}*${bPower(order)}/(${order})`,order,m),radius:radius('1',b,m)};
    }
    if(Number(nerdamer(a).evaluate().text('decimals'))>0){
     const ratio=math(exact(`(${b})/(${a})`)),ratioPower=ratio==='1'?'1':`(${ratio})^${n}`;
     if(['ln','log','log2','log10'].includes(operation)){
      const logBase=operation==='ln'?'':operation==='log2'?'2':exponent?serialize(exponent):'10';
      if(exponent&&expressionTokens(logBase).includes(variable))return;
      const factor=logBase?`*ln(${logBase})`:'';
      const constant=logBase?`ln(${math(a)})/ln(${logBase})`:math(exact(`log(${a})`));
      if(constant!=='0'&&shift)return;
      const scaled=constant==='0'||scale==='1'?constant:`(${math(scale)})*(${constant})`;
      return {...result(`(-1)^(${n}-1)*${ratioPower}/(${n}${factor})`,n,m,1,scaled),radius:radius(a,b,m)};
     }
     const degree=operation==='sqrt'?'1/2':operation==='cbrt'?'1/3':exponent?
      operation==='root'?`1/(${serialize(exponent)})`:serialize(exponent):undefined;
     if(degree&&!expressionTokens(degree).includes(variable)){
      const alpha=exact(casSource(degree));
      return {...result(`(${math(exact(`(${a})^(${alpha})`))})*${ratioPower}`,n,m,0,undefined,math(alpha)),
       ...(/^\d+$/.test(alpha)?{}:{radius:radius(a,b,m)})};
     }
    }
   }
  }
  const expression=shifted(serialize(node)) as CasExpression&{numerator():CasExpression;denominator():CasExpression};
  const top=expression.numerator().text('fractions'),bottom=expression.denominator().text('fractions');
  const numerator=polynomial(top),denominator=polynomial(bottom);
  if(!numerator||!denominator||denominator.length<2||denominator[0]==='0')return;
  if(exact(`expand((${expression.text('fractions')})*(${bottom})-(${top}))`)!=='0')return;
  const [q0]=denominator,nonzero=denominator.flatMap((c,i)=>i>0&&c!=='0'?[i]:[]);
  if(numerator.length===1&&nonzero.length===1){
   const [m]=nonzero,ratio=math(exact(`-(${denominator[m]})/(${q0})`));
   const leading=math(exact(`(${numerator[0]})/(${q0})`));
   return {...result(`(${leading})*${ratio==='1'?'1':`(${ratio})^${n}`}`,n,m),radius:radius(q0,denominator[m],m)};
  }
  if(scale!=='1'||shift)return;
  return {start:0,term:`${n==='n'?'cₙ':'cₖ'}*${h}^${n}`,recurrence:{
   numerator:numerator.map(c=>math(exact(`(${c})/(${q0})`))),
   denominator:denominator.slice(1).map(c=>math(exact(`-(${c})/(${q0})`))),
  }};
 }catch{return;}
}
