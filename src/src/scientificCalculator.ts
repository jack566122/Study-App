import nerdamer from 'nerdamer';
import {compileComplex,complexText,isFiniteComplex} from './complexExpression';
import {inverseFunctionNames,restoreInverseFunctionNames} from './expression';
import {exactScalar} from './complexExact';
import {formatNumeric} from './numericResult';
import {rationalRadical,rationalPower} from './symbolicPrecision';
import type {DisplayNode} from './expressionDisplay';
import type {ComplexValue} from './expansionModel';

export type AngleMode='RAD'|'DEG';
export type ScientificResult={value:ComplexValue;exact?:string};
export type ScientificRequest={operation:'scientific';source:string;mode:AngleMode;ans?:ScientificResult};
const ansName='ℵ';
const circular=new Set(['sin','cos','tan','sec','csc','cot']);
const inverseCircular=new Set(['arcsin','arccos','arctan']);
const symbolicFunctions=new Set(['sqrt','exp','ln','abs','sinh','cosh','tanh',...circular,...inverseCircular]);

function symbolicText(node:DisplayNode,mode:AngleMode,ans?:ScientificResult):string{
 if(node.kind==='atom'){
  if(node.text===ansName){if(!ans?.exact)throw Error();return `(${symbolicText(compileComplex(ans.exact,{scientific:true}).tree,'RAD')})`;}
  // Nerdamer converts decimal/scientific literals through an approximate
  // rationalizer that can erase tiny nonzero inputs before simplification.
  if(/^[\d.]/.test(node.text)){
   const literal=exactScalar(node.text);
   if(!literal)throw Error();
   return `(${complexText(literal)})`;
  }
  return node.text;
 }
 if(node.kind==='negative')return `-(${symbolicText(node.child,mode,ans)})`;
 if(node.kind==='factorial'){
  const inner=symbolicText(node.child,mode,ans);
  return node.text==='%'?`(${inner})/100`:`(${inner})!`;
 }
 if(node.kind==='binary'){
  const right=symbolicText(node.right,mode,ans);
  if(node.text==='^'){
   const exponent=compileComplex(restoreInverseFunctionNames(right).replace(/\blog\(/g,'ln('),{scientific:true}).evaluate().value;
   if(!(Math.hypot(exponent.re,exponent.im)<=256))throw Error();
   return rationalPower(symbolicText(node.left,mode,ans),right);
  }
  return `(${symbolicText(node.left,mode,ans)})${node.text}(${right})`;
 }
 const [a,b]=node.args.map(arg=>symbolicText(arg,mode,ans));
 if(node.text==='sqrt')return rationalRadical(a);
 if(node.text==='root')return rationalPower(a,`1/(${b})`);
 if(node.text==='log'||node.text==='log2'||node.text==='log10')return `log(${a})/log(${b??(node.text==='log2'?'2':'10')})`;
 if(!symbolicFunctions.has(node.text))throw Error();
 const name=node.text==='ln'?'log':inverseFunctionNames[node.text]??node.text;
 const arg=mode==='DEG'&&circular.has(node.text)?`(${a})*pi/180`:a;
 const call=`${name}(${arg})`;
 return mode==='DEG'&&inverseCircular.has(node.text)?`(${call})*180/pi`:call;
}

export function calculateScientific(source:string,mode:AngleMode='RAD',ans?:ScientificResult):ScientificResult{
 if(source.includes(ansName))throw Error('表达式包含无效字符。');
 const prepared=restoreInverseFunctionNames(source.replace(/ans/gi,`(${ansName})`).replace(/π/g,'(pi)'));
 const program=compileComplex(prepared,{scientific:true,degrees:mode==='DEG'});
 if(program.names.includes(ansName)&&!ans)throw Error('请先完成一次计算，再使用 Ans。');
 if(program.names.some(name=>name!==ansName))throw Error('请输入数值表达式，可使用 π、e、i 或 Ans。');
 const rational=program.exact(ans?.exact?{[ansName]:ans.exact}:{});
 if(rational){
  const exact=complexText(rational),{value}=compileComplex(exact,{scientific:true}).evaluate();
  if(isFiniteComplex(value))return {value,exact};
 }
 const {value}=program.evaluate(ans?{[ansName]:ans.value}:{});
 if(!isFiniteComplex(value))throw Error(Number.isNaN(value.re)||Number.isNaN(value.im)?'该运算无定义，或中间结果超出数值范围。':'结果超出数值范围。');
 // Bound the CAS input separately. Only expose a symbolic candidate that also
 // agrees with evaluation under the calculator’s chosen branch and angle mode.
 if(source.length<=100)try{
  const encoded=symbolicText(program.tree,mode,ans);
  if(encoded.length<=300){
   const exact=restoreInverseFunctionNames(nerdamer(encoded).text('fractions')).replace(/\blog\(/g,'ln(');
   const checked=compileComplex(exact,{scientific:true});
   const candidate=checked.evaluate().value;
   const scale=Math.max(Math.hypot(value.re,value.im),Math.hypot(candidate.re,candidate.im));
   const delta=Math.hypot(value.re-candidate.re,value.im-candidate.im);
   const zeroIdentity=exact==='0'&&delta<8*Number.EPSILON;
   if(!checked.names.length&&isFiniteComplex(candidate)&&(delta===0||delta<=2e-11*scale||zeroIdentity))return {value:candidate,exact};
  }
 }catch{/* Keep the verified numerical evaluation when symbolic reduction is unavailable. */}
 return {value};
}

export function formatScientific({re,im}:ComplexValue,precision:number,scientific=false){
 const digits=Math.min(15,Math.max(1,precision));
 const display=(n:number)=>{
  if(!n)return '0';
  if(!scientific)return formatNumeric(n,digits);
  const [mantissa,exponent]=n.toExponential(digits-1).split('e');
  return `${Number(mantissa)}e${exponent}`;
 };
 if(!im)return display(re);
 return (re?display(re)+(im<0?'-':'+'):im<0?'-':'')+(Math.abs(im)===1?'':display(Math.abs(im))+'*')+'i';
}
