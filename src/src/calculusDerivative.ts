import nerdamer from 'nerdamer';
import {canonicalExpression,expressionTokens,freeVariables,isLetter} from './expression';
import {parseDisplayExpression,displayPrecedence,type DisplayNode as Node} from './expressionDisplay';
import {compileExpression} from './math';
import {compileCurveBounds} from './curveBounds';
import {replaceVariables,substituteParameters} from './calculusInput';

export type DerivativeCheck='consistent'|'inconclusive'|'inconsistent';
export class DerivativeError extends Error {
 constructor(readonly code:'unsupported'|'resource'|'domain'|'inconsistent',message:string){super(message);}
}
const atom=(text:string):Node=>({kind:'atom',text});
const zero=atom('0'),one=atom('1');
const is=(node:Node,text:string)=>node.kind==='atom'&&node.text===text;
const neg=(child:Node):Node=>is(child,'0')?zero:child.kind==='negative'?child.child:{kind:'negative',text:'-',child};
function binary(text:string,left:Node,right:Node):Node{
 if(text==='+'||text==='-'){if(is(right,'0'))return left;if(is(left,'0'))return text==='+'?right:neg(right);}
 if(text==='*'){if(is(left,'0')||is(right,'0'))return zero;if(is(left,'1'))return right;if(is(right,'1'))return left;}
 if(text==='/'){if(is(left,'0'))return zero;if(is(right,'1'))return left;}
 if(text==='^'){if(is(right,'0'))return one;if(is(right,'1')||is(left,'1'))return left;}
 return {kind:'binary',text,left,right};
}
const call=(text:string,...args:Node[]):Node=>({kind:'call',text,args});

function text(node:Node):string{
 if(node.kind==='atom')return node.text;
 if(node.kind==='call')return `${node.text}(${node.args.map(text).join(',')})`;
 if(node.kind==='negative')return `-${displayPrecedence(node.child)<3?`(${text(node.child)})`:text(node.child)}`;
 if(node.kind==='factorial')return `(${text(node.child)})${node.text}`;
 const level=displayPrecedence(node),left=displayPrecedence(node.left)<level||node.text==='^'&&displayPrecedence(node.left)===level?`(${text(node.left)})`:text(node.left);
 const grouped=displayPrecedence(node.right)<level||displayPrecedence(node.right)===level&&['-','/'].includes(node.text);
 return `${left}${node.text}${grouped?`(${text(node.right)})`:text(node.right)}`;
}
function parse(source:string):Node{
 const tokens=source.match(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*|[(),!+*/^-]/gu)??[];
 if(tokens.length>6000||tokens.join('')!==source)throw new DerivativeError('resource','求导表达式超出本轮计算预算，请降低阶数或简化函数。');
 return parseDisplayExpression(tokens,true);
}
const rational=(value:number)=>parse(String(value));
const sum=(nodes:Node[])=>nodes.reduce((a,b)=>binary('+',a,b),zero);
const product=(nodes:Node[])=>nodes.reduce((a,b)=>binary('*',a,b),one);

