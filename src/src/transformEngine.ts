import nerdamer from 'nerdamer';
import {integrateTransformPart} from './calculusEngine';
import {complex, magnitude, multiply, polar} from './expansionComplex';
import {casNumber, complexEvaluator, evaluator, exact, expArgument, factors, parse, polynomial, publicExpression, sourceFor, splitTerms, stringify} from './transformExpression';
import {bilateralLaplaceInverse, finiteZ, laplace, laplaceForward, type ExactResult} from './transformRational';
import {containsSignal, fourierSignal, inverseLaplaceDelay, laplaceSignal, signalBreaks} from './transformSignals';
import {boundExpression, normalizeSequence, TransformError, transformBound, transformNumber as numberOf, type TransformPoint, type TransformRequest, type TransformResult} from './transformModel';
import {symbolicTransformIntegral,type IntegralBound} from './transformIntegralSymbolic';
import {casSource} from './plotAnalysis';
import {solveZ,zCircleEvaluator} from './transformZ';
import {sampleCurve,type Point3} from './plotRuntime';
import {normalizeContinuousSignals} from './transformDistributionInput';
import {generalizedTransform} from './transformDistributions';
import {curvePixelTolerance} from './curveSampling';
import {compensatedSum} from './numericResult';

const validVariable = (s: string) => /^\p{L}$/u.test(s) && !['e','i','π'].includes(s);
const multiplyText = (a: string, b: string) => '(' + a + ')*(' + b + ')';
const unsupportedFourier = '未找到可靠的傅里叶精确式。';
const zero = (text: string) => exact(text) === '0';

function gaussianTerm(text: string) {
 const parts = factors(parse(text));
 const exponent = parts.map(expArgument);
 const nonExponentials = parts.filter((_, i) => exponent[i] === undefined).map(stringify);
 if (nonExponentials.some(t => t.includes('abs'))) throw Error();
 const envelope = polynomial(nonExponentials.join('*') || '1', 'x', 8);
 const [constant = '0', linear = '0', quadratic = '0'] = polynomial(exponent.filter(t => t !== undefined).join('+') || '0', 'x', 2);
 if (!(casNumber(quadratic) < 0)) throw Error();
 return {envelope, a: exact('-(' + quadratic + ')'), b: linear, c: constant};
}

function gaussianFourier(text: string, inverse: boolean) {
 const {a, b, c, envelope} = gaussianTerm(text);
 const kernelSign = inverse ? '+' : '-';
 const argument = exact('(' + c + ')+((' + b + ')' + kernelSign + 'i*x)^2/(4*(' + a + '))');
 const slope = nerdamer.diff(argument,'x').text('fractions');
 let factor = '1';
 const moment = envelope.map((coefficient, k) => {
  // Differentiate the polynomial factor separately to keep the constant
  // normalization outside the CAS derivative of the Gaussian.
  if (k) factor = exact(nerdamer.diff(factor,'x').text('fractions')+'+'+multiplyText(factor,slope));
  return multiplyText(coefficient, multiplyText('(' + (inverse ? '-i' : 'i') + ')^' + k, factor));
 }).join('+');
 return 'sqrt(pi/(' + a + '))*exp(' + argument + ')*(' + moment + ')';
}

function elementaryFourier(text: string, inverse:boolean) {
 const parts = factors(parse(text));
 const exponential = parts.find(part => expArgument(part)?.includes('abs'));
 if (exponential) {
  const rest = exact(parts.filter(part => part !== exponential).map(stringify).join('*') || '1');
  if (nerdamer(rest).variables().length) throw Error();
  const arg = expArgument(exponential)!;
  const replaced = arg.replace(/\babs\(x\)/g, 'w');
  if (arg === replaced || /\bx\b/.test(replaced)) throw Error();
  const [shift, rate = '0'] = polynomial(replaced, 'w', 1);
  if (!(casNumber(rate) < 0)) throw Error();
  return multiplyText(rest, 'exp(' + shift + ')*(-2*(' + rate + '))/(x^2+(' + rate + ')^2)');
 }
 const fraction = nerdamer(text) as unknown as {numerator: ()=>unknown; denominator: ()=>unknown};
 const numerator = polynomial(String(fraction.numerator()), 'x', 0)[0];
 const [c, b, a] = polynomial(String(fraction.denominator()), 'x', 2);
 if (a === undefined) throw Error();
 const center=exact(`-(${b})/(2*(${a}))`), squared=exact(`(${c})/(${a})-(${center})^2`);
 if(!(casNumber(squared)>0))throw Error();
 const rate=`sqrt(${squared})`,phase=center==='0'?'0':`${inverse?'':'-'}i*(${center})*x`;
 return `pi*(${numerator})/((${a})*(${rate}))*exp(-(${rate})*abs(x)+${phase})`;
}

