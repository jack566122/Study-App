import {Fragment,type ReactNode} from 'react';
import {expressionTokens,normalizeExpression} from '../expression';
import {displayPrecedence,parseDisplayExpression,type DisplayNode} from '../expressionDisplay';
import {Radical} from './Radical';
import {MathText} from './MathText';

const one:DisplayNode={kind:'atom',text:'1'};
const binary=(text:string,left:DisplayNode,right:DisplayNode):DisplayNode=>({kind:'binary',text,left,right});
const isOne=(node:DisplayNode)=>node.kind==='atom'&&node.text==='1';
const isFraction=(node:DisplayNode):node is Extract<DisplayNode,{kind:'binary'}>=>node.kind==='binary'&&node.text==='/';
const integrationConstant=/^C(\d+)$/;
const negative=(child:DisplayNode):DisplayNode=>({kind:'negative',text:'-',child});
function product(a:DisplayNode,b:DisplayNode):DisplayNode{
 if(isOne(a))return b;
 if(isOne(b))return a;
 if(a.kind==='negative'&&isOne(a.child))return {...a,child:b};
 if(b.kind==='negative'&&isOne(b.child))return {...b,child:a};
 return binary('*',a,b);
}

function factorsOf(node:DisplayNode):{factors:DisplayNode[];sign:number}{
 if(node.kind==='negative'){
  const {factors,sign}=factorsOf(node.child);return {factors,sign:-sign};
 }
 if(node.kind==='binary'&&node.text==='*'){
  const left=factorsOf(node.left),right=factorsOf(node.right);
  return {factors:[...left.factors,...right.factors],sign:left.sign*right.sign};
 }
 return {factors:[node],sign:1};
}

const integrationFactor=(node:DisplayNode):boolean=>node.kind==='atom'?integrationConstant.test(node.text):node.kind==='binary'&&['+','-','*'].includes(node.text)&&(integrationFactor(node.left)||integrationFactor(node.right));
const numericAtom=(node:DisplayNode)=>node.kind==='atom'&&/^[\d.]/.test(node.text);

function orderedProduct(factors:DisplayNode[],differential:boolean){
 const priority=(factor:DisplayNode)=>{
  if(numericAtom(factor)||isFraction(factor)&&numericAtom(factor.left)&&numericAtom(factor.right))return 0;
  if(differential&&integrationFactor(factor))return 1;
  if(factor.kind==='call'||factor.kind==='binary'&&factor.text==='^'&&(factor.left.kind==='call'||factor.left.kind==='atom'&&factor.left.text==='e'))return 3;
  return 2;
 };
 return [...factors].sort((a,b)=>priority(a)-priority(b)).reduce(product,one);
}

function arrangedFraction(numerator:DisplayNode[],denominator:DisplayNode[],differential:boolean){
 const divisor=orderedProduct(denominator,differential),coefficient=numerator.findIndex(numericAtom);
 if(numericAtom(divisor)&&coefficient>=0&&numerator.length>1){
  const factors=numerator.slice();
  const [number]=factors.splice(coefficient,1);
  return orderedProduct([binary('/',number,divisor),...factors],differential);
 }
 return binary('/',orderedProduct(numerator,differential),divisor);
}

function arrangeProduct(text:string,left:DisplayNode,right:DisplayNode,differential:boolean,solver:boolean):DisplayNode{
 if(text!=='*'&&text!=='/')return binary(text,left,right);
 const numerator=factorsOf(left),other=factorsOf(right),sign=numerator.sign*other.sign;
 const factors=text==='*'?[...numerator.factors,...other.factors]:numerator.factors;
 const denominators=text==='/'?other.factors:[];
 const fractions=solver?factors.filter(isFraction):[];
 let term:DisplayNode;
 if(fractions.length&&(text==='/'||fractions.length>1||fractions.some(factor=>!numericAtom(factor.right)))){
  // Only collect fractions in the numerator. A divided-by fraction stays
  // grouped, so the display does not conceal restrictions from its own divisor.
  term=arrangedFraction(factors.flatMap(factor=>isFraction(factor)?factorsOf(factor.left).factors:[factor]),
   [...denominators,...fractions.flatMap(factor=>factorsOf(factor.right).factors)],differential);
 }else{
  term=text==='*'?orderedProduct(factors,differential):arrangedFraction(factors,denominators,differential);
 }
 return sign<0?negative(term):term;
}

