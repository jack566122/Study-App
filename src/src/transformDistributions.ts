import nerdamer from 'nerdamer';
import {affine,signalBreaks} from './transformSignals';
import {casNumber,evaluator,exact as casExact,expArgument,factors,parse,polynomial,publicExpression,splitTerms,stringify} from './transformExpression';
import {TransformError,type TransformImpulse,type TransformPV,type TransformRequest,type TransformResult,type TransformPoint} from './transformModel';
import type {DisplayNode} from './expressionDisplay';
import {diracNames} from './transformDistributionInput';

type Atom={location:string;weight:string;order:number};
type Mode={frequency:string;coefficients:string[]};
const hasDistribution=(text:string)=>/\b(?:dirac[a-z]*|pv)\(/.test(text);
const unsupported=(text:string):never=>{throw new TransformError('unsupported',text);};
const finite=(text:string)=>{const z=evaluator(text)(0);if(!Number.isFinite(z.re+z.im))throw Error('分布系数不是有限值。');return z;};
const substitute=(text:string,at:string)=>stringify(parse(text)).replace(/\bx\b/g,`(${at})`);
// Shield exponentials from the CAS's negative-coefficient/power rewrite. In
// particular -exp(i*x) must never become (-e)^(i*x), which changes its branch.
function protectedCAS(text:string){
 const exponentials:string[]=[];
 function encode(node:DisplayNode):string{
  const exponent=expArgument(node);
  if(exponent!==undefined){
   if(casExact(exponent)==='0')return '1';
   let index=exponentials.indexOf(exponent);if(index<0){index=exponentials.length;exponentials.push(exponent);}
   return `msdist${index}`;
  }
  if(node.kind==='binary')return `(${encode(node.left)}${node.text}${encode(node.right)})`;
  if(node.kind==='negative')return `(-(${encode(node.child)}))`;
  if(node.kind==='call')return `${node.text}(${node.args.map(encode).join(',')})`;
  if(node.kind==='factorial')return `(${encode(node.child)})!`;
  return node.text;
 }
 const encoded=encode(parse(text));
 const restore=(value:string)=>value.replace(/\bmsdist(\d+)\b/g,(_,index)=>`(exp(${exponentials[Number(index)]}))`);
 return {encoded,restore};
}
function exact(text:string){
 const {encoded,restore}=protectedCAS(text);return restore(casExact(encoded));
}
function productFactors(node:DisplayNode):DisplayNode[]{
 if(node.kind==='binary'&&node.text==='*')return [...productFactors(node.left),...productFactors(node.right)];
 if(node.kind==='binary'&&node.text==='/'&&!/\bx\b/.test(stringify(node.right)))return [...productFactors(node.left),parse(`1/(${stringify(node.right)})`)];
 return factors(node);
}
const binomial=(n:number,k:number)=>{let value=1;for(let i=1;i<=k;i++)value=value*(n-i+1)/i;return value;};
function terms(node:DisplayNode):string[]{
 if(node.kind==='binary'&&node.text==='*'){
  const a=terms(node.left),b=terms(node.right);if(a.length*b.length>64)unsupported('分布表达式项数过多，请分项计算。');
  return a.flatMap(left=>b.map(right=>`(${left})*(${right})`));
 }
 if(node.kind==='binary'&&(node.text==='+'||node.text==='-'))return [...terms(node.left),...terms(node.right).map(text=>node.text==='-'?`-(${text})`:text)];
 if(node.kind==='negative')return terms(node.child).map(text=>`-(${text})`);
 return [stringify(node)];
}
function impulseParts(node:DisplayNode){
 const parts=productFactors(node),calls=parts.filter((n):n is Extract<DisplayNode,{kind:'call'}>=>n.kind==='call'&&diracNames.includes(n.text));
 if(!calls.length)return;
 if(calls.length!==1)unsupported('连续冲激的乘积没有通用定义，当前不支持。');
 const call=calls[0],order=diracNames.indexOf(call.text),rest=parts.filter(n=>n!==call).map(stringify).join('*')||'1';
 if(hasDistribution(rest)||/\b(?:step|rect|ramp)\(/.test(rest)||order>8)unsupported('冲激乘积或不光滑乘子暂不支持。');
 if(order&&/\b(?:abs|floor|ceil|sign)\(/.test(rest))unsupported('冲激导数要求可验证的光滑乘子。');
 const arg=affine(stringify(call.args[0]));
 if(!arg.rate){if(casNumber(arg.offset)!==0)return [] as Atom[];unsupported('δ(0) 不能定义关于输入变量的连续分布。');}
 const atoms:Atom[]=[];
 let derivative=rest;
 for(let j=0;j<=order;j++){
  const value=exact(substitute(derivative,arg.center));finite(value);
  const weight=exact(`(${(-1)**j*binomial(order,j)})*(${value})/(abs(${arg.slope})*(${arg.slope})^${order})`);
  if(weight!=='0')atoms.push({location:arg.center,weight,order:order-j});
  derivative=nerdamer.diff(derivative,'x').text('fractions');
 }
 return atoms;
}
/** Polynomial envelopes times bounded exponential modes, derived by trig identities. */
function modes(text:string):Mode[]{
 return splitTerms(parse(text)).flatMap(({node,sign})=>{
  let variants=[{factors:[] as string[],exponent:'0',weight:String(sign)}];
  for(const part of productFactors(node)){
   const exponent=expArgument(part);
   if(exponent!==undefined){variants=variants.map(v=>({...v,exponent:`(${v.exponent})+(${exponent})`}));continue;}
   if(part.kind==='call'&&['sin','cos'].includes(part.text)){
    const argument=stringify(part.args[0]);affine(argument);
    variants=variants.flatMap(v=>[1,-1].map(direction=>({...v,exponent:`(${v.exponent})+(${direction}*i*(${argument}))`,weight:`(${v.weight})*(${part.text==='cos'?'1/2':`${direction}/(2*i)`})`})));
   }else variants=variants.map(v=>({...v,factors:[...v.factors,stringify(part)]}));
   if(variants.length>32)throw Error('展开项数过多。');
  }
  return variants.map(v=>{
   const [offset,slope='0']=polynomial(v.exponent,'x',1),z=finite(slope);
   if(z.re!==0)throw Error('指数模式不是有界纯振荡。');
   const frequency=exact(`(${slope})/i`);casNumber(frequency);
   return {frequency,coefficients:polynomial(v.factors.join('*')||'1','x',8).map(c=>exact(`(${v.weight})*exp(${offset})*(${c})`))};
  });
 });
}
function mergeAtoms(atoms:Atom[]):TransformImpulse[]{
 const sums=new Map<string,Atom>();
 for(const atom of atoms){const location=exact(atom.location),key=location+':'+atom.order,previous=sums.get(key);
  sums.set(key,{...atom,location,weight:exact(`(${previous?.weight??'0'})+(${atom.weight})`)});
 }
 return [...sums.values()].filter(a=>a.weight!=='0').map(a=>({...a,position:casNumber(a.location),...finite(a.weight)}));
}
const atomText=(atom:Atom)=>`(${atom.weight})*${diracNames[atom.order]}(x-(${atom.location}))`;
const combine=(regular:string,atoms:Atom[],pv:TransformPV[])=>[regular,...atoms.map(atomText),...pv.map(v=>`pv(${v.expression})`)].filter(s=>s!=='0').join('+')||'0';

export function generalizedTransform(source:string,request:TransformRequest,bounds:[number,number],operations:{regular:(source:string)=>TransformResult;sample:(expression:string,breaks:number[],input?:boolean)=>TransformPoint[]}):TransformResult|undefined{
 const fourier=request.kind==='fourier',laplace=request.kind==='laplace',inverse=request.inverse;
 const full=bounds[0]===-Infinity&&bounds[1]===Infinity;
 if(!fourier&&!laplace)return;
 if(laplace&&inverse&&hasDistribution(source))unsupported('拉普拉斯逆变换请输入变换域中的解析表达式；直接在 s 平面输入 Dirac 或 PV 分布暂不支持。');
 if(!full&&fourier&&!hasDistribution(source))return;
 let handled=false;
 const impulses:Atom[]=[],inputAtoms:Atom[]=[],pvs:TransformPV[]=[],inputPV:TransformPV[]=[],regular:string[]=[],deferred:string[]=[],inputRegular:string[]=[],conditions:string[]=[];
 const include=(at:string)=>{const value=casNumber(at);if(laplace)return request.sidedness==='two-sided'||value>=0;
  if(value===bounds[0]||value===bounds[1])unsupported('冲激恰在有限积分端点上，请明确端点约定后调整区间。');
  return value>bounds[0]&&value<bounds[1];};
 for(const text of terms(parse(source))){
  for(const {node,sign} of splitTerms(parse(text))){
   const body=stringify(node),atoms=impulseParts(node);
   if(atoms){
    handled=true;
    for(const atom of atoms){
     const weighted={...atom,weight:exact(`(${sign})*(${atom.weight})`)};inputAtoms.push(weighted);
     if(!include(atom.location))continue;
     regular.push(`(${weighted.weight})*(${fourier?'i*x':'x'})^${atom.order}*exp(${fourier?'-i*':'-'}x*(${atom.location}))`);
    }
    continue;
   }
   const parts=productFactors(node),pvCalls=parts.filter((p):p is Extract<DisplayNode,{kind:'call'}>=>p.kind==='call'&&p.text==='pv');
   if(pvCalls.length){
    if(!fourier||!full||pvCalls.length!==1)unsupported('当前仅支持全轴傅里叶变换中的简单主值分布。');
    const rest=parts.filter(p=>p!==pvCalls[0]).map(stringify).join('*')||'1',argument=exact(`(${sign})*(${rest})*(${stringify(pvCalls[0].args[0])})`);
    try{
     const protectedArgument=protectedCAS(argument);
     const expression=nerdamer(protectedArgument.encoded) as unknown as {numerator:()=>{text:(f:string)=>string};denominator:()=>{text:(f:string)=>string}};
     const [offset,slope='0']=polynomial(protectedArgument.restore(expression.denominator().text('fractions')),'x',1),location=exact(`-(${offset})/(${slope})`),center=casNumber(location);
     if(slope==='0')throw Error();
     for(const mode of modes(protectedArgument.restore(expression.numerator().text('fractions')))){
      if(mode.coefficients.length>1)throw Error();
      const coefficient=exact(`i*(${mode.coefficients[0]})/(${slope})`);
      regular.push(`(${coefficient})*pi*(1-2*step(x-(${mode.frequency})))*exp(-i*(x-(${mode.frequency}))*(${location}))`);
     }
     inputPV.push({expression:argument,singularities:[center]});handled=true;continue;
    }catch{unsupported('当前主值算法支持平移简单极点及纯振荡乘子；此主值表达式暂不支持。');}
   }
   if(hasDistribution(body))unsupported('当前不支持此分布的嵌套、乘积或非线性组合。');
   if(laplace&&inverse){
    try{
     const [offset,slope='0']=polynomial(factors(node).map(expArgument).filter(s=>s!==undefined).join('+')||'0','x',1),rate=casNumber(slope);
     const rest=parts.filter(p=>expArgument(p)===undefined).map(stringify).join('*')||'1',coefficients=polynomial(rest,'x',8);
     if(request.sidedness!=='two-sided'&&rate>0)unsupported('单边拉普拉斯逆变换不支持负时间的超前冲激。');
     coefficients.forEach((c,k)=>{if(c!=='0')impulses.push({location:exact(`-(${slope})`),weight:exact(`(${sign})*exp(${offset})*(${c})`),order:k});});
     inputRegular.push(`(${sign})*(${body})`);handled=true;continue;
    }catch(error){if(error instanceof TransformError)throw error;}
   }
   if(fourier&&full){
    const step=parts.find((p):p is Extract<DisplayNode,{kind:'call'}>=>p.kind==='call'&&p.text==='step');
    const rest=parts.filter(p=>p!==step).map(stringify).join('*')||'1';
    let list:Mode[]|undefined;
    try{list=modes(rest);}catch{/* The existing ordinary solver handles damped signals. */}
    if(list){
     if(step){
      const arg=affine(stringify(step.args[0]));
      if(!arg.rate){deferred.push(`(${sign})*(${body})`);continue;}
      if(list.some(mode=>mode.coefficients.length>1))unsupported('多项式乘阶跃需要更高阶有限部分分布，当前暂不支持。');
      for(const mode of list){
       const coefficient=exact(`(${sign})*(${mode.coefficients[0]})`);
       impulses.push({location:mode.frequency,weight:exact(`pi*(${coefficient})`),order:0});
       pvs.push({expression:exact(`(${Math.sign(arg.rate)})*(${coefficient})*exp(-i*(x-(${mode.frequency}))*(${arg.center}))/(i*(x-(${mode.frequency})))`),singularities:[casNumber(mode.frequency)]});
      }
     }else for(const mode of list)mode.coefficients.forEach((c,k)=>{if(c!=='0')impulses.push({location:mode.frequency,weight:exact(`(${sign})*2*pi*i^${k}*(${c})`),order:k});});
     inputRegular.push(`(${sign})*(${body})`);handled=true;continue;
    }
   }
   deferred.push(`(${sign})*(${body})`);
  }
 }
 if(!handled)return;
 for(const term of deferred){
  const result=operations.regular(term);
  if(result.expression===undefined||result.method!=='exact')return unsupported('广义谱与此数值连续部分的组合暂不支持，请分项计算。');
  regular.push(result.expression);inputRegular.push(term);if(result.condition)conditions.push(result.condition);
 }
 let lowerROC=-Infinity,upperROC=Infinity;
 if(laplace&&!inverse){
  for(const condition of conditions)for(const match of condition.matchAll(/Re\([^()]+\)\s*([<>])\s*([^，；;,]+)/g)){
   const bound=casNumber(match[2].trim());if(match[1]==='>')lowerROC=Math.max(lowerROC,bound);else upperROC=Math.min(upperROC,bound);
  }
  if(lowerROC>=upperROC)throw new TransformError('divergent','拉普拉斯各项的收敛域没有交集，不能得到该定义下的变换。');
 }
 let regularExpression=exact(regular.join('+')||'0');
 if(fourier&&inverse){
  regularExpression=exact(`(${substitute(regularExpression,'-x')})/(2*pi)`);
  impulses.forEach(atom=>{atom.location=exact(`-(${atom.location})`);atom.weight=exact(`(${(-1)**atom.order})*(${atom.weight})/(2*pi)`);});
  pvs.forEach(pv=>{pv.expression=exact(`(${substitute(pv.expression,'-x')})/(2*pi)`);pv.singularities=pv.singularities.map(x=>-x);});
 }
 if(pvs.length){const expression=exact(pvs.map(p=>`(${p.expression})`).join('+')),singularities=[...new Set(pvs.flatMap(p=>p.singularities))];pvs.splice(0,pvs.length,...(expression==='0'?[]:[{expression,singularities}]));}
 const merged=mergeAtoms(impulses),inputs=mergeAtoms(inputAtoms);
 const distribution={regularExpression,impulses:merged,principalValues:pvs,inputImpulses:inputs,inputPrincipalValues:inputPV};
 const expression=publicExpression(combine(regularExpression,merged,pvs),request.target);
 const graph=request.graph!==false,curve=exact([regularExpression,...pvs.map(v=>`(${v.expression})`)].join('+'));
 const inputCurve=exact([inputRegular.join('+')||'0',...inputPV.map(v=>`(${v.expression})`)].join('+'));
 const real=laplace&&!inverse&&request.output?casNumber(request.output.real??'1'):undefined;
 const inROC=real===undefined||real>lowerROC&&real<upperROC;
 const samples=graph&&curve!=='0'&&inROC?operations.sample(curve,[...signalBreaks(curve),...pvs.flatMap(v=>v.singularities)]):undefined;
 const inputSamples=graph&&inputCurve!=='0'?operations.sample(inputCurve,[...signalBreaks(inputCurve),...inputPV.flatMap(v=>v.singularities)],true):undefined;
 return {method:'exact',meaning:pvs.length||inputPV.length?'principal-value':'generalized',expression,distribution,samples,inputSamples,
  condition:conditions.join('；')||(laplace&&!inverse?`适用于所有复数 ${request.target}（全平面）`:undefined),
  note:[fourier?'按温和分布意义解释。':!inverse&&request.sidedness!=='two-sided'?'单边拉普拉斯以 0⁻ 为起点，包含原点冲激。':'连续冲激按 Dirac 分布解释。',pvs.length||inputPV.length?'PV 表示柯西主值，不可按普通反常积分或在奇点代入求值。':'',!inROC?'所选截面不在收敛域内，未生成数值图像。':''].filter(Boolean).join(' ')};
}