type Fraction=[number,number];
function fraction(node:Node):Fraction|undefined{
 const reduce=(p:number,q:number):Fraction|undefined=>{
  if(!Number.isSafeInteger(p)||!Number.isSafeInteger(q)||!q)return;
  let a=Math.abs(p),b=Math.abs(q);while(b){const r=a%b;a=b;b=r;}
  return [p/(a||1)*Math.sign(q),Math.abs(q)/(a||1)];
 };
 if(node.kind==='atom'&&/^\d+(?:\.\d+)?$/.test(node.text)){
  const decimals=node.text.split('.')[1]?.length??0;return reduce(Number(node.text.replace('.','')),10**decimals);
 }
 if(node.kind==='negative'){const value=fraction(node.child);return value?[-value[0],value[1]]:undefined;}
 if(node.kind!=='binary')return;
 const a=fraction(node.left),b=fraction(node.right);if(!a||!b)return;
 return node.text==='+'?reduce(a[0]*b[1]+b[0]*a[1],a[1]*b[1]):node.text==='-'?reduce(a[0]*b[1]-b[0]*a[1],a[1]*b[1]):node.text==='*'?reduce(a[0]*b[0],a[1]*b[1]):node.text==='/'?reduce(a[0]*b[1],a[1]*b[0]):undefined;
}
function realPower(base:Node,exponent:Node):Node{
 const outer=fraction(exponent);
 if(outer&&base.kind==='call'&&base.text==='abs'&&outer[0]%2===0&&outer[1]%2===1)return binary('^',base.args[0],exponent);
 if(outer&&base.kind==='binary'&&base.text==='^'){
  const inner=fraction(base.right),combined=inner?fraction(binary('*',base.right,exponent)):undefined;
  if(inner&&combined){
   // Even roots of even powers lose the sign of the base. Keep |u| unless
   // the resulting real power is already even. Odd roots preserve the sign.
   const unsigned=outer[1]%2===0&&inner[0]%2===0&&inner[1]%2===1&&!(combined[0]%2===0&&combined[1]%2===1);
   return realPower(unsigned?call('abs',base.left):base.left,binary('/',rational(combined[0]),atom(String(combined[1]))));
  }
 }
 return binary('^',base,exponent);
}

// Functions with more than one argument are lowered structurally, never by
// replacing user text. Inverse names retain the public arcsin convention.
function normalize(node:Node):Node{
 if(node.kind==='negative')return neg(normalize(node.child));
 if(node.kind==='binary'){const a=normalize(node.left),b=normalize(node.right);return node.text==='^'?realPower(a,b):binary(node.text,a,b);}
 if(node.kind!=='call')return node;
 const args=node.args.map(normalize),[a,b]=args;
 if(node.text==='sqrt'||node.text==='cbrt')return realPower(a,parse(node.text==='sqrt'?'1/2':'1/3'));
 if(node.text==='root'||node.text==='pow')return realPower(a,node.text==='root'?binary('/',one,b):b);
 if(node.text==='log'||node.text==='log2'||node.text==='log10')return binary('/',call('ln',a),call('ln',b??atom(node.text==='log2'?'2':'10')));
 if(node.text==='hypot')return binary('^',sum(args.map(n=>binary('^',n,atom('2')))),parse('1/2'));
 if(node.text==='min'||node.text==='max')return args.slice(1).reduce((left,right)=>binary('/',binary(node.text==='min'?'-':'+',binary('+',left,right),call('abs',binary('-',left,right))),atom('2')),a);
 return call(node.text,...args);
}

const outerRules:Record<string,string>={
 sin:'cos(q)',cos:'-sin(q)',tan:'1/cos(q)^2',cot:'-1/sin(q)^2',sec:'sec(q)*tan(q)',csc:'-csc(q)*cot(q)',
 exp:'exp(q)',ln:'1/q',sinh:'cosh(q)',cosh:'sinh(q)',tanh:'1/cosh(q)^2',coth:'-1/sinh(q)^2',sech:'-sech(q)*tanh(q)',csch:'-csch(q)*coth(q)',
 arcsin:'1/(1-q^2)^(1/2)',arccos:'-1/(1-q^2)^(1/2)',arctan:'1/(1+q^2)',arccot:'-1/(1+q^2)',
 arcsec:'1/(abs(q)*(q^2-1)^(1/2))',arccsc:'-1/(abs(q)*(q^2-1)^(1/2))',
 arcsinh:'1/(1+q^2)^(1/2)',arccosh:'1/(q-1)^(1/2)/(q+1)^(1/2)',arctanh:'1/(1-q^2)',abs:'q/abs(q)',
 sign:'0',floor:'0',ceil:'0',round:'0',trunc:'0',
};
function substitute(node:Node,value:Node):Node{
 if(node.kind==='atom')return node.text==='q'?value:node;
 if(node.kind==='binary')return binary(node.text,substitute(node.left,value),substitute(node.right,value));
 if(node.kind==='negative')return neg(substitute(node.child,value));
 if(node.kind==='call')return call(node.text,...node.args.map(n=>substitute(n,value)));
 return node;
}
const rules=Object.fromEntries(Object.entries(outerRules).map(([key,value])=>[key,parse(value)]));

