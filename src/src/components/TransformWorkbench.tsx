import {useEffect, useState} from 'react';
import {AnalysisField, AnalysisSelect} from './AnalysisControls';
import {CornerMathField, InputCornerSelect} from './InputCorner';
import {EquationMath} from './EquationMath';
import {GraphToggle} from './GraphToggle';
import {TransformGraph} from './TransformGraph';
import {TransformFormula} from './TransformFormula';
import {ThemeSelect} from './ThemeSelect';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {numberText} from '../calculusInput';
import {requestMath} from '../mathClient';
import {transformInputFunctions,transformParameters,type TransformKind,type TransformPoint,type TransformRequest,type TransformResult} from '../transformModel';

const types: {value:TransformKind;label:string}[] = [
 {value:'fourier',label:'傅里叶变换'}, {value:'laplace',label:'拉普拉斯变换'},
 {value:'z',label:'Z 变换'}, {value:'convolution',label:'卷积'},
];
type Draft = {
 source: string; second: string; firstSequence:string; secondSequence:string; variable: string; target: string;
 convolutionType: string; lower: string; upper: string; point: string;
 outputLower:string; outputUpper:string; real:string; roc:string;
 sidedness:'one-sided'|'two-sided'; parameters:Record<string,string>;
};
const continuous = '连续函数', discrete = '离散序列';
function defaults(kind: TransformKind, inverse: boolean): Draft {
 const domain = {fourier:['t','ω'], laplace:['t','s'], z:['n','z'], convolution:['t','t']}[kind];
 return {firstSequence:'',secondSequence:'',source:'',second:'',variable:domain[inverse ? 1 : 0],target:domain[inverse ? 0 : 1],
  convolutionType:continuous,lower:'−∞',upper:'+∞',point:'',outputLower:'-10',outputUpper:'10',real:'1',roc:'',sidedness:'one-sided',parameters:{}};
}

const boundLabels = {lower:'积分下限',upper:'积分上限'};
function TransformIntervalControl({label,lower,upper,onChange,onEdit}:{label:string;lower:string;upper:string;
 onChange:(key:'lower'|'upper',value:string)=>void;onEdit:(input:HTMLInputElement)=>void}) {
 return <fieldset className="transform-interval"><legend>{label}</legend><div className="transform-interval-row">
  {(['lower','upper'] as const).map(key=><div className="transform-bound-field" key={key}>
   <AnalysisField label={boundLabels[key]} value={key==='lower'?lower:upper} onChange={value=>onChange(key,value)} onEdit={onEdit} math standardNotation/>
  </div>)}
 </div></fieldset>;
}

function complexText({re,im}:Pick<TransformPoint,'re'|'im'>){
 const imaginary=Math.abs(im)===1?'i':numberText(Math.abs(im))+'i';
 return (re||!im?numberText(re):'')+(im?(im<0?'−':re?'+':'')+imaginary:'');
}