const positiveInteger=(node:DisplayNode)=>node.kind==='atom'&&/^[1-9]\d*$/.test(node.text);
function arrangePower(base:DisplayNode,exponent:DisplayNode,differential:boolean,solver:boolean){
 if(solver&&exponent.kind==='negative'){
  const power=exponent.child;
  if(isOne(power)&&isFraction(base))return arrangeProduct('/',base.right,base.left,differential,solver);
  if(positiveInteger(power))return arrangeProduct('/',one,isOne(power)?base:binary('^',base,power),differential,solver);
  if(isFraction(power)&&positiveInteger(power.left)&&positiveInteger(power.right)){
   if(isOne(power.right))return arrangePower(base,negative(power.left),differential,solver);
   const divisor:DisplayNode=isOne(power.left)
    ?{kind:'call',text:power.right.text==='2'?'sqrt':'root',args:power.right.text==='2'?[base]:[base,power.right]}
    :binary('^',base,power);
   return binary('/',one,divisor);
  }
 }
 return binary('^',base,exponent);
}

function arrange(node:DisplayNode,differential:boolean,solver:boolean):DisplayNode{
 if(node.kind==='negative'||node.kind==='factorial')return {...node,child:arrange(node.child,differential,solver)};
 if(node.kind==='call'){
  const args=node.args.map(arg=>arrange(arg,differential,solver));
  if(node.text==='exp'&&args.length===1)return arrangePower({kind:'atom',text:'e'},args[0],differential,solver);
  if(node.text==='pow'&&args.length===2)return arrangePower(args[0],args[1],differential,solver);
  return {...node,args};
 }
 if(node.kind!=='binary')return node;
 const left=arrange(node.left,differential,solver),right=arrange(node.right,differential,solver);
 if(node.text==='^')return arrangePower(left,right,differential,solver);
 return arrangeProduct(node.text,left,right,differential,solver);
}

function startsWithNumber(node:DisplayNode):boolean{
 if(node.kind==='atom')return /^[\d.]/.test(node.text);
 return node.kind==='binary'&&(node.text==='^'||node.text==='*')&&startsWithNumber(node.left);
}

function render(node:DisplayNode,differential:boolean):ReactNode{
 const show=(child:DisplayNode)=>render(child,differential);
 const group=(child:DisplayNode,needed:boolean)=>needed?<>({show(child)})</>:show(child);
 if(node.kind==='atom'){
  const scientific=/^(\d*\.?\d+)[eE]([+-]?\d+)$/.exec(node.text);
  if(scientific)return <>{scientific[1]} × 10<sup>{Number(scientific[2]).toString().replace('-','−')}</sup></>;
  const constant=differential?integrationConstant.exec(node.text):null;
  if(constant)return <><span className="math-variable">C</span><sub>{constant[1]}</sub></>;
  return node.text==='pi'?'π':<MathText text={node.text}/>;
 }
 if(node.kind==='negative')return <>−{group(node.child,displayPrecedence(node.child)<2)}</>;
 if(node.kind==='factorial')return <>{group(node.child,displayPrecedence(node.child)<5)}{node.text}</>;
 if(node.kind==='call'){
  const [arg]=node.args;
  const index=node.text==='cbrt'&&node.args.length===1?'3':node.text==='root'&&node.args.length===2?show(node.args[1]):null;
  if(index!==null||node.text==='sqrt'&&node.args.length===1)return <Radical index={index} announce>{show(arg)}</Radical>;
  if(node.args.length===1&&node.text==='abs')return <>|{show(arg)}|</>;
  if(node.text==='log'&&node.args.length===2||['log2','log10'].includes(node.text)&&node.args.length===1)return <>log<sub>{node.args.length===2?show(node.args[1]):node.text.slice(3)}</sub>({show(arg)})</>;
  return <><span className={node.text.length===1?'math-variable':'math-upright'}>{node.text==='step'?'u':node.text}</span>({node.args.map((part,i)=><Fragment key={i}>{i?', ':''}{show(part)}</Fragment>)})</>;
 }
 const {left,right,text}=node,level=displayPrecedence(node);
 if(text==='/')return <span className="formula-fraction"><span>{show(left)}</span><span>{show(right)}</span></span>;
 if(text==='^'){
  const base=group(left,displayPrecedence(left)<=level),exponent=show(right);
  if(differential||isFraction(right)||right.kind==='negative'&&isFraction(right.child))return <span className="equation-power"><span className="equation-power-base">{base}</span><sup className="equation-power-exponent">{exponent}</sup></span>;
  return <>{base}<sup>{exponent}</sup></>;
 }
 if(text==='*'){
  const leftGroup=displayPrecedence(left)<level,rightGroup=displayPrecedence(right)<level||right.kind==='negative';
  const separator=right.kind==='atom'&&right.text==='rad'?' ':!rightGroup&&startsWithNumber(right)?' × ':'';
  return <>{group(left,leftGroup)}{separator}{group(right,rightGroup)}</>;
 }
 if(text==='+'&&right.kind==='negative')return <>{show(left)} − {group(right.child,displayPrecedence(right.child)<=level)}</>;
 return <>{show(left)} {text==='-'?'−':'+'} {group(right,text==='-'&&displayPrecedence(right)<=level)}</>;
}