function fourier(source: string, inverse: boolean) {
 if (zero(source)) return '0';
 const expanded = nerdamer(source).expand().text('fractions');
 try {
  const sum = splitTerms(parse(expanded)).map(({node, sign}) => {
   const text = stringify(node);
   let value: string;
   try {value = gaussianFourier(text, inverse);}
   catch {value = elementaryFourier(text,inverse);}
   return multiplyText(String(sign), value);
  }).join('+');
  return exact(inverse ? '(' + sum + ')/(2*pi)' : sum);
 } catch {throw Error(unsupportedFourier);}
}

function convolution(first: string, second: string) {
 if (zero(first) || zero(second)) return '0';
 try {
  const f = gaussianTerm(exact(first)), g = gaussianTerm(exact(second));
  if (f.envelope.length !== 1 || g.envelope.length !== 1) throw Error();
  const total = '(' + f.a + '+' + g.a + ')';
  const linear = '(' + f.b + '-' + g.b + '+2*(' + g.a + ')*x)';
  const exponent = '(' + f.c + '+' + g.c + ')-(' + g.a + ')*x^2+(' + g.b + ')*x+' + linear + '^2/(4*' + total + ')';
  return exact(multiplyText(f.envelope[0], g.envelope[0]) + '*sqrt(pi/' + total + ')*exp(' + nerdamer(exponent).expand().text('fractions') + ')');
 } catch {
  throw Error('未找到可靠的卷积精确式。');
 }
}

function intervals(lower:number,upper:number,breaks:readonly number[]){
 const edges=[lower,...[...new Set(breaks)].filter(x=>x>lower&&x<upper).sort((a,b)=>a-b),upper];
 return edges.slice(1).map((hi,i)=>({lo:edges[i],hi}));
}

function sample(evaluate: ReturnType<typeof evaluator>, lower: number, upper: number, count: number, breaks:number[]=[],adaptive=false): TransformPoint[] {
 return intervals(lower,upper,breaks).flatMap(({lo,hi},segment)=>{
  const steps=Math.max(1,Math.round((count-1)*(hi-lo)/(upper-lower)));
  const inset=(hi-lo)*1e-8;
  const start=breaks.includes(lo)?lo+inset:lo,end=breaks.includes(hi)?hi-inset:hi;
  const points=Array.from({length:steps+1},(_,i)=>{
   const x=i===steps?end:start+(end-start)*(i/steps);
   try {return {x, ...evaluate(x), ...(segment&&i===0?{breakBefore:true}:{})};}
   catch {return {x, re: NaN, im: NaN};}
  });
  if(!adaptive||points.some(point=>!Number.isFinite(point.re)||!Number.isFinite(point.im)))return points;
  const peak=Math.max(1e-12,...points.map(point=>Math.max(Math.abs(point.re),Math.abs(point.im))));
  const sampler={kind:'parametric' as const,point:(x:number):Point3=>{
   try{const value=evaluate(x);return [x,value.re,value.im];}catch{return [x,NaN,NaN];}
  }};
  const project=([x,re,im]:Point3):Point3=>[350*(x-lower)/(upper-lower),177*(re/peak),177*(im/peak)];
  const lines=sampleCurve(sampler,[start,end],steps,curvePixelTolerance,project);
  return lines.flatMap((line,index)=>line.map(([x,re,im],i)=>({x,re,im,...((segment||index)&&!i?{breakBefore:true}:{})})));
 });
}

