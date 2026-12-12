import {compensatedSum,numericalEvidence,formatNumericalResult} from './numericResult';
import {exactCasSource,polynomialPrimitive,polynomialPotential,endpointDifference} from './exactIntegral';
import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import {compileExpression} from './math';
import {compileCurveBounds} from './curveBounds';
import {freeVariables,expressionTokens,functionNames,restoreInverseFunctionNames} from './expression';
import {symbolicTransform,casSource} from './plotAnalysis';
import {realAntiderivative} from './calculusPrimitive';
import {calculusDerivative} from './calculusDerivative';
import {analyzeFunction} from './calculus';
import {compileDomain} from './plotRuntime';
import {scalarSource,splitComponents,variableList,replaceVariables,substituteParameters,inputVariables,numberText,infiniteLimit,integralBoundVariable,type CalculusRequest,type CalculusResult,type CalculusGraph} from './calculusInput';
import type {MathObject} from './model';
import {equationIntegral} from './equationIntegral';
export type {CalculusRequest,CalculusResult} from './calculusInput';

type Env=Record<string,number>;
type Interval=[number,number];
type Budget={calls:number};
const tolerance=2e-8;
const sampledPrimitiveNote='原函数仅通过实定义域内的数值抽样，尚无符号证明。';
const finite=(value:number)=>{if(!Number.isFinite(value))throw Error('被积函数在所需区域内无定义、溢出或存在奇点');return value;};
function compiled(source:string,constants:Env={},allowed:string[]=[]){
 const missing=freeVariables(source,[]).filter(n=>!allowed.includes(n)&&constants[n]===undefined);
 if(missing.length)throw Error(`请先设置参数 ${missing.join('、')} 的数值`);
 const context:Env={...constants},fn=compileExpression(source,context);
 return (env:Env={})=>{Object.assign(context,env);return fn(context.x??0,context.y??0,context.z??0);};
}
export function calculusNumber(source:string,constants:Env={},infinite=false){
 const text=source.trim().replace(/[−–]/g,'-');
 if(infinite&&/^[+\-]?(?:∞|inf(?:inity)?)$/i.test(text))return text[0]==='-'?-Infinity:Infinity;
 return finite(compiled(scalarSource(text),constants)());
}
const nodes=[.9914553711208126,.9491079123427585,.8648644233597691,.7415311855993945,.5860872354676911,.4058451513773972,.2077849550078985,0];
const kronrod=[.02293532201052922,.06309209262997855,.1047900103222502,.1406532597155259,.1690047266392679,.1903505780647854,.2044329400752989,.2094821410847278];
const gauss=[.1294849661688697,.2797053914892767,.3818300505051189,.4179591836734694];
function quadrature(fn:(x:number)=>number,a:number,b:number,budget:Budget,tol=tolerance,depth=0):{value:number;error:number}{
 if(++budget.calls>400000)throw Error('超出本轮积分采样预算，请缩小区域或简化函数');
 const center=a/2+b/2,half=(b-a)/2,fc=finite(fn(center));const ks=[kronrod[7]*fc],gs=[gauss[3]*fc],absolute=[Math.abs(kronrod[7]*fc)];
 for(let i=0;i<7;i++){const a=finite(fn(center-half*nodes[i])),b=finite(fn(center+half*nodes[i])),sum=a+b;ks.push(kronrod[i]*sum);absolute.push(kronrod[i]*(Math.abs(a)+Math.abs(b)));if(i%2===1)gs.push(gauss[(i-1)/2]*sum);}
 const k=compensatedSum(ks),g=compensatedSum(gs),value=k*half,error=Math.abs((k-g)*half);
 if(error<=tol*(1+Math.abs(value)))return {value,error:Math.max(error,32*Number.EPSILON*Math.abs(half)*compensatedSum(absolute))};
 if(depth>=24||center===a||center===b)throw Error('积分未收敛，可能发散、存在奇点或振荡过快；未返回柯西主值');
 const left=quadrature(fn,a,center,budget,tol/2,depth+1),right=quadrature(fn,center,b,budget,tol/2,depth+1);
 return {value:left.value+right.value,error:left.error+right.error};
}
function integrate(fn:(x:number)=>number,a:number,b:number,budget:Budget,tol=tolerance,panels=2):{value:number;error:number}{
 if(a===b){if(!Number.isFinite(a))throw Error('积分上下限不能是同一个无穷值');return {value:0,error:0};}
 if(a>b){const r=integrate(fn,b,a,budget,tol,panels);return {...r,value:-r.value};}
 if(a===-Infinity&&b===Infinity){const left=integrate(fn,-Infinity,0,budget,tol/2,panels),right=integrate(fn,0,Infinity,budget,tol/2,panels);return {value:left.value+right.value,error:left.error+right.error};}
 // Open quadrature plus an endpoint-smoothing substitution handles integrable singularities.
 const transformed=(t:number)=>{
  if(Number.isFinite(a)&&Number.isFinite(b)){const h=t*t*(3-2*t),x=a+(b-a)*h;return fn(x)*(b-a)*6*t*(1-t);}
  const r=t/(1-t),jac=2*t/(1-t)**3;
  return b===Infinity?fn(a+r*r)*jac:fn(b-r*r)*jac;
 };
 // Independent halves avoid a single symmetric principal-value cancellation.
 const values:number[]=[],errors:number[]=[];for(let i=0;i<panels;i++){const part=quadrature(transformed,i/panels,(i+1)/panels,budget,tol/panels);values.push(part.value);errors.push(part.error);}
 return {value:compensatedSum(values),error:compensatedSum(errors)};
}
export function integrateTransformPart(fn:(x:number)=>number,lower:number,upper:number,panels:number){
 const budget={calls:0};
 const primary=integrate(fn,lower,upper,budget,tolerance,panels);
 const check=integrate(fn,lower,upper,budget,tolerance,panels+1);
 const difference=Math.abs(primary.value-check.value);
 if(difference>4*tolerance*(1+Math.abs(primary.value)))throw Error('积分结果不稳定，请缩小区间或检查奇点与振荡。');
 return {value:primary.value,error:Math.max(primary.error,check.error,difference)};
}
function object(source:string,id='source',extra:Partial<MathObject>={}):MathObject{return {id,name:id==='source'?'f':'结果',expression:source,color:id==='source'?'#587bea':'#9d78cf',visible:true,...extra};}
function functionGraph(source:string,variable:string,constants:Env,result?:string,bounds?:Interval):CalculusGraph|undefined{
 const remaining=freeVariables(source,[]).filter(n=>n!==variable&&constants[n]===undefined);
 const axes=[variable,...remaining];if(axes.length>2)return undefined;
 const map=Object.fromEntries(axes.map((v,i)=>[v,['x','y'][i]])),params=Object.fromEntries(Object.entries(constants).filter(([n])=>!axes.includes(n)));
 const mapped=(s:string)=>replaceVariables(substituteConstants(s,params),map);
 const objects=[object(mapped(source),'source')];
 if(result)objects.push(object(mapped(result),'result',{restrictions:[{expression:mapped(source)}]}));
 return {dimension:axes.length===2?3:2,objects,variable,bounds};
}
function substituteConstants(source:string,constants:Env){return substituteParameters(source,constants);}