function renderTerm(text:string,differential:boolean,named:boolean){
 if(/\p{Script=Han}/u.test(text))return text;
 const degrees=text.trimEnd().endsWith('°');
 const term=(degrees?text.trimEnd().slice(0,-1):text).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+/g, digits=>'^('+[...digits].map(d=>'0123456789-+'['⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺'.indexOf(d)]).join('')+')');
 const source=normalizeExpression(term);
 try{
  let parsed:DisplayNode|undefined;
  if(!named&&!/\p{L}[0-9_]/u.test(source))try{parsed=parseDisplayExpression(expressionTokens(term));}catch{/* Fall back for named variables. */}
  if(!parsed){
   const tokens=source.match(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*|[□()[\],!%+\-*/^]/gu)??[];
   if(!tokens.length||tokens.length>512||tokens.join('')!==source)return text;
   try{parsed=parseDisplayExpression(tokens,true);}
   catch{
    // Tuples and comma-separated conditions contain several independent expressions.
    const bracketed=source.startsWith('[')&&source.endsWith(']');
    const enclosed=bracketed||source.startsWith('(')&&source.endsWith(')');
    const body=enclosed?tokens.slice(1,-1):tokens;
    let depth=0,start=0;
    const groups:string[][]=[];
    for(const [i,token] of body.entries()){
     if(token==='('||token==='[')depth++;
     if(token===')'||token===']')depth--;
     if(depth<0)return text;
     if(token===','&&depth===0){groups.push(body.slice(start,i));start=i+1;}
    }
    if(depth!==0||!groups.length&&!bracketed)return text;
    groups.push(body.slice(start));
    return <>{bracketed?'[':enclosed?'(':null}{groups.map((group,i)=><Fragment key={i}>{i?', ':null}{renderTerm(group.join(''),differential,named)}</Fragment>)}{bracketed?']':enclosed?')':null}{degrees?'°':null}</>;
   }
  }
  return <>{render(arrange(parsed,differential,named),differential)}{degrees?'°':null}</>;
 }
 catch{return text;}
}

export function EquationMath({text,differential=false,named=differential,className}:{text:string;differential?:boolean;named?:boolean;className?:string}){
 const parts=text.split(/(<=|>=|!=|[=＝≈≠≥≤<>∈∠，;；{}])/u);
 return <span className={className?`equation-notation ${className}`:'equation-notation'}>{parts.map((part,i)=>{
  const signature=/^\s*\p{L}[\p{L}\d_]*\([\p{L},\s]+\)\s*$/u.test(part)&&['=','＝'].includes(parts[i+1]);
  return <Fragment key={i}>{i%2===0?renderTerm(part,differential,named||signature):part==='，'?'， ':` ${part} `}</Fragment>;
 })}</span>;
}