function integralEvaluator(request: TransformRequest, [lower, upper]: [number, number], first: string, second?: string, real=0) {
 const width = upper-lower;
 const finiteInterval = Number.isFinite(width);
 const evaluate = evaluator(first), other = second === undefined ? undefined : evaluator(second);
 const firstBreaks=signalBreaks(first),secondBreaks=second===undefined?[]:signalBreaks(second);
 const normalization = request.inverse ? 1/(2*Math.PI) : 1;
 let remaining=850000;
 const at=(x: number)=> {
  const panels = Math.max(9, other || !finiteInterval ? 9 : Math.ceil(Math.abs(x)*width/(2*Math.PI)));
  if (panels > 300) throw Error('区间内振荡过快，请缩小积分区间或输出范围。');
  let pointBudget=24000;
  const kernel = (t: number) => {
   if(--remaining<0||--pointBudget<0)throw Error('达到积分采样预算');
   const value=evaluate(t);
   if(!other&&value.re===0&&value.im===0)return value;
   return multiply(value, other ? other(x-t) : polar(normalization*Math.exp(-real*t),(request.inverse ? 1 : -1)*x*t));
  };
  // Check common interior singularities before open quadrature.
  for (const probe of [lower/2+upper/2, 0, x]) {
   if (probe > lower && probe < upper && !Number.isFinite(magnitude(kernel(probe)))) throw Error('积分区间内存在未定义点，请避开奇点再试。');
  }
  const realParts:number[]=[],imaginaryParts:number[]=[],errors:number[]=[];
  for(const {lo,hi} of intervals(lower,upper,[...firstBreaks,...secondBreaks.map(cut=>x-cut)])){
   const segments=finiteInterval?Math.max(2,Math.ceil(panels*(hi-lo)/width)):panels;
   const real=integrateTransformPart(t=>kernel(t).re,lo,hi,segments);
   const imag=integrateTransformPart(t=>kernel(t).im,lo,hi,segments);
   realParts.push(real.value);imaginaryParts.push(imag.value);errors.push(Math.hypot(real.error,imag.error));
  }
  return {re:compensatedSum(realParts),im:compensatedSum(imaginaryParts),error:compensatedSum(errors)};
 };
 return {at,evaluate,firstBreaks};
}

function previewDomain([lower,upper]:[number,number]):[number,number]{
 const previewLower = Number.isFinite(lower) ? lower : Number.isFinite(upper) ? upper-12 : -6;
 const previewUpper = Number.isFinite(upper) ? upper : Number.isFinite(lower) ? lower+12 : 6;
 return [previewLower,previewUpper];
}

function outputRange(request:TransformRequest,fallback=6):[number,number]{
 if(!request.output)return [-fallback,fallback];
 const lower=numberOf(request.output.lower),upper=numberOf(request.output.upper);
 if(!(upper>lower)||!Number.isFinite(upper-lower))throw Error('输出范围的最大值须大于最小值，且跨度须为有限实数。');
 return [lower,upper];
}

function sampleOutput(at:ReturnType<typeof integralEvaluator>['at'],[lower,upper]:[number,number]){
 const cache=new Map<number,TransformPoint>();
 let maxError=0,failed=0,reason='';
 const get=(x:number)=>{
  const cached=cache.get(x);if(cached)return cached;
  let point:TransformPoint;
  try{
   const {re,im,error}=at(x);
   if(![re,im,error].every(Number.isFinite))throw Error('结果溢出');
   maxError=Math.max(error,maxError);point={x,re,im};
  }catch(error){failed++;reason=error instanceof Error?error.message:'';point={x,re:NaN,im:NaN};}
  cache.set(x,point);return point;
 };
 const initial=Array.from({length:33},(_,i)=>get(i===32?upper:lower+(upper-lower)*i/32));
 const scale=Math.max(1e-9,...initial.filter(p=>Number.isFinite(p.re)).map(p=>magnitude(p)));
 function refine(a:TransformPoint,b:TransformPoint,depth:number){
  if(!Number.isFinite(a.re)||!Number.isFinite(b.re)||cache.size>=129)return;
  const middle=get(a.x/2+b.x/2);
  if(depth<2&&Math.hypot(middle.re-(a.re+b.re)/2,middle.im-(a.im+b.im)/2)>.004*scale){
   refine(a,middle,depth+1);refine(middle,b,depth+1);
  }
 }
 for(let i=1;i<initial.length;i++)refine(initial[i-1],initial[i],0);
 const count=cache.size-failed;
 if(count<2)throw new TransformError('precision','数值变换未能确认积分收敛或达到所需精度。'+(reason?' '+reason:''));
 return {samples:[...cache.values()].sort((a,b)=>a.x-b.x),sampling:{count,failed,maxError}};
}