function differentiator(variable:string){
 const dependency=new WeakMap<Node,boolean>(),memo=new WeakMap<Node,Node>();let visits=0;
 function depends(node:Node):boolean{
  const cached=dependency.get(node);if(cached!==undefined)return cached;
  const result=node.kind==='atom'?node.text===variable:node.kind==='binary'?depends(node.left)||depends(node.right):node.kind==='call'?node.args.some(depends):depends(node.child);
  dependency.set(node,result);return result;
 }
 function derive(node:Node):Node{
  const cached=memo.get(node);if(cached)return cached;
  if(++visits>12000)throw new DerivativeError('resource','本轮求导运算量过大，请降低阶数或简化函数。');
  if(!depends(node))return zero;
  let result:Node;
  if(node.kind==='atom')result=one;
  else if(node.kind==='negative')result=neg(derive(node.child));
  else if(node.kind==='binary'){
   const {left:a,right:b}=node,da=derive(a),db=derive(b);
   if(node.text==='+'||node.text==='-')result=binary(node.text,da,db);
   else if(node.text==='*')result=binary('+',binary('*',da,b),binary('*',a,db));
   else if(node.text==='/')result=binary('/',binary('-',binary('*',da,b),binary('*',a,db)),binary('^',b,atom('2')));
   else if(!depends(b))result=product([b,binary('^',a,binary('-',b,one)),da]);
   else if(!depends(a))result=product([node,is(a,'e')?one:call('ln',a),db]);
   else result=binary('*',node,binary('+',binary('*',db,call('ln',a)),binary('/',binary('*',b,da),a)));
  }else if(node.kind==='call'&&node.text==='atan2'){
   const [a,b]=node.args;result=binary('/',binary('-',binary('*',b,derive(a)),binary('*',a,derive(b))),sum([binary('^',a,atom('2')),binary('^',b,atom('2'))]));
  }else if(node.kind==='call'&&node.args.length===1&&Object.hasOwn(rules,node.text))result=binary('*',substitute(rules[node.text],node.args[0]),derive(node.args[0]));
  else throw new DerivativeError('unsupported',`当前符号求导尚不支持含变量的 ${node.kind==='call'?node.text:'阶乘'}；这不表示导数不存在。`);
  memo.set(node,result);return result;
 }
 return derive;
}

