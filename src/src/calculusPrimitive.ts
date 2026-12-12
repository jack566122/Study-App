import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import {compileCurveBounds} from './curveBounds';
import {freeVariables,restoreInverseFunctionNames} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {compileExpression} from './math';
import {casSource} from './plotAnalysis';
import {replaceVariables,substituteParameters} from './calculusInput';

const exact=(expression:string)=>nerdamer(expression).text('fractions');
type Verification='symbolic'|'sampled';
type Candidate={expression:string;proved?:boolean};

function parse(source:string){
 const tokens=source.match(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*|[(),!+*/^-]/gu)??[];
 if(!tokens.length||tokens.length>480||tokens.join('')!==source)throw Error();
 return parseDisplayExpression(tokens,true);
}

function text(node:DisplayNode,form:'raw'|'real'|'trig-normalized'='raw'):string{
 if(node.kind==='atom')return node.text;
 if(node.kind==='negative')return `-(${text(node.child,form)})`;
 if(node.kind==='factorial')return `(${text(node.child,form)})!`;
 if(node.kind==='binary'){
  if(form==='trig-normalized'&&node.text==='^'&&node.right.kind==='atom'&&node.right.text==='2'&&node.left.kind==='call'&&node.left.text==='sin'){
   return `(1-cos(${text(node.left.args[0],form)})^2)`;
  }
  return `(${text(node.left,form)}${node.text}${text(node.right,form)})`;
 }
 const args=node.args.map(arg=>text(arg,form));
 if(form==='real'&&node.text==='log')return `ln(${node.args[0]?.kind==='call'&&node.args[0].text==='abs'?args[0]:`abs(${args[0]})`})`;
 return `${node.text}(${args.join(',')})`;
}

const chainRules:Record<string,(argument:string)=>string>={
 exp:u=>`exp(${u})`,log:u=>`1/(${u})`,sqrt:u=>`1/(2*sqrt(${u}))`,
 sin:u=>`cos(${u})`,cos:u=>`-sin(${u})`,tan:u=>`sec(${u})^2`,cot:u=>`-csc(${u})^2`,
 sec:u=>`sec(${u})*tan(${u})`,csc:u=>`-csc(${u})*cot(${u})`,
 sinh:u=>`cosh(${u})`,cosh:u=>`sinh(${u})`,tanh:u=>`1/cosh(${u})^2`,
 asin:u=>`1/sqrt(1-(${u})^2)`,acos:u=>`-1/sqrt(1-(${u})^2)`,atan:u=>`1/(1+(${u})^2)`,
 asinh:u=>`1/sqrt(1+(${u})^2)`,acosh:u=>`1/sqrt((${u})^2-1)`,atanh:u=>`1/(1-(${u})^2)`,
 abs:u=>`(${u})/abs(${u})`,
};

// Derive these elementary expressions independently: the CAS differentiator
// can mis-handle signed arctan terms and products containing half powers.
function differentiate(node:DisplayNode,variable:string):string{
 if(node.kind==='atom')return node.text===variable?'1':'0';
 if(node.kind==='negative')return `-(${differentiate(node.child,variable)})`;
 if(node.kind==='call'&&node.args.length===1){
  const [arg]=node.args;
  if(node.text==='log'&&arg.kind==='call'&&arg.text==='abs')return `(${differentiate(arg.args[0],variable)})/(${text(arg.args[0])})`;
  if(Object.hasOwn(chainRules,node.text))return `(${chainRules[node.text](text(arg))})*(${differentiate(arg,variable)})`;
 }
 if(node.kind!=='binary')throw Error();
 const a=text(node.left),b=text(node.right),da=differentiate(node.left,variable),db=differentiate(node.right,variable);
 if(node.text==='+'||node.text==='-')return `(${da})${node.text}(${db})`;
 if(node.text==='*')return `(${da})*(${b})+(${a})*(${db})`;
 if(node.text==='/')return `((${da})*(${b})-(${a})*(${db}))/(${b})^2`;
 if(a==='e')return `(${db})*e^(${b})`;
 if(!nerdamer(b).variables().includes(variable))return `(${b})*(${a})^((${b})-1)*(${da})`;
 throw Error();
}