function numericTransform(request:TransformRequest,bounds:[number,number],first:string,second?:string):TransformResult{
 const sliceReal=request.kind==='laplace'?numberOf(request.output?.real??'1'):undefined;
 const {at,evaluate,firstBreaks}=integralEvaluator(request,bounds,first,second,sliceReal);
 const range=outputRange(request,10), pointText=request.output?.point??request.interval?.point;
 const spectral=sampleOutput(at,range);
 let value:TransformResult['value'],pointNote='';
 if(pointText?.trim()){
  try{const point=numberOf(pointText);value={...at(point),point};}catch{pointNote='指定点无效或未达到数值精度。';}
 }
 return {method:'numeric',value,interval:bounds,outputRange:range,sliceReal,...spectral,
  note:['当前未求得解析式。',pointNote].filter(Boolean).join(''),
  ...(request.kind==='fourier'?{inputSamples:sample(evaluate,...previewDomain(bounds),121,firstBreaks,true)}:{})};
}

function finiteSequence(source:string) {
 const text = source.trim().replace(/，/g, ',');
 if (!/^\[[^\[\]]+\]$/.test(text)) throw Error('有限序列请用 [1,2,3] 的格式。');
 const items = text.slice(1,-1).split(',');
 if (items.length > 64) throw Error('有限序列最多输入 64 项。');
 return items.map(value => {numberOf(value);return exact(sourceFor(value,'x',false));});
}

function discreteConvolution(request:TransformRequest):TransformResult {
 const first = finiteSequence(request.source), second = finiteSequence(request.second??'');
 const terms = Array.from({length:first.length+second.length-1}, (_, n) => {
  const overlap = first.flatMap((a,k) => second[n-k] === undefined ? [] : [multiplyText(a, second[n-k])]);
  return exact(overlap.join('+'));
 });
 return {method:'exact', terms, ...(request.graph!==false ? {samples:terms.map((t,x)=>({x,re:casNumber(t),im:0}))} : {})};
}

function zResult(result:ExactResult,request:TransformRequest):TransformResult{
 const {inverse,sidedness,target,graph}=request;
 const expression=result.expression===undefined?undefined:publicExpression(result.expression,target);
 const exactResult:TransformResult={method:'exact',expression,condition:result.condition,terms:result.terms,recurrence:result.recurrence};
 if(graph===false)return exactResult;
 if(inverse){
  if(sidedness==='two-sided'&&result.expression){
   const read=evaluator(result.expression);
   exactResult.samples=Array.from({length:13},(_,i)=>({x:i-6,...read(i-6)}));
  }else if(result.terms)exactResult.samples=result.terms.map((term,x)=>({x,re:casNumber(term),im:0}));
 }else if(result.expression&&request.roc?.trim()){
  try{
   const radius=numberOf(request.roc);
   const region=result.zRegion??{inner:0,outer:Infinity};
   if(radius<=region.inner||radius>=region.outer)return {...exactResult,note:'所选采样圆不在收敛域内。'};
   const read=complexEvaluator(result.expression);
   exactResult.circleRadius=radius;
   exactResult.samples=sample(angle=>read(polar(radius,angle)),-Math.PI,Math.PI,121);
  }catch{exactResult.note='解析式已求得，所选采样圆无法绘制。';}
 }
 return exactResult;
}

