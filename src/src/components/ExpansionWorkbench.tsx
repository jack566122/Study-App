import {useEffect,useState} from 'react';
import {Minus,Plus} from 'lucide-react';
import {CornerMathField,InputCornerSelect} from './InputCorner';
import {GraphToggle} from './GraphToggle';
import {LiquidGlassButton} from './LiquidGlass';
import {AnalysisField,AnalysisParameterControls,AnalysisSelect,emptyParameters,suggestedParameters,useAnalysisKeyboard,type AnalysisParameters} from './AnalysisControls';
import {ExpansionConvergence,ExpansionFormula} from './ExpansionFormula';
import {ExpansionGraph} from './ExpansionGraph';
import {requestMath} from '../mathClient';
import {inputVariables} from '../calculusInput';
import {graphTermLimit,normalizeTaylorSource,type ExpansionRequest,type ExpansionResult,type FourierForm} from '../expansionModel';

type Draft={variable:string;center:string;period:string;lower:string;upper:string;inner:string;outer:string;form:FourierForm;rangeMode:string;parameters:AnalysisParameters};
const types=[['taylor','泰勒展开'],['fourier','傅里叶级数'],['laurent','洛朗展开']] as const;
const forms:FourierForm[]=['三角形式','复指数形式','正弦级数','余弦级数'];
const initial=():Draft=>({variable:'',center:'0',period:'2*pi',lower:'-pi',upper:'pi',inner:'0',outer:'1',form:'三角形式',rangeMode:'展开区间',parameters:emptyParameters()});
type Kind=ExpansionRequest['kind'];
const initialGraphRange=(count:number)=>({order:count,ceiling:count});