function checkedDefinite(fn:(x:number)=>number,source:string,variable:string,a:number,b:number,budget:Budget){
 let positive=false,negative=false,maxMagnitude=0,minMagnitude=Infinity;
 const integrand=(x:number)=>{const value=fn(x);positive||=value>0;negative||=value<0;maxMagnitude=Math.max(maxMagnitude,Math.abs(value));minMagnitude=Math.min(minMagnitude,Math.abs(value));return value;};
 const first=integrate(integrand,a,b,budget,tolerance,16),integral=integrate(integrand,a,b,budget,tolerance,23),difference=Math.abs(first.value-integral.value);
 if(difference>1e-7*(1+Math.abs(integral.value)))throw Error('独立积分划分不一致，无法确认精度；请缩小区间，检查窄峰或快速振荡');
 if(a!==b&&Math.abs(integral.value)<1e-12&&!(positive&&negative)&&freeVariables(source,[]).includes(variable)&&(maxMagnitude===0||maxMagnitude>1e6*minMagnitude)){
  if(nerdamer(casSource(source)).text('fractions')!=='0')throw Error('采样值接近全零，无法排除极窄峰或数值下溢；请缩小积分区间');
 }
 return {...integral,error:Math.max(integral.error,difference)};
}

function variableIntegral(source:string,variable:string,lower:string,upper:string,name:string,constants:Env){
 if(infiniteLimit(lower)||infiniteLimit(upper))throw Error('变限积分暂支持有限上下限表达式。');
 const lo=scalarSource(lower),hi=scalarSource(upper),a=compiled(lo,constants,[name]),b=compiled(hi,constants,[name]);
 const numericSource=substituteConstants(source,Object.fromEntries(Object.entries(constants).filter(([key])=>key!==variable))),fn=compiled(numericSource,{},[variable,name]);
 let primitive:string;
 let verification:CalculusResult['verification'];
 try{
  if(freeVariables(numericSource,[]).some(name=>name!==variable))primitive=symbolicTransform(numericSource,'antiderivative',variable);
  else ({expression:primitive,verification}=realAntiderivative(numericSource,variable,{}));
 }catch{throw Error('当前无法求出可验证的原函数。可填写具体上下限计算积分近似值。');}
 const withBound=(bound:string)=>replaceVariables(primitive,{[variable]:`(${substituteConstants(bound,constants)})`});
 const difference=`(${withBound(hi)})-(${withBound(lo)})`;
 let expression=difference;
 try{
  const reduced=restoreInverseFunctionNames(nerdamer(casSource(difference)).text('fractions')).replace(/\blog\(/g,'ln(');
  compiled(reduced,{},[name]);
  expression=reduced;
 }catch{/* Keep the verified primitive evaluated at each bound. */}
 const evaluate=compiled(expression,{},[name]);
 const nearby=[lo,hi].flatMap((bound,i)=>{
  if(freeVariables(bound,[]).includes(name))return [];
  const fixed=(i===0?a:b)({});
  return Number.isFinite(fixed)&&Math.abs(fixed)>1?[fixed+.1,fixed-.1,fixed+1,fixed-1]:[];
 });
 let verified=0;
 for(const point of new Set([.5,1,2,-1,-2,.1,4,8,-8,0,...nearby])){
  const params={[name]:point},from=a(params),to=b(params);
  if(!Number.isFinite(from)||!Number.isFinite(to)||from===to)continue;
  let value:number;
  try{
   const checkSource=name===variable?numericSource:substituteConstants(numericSource,params);
   value=checkedDefinite(t=>fn({...params,[variable]:t}),checkSource,variable,from,to,{calls:0}).value;
  }catch{continue;}
  const exactValue=evaluate(params);
  if(!Number.isFinite(exactValue)||Math.abs(exactValue-value)>1e-6*(1+Math.abs(value)))throw Error('原函数代入上下限后的结果未通过数值校验。');
  if(++verified>=3)break;
 }
 const sameLimits=withBound(hi)===withBound(lo);
 if(!verified&&!sameLimits)throw Error('未能确认这些上下限之间的积分存在，请检查被积函数定义域及奇点。');
 const mapped=(text:string)=>replaceVariables(text,{[name]:'x'});
 const containsExternal=name!==variable&&freeVariables(numericSource,[]).includes(name);
 const continuous=!containsExternal&&compileCurveBounds(replaceVariables(numericSource,{[variable]:'x'}))?.(-Infinity,Infinity).continuous;
 const limitExpressions=[lo,hi].map(text=>mapped(substituteConstants(text,constants)));
 const limitsContinuous=limitExpressions.every(text=>compileCurveBounds(text)?.(-Infinity,Infinity).continuous);
 const domainNote=continuous&&limitsContinuous?'':'仅在上下限有定义、且积分区间不跨越被积函数的奇点时成立。';
 const note=(verification==='sampled'?sampledPrimitiveNote:'')+domainNote;
 const graph:CalculusGraph|undefined=continuous?{dimension:2,variable:name,objects:[object(mapped(expression),'result',{
  restrictions:limitExpressions.map(text=>({expression:text})),
 })]}:undefined;
 return {expression,boundVariable:name,note,graph,verification};
}
function normalizedDomain(source:string){return source.replace(/[−–]/g,'-').replace(/≤/g,'<=').replace(/≥/g,'>=').replace(/，/g,',').replace(/\s+/g,'').replace(/([^,;&|]+)(<=|<)([\p{L}](?:,[\p{L}])+)(<=|<)([^,;&|]+)/gu,(_,lo,op,vars,op2,hi)=>vars.split(',').map((v:string)=>`${lo}${op}${v}${op2}${hi}`).join('&&'));}
function mappedDomain(source:string,names:string[],constants:Env){
 const params=Object.fromEntries(Object.entries(constants).filter(([n])=>!names.includes(n)));
 return normalizedDomain(source).split(/(<=|>=|!=|&&|\|\||[<>=,;]|且|或|∧|∨)/).map(part=>/^(<=|>=|!=|&&|\|\||[<>=,;]|且|或|∧|∨)$/.test(part)?part:part?replaceVariables(substituteConstants(scalarSource(part),params),Object.fromEntries(names.map((n,i)=>[n,['x','y','z'][i]]))):'').join('');
}
function domainFunction(source:string,names:string[],constants:Env){
 const fn=compileDomain(mappedDomain(source,names,constants),{});
 return (env:Env)=>fn(env[names[0]],env[names[1]],env[names[2]]);
}
function domainBox(source:string,names:string[],constants:Env):Interval[]{
 const ranges=names.map(()=>[-Infinity,Infinity] as Interval);
 for(const clause of normalizedDomain(source).split(/&&|[,;]/)){
  const parts=clause.split(/(<=|>=|<|>)/);for(let i=1;i<parts.length;i+=2){const left=parts[i-1],right=parts[i+1],op=parts[i];
   const n=names.includes(left)?left:names.includes(right)?right:undefined;if(!n)continue;
   const other=left===n?right:left;if(freeVariables(other,[]).some(v=>names.includes(v)))continue;
   const value=calculusNumber(other,constants),index=names.indexOf(n),lower=left===n?op.includes('>'):op.includes('<');
   ranges[index][lower?0:1]=lower?Math.max(ranges[index][0],value):Math.min(ranges[index][1],value);
  }
 }
 if(ranges.some(r=>!r.every(Number.isFinite)||r[0]>=r[1]))throw Error('无法自动确定有限积分区域，请补充每个变量的有限包围范围');
 return ranges;
}
function ellipsoid(source:string,names:string[],constants:Env):{center:number[];radii:number[]}|undefined{
 const sides=normalizedDomain(source).split(/(<=|>=|<|>)/);if(sides.length!==3)return;
 const residual=`(${scalarSource(sides[0])})-(${scalarSource(sides[2])})`;
 if(expressionTokens(residual).some(token=>functionNames.includes(token)))return;
 // Prove diagonal quadratic structure symbolically before using a polar/spherical change of variables.
 // Numeric probes alone must never turn a nonquadratic region into an ellipse.
 const aliases=Object.fromEntries(names.map((n,i)=>[n,`msregion${i}`]));
 try{const encoded=casSource(substituteConstants(residual,constants)).replace(/\p{L}+/gu,n=>aliases[n]??n);
  for(const n of names){const first=nerdamer.diff(encoded,aliases[n]);if(nerdamer.diff(first,aliases[n]).variables().length)return;
   if(names.some(other=>other!==n&&nerdamer.diff(first,aliases[other]).text('fractions')!=='0'))return;
  }
 }catch{return;}
 const f=compiled(residual,constants,names),sign=sides[1].includes('>')?-1:1;
 const zero=Object.fromEntries(names.map(n=>[n,0])),f0=sign*f(zero),a:number[]=[],b:number[]=[];
 for(const n of names){const plus=sign*f({...zero,[n]:1}),minus=sign*f({...zero,[n]:-1});a.push((plus+minus)/2-f0);b.push((plus-minus)/2);}
 if(a.some(v=>!Number.isFinite(v)||v<=1e-12))return;
 const center=a.map((v,i)=>-b[i]/(2*v)),radius2=-f0+a.reduce((sum,v,i)=>sum+v*center[i]**2,0);if(radius2<=0)return;
 for(let k=0;k<8;k++){const values=names.map((_,i)=>Math.sin(k*1.37+i)*2.1),env=Object.fromEntries(names.map((n,i)=>[n,values[i]]));const actual=sign*f(env),expected=f0+values.reduce((sum,v,i)=>sum+a[i]*v*v+b[i]*v,0);if(Math.abs(actual-expected)>1e-8*(1+Math.abs(actual)))return;}
 return {center,radii:a.map(v=>Math.sqrt(radius2/v))};
}
function nestedIntegral(names:string[],ranges:((env:Env)=>Interval)[],fn:(env:Env)=>number,budget:Budget){
 const env:Env={};
 function step(i:number):number{if(i<0)return finite(fn(env));const [lo,hi]=ranges[i](env);return integrate(t=>{env[names[i]]=t;return step(i-1);},lo,hi,budget,1e-7).value;}
 return step(names.length-1);
}
function polygonDomain(domain:string,names:string[],constants:Env,ranges:Interval[]):[number,number][]|undefined{
 if(names.length!==2||/\|\||或|∨/.test(domain))return;
 let polygon:[number,number][]=[[ranges[0][0],ranges[1][0]],[ranges[0][1],ranges[1][0]],[ranges[0][1],ranges[1][1]],[ranges[0][0],ranges[1][1]]];
 for(const clause of normalizedDomain(domain).split(/&&|[,;]/)){
  const parts=clause.split(/(<=|>=|<|>)/);if(parts.length<3||parts.length%2!==1)return;
  for(let i=1;i<parts.length;i+=2){
   const source=`(${scalarSource(parts[i-1])})-(${scalarSource(parts[i+1])})`,sign=parts[i].includes('>')?-1:1;
   if(expressionTokens(source).some(t=>functionNames.includes(t)))return;
   const aliases=Object.fromEntries(names.map((n,i)=>[n,`mspoly${i}`]));
   try{const encoded=casSource(substituteConstants(source,constants)).replace(/\p{L}+/gu,n=>aliases[n]??n);if(names.some(n=>nerdamer.diff(encoded,aliases[n]).variables().length))return;}catch{return;}
   const fn=compiled(source,constants,names),at=(p:[number,number])=>sign*fn({[names[0]]:p[0],[names[1]]:p[1]}),next:[number,number][]=[];
   for(let j=0;j<polygon.length;j++){const a=polygon[j],b=polygon[(j+1)%polygon.length],fa=at(a),fb=at(b),insideA=fa<=0,insideB=fb<=0;
    if(insideA)next.push(a);if(insideA!==insideB){const t=fa/(fa-fb);next.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}
   }polygon=next;
  }
 }
 return polygon;
}
function integratePolygon(names:string[],polygon:[number,number][],fn:(env:Env)=>number,budget:Budget){
 let value=0;
 for(let i=1;i+1<polygon.length;i++){const [a,b,c]=[polygon[0],polygon[i],polygon[i+1]],jac=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));if(jac===0)continue;
  value+=nestedIntegral(['r','s'],[()=>[0,1],()=>[0,1]],e=>{const point=[0,1].map(k=>a[k]+e.r*(b[k]-a[k])+(1-e.r)*e.s*(c[k]-a[k]));return fn({[names[0]]:point[0],[names[1]]:point[1]})*jac*(1-e.r);},budget);
 }return value;
}
function regionIntegral(source:string,domain:string,names:string[],constants:Env,budget:Budget,box?:string){
 const fn=compiled(source,constants,names),shape=ellipsoid(domain,names,constants);
 if(shape){
  const {center:c,radii:r}=shape;
  if(names.length===2){const value=nestedIntegral(['r','t'],[()=>[0,1],()=>[0,2*Math.PI]],e=>fn({[names[0]]:c[0]+r[0]*e.r*Math.cos(e.t),[names[1]]:c[1]+r[1]*e.r*Math.sin(e.t)})*r[0]*r[1]*e.r,budget);return {value,shape};}
  const value=nestedIntegral(['r','p','t'],[()=>[0,1],()=>[0,Math.PI],()=>[0,2*Math.PI]],e=>fn({[names[0]]:c[0]+r[0]*e.r*Math.sin(e.p)*Math.cos(e.t),[names[1]]:c[1]+r[1]*e.r*Math.sin(e.p)*Math.sin(e.t),[names[2]]:c[2]+r[2]*e.r*Math.cos(e.p)})*r[0]*r[1]*r[2]*e.r*e.r*Math.sin(e.p),budget);return {value,shape};
 }
 const ranges=domainBox(box||domain,names,constants);
 if(names.length===2){const polygon=polygonDomain(domain,names,constants,ranges);if(!polygon)throw Error('此复杂积分域暂不能可靠处理，请改用逐层上下限；表达式模式目前支持凸多边形、椭圆和椭球');return {value:integratePolygon(names,polygon,fn,budget),ranges};}
 const contains=domainFunction(domain,names,constants);
 const simple=normalizedDomain(domain).split(/&&|[,;]/).every(clause=>{const parts=clause.split(/<=|>=|<|>/);return parts.length>=2&&new Set(parts.filter(s=>names.includes(s))).size===1&&parts.every(s=>names.includes(s)||freeVariables(s,[]).every(n=>constants[n]!==undefined));});
 if(!simple||/\|\||或|∨/.test(domain))throw Error('此空间积分域暂不能可靠处理，请改用逐层上下限；表达式模式目前支持长方体和轴对齐椭球');
 const value=nestedIntegral(names,ranges.map(range=>()=>range),env=>contains(env)?fn(env):0,budget);return {value,ranges};
}
function numericLimit(source:string,variable:string,point:number,direction:string,constants:Env){
 const fn=compiled(source,constants,[variable]);
 const side=(sign:number):number=>{
  const values:number[]=[];
  for(let k=0;k<24;k++){const x=Number.isFinite(point)?point+sign*Math.max(1,Math.abs(point))*.2**(k+1):Math.sign(point)*2**(5+2*k);if(x===point)break;values.push(fn({[variable]:x}));}
  const tail=values.slice(-5),last=tail.at(-1)!;
  const stable=(xs:number[])=>xs.length===5&&xs.every(Number.isFinite)&&Math.max(...xs)-Math.min(...xs)<=2e-6*(1+Math.abs(xs.at(-1)!));
  const earlier=values.map((_,i)=>values.slice(i,i+5)).find(stable);
  if(stable(tail)&&(!earlier||Math.abs(earlier.at(-1)!-last)<=1e-4*(1+Math.abs(last))))return last;
  const usable=tail.filter(Number.isFinite);
  const safeCAS=!/(abs|sign|floor|ceil|round|trunc|min|max)\(/.test(source);
  const encoded=casSource(substituteConstants(source,constants)).replace(/\p{L}+/gu,name=>name===variable?'mslimvar':name);
  const limitCAS=(s:unknown,v:string,p:string)=>(nerdamer as unknown as {limit:(s:unknown,v:string,p:string)=>{text:()=>string}}).limit(s,v,p).text();
  if(earlier&&safeCAS&&Number.isFinite(point)){
   try{const candidate=calculusNumber(limitCAS(encoded,'mslimvar',String(point)).replace(/\blog\(/g,'ln('));if(Math.abs(candidate-earlier.at(-1)!)<1e-4*(1+Math.abs(candidate)))return candidate;}catch{/* Cancellation needs a verified symbolic answer or an explicit precision failure. */}
  }
  // This old CAS's direct finite-point limit is not reliably one-sided. Transform to +infinity.
  if(usable.length>=3&&!values.some(Number.isNaN)&&safeCAS&&usable.every((v,i)=>i===0||Math.abs(v)>=Math.abs(usable[i-1]))){
   const mapped=nerdamer(encoded).sub('mslimvar',Number.isFinite(point)?`(${point})+(${sign})/mslimit`:point>0?'mslimit':'-mslimit');
   const cas=limitCAS(mapped,'mslimit','Infinity');
   if(cas==='Infinity'||cas==='-Infinity'){if(Number.isFinite(point)&&Number.isFinite(fn({[variable]:point})))throw Error('符号极限与点值的有限精度信息冲突，无法确认无穷极限');return cas[0]==='-'?-Infinity:Infinity;}
   try{return calculusNumber(cas.replace(/\blog\(/g,'ln('));}catch{/* An unevaluated symbolic limit is not a numerical answer. */}
  }
  throw Error('未能确认极限收敛，可能振荡、发散或超出当前数值精度');
 };
 if(!Number.isFinite(point))return side(1);
 if(direction==='左侧')return side(-1);if(direction==='右侧')return side(1);
 const left=side(-1),right=side(1);if(left===right)return left;
 if(!Number.isFinite(left)||!Number.isFinite(right)||Math.abs(left-right)>1e-5*(1+Math.abs(left)+Math.abs(right)))throw Error(`左右极限不同：左侧 ${numberText(left)}，右侧 ${numberText(right)}；双侧极限不存在`);
 return (left+right)/2;
}

export function calculateCalculus(request:CalculusRequest):CalculusResult{
 if(request.geometry&&(request.operation.includes('曲线积分')||request.operation.includes('曲面积分')))return equationIntegral(request,calculateCalculus);
 const {operation,expression,parameters:p,constants}=request;
 if(Object.values(constants).some(n=>!Number.isFinite(n)))throw Error('参数必须为有限数');
 const vector=operation.startsWith('第二类'),components=vector?splitComponents(expression):[scalarSource(expression)];
 if(vector&&components.length!==3)throw Error('第二类积分请输入三维向量场 (P,Q,R)；二维场的第三项填 0');
 const source=components[0],variable=variableList(p.variable||inputVariables(expression)[0],1)[0],order=Number(p.order??1),budget:Budget={calls:0};
 const result:CalculusResult={source:expression,operation,note:''};
 const valueResult=(value:number,note:string,errorEstimate?:number)=>{const precision=numericalEvidence(value,errorEstimate),text=formatNumericalResult(precision);return {...result,value,display:text.startsWith('≈')?text:'≈'+text,note,errorEstimate,precision};};
 if(operation==='不定积分'){
  const {expression:output,verification}=realAntiderivative(source,variable,constants,inputVariables(expression));
  return {...result,expression:output,display:output+' + C',verification,
   note:verification==='sampled'?sampledPrimitiveNote:'',
   graph:functionGraph(source,variable,constants,output)};
 }
 if(operation==='求导'||operation==='偏导'){
  if(!Number.isInteger(order)||order<1||order>99)throw Error('求导阶数应为 1～99');
  const independent=[...new Set([...inputVariables(expression),variable])];
  compiled(source,constants,independent);
  const {expression:output,numericalCheck,restrictions}=calculusDerivative(source,variable,order,constants);
  const graph=functionGraph(source,variable,constants,output);
  if(graph){const derived=graph.objects.find(o=>o.id==='result');if(derived){
   const axes=[variable,...freeVariables(source,[]).filter(n=>n!==variable&&constants[n]===undefined)],map=Object.fromEntries(axes.map((n,i)=>[n,['x','y'][i]]));
   const params=Object.fromEntries(Object.entries(constants).filter(([n])=>!axes.includes(n))),mapped=(s:string)=>replaceVariables(substituteConstants(s,params),map);
   derived.restrictions=restrictions.map(s=>({expression:mapped(s),...(/\b(?:abs|sign|floor|ceil|round|trunc|min|max|atan2)\(/.test(s)?{differentiable:'x'}:{})}));
  }}
  return {...result,expression:output,display:output,verification:'symbolic',derivativeCheck:numericalCheck,
   note:numericalCheck==='inconclusive'?'已按符号微分法则推导；数值复核暂不确定，结果仅适用于原函数及各阶导数的可导区间。':'符号微分法则推导，已在定义域内部进行数值复核；不可导点仍受原函数约束。',graph};
 }
 if(operation==='定积分'){
  const lower=p.lower??'0',upper=p.upper??'1',boundVariable=integralBoundVariable(lower,upper,variable,Object.keys(constants));
  if(boundVariable)return {...result,...variableIntegral(source,variable,lower,upper,boundVariable,constants)};
  const fn=compiled(source,constants,[variable]),a=calculusNumber(lower,constants,true),b=calculusNumber(upper,constants,true);
  // Polynomials have no real poles or branch cuts: a verified primitive and
  // symbolic endpoints are sufficient, without first approximating the integral.
  if(Number.isFinite(a)&&Number.isFinite(b))try{
   const primitive=polynomialPrimitive(substituteConstants(source,constants),variable);
   if(primitive!==undefined){
    const exact=endpointDifference(primitive,variable,substituteConstants(lower,constants),substituteConstants(upper,constants));
    return {...result,value:calculusNumber(exact),display:exact,precision:{kind:'exact',expression:exact},graph:functionGraph(source,variable,constants,undefined,[a,b])};
   }
  }catch{/* Unsupported symbolic bounds retain the checked numerical path. */}
  const integral=checkedDefinite(x=>fn({[variable]:x}),substituteConstants(source,constants),variable,a,b,budget);
  const output=valueResult(integral.value,'数值近似；误差仅为数值估计。',integral.error);
  return {...output,graph:functionGraph(source,variable,constants,undefined,[a,b])};
 }
 if(operation==='极限')return {...valueResult(numericLimit(source,variable,calculusNumber(p.point??'0',constants,true),p.direction??'双侧',constants),'极限数值估计；有限采样不构成一般函数极限存在性的证明。'),graph:functionGraph(source,variable,constants)};
 if(operation==='零点'||operation==='驻点'){
  const start=calculusNumber(p.start??'-10',constants),end=calculusNumber(p.end??'10',constants),numeric=substituteConstants(source,constants),mapped=replaceVariables(numeric,{[variable]:'x'});
  compiled(source,constants,[variable]);
  const target=operation==='驻点'?symbolicTransform(mapped,'derivative','x'):mapped,analysis=analyzeFunction(target,'zeros',{},[start,end]),fn=compileExpression(mapped);
  const points=analysis.points.filter(pt=>{if(operation!=='驻点')return true;const h=1e-5*(1+Math.abs(pt.x)),a=(fn(pt.x)-fn(pt.x-h))/h,b=(fn(pt.x+h)-fn(pt.x))/h;return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-3*(1+Math.abs(a)+Math.abs(b));}).map(pt=>({x:pt.x,y:fn(pt.x)}));
  return {...result,points,display:points.length?points.map(pt=>`(${numberText(pt.x)}, ${numberText(pt.y)})`).join('；'):target==='0'?operation==='驻点'?'导数恒为 0，原函数所有可导点均为驻点':'原函数恒为 0，定义域内所有点均为零点':/恒为零/.test(analysis.note)?'可能恒零或采样退化，无法列出离散点集':'搜索区间内未找到符合条件的点',note:analysis.note,graph:functionGraph(source,variable,constants)};
 }
 if(operation==='二重积分'||operation==='三重积分'){
  const count=operation==='二重积分'?2:3,names=variableList(p.variables||(count===2?'x,y':'x,y,z'),count),fn=compiled(source,constants,names);
  const map=Object.fromEntries(names.map((n,i)=>[n,['x','y','z'][i]]));let value:number,domain=p.domain??'',shape:ReturnType<typeof ellipsoid>,ranges:Interval[]|undefined;
  if(p.domainMode==='bounds'){
   const keys=count===2?['inner','outer']:['inner','middle','outer'];
   const boundFunctions=keys.map((key,i)=>{const allowed=names.slice(i+1),lo=compiled(scalarSource(p[key+'Lower']??'0'),constants,allowed),hi=compiled(scalarSource(p[key+'Upper']??'1'),constants,allowed);return (env:Env):Interval=>[finite(lo(env)),finite(hi(env))];});
   value=nestedIntegral(names,boundFunctions,fn,budget);
   domain=keys.map((key,i)=>`${p[key+'Lower']??'0'}<=${names[i]}<=${p[key+'Upper']??'1'}`).join(',');
   if(keys.every(key=>['Lower','Upper'].every(side=>freeVariables(p[key+side]??'0',[]).every(n=>constants[n]!==undefined))))try{ranges=boundFunctions.map(f=>f({}));if(ranges.some(r=>!r.every(Number.isFinite)))ranges=undefined;}catch{}
  }else{const r=regionIntegral(source,domain,names,constants,budget,p.box);value=r.value;shape=r.shape;ranges=r.ranges;}
  let graph:CalculusGraph|undefined;
  if(count===2){const guard=mappedDomain(domain,names,constants),mappedSource=replaceVariables(substituteConstants(source,constants),map);graph={dimension:3,objects:[object(mappedSource,'source',{plot:{kind:'piecewise',branches:[{expression:mappedSource,domain:guard}]}})],note:'曲面仅显示积分区域内的被积函数。'};}
  else if(shape){const {center:c,radii:r}=shape;const coords=[`${c[0]}+${r[0]}*sin(u)*cos(v)`,`${c[1]}+${r[1]}*sin(u)*sin(v)`,`${c[2]}+${r[2]}*cos(u)`];graph={dimension:3,objects:[object('积分域','source',{plot:{kind:'parametric',expressions:coords,variables:['u','v'],ranges:[[0,Math.PI],[0,2*Math.PI]]}})],note:'三元积分只显示积分域边界，不把被积函数当作三维高度场。'};}
  else if(ranges){const objects:MathObject[]=[];for(let axis=0;axis<3;axis++)for(let side=0;side<2;side++){const other=[0,1,2].filter(i=>i!==axis),coords=[0,1,2].map(i=>i===axis?String(ranges![i][side]):i===other[0]?'u':'v');objects.push(object('积分域',`face${axis}${side}`,{plot:{kind:'parametric',expressions:coords,variables:['u','v'],ranges:[ranges[other[0]],ranges[other[1]]]}}));}graph={dimension:3,objects,note:'显示有限包围区域；复杂区域的完整边界暂不绘制。'};}
  return {...valueResult(value,'多重积分数值近似；有限采样预算内完成自适应积分，未收敛时不返回结果。'),graph};
 }
 const curve=operation.includes('曲线积分'),coordinates=splitComponents(curve?p.path??'':p.surface??'');if(coordinates.length===2)coordinates.push('0');if(coordinates.length!==3)throw Error('请用 (x,y,z) 填写参数曲线或参数曲面');
 const curveDimension=curve&&p.curveDimension==='2d'?2:3;if(curveDimension===2&&nerdamer(casSource(substituteConstants(coordinates[2],constants))).text('fractions')!=='0')throw Error('二维曲线的 z 分量必须为 0；请改选 3D 或修改曲线'); const names=curve?['t']:['u','v'],coordinateFns=coordinates.map(s=>compiled(s,constants,names)),derivatives=names.map(n=>coordinates.map(s=>compiled(symbolicTransform(s,'derivative',n),constants,names)));
 const field=components.map(s=>compiled(s,constants,['x','y','z']));
 const integrand=(env:Env)=>{
  const xyz=coordinateFns.map(fn=>finite(fn(env))),world={x:xyz[0],y:xyz[1],z:xyz[2]},du=derivatives[0].map(fn=>finite(fn(env)));
  if(curve)return vector?field.reduce((sum,fn,i)=>sum+finite(fn(world))*du[i],0)*(p.orientation==='反向'?-1:1):finite(field[0](world))*Math.hypot(...du);
  const dv=derivatives[1].map(fn=>finite(fn(env))),cross=[du[1]*dv[2]-du[2]*dv[1],du[2]*dv[0]-du[0]*dv[2],du[0]*dv[1]-du[1]*dv[0]];
  let sign=p.normal==='反向'?-1:1;if(vector&&(p.normal==='向上'||p.normal==='向下')){if(Math.abs(cross[2])<1e-12)throw Error('此曲面不能用统一的向上/向下法向，请选择参数正向或反向');sign=Math.sign(cross[2])*(p.normal==='向下'?-1:1);}
  return vector?field.reduce((sum,fn,i)=>sum+finite(fn(world))*cross[i],0)*sign:finite(field[0](world))*Math.hypot(...cross);
 };
 let value:number,ranges:Interval[],errorEstimate:number|undefined,exactValue:string|undefined;
 if(curve){ranges=domainBox(p.interval??'0<=t<=2*pi',['t'],constants);const integral=integrate(t=>integrand({t}),...ranges[0],budget);value=integral.value;errorEstimate=integral.error;
  if(vector)try{const potential=polynomialPotential(components.map(s=>substituteConstants(s,constants))),bounds=/^\s*(.*?)\s*(?:<=|≤|<)\s*t\s*(?:<=|≤|<)\s*(.*?)\s*$/.exec(p.interval??'0<=t<=2*pi');if(potential!==undefined&&bounds){let pulled=nerdamer(potential);coordinates.forEach((s,i)=>{pulled=pulled.sub(['x','y','z'][i],exactCasSource(substituteConstants(s,constants)));});exactValue=endpointDifference(pulled.text('fractions'),'t',substituteConstants(bounds[1],constants),substituteConstants(bounds[2],constants));if(p.orientation==='反向')exactValue=nerdamer(`-(${exactValue})`).text('fractions');const exact=calculusNumber(exactValue);if(Math.abs(exact-value)>errorEstimate+64*Number.EPSILON*Math.max(Math.abs(exact),Math.abs(value)))exactValue=undefined;}}catch{exactValue=undefined;}}
 else{const domain=p.domain??'0<=u<=1,0<=v<=1';ranges=domainBox(domain,names,constants);const polygon=polygonDomain(domain,names,constants,ranges);if(!polygon)throw Error('参数区域目前支持有界凸多边形，请用线性约束填写');value=integratePolygon(names,polygon,integrand,budget);}
 return {...valueResult(value,curve?vector?'沿指定方向计算 F(r(t))·r′(t) 的数值积分。':'按弧长元 |r′(t)| dt 计算的数值积分；与方向无关。':vector?'按参数曲面的定向面积元计算通量数值积分。':'按 |rᵤ×rᵥ| du dv 计算的数值积分。',errorEstimate),...(exactValue!==undefined?{value:calculusNumber(exactValue),display:exactValue,precision:{kind:'exact' as const,expression:exactValue}}:{}),graph:{dimension:curveDimension,objects:[object(curve?'积分路径':'积分曲面','source',{plot:{kind:'parametric',expressions:coordinates.slice(0,curveDimension).map(s=>substituteConstants(s,constants)),variables:names,ranges}})],note:curve?'图像来自实际积分路径。':'显示参数区域的包围矩形；非矩形参数区域的完整裁切暂不显示。'}};
}