function polynomial(source:string,variable:string,maxDegree:number){
 const normalized=nerdamer(source);
 if(!normalized.variables().includes(variable))return [normalized.text('fractions')];
 const vector=exact(`coeffs((${source}),${variable})`);
 if(!vector.startsWith('[')||!vector.endsWith(']'))return;
 const coefficients=vector.slice(1,-1).split(',');
 if(coefficients.length>maxDegree+1||coefficients.some(c=>nerdamer(c).variables().includes(variable)))return;
 const reconstructed=coefficients.map((c,k)=>`(${c})*${variable}^${k}`).join('+');
 if(nerdamer(`(${source})-(${reconstructed})`).expand().text('fractions')!=='0')return;
 return coefficients;
}

function quadratic(source:string,variable:string){
 const coefficients=polynomial(source,variable,2);
 if(!coefficients||coefficients.some(c=>nerdamer(c).variables().length))return;
 const [c,b='0',a='0']=coefficients;
 const number=(s:string)=>compileExpression(s,{})(0);
 const leading=number(a);
 if(!Number.isFinite(leading))return;
 if(!leading)return {a,b,c,leading,center:'0',height:c,roots:b==='0'?[]:[number(exact(`-(${c})/(${b})`))]};
 const center=exact(`-(${b})/(2*(${a}))`),height=exact(`(${c})-(${b})^2/(4*(${a}))`);
 const radius2=number(exact(`-(${height})/(${a})`));
 const h=number(center),radius=Math.sqrt(radius2);
 return {a,b,c,leading,center,height,roots:radius2<0?[]:[h-radius,h+radius]};
}

function factors(node:DisplayNode):DisplayNode[]{
 return node.kind==='binary'&&node.text==='*'?[...factors(node.left),...factors(node.right)]:[node];
}

function quadraticPrimitive(source:string,variable:string):Candidate|undefined{
 const parts=factors(parse(source));
 for(const factor of parts){
  const power=factor.kind==='binary'&&factor.text==='^'?exact(text(factor.right)):
   factor.kind==='call'&&factor.text==='sqrt'?'1/2':'';
  if(!/^(?:-1|1|3|5|7|9)\/2$/.test(power))continue;
  const q=text(factor.kind==='binary'?factor.left:factor.kind==='call'?factor.args[0]:factor);
  const info=quadratic(q,variable);
  if(!info?.leading||info.height==='0')continue;
  const {a,leading,center,height}=info;
  if(leading<0&&!(compileExpression(height,{})(0)>0))continue;
  const linear=polynomial(parts.filter(part=>part!==factor).map(part=>text(part)).join('*')||'1',variable,1);
  if(!linear)continue;
  const [constant,slope='0']=linear,u=exact(`${variable}-(${center})`),p=Number(power.split('/')[0])/2;
  let weight=exact(`(${constant})+(${slope})*(${center})`);
  const terms:string[]=[];
  const add=(coefficient:string,term:string)=>{if(coefficient!=='0')terms.push(`(${coefficient})*(${term})`);};
  const qPower=(p:number)=>p===.5?`sqrt(${q})`:`(${q})^(${2*p}/2)`;
  // Q = a u² + k. Differentiate Q^(p+1)/(2a(p+1)) for the u term.
  // For the rest, d(u Q^p) = (2p+1)Q^p - 2pk Q^(p-1).
  add(exact(`(${slope})/((${a})*${2*p+2})`),qPower(p+1));
  for(let order=p;order>=.5&&weight!=='0';order--){
   add(exact(`(${weight})/${2*order+1}`),`(${u})*${qPower(order)}`);
   weight=exact(`(${weight})*(${height})*${2*order}/${2*order+1}`);
  }
  // The remaining derivative is 1/√Q. Q>0 gives the real asin branch
  // for a<0. For a>0, d ln|√a u+√Q| = √a/√Q on each component.
  const scale=exact(`sqrt(${leading<0?`-(${a})`:a})`);
  const base=leading<0?`asin((${exact(`sqrt(-(${a})/(${height}))`)})*(${u}))`
   :`log((${scale})*(${u})+sqrt(${q}))`;
  add(exact(`(${weight})/(${scale})`),base);
  return {expression:terms.join('+')||'0',proved:true};
 }
}