function SignalPlot({samples,label,variable,spectrum,discrete=false,inspect=false}: {samples:TransformPoint[];label:string;variable:string;spectrum?:string;discrete?:boolean;inspect?:boolean}) {
 const [chosen,setChosen]=useState<number>();
 const plotted = !spectrum || spectrum==='实部与虚部' ? samples : samples.map(({x,re,im,breakBefore})=>{
  const magnitude = Math.hypot(re,im);
  const value=spectrum==='实部'?re:spectrum==='虚部'?im:spectrum==='幅度谱'?magnitude:spectrum==='幅值平方'?magnitude**2:magnitude>0?Math.atan2(im,re):NaN;
  return {x,re:value,im:0,breakBefore};
 });
 const points = plotted.filter(p => Number.isFinite(p.re) && Number.isFinite(p.im));
 if (points.length < (discrete?1:2)) return <div><span>{label}</span><p>当前图窗没有足够的有效采样点。</p></div>;
 const plotImaginary = points.some(p => p.im !== 0);
 const left = samples[0].x, right = samples.at(-1)!.x===left ? left+1 : samples.at(-1)!.x;
 const extent = Math.max(...points.map(p => Math.abs(p.re)), ...points.map(p => Math.abs(p.im))) || 1;
 const low = Math.min(0, ...points.map(p => p.re/extent), ...points.map(p => p.im/extent));
 const high = Math.max(0, ...points.map(p => p.re/extent), ...points.map(p => p.im/extent));
 const range = high-low || 1;
 const x = (value:number) => 38+350*(value-left)/(right-left);
 const y = (value:number) => 205-177*(value/extent-low)/range;
 function path(name:'re'|'im'){
  let next = 'M';
  return plotted.map(point => {
   if (!Number.isFinite(point[name])) {next='M';return '';}
   if (point.breakBefore) next='M';
   const command = next+x(point.x).toFixed(2)+','+y(point[name]).toFixed(2);
   next = 'L';
   return command;
  }).join(' ');
 }
 const middle = left+(right-left)/2;
 const ticks = discrete ? [...new Set([left,Math.round(middle),right])] : [left,middle,right];
 const picked=samples.find(p=>p.x===chosen&&Number.isFinite(p.re)&&Number.isFinite(p.im));
 const pickable=samples.filter(p=>Number.isFinite(p.re)&&Number.isFinite(p.im));
 return <div><span>{label}</span><svg viewBox="0 0 420 240" role="img" aria-label={label+'图像'} tabIndex={inspect?0:undefined}
  onClick={inspect?event=>{
   const svg=event.currentTarget,matrix=svg.getScreenCTM();if(!matrix)return;
   const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
   setChosen(pickable.reduce((best,p)=>Math.abs(x(p.x)-point.x)<Math.abs(x(best.x)-point.x)?p:best).x);
  }:undefined} onKeyDown={inspect?event=>{
   if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
   event.preventDefault();const index=pickable.findIndex(p=>p.x===chosen);
   setChosen(pickable[Math.max(0,Math.min(pickable.length-1,index+(event.key==='ArrowLeft'?-1:1)))].x);
  }:undefined}>
  <path d={'M38 '+y(0)+'H388 M'+x(left<=0&&right>=0?0:left)+' 20V210'} className="calc-axis"/>
  {discrete?points.map(point=><g key={point.x} className="transform-stem">
   <path d={'M'+x(point.x)+' '+y(0)+'V'+y(point.re)} className="calc-curve"/>
   <circle cx={x(point.x)} cy={y(point.re)} r="3"/><title>{'['+point.x+'] = '+numberText(point.re)}</title>
  </g>):<path d={path('re')} className="calc-curve" data-transform-trace="real" strokeLinejoin="round" strokeLinecap="round"/>}
  {plotImaginary&&<path d={path('im')} className="calc-curve transform-imaginary" data-transform-trace="imaginary" strokeLinejoin="round" strokeLinecap="round"/>}
  {ticks.map(tick=><text key={tick} x={x(tick)} y="223" textAnchor="middle">{Number(tick.toPrecision(3))}</text>)}
  <text x="415" y="223" textAnchor="end">{variable}</text>
  {picked&&<path className="calc-axis" d={`M${x(picked.x)} 20V210`} strokeDasharray="3 4"/>}
 </svg>{plotImaginary&&<span>实部（实线） · 虚部（虚线）</span>}
 {picked&&<output aria-label="采样点" className="analysis-note">{variable} = {numberText(picked.x)}，值 ≈ {complexText(picked)}</output>}</div>;
}

function resultFormula(result: TransformResult, variable: string, kind: TransformKind, inverse: boolean) {
 const name = kind==='convolution'?'h':kind==='z'?(inverse?'a':'A'):inverse?'f':'F';
 if(result.distribution)return <TransformFormula result={result} variable={variable} name={name}/>;
 if(result.method==='numeric')return <span>数值函数 · {result.sampling?.count} 个有效采样点</span>;
 if (result.expression !== undefined) return kind==='z'&&inverse ?
  <>{name}[{variable}] = <EquationMath text={result.expression} named/></> :
  <EquationMath text={name+'('+variable+')='+result.expression} named/>;
 if (!result.recurrence) return <>{name}[{variable}] = [<EquationMath text={result.terms?.join(', ')??''} named/>]</>;
 const recurrence = result.recurrence;
 return <>
  <span>{name}[{variable}] = </span>
  <span className="formula-fraction">
   <span>b<sub>{variable}</sub>{recurrence.denominator.length>1&&<> − ∑<sub>k=1</sub><sup>{recurrence.denominator.length-1}</sup> d<sub>k</sub>{name}[{variable}−k]</>}</span>
   <span>d<sub>0</sub></span>
  </span>
 </>;
}