// Only rational algebra reaches the CAS. Calls, general powers and fractional
// powers are opaque atoms: neither the buggy sqrt differentiator nor branch-
// changing power/exponential simplifications are used in this path.
function algebra(node:Node):Node{
 const opaque=new Map<string,string>(),values:Node[]=[],names=new Map<string,string>();
 function mask(n:Node){const key=text(n);let name=opaque.get(key);if(!name){name=`msderatom${values.length}`;opaque.set(key,name);values.push(n);}return name;}
 function encode(n:Node):string{
  if(n.kind==='atom'){
   if(isLetter(n.text)&&n.text!=='e'){if(!names.has(n.text))names.set(n.text,`msdervar${names.size}`);return names.get(n.text)!;}return n.text;
  }
  if(n.kind==='negative')return `(-(${encode(n.child)}))`;
  if(n.kind!=='binary')return mask(n);
  if(n.text==='^'&&!(n.right.kind==='atom'&&/^\d+$/.test(n.right.text)))return mask(n);
  return `(${encode(n.left)}${n.text}${encode(n.right)})`;
 }
 const encoded=encode(node);
 if(encoded.length>18000)throw new DerivativeError('resource','求导结果超出本轮化简预算，请降低阶数。');
 let reduced=nerdamer(encoded).text('fractions');
 if(reduced.length<2000&&reduced.includes('^(-'))try{
  const quotient=nerdamer(`rationalize(${reduced})`).text('fractions');
  if(quotient.length<4000&&nerdamer(`rationalize((${quotient})-(${reduced}))`).text('fractions')==='0')reduced=quotient;
 }catch{/* Leave expressions outside the rationalization budget unchanged. */}
 // Factor the rational coefficient after collecting a shared radical power.
 // Fractional powers/calls remain opaque here, so this cannot flatten their
 // branches. Keep the existing expression if factoring is unsupported.
 if(reduced.length<2000&&/[+-]/.test(reduced))try{
  const factored=nerdamer(`factor(${reduced})`).text('fractions');
  if(factored.length<=reduced.length+8&&nerdamer(`(${factored})-(${reduced})`).expand().text('fractions')==='0')reduced=factored;
 }catch{/* Rational simplification is still an exact usable result. */}
 const result=parse(reduced);
 const variables=Object.fromEntries([...names].map(([key,value])=>[value,key]));
 function restore(n:Node):Node{
  if(n.kind==='atom')return /^msderatom\d+$/.test(n.text)?values[Number(n.text.slice(9))]:atom(variables[n.text]??n.text);
  if(n.kind==='negative')return neg(restore(n.child));
  if(n.kind==='binary')return binary(n.text,restore(n.left),restore(n.right));
  throw new DerivativeError('unsupported','代数化简产生了当前实函数求导无法确认的表达式。');
 }
 return restore(result);
}
function constantValue(node:Node):number|undefined{
 if(node.kind==='atom')return /^\d/.test(node.text)?Number(node.text):undefined;
 if(node.kind==='negative'){const n=constantValue(node.child);return n===undefined?undefined:-n;}
 if(node.kind==='binary'){
  const a=constantValue(node.left),b=constantValue(node.right);if(a===undefined||b===undefined)return;
  return node.text==='+'?a+b:node.text==='-'?a-b:node.text==='*'?a*b:node.text==='/'?a/b:a**b;
 }
}
function simplify(node:Node):Node{
 const memo=new WeakMap<Node,Node>();
 function walk(n:Node):Node{
  const cached=memo.get(n);if(cached)return cached;
  let result=n;
  if(n.kind==='negative')result=neg(walk(n.child));
  else if(n.kind==='call')result=call(n.text,...n.args.map(walk));
  else if(n.kind==='binary'){
   const a=walk(n.left),b=walk(n.right);result=binary(n.text,a,b);
   if(n.text==='^'){
    const value=constantValue(b);
    if(value!==undefined&&Number.isFinite(value))result=binary('^',a,algebra(b));
   }
   if(n.text==='+'||n.text==='-')result=collect(result,false);
  }
  memo.set(n,result);return result;
 }
 // Factor shared noninteger powers before rational algebra. For example,
 // -Q^(-1/2)-x² Q^(-3/2) = Q^(-3/2)(-Q-x²). Q's subtree is kept intact.
 function terms(n:Node):Node[]{
  if(n.kind==='binary'&&n.text==='+')return [...terms(n.left),...terms(n.right)];
  if(n.kind==='binary'&&n.text==='-')return [...terms(n.left),...terms(n.right).map(neg)];
  return [n];
 }
 function factors(n:Node):Node[]{
  if(n.kind==='binary'&&n.text==='*')return [...factors(n.left),...factors(n.right)];
  if(n.kind==='negative')return [neg(one),...factors(n.child)];return [n];
 }
 function collect(reduced:Node,final=true):Node{
 const pieces=terms(reduced).map(factors);
 if(pieces.length>1){
  for(const factor of pieces[0])if(factor.kind==='binary'&&factor.text==='^'){
   const exponent=constantValue(factor.right),key=text(factor.left);if(exponent===undefined||Number.isInteger(exponent))continue;
   const shared=pieces.map(list=>list.find(n=>n.kind==='binary'&&n.text==='^'&&text(n.left)===key&&constantValue(n.right)!==undefined)) as (Extract<Node,{kind:'binary'}>|undefined)[];
   if(shared.some(n=>!n))continue;
   const smallest=shared.reduce((a,b)=>constantValue(a!.right)!<constantValue(b!.right)!?a:b)!;
   const rest=pieces.map((list,i)=>product(list.map(n=>n===shared[i]?binary('^',factor.left,algebra(binary('-',shared[i]!.right,smallest.right))):n)));
   return algebra(binary('*',smallest,algebra(sum(rest))));
  }
 }
 return final?algebra(reduced):reduced;
 }
 return collect(walk(node));
}

