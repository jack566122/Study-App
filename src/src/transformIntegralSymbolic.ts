import nerdamer from 'nerdamer';
import {casNumber,evaluator,exact,expArgument,factors,parse,polynomial,splitTerms,stringify} from './transformExpression';
import {affine,containsSignal,edges,signalTerm} from './transformSignals';
import {TransformError} from './transformModel';
import type {DisplayNode} from './expressionDisplay';

export type IntegralBound = {value:number; text:string};
type Bounds = [IntegralBound, IntegralBound];
type Envelope = {coefficients:string[]; exponent:string[]; sign:number};
const mul=(a:string,b:string)=>`(${a})*(${b})`;

function tailPowers(pieces:Envelope[]){
 const groups=new Map<string,{linear:string;quadratic:string;coefficients:string[]}>();
 for(const {exponent:[constant,linear='0',quadratic='0'],coefficients,sign} of pieces){
  const key=linear+';'+quadratic;
  const group=groups.get(key)??{linear,quadratic,coefficients:[]};
  coefficients.forEach((c,i)=>{group.coefficients[i]=exact(`${group.coefficients[i]??'0'}+(${sign})*(${c})*exp(${constant})`);});
  groups.set(key,group);
 }
 return [...groups.values()].filter(g=>g.coefficients.some(c=>c!=='0')).map(g=>({real:evaluator(g.linear)(0).re,quadratic:casNumber(g.quadratic)}));
}

function expandEnvelope(body:string, sign:number):Envelope[]{
 return splitTerms(parse(nerdamer(body).expand().text('fractions'))).flatMap(term=>{
  const power:string[]=[], polynomialFactors:string[]=[];
  let oscillation:{phase:string; sine:boolean}|undefined;
  for(const factor of factors(term.node)){
   const argument=expArgument(factor);
   if(argument!==undefined){power.push(argument);continue;}
   if(factor.kind==='call' && ['sin','cos'].includes(factor.text) && !oscillation){
    const phase=stringify(factor.args[0]);
    polynomial(phase,'x',1);
    oscillation={phase,sine:factor.text==='sin'};
   }else polynomialFactors.push(stringify(factor));
  }
  const envelope=polynomialFactors.join('*')||'1';
  const exponent=power.join('+')||'0';
  const signed=term.sign*sign;
  if(!oscillation)return [{coefficients:polynomial(envelope,'x',6),exponent:polynomial(exponent,'x',2),sign:signed}];
  const {phase,sine}=oscillation;
  return [1,-1].map(direction=>({
   coefficients:polynomial(mul(envelope,sine?`${direction}/(2*i)`:'1/2'),'x',6),
   exponent:polynomial(`(${exponent})+(${direction})*i*(${phase})`,'x',2), sign:signed,
  }));
 });
}

