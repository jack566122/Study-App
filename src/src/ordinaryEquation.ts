import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import 'nerdamer/Solve';
import {casSource} from './plotAnalysis';
import {compileExpression} from './math';
import {functionNames,restoreInverseFunctionNames} from './expression';
import {equationParameterNames,maskEquationNames} from './equationSyntax';
import {formatNumeric} from './numericResult';
import {rationalRadical,rationalPower} from './symbolicPrecision';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import type {EquationRequest,EquationResult} from './equationSolveTypes';

type Complex={x:number;y:number};
type Root={text:string;point?:Complex;approximate?:boolean};
type Row={left:string;right:string;residual:string};
const simplify=(source:string)=>nerdamer(source).text('fractions');
const expand=(source:string)=>simplify(`expand(${source})`);
function numeric(s:string){
 const value=nerdamer(s),fraction=/^(-?\d+)(?:\/(\d+))?$/.exec(value.text('fractions'));
 if(fraction){const n=Number(fraction[1])/Number(fraction[2]??1);if(Number.isFinite(n))return n;}
 return Number(value.evaluate().text('decimals'));
}
const namesPattern=/\bmsv\d+\b/g;
const format=(value:number)=>formatNumeric(value,10);
const readable=(s:string)=>restoreInverseFunctionNames(s).replace(/\blog\(/g,'ln(');
function exactLiteral(token:string){
 const [mantissa,exponent]=token.toLowerCase().split('e'),[whole,fraction='']=mantissa.split('.');
 const digits=(whole+fraction).replace(/^0+/,'')||'0',power=Number(exponent??0)-fraction.length;
 if(Math.abs(power)>324||digits.length>120)throw Error('系数超出支持的数值范围。');
 if(digits==='0'||power===0)return digits;
 return `(${digits}*10^(${power}))`;
}

function pointOf(s:string):Complex|undefined{
 try{
  const value=nerdamer(s);
  if(value.variables().length)return;
  const x=numeric(`realpart(${s})`),y=numeric(`imagpart(${s})`);
  if(Number.isFinite(x)&&Number.isFinite(y))return {x:x||0,y:y||0};
 }catch{/* A symbolic or undefined expression is not a finite point. */}
}

function vector(s:string){
 const body=s.slice(1,-1);if(!body)return [];
 let depth=0,start=0;const values:string[]=[];
 for(let i=0;i<body.length;i++){
  if(body[i]==='(')depth++;
  if(body[i]===')')depth--;
  if(body[i]===','&&depth===0){values.push(body.slice(start,i));start=i+1;}
 }
 return [...values,body.slice(start)];
}

function coefficients(s:string,v:string){
 try{
  const items=vector(simplify(`coeffs((${s}),${v})`));
  if(!items.length||items.length>21||items.some(a=>nerdamer(a).variables().includes(v)))return;
  const reconstructed=items.map((a,k)=>`(${a})*${v}^${k}`).join('+');
  if(expand(`(${s})-(${reconstructed})`)==='0')return items;
 }catch{/* A non-polynomial has no coefficient list in this variable. */}
}

function replace(s:string,values:Map<string,string>){return s.replace(namesPattern,n=>values.get(n)??n);}

function verified(rows:Row[],values:Map<string,string>,real:boolean){
 return rows.every(({left,right})=>{
  const evaluate=(s:string)=>{
   const input=replace(s,values);
   if(!real||/\bi\b/.test(input))return pointOf(expand(input));
   try{return {x:compileExpression(readable(input))(0),y:0};}catch{return pointOf(simplify(input));}
  };
  try{
   const a=evaluate(left),b=evaluate(right);
   return Boolean(a&&b&&[a.x,a.y,b.x,b.y].every(Number.isFinite)&&Math.hypot(a.x-b.x,a.y-b.y)<=1e-7*(1+Math.max(Math.hypot(a.x,a.y),Math.hypot(b.x,b.y))));
  }catch{return false;}
 });
}

function polynomialRoots(coefs:string[],v:string,conditions:string[]):Root[]{
 const degree=coefs.length-1,[c,b,a]=coefs;
 if(degree===1){if(!pointOf(b))conditions.push(`${b} ≠ 0`);return [{text:simplify(`-(${c})/(${b})`)}];}
 if(degree===2){
  if(!pointOf(a))conditions.push(`${a} ≠ 0`);
  const d=simplify(`(${b})^2-4*(${a})*(${c})`);
  return ['-','+'].map(sign=>({text:simplify(`(-(${b})${sign}${rationalRadical(d)})/(2*(${a}))`)}));
 }
 if(coefs.some(c=>!pointOf(c)))throw Error('带符号参数的高次方程暂不支持，请给参数赋值后求解。');
 const p=coefs.map((a,k)=>`(${a})*${v}^${k}`).join('+');
 // Factor over the exact coefficient field first. Numeric roots must not be
 // promoted by rounding: linear/quadratic factors supply actual exact roots.
 try{
  const factored=nerdamer.factor(p).text('fractions');
  const tokens=factored.match(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}[\p{L}\p{N}_]*|[()+*/^-]/gu)??[];
  if(tokens.join('')===factored&&expand(`(${factored})-(${p})`)==='0'){
   const node=parseDisplayExpression(tokens,true);
   const factors=(n:DisplayNode):DisplayNode[]=>n.kind==='binary'&&n.text==='*'?[...factors(n.left),...factors(n.right)]:[n];
   const text=(n:DisplayNode):string=>n.kind==='atom'?n.text:n.kind==='negative'?`-(${text(n.child)})`:n.kind==='binary'?`(${text(n.left)})${n.text}(${text(n.right)})`:(()=>{throw Error();})();
   const parts=factors(node).map(n=>{
    if(n.kind==='binary'&&n.text==='^'&&n.right.kind==='atom'&&/^\d+$/.test(n.right.text)&&Number(n.right.text)>0)n=n.left;
    return coefficients(text(n),v);
   });
   if(parts.every((c):c is string[]=>!!c&&c.length<coefs.length))return parts.filter(c=>c.length>1).flatMap(c=>polynomialRoots(c,v,conditions));
  }
 }catch{/* Irreducible or unsupported factors retain the numeric root path. */}
 if(coefs.slice(1,-1).every(c=>c==='0'))try{
  const ratio=simplify(`-(${c})/(${coefs.at(-1)})`),point=pointOf(ratio);
  if(point?.y===0){
   if(point.x===0&&ratio==='0')return [{text:'0'}];
   const negative=point.x<0,radius=rationalPower(negative?`-(${ratio})`:ratio,`1/${degree}`);
   return Array.from({length:degree},(_,k)=>{
    const angle=`${2*k+(negative?1:0)}*pi/${degree}`;
    return {text:simplify(`(${radius})*(cos(${angle})+i*sin(${angle}))`)};
   });
  }
 }catch{/* Keep numerical roots if the exact radical exceeds the CAS budget. */}
 const raw=vector(simplify(`roots(${p},${v})`));
 if(!raw.length)throw Error('高次方程未得到可验证的根。');
 return raw.map(text=>({text,approximate:true}));
}