export function calculateTransform(request: TransformRequest): TransformResult {
 const {kind, inverse, variable, target, graph} = request;
 if (!validVariable(variable) || !validVariable(target) || (variable === target && kind !== 'convolution')) {
  throw Error('请输入单个字母作为变量（e、i、π 除外）。变换的输入与输出变量须不同。');
 }
 if (kind === 'convolution' && request.discrete) return discreteConvolution(request);
 if (kind === 'z' && !inverse && request.source.trim().startsWith('[')) {
  return zResult(finiteZ(finiteSequence(request.source),target),request);
 }
 if(kind==='z'&&/(?:δ|dirac|impulse)\s*[′'’″]/u.test(request.source))throw new TransformError('unsupported','离散 Kronecker 冲激没有连续冲激导数，请使用离散差分。');
 const first = sourceFor(kind==='z'?normalizeSequence(request.source):normalizeContinuousSignals(request.source),variable,kind!=='z',request.parameters);
 const second = kind==='convolution' ? sourceFor(normalizeContinuousSignals(request.second??''),variable,true,request.parameters) : undefined;
 if(kind==='convolution'&&[first,second].some(text=>/\bdirac[a-z]*\(/.test(text??'')))throw new TransformError('unsupported','此冲激卷积暂不支持，请使用单独的傅里叶或拉普拉斯变换。');
 let domain: [IntegralBound, IntegralBound]=[{value:kind==='laplace'&&request.sidedness!=='two-sided'?0:-Infinity,text:'0'},{value:Infinity,text:'0'}];
 if (request.interval && (kind === 'fourier' || kind === 'convolution')) {
  const {lower:lowerText,upper:upperText}=request.interval;
  const lower = transformBound(lowerText,request.parameters), upper = transformBound(upperText,request.parameters);
  if (!(upper > lower)) throw Error('积分上限必须大于下限。');
  if (Number.isFinite(lower) && Number.isFinite(upper) && !Number.isFinite(upper-lower)) throw Error('积分区间过大。');
  domain = [{value:lower,text:Number.isFinite(lower)?casSource(boundExpression(lowerText,request.parameters)):'0'},
   {value:upper,text:Number.isFinite(upper)?casSource(boundExpression(upperText,request.parameters)):'0'}];
 }
 const bounds:[number,number]=[domain[0].value,domain[1].value];
 const full=bounds[0]===-Infinity&&bounds[1]===Infinity;
 const distribution=generalizedTransform(first,request,bounds,{
  regular:source=>{
   const result=calculateTransform({...request,source:publicExpression(source,variable),parameters:undefined,graph:false});
   return {...result,expression:result.expression===undefined?undefined:sourceFor(result.expression,target,true)};
  },
  sample:(expression,breaks,input)=>{
   const range=input&&!request.graphInput?previewDomain(bounds):outputRange(request);
   const evaluate=kind==='laplace'&&!inverse&&!input&&request.output?((fn)=>((x:number)=>fn(complex(numberOf(request.output!.real??'1'),x))))(complexEvaluator(expression)):evaluator(expression);
   return sample(evaluate,...range,121,breaks,true);
  },
 });
 if(distribution)return distribution;
 const signal=containsSignal(first);
 let result:ExactResult;
 let integralInfo:ReturnType<typeof symbolicTransformIntegral>|undefined;
 let laplaceBounds:[number,number]=[-Infinity,Infinity];
 try {
  if (signal && inverse && kind!=='fourier') throw Error('逆变换请输入对应变换域中的表达式。');
  if(kind==='fourier'){
   let known:string|undefined;
   if(full)try{known=signal?fourierSignal(first,inverse):fourier(first,inverse);}catch(error){
    if(error instanceof Error&&error.message.includes('广义函数'))throw new TransformError('divergent',error.message);
   }
   if(known!==undefined)result={expression:known};
   else{integralInfo=symbolicTransformIntegral(first,domain,kind,inverse);result=integralInfo;}
  }else if(kind==='laplace'){
   if(inverse&&request.sidedness==='two-sided'){
    if(!request.roc?.trim())throw Error('双边拉普拉斯逆变换需要输入收敛带内的参考实部。');
    const real=numberOf(request.roc);
    try{result=bilateralLaplaceInverse(first,real,variable);}
    catch(error){
     if(error instanceof Error&&error.message)throw error;
     throw new TransformError('unsupported','目前仅支持可分解为实极点或简单二阶项的双边拉普拉斯逆变换。');
    }
   }else if(inverse)result=inverseLaplaceDelay(first,variable,target)??laplace(first,true,variable,target);
   else{
    let known:ReturnType<typeof laplaceForward>|undefined;
    if(!full&&!signal)try{known=laplaceForward(first);}catch{/* Try other analytic integrands. */}
    if(known){
     laplaceBounds[0]=known.boundary===undefined?-Infinity:evaluator(known.boundary)(0).re;
     result={expression:known.expression,condition:known.boundary===undefined?undefined:`Re(${target}) > ${laplaceBounds[0]}`};
    }else{
     try{integralInfo=symbolicTransformIntegral(first,domain,kind);}catch(error){
      if(full||error instanceof TransformError)throw error;
      const fallback=laplaceSignal(first,target);
      if(!fallback.expression)throw error;
      const boundary=fallback.condition?.split(' > ')[1];
      integralInfo={expression:fallback.expression,minimum:boundary?casNumber(boundary):-Infinity,maximum:Infinity,
       note:undefined,specialFunction:undefined,graphByIntegral:false};
     }
     const {minimum,maximum}=integralInfo;
     laplaceBounds=[minimum,maximum];
     const axis=`Re(${target})`;
     result={expression:integralInfo.expression,condition:[Number.isFinite(minimum)?`${axis} > ${minimum}`:'',Number.isFinite(maximum)?`${axis} < ${maximum}`:''].filter(Boolean).join('，')||undefined};
    }
   }
  }else if(kind==='z')result=solveZ(first,request);
  else{
   if(!full||signal||containsSignal(second!))throw Error('当前没有此区间的卷积解析式。');
   result={expression:convolution(first,second!)};
  }
 } catch (error) {
  if(kind==='z'&&error instanceof TransformError&&error.code==='unsupported'){
   const numeric=zCircleEvaluator(first,request);
   if(numeric){
    const range:[number,number]=[-Math.PI,Math.PI];
    return {method:'numeric',outputRange:range,circleRadius:numeric.radius,...sampleOutput(numeric.at,range),
     condition:`已验证的充分收敛条件 |${target}| > 1`,note:'按离散求和采样。误差估计包含未求和尾项的上界。'};
   }
  }
  if(error instanceof TransformError)throw error;
  if (kind==='z' || (kind==='laplace'&&inverse)){
   throw error;
  }
  return numericTransform(request,bounds,first,second);
 }
 const expression = result.expression === undefined ? undefined : publicExpression(result.expression,target);
 const show = graph !== false;
 if (kind==='z'){
  const value=zResult(result,request);
  return first.includes('impulse(')?{...value,note:[value.note,'δ[n] 为离散 Kronecker 冲激；采用离散求和，无连续 Dirac 尺度因子。'].filter(Boolean).join(' ')}:value;
 }
 const range=kind==='laplace'&&inverse&&request.sidedness!=='two-sided'&&!request.output?[0,6] as [number,number]:outputRange(request);
 const sliceReal=kind==='laplace'&&!inverse&&request.output?numberOf(request.output.real??'1'):undefined;
 const onSlice=sliceReal===undefined||(sliceReal>laplaceBounds[0]&&sliceReal<laplaceBounds[1]);
 const pointText=request.output?.point??request.interval?.point;
 const sincEdges=kind==='fourier'&&full&&result.expression&&/\brect\(/.test(result.expression)?signalBreaks(result.expression):[];
 const exactResult:TransformResult={...result,method:'exact',meaning:'ordinary',expression,sliceReal,
  ...(kind==='fourier'||kind==='convolution'||(kind==='laplace'&&!inverse)?{interval:bounds,outputRange:range}:{}),
  specialFunction:integralInfo?.specialFunction,
  note:sincEdges.length?'矩形谱公式适用于谱边缘之外。边缘的半值采用对称主值约定，普通双侧反常积分需另行判断。':integralInfo?.note};
 if(!onSlice)return {...exactResult,note:'所选 Re(s) 不在收敛域内，请调整采样截面。'};
 const needsPlot=show&&!!result.expression&&(kind!=='laplace'||inverse||sliceReal!==undefined);
 if((needsPlot||pointText?.trim())&&result.expression){
  // Integrating the original source avoids cancellation at removable poles and
  // overflow from subtracting large complex erf values along the real-frequency axis.
  let at:ReturnType<typeof integralEvaluator>['at']|undefined;
  if(integralInfo?.graphByIntegral)at=integralEvaluator(request,bounds,first,second,sliceReal).at;
  const evaluate=at??(sliceReal!==undefined?((fn)=>((x:number)=>fn(complex(sliceReal,x))))(complexEvaluator(result.expression)):evaluator(result.expression));
  if(needsPlot){
   if(at)try{Object.assign(exactResult,sampleOutput(at,range));}catch{exactResult.note='解析式已求得。当前图窗内数值采样精度不足。';}
   else exactResult.samples=sample(evaluate,...range,121,signalBreaks(result.expression),true);
  }
  if(pointText?.trim()){
   try{
    const point=numberOf(pointText);
    if(sincEdges.some(edge=>Math.abs(edge-point)<=8*Number.EPSILON*Math.max(1,Math.abs(edge)))){
     exactResult.note+='所选位置是谱边缘，未返回普通积分值。';
    }else{
     const value=at?at(point):{...evaluate(point),error:0};
     if(!Number.isFinite(magnitude(value)))throw Error();
     exactResult.value={...value,point};
    }
   }catch{exactResult.note=[exactResult.note,'指定点无效或未达到数值精度。'].filter(Boolean).join('');}
  }
 }
 if(show&&kind==='fourier')exactResult.inputSamples=sample(evaluator(first),...(request.graphInput?outputRange(request):previewDomain(bounds)),121,signalBreaks(first),true);
 return exactResult;
}