export function ExpansionWorkbench({active}:{active:boolean}){
 const [source,setSource]=useState(''),[kind,setKind]=useState<Kind>('taylor'),[showGraph,setShowGraph]=useState(false);
 const [drafts,setDrafts]=useState(()=>({taylor:initial(),fourier:initial(),laurent:initial()}));
 const [graphRange,setGraphRange]=useState({taylor:initialGraphRange(5),fourier:initialGraphRange(6),laurent:initialGraphRange(4)});
 const [request,setRequest]=useState<{key:string;result?:ExpansionResult;error?:string}>();
 const keyboard=useAnalysisKeyboard(active,'2d','standard',undefined,true),draft=drafts[kind];
 const parsedSource=kind==='taylor'?normalizeTaylorSource(source):source;
 const fallback=kind==='laurent'?'z':'x';
 let inferred=fallback;
 try{
  const candidates=inputVariables(parsedSource).filter(v=>v!=='i');
  inferred=candidates.includes(fallback)?fallback:candidates[0]??fallback;
 }catch{/* Incomplete input keeps the default variable. */}
 const variable=draft.variable.trim()||inferred;
 const half=draft.form==='正弦级数'||draft.form==='余弦级数';
 const interval=draft.rangeMode==='周期'?['0',half?'('+draft.period+')/2':draft.period]:[draft.lower,draft.upper];
 const extra=kind==='taylor'?[draft.center]:kind==='fourier'?interval:[draft.center,draft.inner,draft.outer];
 const parameterSource=[parsedSource.replace(/^\s*[a-z]\([^)]*\)\s*[=＝]/i,''),...extra.filter(text=>!/^\+?(?:∞|inf(?:inity)?)$/i.test(text.trim()))].join(';');
 const names=[...new Set([...suggestedParameters(parameterSource,[variable,'i']),...draft.parameters.manual])].filter(n=>n!==variable&&n!=='i');
 const parameters=Object.fromEntries(names.map(name=>[name,Number(draft.parameters.values[name]??1)]));
 const valid=names.every(name=>String(draft.parameters.values[name]??1).trim()!==''&&Number.isFinite(parameters[name]));
 const input:ExpansionRequest={kind,source:source.trim(),variable,center:draft.center,lower:interval[0],upper:interval[1],
  inner:draft.inner,outer:draft.outer,form:draft.form,parameters};
 // Irrelevant settings and the graph order are excluded from the request.
 const key=source.trim()&&valid?JSON.stringify({...input,...(kind!=='fourier'?{lower:'',upper:'',form:'三角形式'}:{}),
  ...(kind==='fourier'?{center:''}:{}),...(kind!=='laurent'?{inner:'',outer:''}:{})}):'';
 useEffect(()=>{
  if(!active||!key||request?.key===key)return;
  const controller=new AbortController(),data:ExpansionRequest=JSON.parse(key);
  const timer=setTimeout(()=>{
   void requestMath<ExpansionResult>({operation:'expansion',expression:data.source,amplitude:data.parameters,expansion:data},controller.signal)
    .then(result=>{if(!controller.signal.aborted)setRequest({key,result});},error=>{if(!controller.signal.aborted)setRequest({key,error:error.message});});
  },320);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[active,key,request?.key]);
 const current=key&&request?.key===key?request:undefined,result=current?.result;
 const available=result?graphTermLimit(result):0,range=graphRange[kind];
 const limit=Math.min(range.ceiling,available),order=Math.min(range.order,limit);
 function adjustLimit(delta:number){
  const ceiling=Math.min(available,Math.max(1,limit+delta));
  setGraphRange(old=>({...old,[kind]:{ceiling,order:Math.min(order,ceiling)}}));
 }
 function update(patch:Partial<Draft>){setDrafts(old=>({...old,[kind]:{...old[kind],...patch}}));}
 function mathField(label:string,name:'variable'|'center'|'period'|'lower'|'upper'|'inner'|'outer',placeholder?:string){
  const value=draft[name],change=(next:string)=>update({[name]:next});
  return <AnalysisField label={label} math value={value} placeholder={placeholder} onChange={change} onEdit={input=>keyboard.open(label,value,change,input)}/>;
 }
 return <section className="analysis-workbench expansion-workbench" aria-label="函数展开工作区" data-graph-visible={showGraph}>
  <section className="module-result expansion-results" aria-label="函数展开结果" aria-busy={Boolean(key&&!current)}>
   <div className="result-panel-heading"><ExpansionConvergence result={result}/><GraphToggle checked={showGraph} onChange={setShowGraph} controls="expansion-graph"/></div>
   {result?<ExpansionFormula result={result}/>:<div className="expansion-formulas">
    {!source.trim()?<p>输入函数后显示展开式。</p>:!valid?<p role="alert">请输入有限的参数值。</p>:current?.error?<p role="alert">{current.error}</p>:<p role="status">正在展开…</p>}
   </div>}
  </section>
  {showGraph&&<section id="expansion-graph" className="analysis-graph-panel expansion-graph-panel" aria-label="函数展开图像">
   {result&&<><div className="expansion-graph-controls">
    <label htmlFor="expansion-graph-order">{kind==='fourier'?'谐波项数':'展开项数'}</label>
    <input id="expansion-graph-order" type="range" min={0} max={limit} step={1} value={order} disabled={limit===0}
     onChange={e=>{const order=+e.target.value;setGraphRange(old=>({...old,[kind]:{...old[kind],order}}));}}/>
    <output htmlFor="expansion-graph-order" aria-live="off">{order}/{limit}</output>
    <div className="expansion-order-limits">
     <LiquidGlassButton aria-label="减少展开项数上限" disabled={limit<=1} onClick={()=>adjustLimit(-1)}><Minus aria-hidden="true" size={15}/></LiquidGlassButton>
     <LiquidGlassButton aria-label="增加展开项数上限" disabled={limit>=available} onClick={()=>adjustLimit(1)}><Plus aria-hidden="true" size={15}/></LiquidGlassButton>
    </div>
   </div><ExpansionGraph key={kind} result={result} order={order}/></>}
  </section>}
  <section className="module-input-panel analysis-entry expansion-entry" aria-label="函数展开输入">
   <CornerMathField label="原函数" value={source} onChange={setSource} inlineKeyboard onEdit={input=>keyboard.open('原函数',source,setSource,input)}
    corner={<InputCornerSelect label="展开类型" value={kind} options={types.map(([value,label])=>({value,label}))}
     onChange={value=>{keyboard.close();setKind(value as Kind);}}/>}/>
   <div className="module-fields expansion-settings">
    {mathField('展开变量','variable',inferred)}
    {kind!=='fourier'&&mathField('展开中心','center')}
    {kind==='fourier'&&<>
     <AnalysisSelect label="傅里叶范围设置" value={draft.rangeMode} items={['展开区间','周期']} onChange={rangeMode=>{keyboard.close();update({rangeMode});}}/>
     {draft.rangeMode==='周期'?mathField('周期','period'):<>{mathField('区间起点','lower')}{mathField('区间终点','upper')}</>}
     <AnalysisSelect label="傅里叶表示形式" value={draft.form} items={forms} onChange={form=>update({form:form as FourierForm})}/>
    </>}
    {kind==='laurent'&&<>{mathField('内半径 r','inner')}{mathField('外半径 R','outer')}</>}
   </div>
   {names.length>0&&<AnalysisParameterControls source={parameterSource} exclude={[variable,'i']} value={draft.parameters}
    onChange={parameters=>update({parameters})}/>}
  </section>
  {keyboard.editor}
 </section>;
}