function integrateLogByParts(source:string,variable:string):Candidate|undefined{
 const parts=factors(parse(source));
 const logarithm=parts.find((part):part is Extract<DisplayNode,{kind:'call'}>=>part.kind==='call'&&part.text==='log');
 if(!logarithm)return;
 const coefficients=polynomial(parts.filter(part=>part!==logarithm).map(part=>text(part)).join('*')||'1',variable,5);
 if(!coefficients)return;
 const u=exact(coefficients.map((c,k)=>`(${c})*${variable}^${k+1}/${k+1}`).join('+'));
 const remainder=`(${u})*(${differentiate(logarithm,variable)})`;
 const v=nerdamer.integrate(remainder,variable).text('fractions');
 return {expression:`(${u})*${text(logarithm)}-(${v})`};
}

function symbolicIdentity(source:string,primitive:string,variable:string){
 try{
  const derivative=differentiate(parse(primitive),variable);
  if(derivative.length>4200)return false;
  const remaining=nerdamer(`(${derivative})-(${source})`).expand().text('fractions');
  if(remaining==='0')return true;
  if(remaining.length>500)return false;
  const rewritten=text(parse(remaining),'trig-normalized');
  return nerdamer(rewritten).expand().text('fractions')==='0'||exact(`simplify(${remaining})`)==='0';
 }catch{return false;}
}

function domainLandmarks(source:string){
 const boundaries=new Set<number>(),seen=new Set<string>();
 function add(expression:string){
  if(boundaries.size>=24||seen.has(expression)||expression.length>110||!expression.includes('x'))return;
  seen.add(expression);
  try{for(const root of quadratic(expression,'x')?.roots??[])if(Number.isFinite(root))boundaries.add(root);}catch{/* No polynomial domain hint. */}
 }
 function visit(node:DisplayNode){
  if(node.kind==='call'){
   if(['sqrt','log','abs'].includes(node.text))add(text(node.args[0]));
   if(['asin','acos'].includes(node.text))for(const sign of ['+','-'])add(`${text(node.args[0])}${sign}1`);
   node.args.forEach(visit);
  }else if(node.kind==='binary'){
   if(node.text==='/')add(text(node.right));
   if(node.text==='^')add(text(node.left));
   visit(node.left);visit(node.right);
  }else if(node.kind==='negative'||node.kind==='factorial')visit(node.child);
 }
 try{visit(parse(casSource(source)));}catch{/* Sampling can still use ordinary points. */}
 return [...boundaries].sort((a,b)=>a-b);
}

function sampleVerification(source:string,primitive:string){
 const f=compileExpression(source,{}), F=compileExpression(primitive,{});
 const sourceBounds=compileCurveBounds(source),primitiveBounds=compileCurveBounds(primitive);
 const cuts=domainLandmarks(source),samples=[-32,-6.17,-2.71,-1.31,-.73,-.29,-.003,.004,.29,.73,1.31,2.71,6.17,32];
 for(let i=0;i<cuts.length-1;i++){
  const a=cuts[i],b=cuts[i+1];
  for(const ratio of [.19,.38,.62,.81])samples.push(a*(1-ratio)+b*ratio);
 }
 for(const [edge,direction] of [[cuts.at(0),-1],[cuts.at(-1),1]] as const){
  if(edge===undefined)continue;
  const step=Math.max(1,Math.abs(edge)*.125);
  for(const scale of [.008,.08,.28,1,3])samples.push(edge+direction*step*scale);
 }
 let matches=0,commonDomain=false;
 for(const x of new Set(samples)){
  const target=f(x);
  if(!Number.isFinite(target)||cuts.includes(x))continue;
  const distance=Math.min(Infinity,...cuts.map(cut=>Math.abs(x-cut)));
  let h=Math.min(3e-5*Math.max(1,Math.abs(x)),distance/12);
  for(let attempt=0;attempt<5&&x+h!==x;attempt++,h/=3){
   const left=x-h,right=x+h,nearLeft=x-h/2,nearRight=x+h/2;
   if(sourceBounds&&!sourceBounds(left,right).continuous||![f(left),f(nearLeft),f(nearRight),f(right)].every(Number.isFinite))continue;
   const bounds=primitiveBounds?.(left,right);
   if(bounds&&bounds.lo>bounds.hi)return {status:'mismatch',commonDomain} as const;
   const values=[F(left),F(nearLeft),F(x),F(nearRight),F(right)];
   if(!values.every(Number.isFinite)||bounds&&!bounds.continuous)continue;
   commonDomain=true;
   const coarse=(values[4]-values[0])/(right-left),fine=(values[3]-values[1])/(nearRight-nearLeft);
   const error=Math.abs(fine-coarse)+32*Number.EPSILON*Math.max(...values.map(Math.abs))/h;
   const tolerance=1e-12+2e-6*Math.abs(target);
   if(![coarse,fine,error].every(Number.isFinite))continue;
   if(Math.abs(fine-target)<=tolerance&&error<=tolerance){matches++;break;}
   if(Math.abs(fine-target)>tolerance+8*error)return {status:'mismatch',commonDomain} as const;
  }
 }
 return {status:matches>=3?'matched':'inconclusive',commonDomain} as const;
}