function splitSupport(source:string,bounds:Bounds){
 const bound=(text:string)=>({text,value:casNumber(text)});
 return splitTerms(parse(source)).flatMap(({node,sign})=>{
  let [lo,hi]=bounds;
  let body=stringify(node);
  if(containsSignal(body)){
   const {signal,rest}=signalTerm(node);
   if(!signal||signal.text==='sinc')throw Error();
   const argument=stringify(signal.args[0]);
   const {rate}=affine(argument);
   if(!rate)throw Error();
   const [left,right]=edges(signal).map(bound);
   if(signal.text==='rect'||rate>0)lo=lo.value<left.value?left:lo;
   if(signal.text==='rect'||rate<0){const end=right??left;hi=hi.value>end.value?end:hi;}
   body=signal.text==='ramp'?mul(rest,argument):rest;
  }
  if(lo.value>=hi.value)return [];
  if(!/\babs\(/.test(body))return expandEnvelope(body,sign).map(envelope=>({lo,hi,...envelope}));
  const cuts=new Map<number,IntegralBound>();
  const absTerms=new Map<DisplayNode,ReturnType<typeof affine>>();
  const root=parse(body);
  function visit(node:DisplayNode){
   if(node.kind==='call'&&node.text==='abs'){
    const arg=affine(stringify(node.args[0])),point=bound(arg.center);
    absTerms.set(node,arg);
    if(arg.rate&&point.value>lo.value&&point.value<hi.value)cuts.set(point.value,point);
   }else if(node.kind==='call')node.args.forEach(visit);
   else if(node.kind==='binary'){visit(node.left);visit(node.right);}
   else if(node.kind==='factorial'||node.kind==='negative')visit(node.child);
  }
  visit(root);
  const limits=[lo,...[...cuts.values()].sort((a,b)=>a.value-b.value),hi];
  return limits.slice(1).flatMap((upper,i)=>{
   const lower=limits[i];
   function substitute(node:DisplayNode):DisplayNode{
    if(node.kind==='call'){
     const arg=absTerms.get(node);
     if(arg){
      const isNegative=arg.rate===0?casNumber(arg.offset)<0:arg.rate>0?upper.value<=casNumber(arg.center):lower.value>=casNumber(arg.center);
      return isNegative?{kind:'negative',text:'-',child:node.args[0]}:node.args[0];
     }
     return {...node,args:node.args.map(substitute)};
    }
    if(node.kind==='binary')return {...node,left:substitute(node.left),right:substitute(node.right)};
    if(node.kind==='factorial'||node.kind==='negative')return {...node,child:substitute(node.child)};
    return node;
   }
   return expandEnvelope(stringify(substitute(root)),sign).map(envelope=>({lo:lower,hi:upper,...envelope}));
  });
 });
}

export function symbolicTransformIntegral(source:string,bounds:Bounds,kind:'fourier'|'laplace',inverse=false){
 const pieces=splitSupport(source,bounds).filter(piece=>piece.coefficients.some(c=>c!=='0'));
 if(pieces.length>12)throw Error();
 let specialFunction:'erf'|undefined, hasRemovable=false;
 let minimum=-Infinity, maximum=Infinity;
 const leftPowers=tailPowers(pieces.filter(piece=>piece.lo.value===-Infinity));
 const rightPowers=tailPowers(pieces.filter(piece=>piece.hi.value===Infinity));
 if([...leftPowers,...rightPowers].some(p=>p.quadratic>0))throw new TransformError('divergent','积分不收敛：被积函数在无穷端按二次指数增长。');
 const leftRates=leftPowers.filter(p=>p.quadratic===0).map(p=>p.real),rightRates=rightPowers.filter(p=>p.quadratic===0).map(p=>p.real);
 if(kind==='laplace'){
  minimum=Math.max(-Infinity,...rightRates);maximum=Math.min(Infinity,...leftRates);
  if(minimum>=maximum)throw new TransformError('divergent','双边拉普拉斯积分的收敛域为空。');
 }else if(leftRates.some(rate=>rate<=0)||rightRates.some(rate=>rate>=0)){
  throw new TransformError('divergent','普通傅里叶积分不收敛；无穷端的指数或振荡项不衰减。');
 }
 const terms=pieces.map(({coefficients,exponent,lo,hi,sign})=>{
  const [constant,linear='0',quadratic='0']=exponent;
  const quadraticValue=casNumber(quadratic);
  const realRate=evaluator(linear)(0).re;
  if(!Number.isFinite(realRate))throw Error();
  const infiniteLeft=lo.value===-Infinity,infiniteRight=hi.value===Infinity;
  if(quadraticValue===0){
   // Canceled tails can be integrable even when the individual primitives are not.
   // Let the combined integrand fall back to quadrature in this case.
   if(kind==='laplace'?(infiniteLeft&&maximum>realRate)||(infiniteRight&&minimum<realRate):
    (infiniteLeft&&realRate<=0)||(infiniteRight&&realRate>=0))throw Error();
  }
  if(quadraticValue>0)throw Error();
  const kernel=kind==='laplace'?'-x':inverse?'i*x':'-i*x';
  const d=linear==='0'?kernel:exact(`(${linear})+${kernel}`);
  const moments:string[]=[];
  const endpoint=(n:number, at:IntegralBound)=>{
   if(!Number.isFinite(at.value))return '0';
   if(at.value===0)return n?'0':constant==='0'?'1':`exp(${constant})`;
   const t=`(${at.text})`, envelope=`exp((${constant})+(${d})*${t}+(${quadratic})*${t}^2)`;
   return n===0?envelope:mul(`${t}^${n}`,envelope);
  };
  const delta=(n:number)=>{
   const high=endpoint(n,hi),low=endpoint(n,lo);
   return low==='0'?high:high==='0'?`-(${low})`:`(${high}-${low})`;
  };
  if(quadraticValue<0){
   const a=exact(`-(${quadratic})`), root=a==='1'?'1':`sqrt(${a})`;
   const erf=(bound:IntegralBound)=>Number.isFinite(bound.value)?`erf(${root}*(${bound.text})-(${d})/(2*${root}))`:String(Math.sign(bound.value));
   specialFunction='erf';
   moments.push(`sqrt(pi)*exp((${constant})+(${d})^2/(4*(${a})))*(${erf(hi)}-(${erf(lo)}))/(2*${root})`);
   for(let n=1;n<coefficients.length;n++){
    const lower=n===1?'0':mul(String(n-1),moments[n-2]);
    moments.push(`(${lower}+${mul(d,moments[n-1])}-${delta(n-1)})/(2*(${a}))`);
   }
  }else{
   hasRemovable ||= !infiniteLeft&&!infiniteRight && (kind==='laplace'||realRate===0);
   moments.push(`${delta(0)}/(${d})`);
   for(let n=1;n<coefficients.length;n++)moments.push(`(${delta(n)}-${mul(String(n),moments[n-1])})/(${d})`);
  }
  const sum=coefficients.flatMap((c,n)=>c==='0'?[]:[c==='1'?`(${moments[n]})`:mul(c,moments[n])]).join('+');
  return sign===1?sum:`-(${sum})`;
 });
 let expression=terms.join('+')||'0';
 if(kind==='fourier'&&inverse)expression=`(${expression})/(2*pi)`;
 // The CAS can discard a leading minus when collecting reciprocal complex factors.
 if(!specialFunction&&!hasRemovable&&!/\bi\b/.test(expression))expression=exact(expression);
 return {expression,specialFunction,graphByIntegral:!!specialFunction||hasRemovable,
  note:hasRemovable?'表达式在可去奇点处取连续极限。':undefined,minimum,maximum};
}