function searchRoots(row:Row,v:string,range:[number,number]):Root[]{
 const [lo,hi]=range;
 if(![lo,hi,hi-lo].every(Number.isFinite)||lo>=hi)throw Error('根搜索区间必须是递增的有限区间。');
 const name=new Map([[v,'x']]),left=compileExpression(readable(replace(row.left,name))),right=compileExpression(readable(replace(row.right,name)));
 const f=(x:number)=>left(x)-right(x),ok=(x:number,tolerance:number)=>{
  const a=left(x),b=right(x);return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tolerance*(1+Math.min(Math.abs(a),Math.abs(b)));
 };
 const roots:number[]=[],n=2048,step=(hi-lo)/n;
 const add=(x:number,tolerance=1e-13)=>{if(ok(x,tolerance)&&!roots.some(t=>Math.abs(t-x)<=Math.max(step*1e-5,Math.abs(x)*1e-10,1e-10)))roots.push(x);};
 let a=lo,fa=f(lo),previous=Infinity;add(lo);
 for(let i=1;i<=n;i++){
  const b=i===n?hi:lo+i*step,fb=f(b);
  if(fb===0)add(b);
  if(Number.isFinite(fa)&&Number.isFinite(fb)&&fa!==0&&fb!==0&&(fa<0)!==(fb<0)){
   let low=a,high=b;
   for(let k=0;k<48;k++){
    const m=low/2+high/2,fm=f(m);
    if(!Number.isFinite(fm))break;
    if(fm===0){low=high=m;break;}
    if((fm<0)===(fa<0))low=m;else high=m;
   }
   add(low/2+high/2,1e-9);
  }else if(i>1&&Math.abs(fa)<Math.min(previous,Math.abs(fb))){
   let low=a-step,high=b;
   for(let k=0;k<42;k++){
    const c=low+(high-low)/3,d=high-(high-low)/3;
    if(Math.abs(f(c))<Math.abs(f(d)))high=d;else low=c;
   }
   add(low/2+high/2);
  }
  previous=Math.abs(fa);a=b;fa=fb;
 }
 add(hi);
 return roots.sort((a,b)=>a-b).map(x=>({text:String(x),point:{x,y:0},approximate:true}));
}