function readable(node:Node):Node{
 if(node.kind==='negative')return neg(readable(node.child));
 if(node.kind==='call')return call(node.text,...node.args.map(readable));
 if(node.kind!=='binary')return node;
 const a=readable(node.left),b=readable(node.right),exponent=constantValue(b);
 if(node.text==='^'&&exponent===.5)return call('sqrt',a);
 if(node.text==='^'&&exponent!==undefined&&exponent<0)return binary('/',one,readable(binary('^',a,algebra(neg(b)))));
 if(node.text==='*'){
  if(a.kind==='binary'&&a.text==='/'&&b.kind==='binary'&&b.text==='/')return binary('/',binary('*',a.left,b.left),binary('*',a.right,b.right));
  if(a.kind==='binary'&&a.text==='/')return binary('/',binary('*',a.left,b),a.right);
  if(b.kind==='binary'&&b.text==='/')return binary('/',binary('*',a,b.left),b.right);
 }
 if(node.text==='/'&&a.kind==='binary'&&a.text==='/')return binary('/',a.left,binary('*',a.right,b));
 return binary(node.text,a,b);
}

/** Independent numerical evidence; inconclusive sampling never disproves rules. */
export function checkDerivativeStep(before:string,after:string,variable:string,constants:Record<string,number>={},domain=before):DerivativeCheck{
 const names=freeVariables(before,[]).filter(n=>n!==variable),parameters={...Object.fromEntries(names.map(n=>[n,1.37])),...constants};
 const mapped=(s:string)=>replaceVariables(substituteParameters(s,Object.fromEntries(Object.entries(parameters).filter(([key])=>key!==variable))),{[variable]:'x'});
 const previous=mapped(before),candidate=mapped(after),original=mapped(domain),f=compileExpression(previous),g=compileExpression(candidate),source=compileExpression(original);
 const previousBounds=compileCurveBounds(previous),bounders=[previousBounds,compileCurveBounds(original)].filter(b=>!!b);
 const candidateBounds=compileCurveBounds(candidate);
 const landmarks=(expressionTokens(original).filter(t=>/^\d/.test(t)).map(Number).filter(n=>Number.isFinite(n)&&Math.abs(n)>2&&Math.abs(n)<1e12)).slice(0,12);
 const points=new Set([-2.13,-.73,.29,1.31,2.71,0,.5,-.5,1,-1,2,-2,...landmarks.flatMap(n=>[n,-n,n+.01,n-.01,-n+.01,-n-.01])]);
 let matches=0;
 for(const x of points){
  const actual=g(x),value=f(x);if(!Number.isFinite(source(x))||!Number.isFinite(value))continue;
  if(Number.isNaN(actual)){
   const interval=candidateBounds?.(x-1e-5,x+1e-5);
   if(interval&&interval.lo>interval.hi&&bounders.every(b=>b!(x-1e-5,x+1e-5).continuous))return 'inconsistent';
   continue;
  }
  if(!Number.isFinite(actual))continue;
  let h=Math.min(Number.EPSILON**.2*Math.max(1,Math.abs(x)),.01*(1+Math.abs(value))/Math.max(1,Math.abs(actual))),mismatches=0;
  for(let attempt=0;attempt<10&&x+h/2!==x;attempt++,h/=3){
   if(bounders.some(b=>!b!(x-2*h,x+2*h).continuous))continue;
   const coordinates=[x-2*h,x-h,x-h/2,x+h/2,x+h,x+2*h],values=coordinates.map(t=>f(t));
   if(!values.every(Number.isFinite)||![source(x-2*h),source(x+2*h)].every(Number.isFinite))continue;
   const coarse=(values[0]-8*values[1]+8*values[4]-values[5])/(12*h),fine=(values[1]-8*values[2]+8*values[3]-values[4])/(6*h);
   const radii=coordinates.map((t,i)=>{const b=previousBounds?.(t,t);return b?Math.max(Math.abs(values[i]-b.lo),Math.abs(b.hi-values[i])):0;});
   const coarseError=(radii[0]+8*radii[1]+8*radii[4]+radii[5])/(12*h),fineError=(radii[1]+8*radii[2]+8*radii[3]+radii[4])/(6*h);
   const expected=fine+(fine-coarse)/15,error=Math.abs(fine-coarse)/15+64*Number.EPSILON*Math.max(...values.map(Math.abs))/h
    +8*Number.EPSILON*Math.abs(x)*Math.max(Math.abs(coarse),Math.abs(fine))/h+(16*fineError+coarseError)/15;
   const tolerance=2e-8*Math.max(Math.abs(actual),Math.abs(expected));
   if(![expected,error].every(Number.isFinite))continue;
   if(Math.abs(actual-expected)<=tolerance+error&&error<=tolerance){matches++;break;}
   if(previousBounds&&error<=tolerance&&Math.abs(actual-expected)>tolerance+8*error&&++mismatches>=2)return 'inconsistent';
  }
  if(matches>=3)return 'consistent';
 }
 return 'inconclusive';
}