export function realAntiderivative(source:string,variable:string,constants:Record<string,number>,independent:readonly string[]=[]):{expression:string;verification:Verification}{
 const names=freeVariables(source,[]),parameters=names.filter(name=>name!==variable);
 if(names.includes('i'))throw Error('此模块只验证实原函数；含复数的积分需要另行确定分支。');
 const fixed=Object.fromEntries(parameters.map(name=>[name,constants[name]]).filter(([,value])=>Number.isFinite(value))) as Record<string,number>;
 const remaining=parameters.filter(name=>!Object.hasOwn(fixed,name));
 const unresolved=remaining.filter(name=>!independent.includes(name)||Object.hasOwn(constants,name));
 if(unresolved.length)throw Error(`请设置参数 ${unresolved.join('、')} 后验证实原函数。`);
 compileExpression(source);
 const scenarios=remaining.length?[1.37,-.68,2.41].map(value=>({...fixed,...Object.fromEntries(remaining.map((name,index)=>[name,value+.73*index]))})): [fixed];
 const mapped=(source:string,parameters:Record<string,number>)=>replaceVariables(substituteParameters(source,parameters),{[variable]:'x'});
 const sampledSources=scenarios.map(parameters=>mapped(source,parameters));
 const aliases=new Map([variable,...parameters].map((name,index)=>[name,`msintvar${index}`]));
 const integrationVariable=aliases.get(variable)!;
 const decode=(source:string)=>restoreInverseFunctionNames(source.replace(/\bmsintvar(\d+)\b/g,(_,index)=>[variable,...parameters][Number(index)]));
 let mismatch=false,unconfirmed=false;
 for(const attempt of new Set([source,substituteParameters(source,fixed)])){
  const encoded=casSource(attempt).replace(/\p{L}+/gu,token=>aliases.get(token)??token);
  let normalized:string|undefined;
  const normalizedSource=()=>normalized??=exact(encoded);
  const builders:Array<()=>Candidate|undefined>=[
   ()=>quadraticPrimitive(normalizedSource(),integrationVariable),
   ()=>integrateLogByParts(normalizedSource(),integrationVariable),
   ()=>({expression:nerdamer.integrate(encoded,integrationVariable).text('fractions')}),
  ];
  for(const build of builders)try{
    const candidate=build();if(!candidate)continue;
    const raw=candidate.expression;
    if(raw.length>1400||/\b(?:integrate|defint|diff|undefined|Infinity|i)\b/.test(raw))continue;
    const symbolic=!!candidate.proved||symbolicIdentity(encoded,raw,integrationVariable);
    const expression=decode(/\blog\(/.test(raw)?text(parse(raw),'real'):raw);
    if(freeVariables(expression,[]).some(name=>!aliases.has(name)))continue;
    const samples=scenarios.map((parameters,i)=>sampleVerification(sampledSources[i],mapped(expression,parameters)));
    if(samples.some(sample=>sample.status==='mismatch')){mismatch=true;continue;}
    if((symbolic&&samples.some(sample=>sample.commonDomain))||samples.some(sample=>sample.status==='matched'))return {expression,verification:symbolic?'symbolic':'sampled'};
    unconfirmed=true;
  }catch{/* Unsupported CAS expression or numerical evaluator. */}
 }
 if(mismatch)throw Error('已发现候选原函数与被积函数不一致，未能求得可用的解析结果。');
 if(unconfirmed)throw Error('得到候选原函数，但暂无法在实定义域内确认其正确性。');
 throw Error('当前算法未能求得可表示并验证的实原函数。');
}