function plot(rows:Row[],variables:string[],real:boolean,hasSymbols:boolean):EquationResult['graph']{
 if(!real||hasSymbols||variables.length>3)return;
 const axes=['x','y','z'],mapping=new Map(variables.map((v,i)=>[v,axes[i]]));
 const colors=['#587bea','#d46d57','#67935d','#9a60bc'];
 const objects=rows.map(({left,right},i)=>{
  const residual=readable(replace(`(${left})-(${right})`,mapping));
  if(/\bi\b/.test(residual))return;
  const expression=variables.length===1?residual:`${residual}=0`;
  return {id:`equation-${i}`,name:`方程 ${i+1}`,expression,visible:true,color:colors[i%colors.length]};
 }).filter(o=>o!==undefined);
 if(objects.length)return {curves:{dimension:variables.length===3?3:2,objects}};
}

export function solveOrdinary(request:EquationRequest):EquationResult{
 const {equations,variables,constants,domain,representation}=request;
 if(!equations.length||equations.length>24)throw Error('请填写 1～24 条方程。');
 if(!variables.length||variables.length>12||new Set(variables).size!==variables.length||variables.some(n=>!/^\p{L}[\p{L}\p{N}_]*$/u.test(n)||['i','e','pi',...functionNames].includes(n)))throw Error('请使用互不重复且非保留字的未知数名称。');
 if(Object.values(constants).some(n=>!Number.isFinite(n)))throw Error('参数必须为有限数。');
 const parameters=equationParameterNames(equations,variables,Object.keys(constants));
 const names=[...variables,...parameters],aliases=new Map(names.map((n,i)=>[n,`msv${i}`]));
 const unknowns=variables.map(v=>aliases.get(v)!),real=domain==='real',symbolic=parameters.some(n=>!Object.hasOwn(constants,n));
 const decode=new Map(names.map((n,i)=>[`msv${i}`,n]));
 const human=(s:string)=>readable(replace(s,decode));
 const encode=(s:string)=>{
  const masked=maskEquationNames(s,names);
  return casSource(masked.source).replace(/(?:\d*\.\d+|\d+\.?\d*)(?:[eE][+-]?\d+)?|\p{L}+/gu,token=>{
   if(/^[\d.]/.test(token))return exactLiteral(token);
   const n=masked.aliases.get(token)??token;
   if(!variables.includes(n)&&Object.hasOwn(constants,n)){
    const value=constants[n];return `(${value<0?'-':''}${exactLiteral(String(Math.abs(value)))})`;
   }
   return aliases.get(n)??token;
  });
 };
 const rows=equations.map(source=>{
  const sides=source.split(/[=＝]/);if(sides.length!==2||sides.some(s=>!s.trim()))throw Error('每行请输入一个完整等式，例如 x²−4=0。');
  const [left,right]=sides.map(encode);
  if([left,right].some(s=>s.length>600||/\^\(?\d{3,}/.test(s)))throw Error('方程过长或次数过高。');
  return {left,right,residual:expand(`(${left})-(${right})`)};
 });
 const graph=plot(rows,unknowns,real,symbolic),conditions:string[]=[];
 const done=(status:EquationResult['status'],solutions:string[],note?:string,points?:Complex[]):EquationResult=>({status,solutions,note:[note,conditions.length?`成立条件 ${[...new Set(conditions)].map(human).join('，')}。`:undefined].filter(Boolean).join(' ')||undefined,graph:points?.length?{...graph,points,complex:!real,xLabel:real?variables[0]:'Re',yLabel:real?variables[1]??'y':'Im'}:graph});
 let pending=rows.map(r=>r.residual),remaining=[...unknowns];
 const definitions:{v:string;expression:string}[]=[];
 const clean=()=>{
  const kept:string[]=[];
  for(const s of pending){
   if(s==='0')continue;
   if(nerdamer(s).variables().some(v=>remaining.includes(v))){kept.push(s);continue;}
   if(pointOf(s))return false;
   conditions.push(`${s} = 0`);
  }
  pending=kept;return true;
 };
 while(remaining.length>1){
  if(!clean())return done('empty',[]);
  if(!pending.length)break;
  const differences=pending.length<=6?pending.flatMap((a,i)=>pending.slice(i+1).map(b=>expand(`(${a})-(${b})`))):[];
  const pivots=[...pending,...differences].flatMap(s=>remaining.flatMap(v=>{
   const coefs=coefficients(s,v);
   return coefs?.length===2&&!nerdamer(coefs[1]).variables().some(n=>remaining.includes(n))?[{v,coefs}]:[];
  }));
  const pivot=pivots.find(p=>pointOf(p.coefs[1]))??pivots[0];
  if(!pivot)break;
  const {v,coefs:[c,b]}=pivot,expression=simplify(`-(${c})/(${b})`);
  if(!pointOf(b))conditions.push(`${b} ≠ 0`);
  const substitution=new Map([[v,`(${expression})`]]);
  definitions.push({v,expression});remaining=remaining.filter(n=>n!==v);
  pending=pending.map(s=>expand(replace(s,substitution)));
 }
 if(!clean())return done('empty',[]);
 function complete(values:Map<string,string>){
  for(const {v,expression} of [...definitions].reverse())values.set(v,`(${simplify(replace(expression,values))})`);
  return values;
 }
 if(!pending.length){
  const values=complete(new Map());
  const family=[...definitions.map(({v})=>`${human(v)} = ${human(simplify(values.get(v)!))}`),...remaining.map(v=>`${human(v)} ∈ ${real?'ℝ':'ℂ'}`)];
  if(rows.some(r=>/[\/]|\blog\(|\bsqrt\(/.test(r.left+r.right)))return done('family',equations,'等式在原表达式的定义域内成立。');
  return done('family',family,'未被确定的未知数为自由变量，解须满足原方程的定义域。');
 }
 if(remaining.length!==1){
  if(pending.length===1)return done('family',equations,'以原方程约束表示解集。');
  throw Error('此非线性方程组暂无法可靠消元。支持线性方程组及可消元为单变量的非线性方程组。');
 }
 const [v]=remaining,polynomial=pending.map(s=>coefficients(s,v)).filter(a=>a!==undefined).sort((a,b)=>a.length-b.length)[0];
 let roots:Root[],searchNote:string|undefined;
 if(polynomial){
  roots=polynomialRoots(polynomial,v,conditions);
  if(real&&symbolic&&polynomial.length===3){const [c,b,a]=polynomial;conditions.push(`${simplify(`(${b})^2-4*(${a})*(${c})`)} ≥ 0`);}
 }else{
  if(!real||symbolic||variables.length!==1)throw Error('当前仅支持无符号参数的一元实数非多项式区间求根。');
  if(rows.some(r=>/\bi\b/.test(r.left+r.right)))throw Error('非多项式的区间搜索需要实值表达式。');
  const range=request.search??[-10,10];roots=searchRoots(rows.find(r=>r.residual!=='0')!,v,range);
  searchNote=`在 [${range.join('，')}] 内数值搜索，可能漏掉密集的根或重根。`;
 }
 const found:{line:string;point?:Complex;coordinates:(Complex|undefined)[]}[]=[];
 const approximate=Boolean(searchNote)||roots.some(root=>root.approximate);
 let unchecked=false,rejectedApproximate=false;
 for(const root of roots){
  const values=complete(new Map([[v,`(${root.text})`]])),coordinates=unknowns.map(n=>pointOf(values.get(n)!));
  if(real&&coordinates.some(p=>p&&p.y!==0))continue;
  if(coordinates.every(p=>p!==undefined)){
   if(!verified(rows,values,real)){rejectedApproximate ||= Boolean(root.approximate);continue;}
  }else{
   if(!symbolic){rejectedApproximate ||= Boolean(root.approximate);continue;}
   if(pending.some(s=>expand(replace(s,values))!=='0')){unchecked=true;continue;}
  }
  const line=unknowns.map((n,i)=>{
   const p=coordinates[i];
   if(p&&!real&&representation==='polar'){
    if(p.x===0&&p.y===0)return `${human(n)} = 0`;
    const angle=format(Math.atan2(p.y,p.x)*180/Math.PI).replace(/^-/,'−');
    return `${human(n)} ${root.approximate?'≈':'='} ${format(Math.hypot(p.x,p.y))} ∠ ${angle}°`;
   }
   const display=p&&root.approximate?(p.y?`${format(p.x)} ${p.y<0?'-':'+'} ${format(Math.abs(p.y))}i`:format(p.x)):human(simplify(values.get(n)!));
   return `${human(n)} ${root.approximate?'≈':'='} ${display}`;
  }).join('，');
  const a=coordinates[0],b=coordinates[1],point=variables.length===1&&a?a:real&&variables.length===2&&a&&b?{x:a.x,y:b.x}:undefined;
  if(!found.some(r=>r.line===line))found.push({line,coordinates,point});
 }
 found.sort((a,b)=>{for(let i=0;i<unknowns.length;i++){const p=a.coordinates[i],q=b.coordinates[i];if(p&&q){const d=p.x-q.x||p.y-q.y;if(d)return d;}}return 0;});
 if(unchecked)throw Error('部分符号解无法可靠校验，请给参数赋值后求解。');
 if(!found.length&&searchNote)return done('approximate',[],`区间内未找到可验证的根。${searchNote}`);
 if(!found.length&&rejectedApproximate&&rows.length===1)throw Error('未获得可验证的数值根。');
 if(!found.length)return done('empty',[]);
 return done(approximate?'approximate':'solved',found.map(r=>r.line),searchNote??(approximate?'高次方程的根为数值近似。':symbolic?'参数退化时请代入参数重新求解。':undefined),found.flatMap(r=>r.point?[r.point]:[]));
}