type Job = {key:string; graph:boolean; result?:TransformResult; error?:string; graphError?:string};
export function TransformWorkbench({active}: {active:boolean}){
 const [kind,setKind] = useState<TransformKind>('fourier');
 const [directions,setDirections] = useState<Partial<Record<TransformKind,boolean>>>({});
 const inverse = directions[kind]??false, scope = kind+':'+inverse;
 const [drafts,setDrafts] = useState<Record<string,Draft>>({});
 const [submissions,setSubmissions] = useState<Record<string,{input:string;revision:number}>>({});
 const [jobs,setJobs] = useState<Record<string,Job>>({});
 const [showGraph,setShowGraph] = useState(false);
 const [spectrum,setSpectrum] = useState('幅度谱');
 const keyboard = useInlineFormulaKeyboard(active,transformInputFunctions);
 const draft = drafts[scope]??defaults(kind,inverse);
 const isFourier = kind==='fourier', isZ = kind==='z', isConvolution = kind==='convolution';
 const isDiscrete = isConvolution&&draft.convolutionType===discrete;
 const hasInterval = isFourier || (isConvolution&&!isDiscrete);
 const hasOutput=hasInterval||(kind==='laplace'&&!inverse);
 const parameterNames=isDiscrete?[]:[...new Set([
  ...[draft.source,...(isConvolution?[draft.second]:[])].flatMap(source=>transformParameters(source,draft.variable.trim())),
  ...(hasInterval?[draft.lower,draft.upper].flatMap(source=>transformParameters(source,'')):[]),
 ])];
 const request:TransformRequest = {kind,inverse,source:isDiscrete?draft.firstSequence:draft.source,
  second:isConvolution?(isDiscrete?draft.secondSequence:draft.second):undefined,
  variable:isDiscrete?'n':draft.variable.trim(),target:isDiscrete?'n':draft.target.trim(),discrete:isDiscrete,
  interval:hasInterval?{lower:draft.lower,upper:draft.upper}:undefined,
  output:hasOutput?{lower:draft.outputLower,upper:draft.outputUpper,point:draft.point,...(kind==='laplace'?{real:draft.real}:{})}:undefined,
  sidedness:kind==='laplace'||isZ?draft.sidedness:undefined,
  roc:(inverse&&(isZ||kind==='laplace')&&draft.sidedness==='two-sided')||(isZ&&!inverse)?draft.roc:undefined,
  parameters:Object.fromEntries(parameterNames.map(name=>[name,draft.parameters[name]??'']))};
 const inputKey = JSON.stringify(request);
 const submission = submissions[scope];
 const graph = showGraph;
 const jobKey = submission?.input===inputKey ? JSON.stringify([inputKey,submission.revision]) : '';
 const current = jobs[scope]?.key===jobKey ? jobs[scope] : undefined;
 const needsGraph = graph && current?.result && !current.result.samples && !current.graph && !current.graphError;
 useEffect(()=>{
  if (!active || !jobKey || (current && !needsGraph)) return;
  const controller = new AbortController();
  const data:TransformRequest = {...JSON.parse(inputKey),graph};
  void requestMath<TransformResult>({operation:'transforms',expression:data.source,amplitude:1,transform:data},controller.signal)
   .then(result=>{if(!controller.signal.aborted)setJobs(old=>({...old,[scope]:{key:jobKey,graph,result}}));},
    error=>{
     if(controller.signal.aborted)return;
     const failed = needsGraph && current ? {...current,graphError:error.message} : {key:jobKey,graph,error:error.message};
     setJobs(old=>({...old,[scope]:failed}));
    });
  return ()=>controller.abort();
 },[active,scope,graph,inputKey,jobKey,current,needsGraph]);

 const result = current?.result, busy = Boolean(jobKey&&!current);
 const variable = request.variable || defaults(kind,inverse).variable, target = request.target || defaults(kind,inverse).target;
 const expressionLabel = isFourier?(inverse?'频域函数 F('+variable+')':'时域函数 f('+variable+')'):
  isZ?(inverse?'Z 域表达式':'数列表达式'):isConvolution?(isDiscrete?'第一个序列 f[n]':'第一个函数 f('+variable+')'):inverse?'拉普拉斯域表达式':'输入函数';
 const conditionPrefix = '充分收敛条件 ';
 const formula = isFourier?<>{inverse&&<EquationMath text="1/(2*pi)" named/>} ∫ <EquationMath text={inverse?`F(${variable})*e^(i*${variable}*${target})`:`f(${variable})*e^(-i*${target}*${variable})`} named/> d{variable}</>:
  kind==='laplace'?(inverse?'拉普拉斯逆变换':<>{draft.sidedness==='two-sided'?'双边':'单边'}拉普拉斯 · ∫ <EquationMath text={`f(${variable})*e^(-${target}*${variable})`} named/> d{variable}</>):
  isZ?(draft.sidedness==='two-sided'?'双边 Z 变换 · 全整数求和':'单边 Z 变换 · 从 n = 0 求和'):isDiscrete?'有限序列从 n = 0 开始，序列外的项取 0。':
  <>连续卷积 · ∫ <EquationMath text={`f(τ)*g(${variable}-τ)`} named/> dτ</>;
 function change<K extends keyof Draft>(key:K,value:Draft[K]){
  setDrafts(old=>({...old,[scope]:{...(old[scope]??defaults(kind,inverse)),[key]:value}}));
 }
 function field(key:'variable'|'target'|'point'|'outputLower'|'outputUpper'|'real'|'roc',label:string){
  return <AnalysisField label={label} math standardNotation value={draft[key]} onChange={value=>change(key,value)} onEdit={keyboard.open}/>;
 }
 return <>
  <div className="calculator-task-grid transform-task-grid">
   <div className="calculator-entry-column">
    <section className="module-result transform-result" aria-label="数学变换结果" aria-busy={busy}>
     <div className="module-panel-heading result-panel-heading">
      <span>变换结果</span>
      <GraphToggle checked={graph} onChange={setShowGraph} controls="transform-graph"/>
     </div>
     <div aria-live="polite">
      {busy?<p role="status">正在计算…</p>:current?.error?<p role="alert">{current.error}</p>:result?
       <output className="calculator-symbolic math">{resultFormula(result,target,kind,inverse)}</output>:
       <p>{formula}</p>}
     </div>
     {result?.meaning&&result.meaning!=='ordinary'&&<p className="transform-meaning">{result.meaning==='principal-value'?'广义变换 · 含主值分布 PV':'广义函数意义下的变换'}</p>}
     {result?.condition&&<p>{result.condition.startsWith(conditionPrefix)?conditionPrefix:null}<EquationMath text={result.condition.replace(conditionPrefix,'')} named/></p>}
     {result?.method==='numeric'&&<p>{formula}{!isZ&&!isFourier&&<>。{kind==='laplace'?'虚部':'输出范围'} [{result.outputRange?.map(numberText).join(', ')}]</>}</p>}
     {result?.interval&&<p>积分区间 [{result.interval.map(numberText).join(', ')}]{result.sliceReal!==undefined&&<> · Re({target}) = {numberText(result.sliceReal)}</>}</p>}
     {result?.circleRadius!==undefined&&<p>采样圆 |{target}| = {numberText(result.circleRadius)} · 相位范围 [−π, π]</p>}
     {result?.specialFunction&&<p>erf 为误差函数。</p>}
     {result?.sampling&&<p>采样点最大误差估计 <EquationMath text={numberText(result.sampling.maxError)} named/>
      {result.sampling.failed>0&&<> · {result.sampling.failed} 个位置未达到精度</>}</p>}
     {result?.value&&<p>{result.sliceReal===undefined?target:`Im(${target})`} = {numberText(result.value.point)} 时，值 ≈ {complexText(result.value)}
      {result.value.error>0&&<> · 误差估计 {numberText(result.value.error)}</>}</p>}
     {result?.note&&<p>{result.note}</p>}
     {result?.recurrence&&<p>令 <EquationMath text={'q=1/'+variable} named/>。分子系数 bₖ（升幂）<EquationMath text={result.recurrence.numerator.join(', ')} named/>，
      分母系数 dₖ（升幂）<EquationMath text={result.recurrence.denominator.join(', ')} named/>。负下标项和缺省系数取 0。</p>}
     {!isDiscrete&&result?.terms&&<p className="transform-terms">前 {result.terms.length} 项（从 0 开始）<EquationMath text={result.terms.join(', ')} named/></p>}
     <div className="transform-result-actions"><button type="submit" form="transform-calculation-form" className="primary" disabled={busy}>执行变换</button></div>
    </section>
   {graph&&<figure id="transform-graph" className="calculator-diagram transform-diagram">
    {(isFourier||result?.distribution)&&result?<TransformGraph key={jobKey} request={request} result={result} spectrum={spectrum} onSpectrum={setSpectrum}/>:result?.samples?<div className="transform-graphs">
     {isFourier&&<ThemeSelect label="频谱显示" value={spectrum} options={['幅度谱','相位谱','实部','虚部','实部与虚部','幅值平方'].map(value=>({value,label:value}))}
      onChange={setSpectrum} popupPlacement="auto"/>}
     {isFourier&&inverse&&result.inputSamples&&<SignalPlot key={jobKey+':time'} samples={result.samples} variable={target} label="时域" inspect/>}
     {isFourier&&!inverse&&result.inputSamples&&<SignalPlot samples={result.inputSamples} variable={variable} label="时域"/>}
     {isFourier&&(!inverse||result.inputSamples)&&<SignalPlot key={jobKey+':frequency'} samples={inverse?result.inputSamples!:result.samples} variable={inverse?variable:target} label="频域" spectrum={spectrum} inspect/>}
     {!isFourier&&<SignalPlot key={jobKey} samples={result.samples} variable={result.circleRadius!==undefined?'arg '+target:kind==='laplace'&&!inverse?'Im('+target+')':target}
      label="结果" discrete={isDiscrete||(isZ&&inverse)} inspect/>}
     {spectrum==='相位谱'&&isFourier&&<span className="analysis-note">相位单位为弧度。</span>}
    </div>:<p className="analysis-note" role={current?.graphError?'alert':undefined}>{current?.graphError??(busy||needsGraph?'正在生成图像…':result?.note??'执行变换后查看图像。')}</p>}
   </figure>}
    <section className="module-input-panel" aria-label="数学变换输入">
     <div className="calculator-mode"><ThemeSelect label="变换类型" value={kind} options={types}
      onChange={value=>{keyboard.close();setKind(value as TransformKind);}} popupPlacement="auto"/></div>
     <form id="transform-calculation-form" noValidate onSubmit={event=>{
      event.preventDefault(); keyboard.close();
      setSubmissions(old=>({...old,[scope]:{input:inputKey,revision:(old[scope]?.revision??0)+1}}));
     }}>
      <div className="module-fields">
       {isConvolution?<div className="transform-convolution-inputs">
        <CornerMathField label={expressionLabel} value={request.source} onChange={value=>change(isDiscrete?'firstSequence':'source',value)}
         inlineKeyboard standardNotation onEdit={keyboard.open} corner={null}/>
        <CornerMathField label={isDiscrete?'第二个序列 g[n]':'第二个函数 g('+variable+')'} value={request.second??''}
         onChange={value=>change(isDiscrete?'secondSequence':'second',value)} inlineKeyboard standardNotation onEdit={keyboard.open} corner={null}/>
       </div>:<CornerMathField label={expressionLabel} value={request.source} onChange={value=>change('source',value)}
        inlineKeyboard standardNotation onEdit={keyboard.open} corner={<InputCornerSelect label="变换方向"
         value={inverse?'inverse':'forward'} options={isFourier?[{value:'forward',label:'时域 → 频域'},{value:'inverse',label:'频域 → 时域'}]:
          [{value:'forward',label:'正变换'},{value:'inverse',label:'逆变换'}]}
         onChange={value=>{keyboard.close();setDirections(old=>({...old,[kind]:value==='inverse'}));}}/>}/>}
       {hasInterval&&<TransformIntervalControl label={isFourier&&inverse?'频域区间':'时域区间'} lower={draft.lower} upper={draft.upper}
        onChange={change} onEdit={keyboard.open}/>}
       {!isDiscrete&&<>{field('variable','输入变量')}{field('target','输出变量')}</>}
       {(kind==='laplace'||isZ)&&<AnalysisSelect label="变换定义" items={['单边','双边']}
        value={draft.sidedness==='one-sided'?'单边':'双边'}
        onChange={value=>{keyboard.close();change('sidedness',value==='双边'?'two-sided':'one-sided');}}/>}
       {(isZ||kind==='laplace')&&inverse&&draft.sidedness==='two-sided'&&field('roc',isZ?'ROC 参考半径 |z|':'ROC 参考实部 Re(s)')}
       {isZ&&!inverse&&field('roc','数值采样半径 |z|（可选）')}
       {isConvolution&&<AnalysisSelect label="卷积类型" value={draft.convolutionType} items={[continuous,discrete]} onChange={value=>{keyboard.close();change('convolutionType',value);}}/>}
       {parameterNames.map(name=><AnalysisField key={name} label={'参数 '+name} math standardNotation value={draft.parameters[name]??''}
        onChange={value=>setDrafts(old=>({...old,[scope]:{...(old[scope]??defaults(kind,inverse)),parameters:{...old[scope]?.parameters,[name]:value}}}))} onEdit={keyboard.open}/>)}
       {hasOutput&&<>
        {!isFourier&&field('outputLower',kind==='laplace'?'虚部下限':!inverse&&isFourier?'频率下限':'输出下限')}
        {!isFourier&&field('outputUpper',kind==='laplace'?'虚部上限':!inverse&&isFourier?'频率上限':'输出上限')}
        {kind==='laplace'&&field('real','实部 Re('+target+')')}
        {field('point',kind==='laplace'?'虚部求值（可选）':'单点求值 '+target+'（可选）')}
       </>}
      </div>
     </form>
    </section>
   </div>

  </div>
  {keyboard.render({keyboardLayout:keyboard.field?.host.closest('.transform-bound-field')?'definite-integral':'transform'})}
 </>;
}