export function calculusDerivative(source:string,variable:string,order:number,constants:Record<string,number>={}){
 if(!Number.isInteger(order)||order<1||order>99)throw new DerivativeError('resource','求导阶数应为 1～99。');
 compileExpression(source);
 const otherVariables=freeVariables(source,[]).filter(n=>n!==variable);
 if(otherVariables.every(n=>Object.hasOwn(constants,n))){
  const mapped=replaceVariables(substituteParameters(source,Object.fromEntries(Object.entries(constants).filter(([n])=>n!==variable))),{[variable]:'x'});
  const domain=compileCurveBounds(mapped)?.(-Infinity,Infinity);
  if(domain&&domain.lo>domain.hi)throw new DerivativeError('domain','此函数没有可求实数导数的实定义域区间，请检查根式和对数的定义条件。');
 }
 let current=normalize(parseDisplayExpression(expressionTokens(canonicalExpression(source))));
 const derive=differentiator(variable),restrictions=[source];let numericalCheck:DerivativeCheck='consistent';
 for(let k=0;k<order;k++){
  const before=text(readable(current)),raw=derive(current);
  current=simplify(raw);
  const after=text(readable(current));
  try{compileExpression(after);}catch{throw new DerivativeError('resource','本阶导数超出当前公式显示和绘图预算，请降低阶数或简化表达式。');}
  const checked=checkDerivativeStep(before,after,variable,constants,source);
  if(checked==='inconsistent')throw new DerivativeError('inconsistent','已发现符号求导结果与定义域内的稳定数值差分不一致，未返回该结果。');
  if(checked==='inconclusive')numericalCheck=checked;
  restrictions.push(before);
  if(is(current,'0'))break;
 }
 return {expression:text(readable(current)),numericalCheck,restrictions:[...new Set(restrictions)]};
}
