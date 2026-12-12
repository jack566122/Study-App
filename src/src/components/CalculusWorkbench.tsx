import {AnalysisField} from './AnalysisControls';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import {LimitNotation} from './LimitNotation';
import {DifferentialIntegralField} from './DifferentialIntegralField';
import {IntegralGeometryInput,defaultIntegralGeometry} from './IntegralGeometryInput';
import type {GeometryDefinition} from '../equationGeometry';
import {IntegralNotation,integralDifferential} from './IntegralNotation';
import {CornerMathField,InputCornerSelect} from './InputCorner';
import {GraphToggle} from './GraphToggle';
import {LiquidGlassButton} from './LiquidGlass';
import {useEffect,useMemo,useRef,useState} from 'react';
import {freeVariables} from '../expression';
import {ThemeSelect} from './ThemeSelect';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {CalculusGraph} from './CalculusGraph';
import {EquationMath} from './EquationMath';
import {requestMath} from '../mathClient';
import {calculusOperations,inputVariables,scalarSource,splitComponents,replaceVariables,substituteParameters,infiniteLimit,integralBoundVariable,type CalculusOperation,type CalculusResult,type CalculusGraph as Graph} from '../calculusInput';

type Parameter={key:string;label:string;initial:string;type?:'number'|'direction'|'orientation'|'normal'};
type Snapshot={source:string;parameters:Record<string,string>;constants:Record<string,number>;signature:string;result:CalculusResult;derivatives:{order:number;result:CalculusResult}[]};
const orderName=(n:number)=>n===1?'一阶':n===2?'二阶':n===3?'三阶':`${n} 阶`;
const boundNumber=(value:string)=>infiniteLimit(value)?/^[−–-]/u.test(value.trim())?-Infinity:Infinity:Number(value);
export function CalculusWorkbench({active}:{active:boolean}){
 const [showBounds,setShowBounds]=useState(false); const [boundLimits,setBoundLimits]=useState<Record<string,number>>({});
 const [scalarExpression,setExpression]=useState(''),[kind,setOperation]=useState<CalculusOperation>('不定积分'),[showGraph,setShowGraph]=useState(false);
 const [drafts,setDrafts]=useState<Record<string,Record<string,string>>>({}),[results,setResults]=useState<Partial<Record<CalculusOperation,Snapshot>>>({});
 const keyboard=useInlineFormulaKeyboard(active);
 const [error,setError]=useState(''),[pending,setPending]=useState(false),[constants,setConstants]=useState<Record<string,string>>({});
 const [geometryDrafts,setGeometryDrafts]=useState<Record<string,GeometryDefinition>>({}); const [geometryPreview,setGeometryPreview]=useState<{key:string;graph?:Graph;label?:string;error?:string}>({key:''}); const task=useRef<{id:number;controller?:AbortController}>({id:0}),boundTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 function cancel(){task.current.id++;task.current.controller?.abort();task.current.controller=undefined;setPending(false);clearTimeout(boundTimer.current);}
 useEffect(()=>{if(!active)cancel();},[active]);
 useEffect(()=>()=>{task.current.id++;task.current.controller?.abort();clearTimeout(boundTimer.current);},[]);
 const [vectorDrafts,setVectorDrafts]=useState<Record<string,string[]>>({}); const vectorMode=kind.startsWith('第二类'),vectorValues=vectorDrafts[kind]??['','','']; const vectorDimension=kind==='第二类曲线积分'&&(geometryDrafts[kind]?.dimension??'2d')==='2d'?2:3; const expression=vectorMode?'('+vectorValues.map((v,i)=>i>=vectorDimension?'0':v).join(',')+')':scalarExpression;
 let variables:string[]=[];try{variables=inputVariables(expression);}catch{}
 const variable=variables[0]??'x',curve=kind.includes('曲线积分'),surface=kind.includes('曲面积分'),multiple=kind==='二重积分'||kind==='三重积分';
 const equationMode=(curve||surface)&&(drafts[kind]?.objectMode??'equation')==='equation',geometry=geometryDrafts[kind]??defaultIntegralGeometry(curve);
 const domainMode=drafts[kind]?.domainMode??(kind==='二重积分'?'bounds':'domain'),count=kind==='三重积分'?3:2;
 const baseBounds=(key:string,label:string):Parameter[]=>[{key:key+'Lower',label:label+'下限',initial:'0'},{key:key+'Upper',label:label+'上限',initial:'1'}];
 const parameters:Parameter[]=kind==='求导'||kind==='不定积分'?[{key:'variable',label:kind==='求导'?'求导变量':'积分变量',initial:variable}]:kind==='定积分'?[{key:'variable',label:'积分变量',initial:variable},{key:'lower',label:'下限',initial:'0'},{key:'upper',label:'上限',initial:'1'}]:kind==='极限'?[{key:'variable',label:'趋近变量',initial:variable},{key:'point',label:'趋近点',initial:'0'},{key:'direction',label:'趋近方向',initial:'双侧',type:'direction'}]:kind==='偏导'?[{key:'variable',label:'求导变量',initial:variable},{key:'order',label:'阶数',initial:'1',type:'number'}]:multiple?[{key:'variables',label:'积分变量',initial:count===2?'x, y':'x, y, z'},...(domainMode==='domain'?[{key:'domain',label:'积分区域',initial:''}]:[...baseBounds('outer','外层'),...(count===3?baseBounds('middle','中层'):[]),...baseBounds('inner','内层')])]:curve?[{key:'path',label:'积分曲线 r(t)',initial:''},{key:'interval',label:'参数范围',initial:'0 ≤ t ≤ 2pi'},{key:'orientation',label:'曲线方向',initial:'参数 t 增大方向',type:'orientation'}]:surface?[{key:'surface',label:'积分曲面 r(u,v)',initial:''},{key:'domain',label:'参数区域',initial:''},{key:'normal',label:'法向方向',initial:'向上',type:'normal'}]:[{key:'variable',label:'研究变量',initial:variable},{key:'start',label:'搜索区间起点',initial:'-10'},{key:'end',label:'搜索区间终点',initial:'10'}];
 const values:Record<string,string>={...(curve?{curveDimension:geometry.dimension}:{}),...Object.fromEntries(parameters.map(p=>[p.key,drafts[kind]?.[p.key]??p.initial])),...(multiple?{domainMode,box:drafts[kind]?.box??''}:{})};
 const movingBound=kind==='定积分'?integralBoundVariable(values.lower,values.upper,values.variable):undefined;
 const inlineVariable=parameters.find(p=>p.label==='积分变量'||p.label==='求导变量'),isIntegral=kind.includes('积分'),regionKey=multiple&&domainMode==='domain'?'domain':curve?'path':surface?'surface':undefined;
 const inlineRegion=equationMode?undefined:parameters.find(p=>p.key===regionKey),regionSymbol=kind==='二重积分'?'D':kind==='三重积分'?'Ω':curve?'C':'Σ';
 const symbolic=['求导','偏导','不定积分'].includes(kind);
 const independent=curve||surface?['x','y','z']:multiple?(values.variables??'x,y').split(/[,，、\s]+/).filter(Boolean):symbolic?[...variables,values.variable??variable]:[values.variable??variable,...(movingBound?[movingBound]:[])];
 let parameterNames:string[]=[];
 try{const names=splitComponents(expression).flatMap(s=>freeVariables(s,independent));
  if((curve||surface)&&!equationMode)names.push(...splitComponents(curve?values.path:values.surface).flatMap(s=>freeVariables(s,curve?['t']:['u','v'])));
  for(const [key,value] of Object.entries(equationMode?{}:values))if(/Lower$|Upper$|^(lower|upper|point|start|end|domain|interval|box)$/.test(key)&&!infiniteLimit(value))for(const part of value.split(/<=|>=|≤|≥|[<>=,;]|&&|\|\||且|或/)){try{const allowed=curve?['t']:surface?['u','v']:movingBound&&['lower','upper'].includes(key)?[movingBound]:independent;names.push(...freeVariables(scalarSource(part),allowed));}catch{}}
  if(equationMode)for(const row of [...geometry.equations,...geometry.conditions])for(const part of row.expression.split(/<=|>=|≤|≥|[<>=]/)){try{names.push(...freeVariables(scalarSource(part),['x','y','z']));}catch{}} parameterNames=[...new Set(names)].sort();
 }catch{}
 const parameterValues=Object.fromEntries(parameterNames.map(n=>[n,Number(constants[n]??'1')]));
 const signature=JSON.stringify({expression,values,parameterValues,geometry:equationMode?geometry:undefined}),snapshot=results[kind];
 const sameDerivative=snapshot?.source===expression&&snapshot.parameters.variable===values.variable&&JSON.stringify(snapshot.constants)===JSON.stringify(parameterValues);
 const nextOrder=kind==='求导'&&sameDerivative?(snapshot.derivatives.at(-1)?.order??0)+1:1;
 function change(key:string,value:string){cancel();setDrafts(old=>({...old,[kind]:{...old[kind],[key]:value}}));setError('');}
 function changeVector(index:number,value:string){cancel();setVectorDrafts(old=>({...old,[kind]:vectorValues.map((v,i)=>i===index?value:v)}));setError('');} function changeExpression(value:string){cancel();setExpression(value);setError('');}
 async function run(parametersOverride?:Record<string,string>){
  const selectedValues=parametersOverride??values;if(vectorMode&&vectorValues.slice(0,vectorDimension).some(v=>!v.trim())){setError('请填写各微分项的系数；没有的项请填 0。');return;}
  if(!expression.trim()||(!equationMode&&parameters.some(p=>!selectedValues[p.key]?.trim()))){setError('请填写原始函数和当前运算所需参数。');return;}
  if(parameterNames.some(n=>!(constants[n]??'1').trim()||!Number.isFinite(parameterValues[n]))){setError('参数必须为有限数。');return;}
  cancel();const controller=new AbortController(),id=task.current.id;task.current.controller=controller;setPending(true);setError('');
  const requestParameters={...selectedValues,...(kind==='求导'?{order:String(nextOrder)}:{})};
  try{
   const result=await requestMath<CalculusResult>({operation:'calculus',expression,amplitude:{},calculus:{operation:kind,expression,parameters:requestParameters,constants:parameterValues,geometry:equationMode?geometry:undefined}},controller.signal);
   if(id!==task.current.id)return;
   setResults(old=>({...old,[kind]:{source:expression,parameters:{...selectedValues},constants:parameterValues,signature:JSON.stringify({expression,values:selectedValues,parameterValues,geometry:equationMode?geometry:undefined}),result,derivatives:kind==='求导'?[...(sameDerivative?snapshot!.derivatives:[]),{order:nextOrder,result}]:[]}}));
  }catch(e){if(id===task.current.id&&!controller.signal.aborted)setError((e as Error).message);}
  finally{if(id===task.current.id){setPending(false);task.current.controller=undefined;}}
 }
 function updateNumericBounds(patch:Partial<Record<'lower'|'upper',string>>){
  cancel();const next={...values,...patch};
  setDrafts(old=>({...old,[kind]:{...old[kind],...patch}}));
  boundTimer.current=setTimeout(()=>{void run(next);},180);
 }
 function changeGraphBounds(bounds:[number,number]){updateNumericBounds({lower:String(bounds[0]),upper:String(bounds[1])});}
 const integralVariables=(values.variables??'x, y').split(/[,，、\s]+/u).filter(Boolean),iterated=multiple&&domainMode==='bounds';
 const layers=count===2?[{layer:'外层',key:'outer',variable:integralVariables[1]??'y'},{layer:'内层',key:'inner',variable:integralVariables[0]??'x'}]:[{layer:'外层',key:'outer',variable:integralVariables[2]??'z'},{layer:'中层',key:'middle',variable:integralVariables[1]??'y'},{layer:'内层',key:'inner',variable:integralVariables[0]??'x'}];
 const integralPrefix=kind==='极限'?<LimitNotation variable={values.variable} point={values.point} direction={values.direction} onChange={change} onEdit={keyboard.open}/>:iterated?<div className="iterated-integrals" role="group" aria-label={`${kind}上下限`}>{layers.map(item=><IntegralNotation key={item.key} kind="定积分" boundsLabel={item.layer} integrationVariable={item.variable} lower={values[item.key+'Lower']} upper={values[item.key+'Upper']} onLowerChange={value=>change(item.key+'Lower',value)} onUpperChange={value=>change(item.key+'Upper',value)} onEdit={keyboard.open} onRegionChange={()=>{}}/>)}</div>:isIntegral?<IntegralNotation key={kind} kind={kind} lower={values.lower} upper={values.upper} onLowerChange={value=>change('lower',value)} onUpperChange={value=>change('upper',value)} onEdit={keyboard.open} region={undefined} regionSymbol={regionSymbol} onRegionChange={value=>{if(inlineRegion)change(inlineRegion.key,value);}}/>:undefined;
 const liveGraph=useMemo<Graph|undefined>(()=>{
  try{if(!expression.trim())return;const source=scalarSource(expression),axes=variables.filter(n=>parameterValues[n]===undefined);if(axes.length>2||curve||surface||multiple)return;
   return {dimension:axes.length===2?3:2,objects:[{id:'source',name:'f',expression:replaceVariables(substituteParameters(source,parameterValues),Object.fromEntries(axes.map((n,i)=>[n,['x','y'][i]]))),color:'#587bea',visible:true}]};
  }catch{return;}
 },[expression,JSON.stringify(parameterValues),kind]);
  const geometryKey=JSON.stringify({kind,geometry,constants:parameterValues});
 useEffect(()=>{if(!active||!equationMode||![...geometry.equations,...geometry.conditions].some(row=>row.expression.trim()))return;const controller=new AbortController();const timer=setTimeout(()=>{requestMath<CalculusResult>({operation:'calculus',expression,amplitude:{},calculus:{operation:kind,expression,parameters:{},constants:parameterValues,geometry,preview:true}},controller.signal).then(result=>{if(!controller.signal.aborted)setGeometryPreview({key:geometryKey,graph:result.graph,label:result.note});}).catch(error=>{if(!controller.signal.aborted)setGeometryPreview({key:geometryKey,error:error.message});});},280);return()=>{clearTimeout(timer);controller.abort();};},[active,equationMode,geometryKey]);
 useEffect(()=>{if(equationMode)setShowGraph(true);},[equationMode,kind]);
 const stale=!!snapshot&&snapshot.signature!==signature;
 const boundsOnlyChange=kind==='定积分'&&!movingBound&&!snapshot?.result.boundVariable&&snapshot?.source===expression&&snapshot.parameters.variable===values.variable&&JSON.stringify(snapshot.constants)===JSON.stringify(parameterValues);
 let graph=snapshot&&!stale?snapshot.result.graph:liveGraph;
 if(boundsOnlyChange&&snapshot.result.graph&&[values.lower,values.upper].every(v=>v.trim()&&Number.isFinite(Number(v))))graph={...snapshot.result.graph,bounds:[boundNumber(values.lower),boundNumber(values.upper)]};
 if(equationMode)graph=geometryPreview.key===geometryKey?geometryPreview.graph:undefined; const resultDisplay=(result:CalculusResult)=>result.expression?(result.boundVariable?`F(${result.boundVariable}) = `:'')+result.expression+(kind==='不定积分'?' + C':''):result.display??'未获得可显示的结果';
 const dimensionControl=<>{curve&&<ThemeSelect appearance="glass" label="积分曲线空间维度" value={geometry.dimension} options={[{value:'2d',label:'2D'},{value:'3d',label:'3D'}]} onChange={dimension=>{cancel();setGeometryDrafts(old=>({...old,[kind]:{...geometry,dimension:dimension as GeometryDefinition['dimension']}}));keyboard.close();}}/>}</>; const inputMethodControl=(curve||surface)?<ThemeSelect appearance="glass" label="积分对象输入方式" value={equationMode?'equation':'parametric'} options={[{value:'equation',label:'方程输入'},{value:'parametric',label:'参数输入'}]} onChange={value=>{change('objectMode',value);keyboard.close();}}/>:undefined;
 const displaySource=(source:string)=>{if(!vectorMode)return source;try{const parts=splitComponents(source),units=surface?['dy dz','dz dx','dx dy']:['dx','dy','dz'].slice(0,vectorDimension);return units.map((u,i)=>'('+parts[i]+') '+u).join(' + ');}catch{return source;}};
 return <section className="calculus-workbench" data-graph-visible={showGraph} aria-label="微积分工作区">
 <div className="calculus-output"><section className="module-result calculus-results" aria-label={`${kind}结果`} aria-busy={pending}>
  <div className="module-panel-heading result-panel-heading"><span className="sr-only" role="status">{pending?'正在计算…':''}</span><GraphToggle checked={showGraph} onChange={setShowGraph} controls="calculus-graph"/></div>
  <div className="calculus-result-body">
  {!snapshot?<p className="calculus-empty-result">输入函数后计算。</p>:<><p className="calculus-result-source">原始函数：<span className="math"><EquationMath text={displaySource(snapshot.source)}/></span>{stale&&!boundsOnlyChange&&<span className="calculus-stale"> · 输入或参数已修改，请重新计算</span>}</p>
   {kind==='求导'?<ol className="derivative-previews">{snapshot.derivatives.map(item=><li key={item.order}><strong>{orderName(item.order)}导数</strong><output className="math"><EquationMath text={resultDisplay(item.result)} named/></output></li>)}</ol>:<output className="calculator-symbolic math" aria-label="微积分计算结果"><EquationMath text={resultDisplay(snapshot.result)} named/></output>}
   {(snapshot.result.boundVariable||snapshot.result.verification==='sampled'||snapshot.result.derivativeCheck==='inconclusive')&&snapshot.result.note&&<p>{snapshot.result.note}</p>}
  </>}
  </div>
 <div className="module-form-actions calculus-result-actions"><button className="primary" type="submit" form="calculus-calculation-form" disabled={pending}>{pending?'正在计算…':kind==='求导'?`求${orderName(nextOrder)}导数`:kind==='零点'||kind==='驻点'?`查找${kind}`:`计算${kind}`}</button>{pending&&<button type="button" onClick={cancel}>取消计算</button>}{kind==='定积分'&&/∞|inf/i.test(values.lower+values.upper)&&<span className="module-badge">反常积分</span>}</div>
 </section>
 {showGraph&&<section id="calculus-graph" className="calculus-graph" aria-label="微积分图像">{equationMode&&!graph?<p className="calculus-no-graph" role="status">{![...geometry.equations,...geometry.conditions].some(row=>row.expression.trim())?'输入积分区域后显示图像。':geometryPreview.key!==geometryKey?'正在解析积分对象…':geometryPreview.error??'请检查对象定义'}</p>:movingBound&&!graph&&snapshot?.result.boundVariable&&!stale?<p className="calculus-no-graph">当前结果的有效区间未确定。</p>:<CalculusGraph graph={graph} onBounds={kind==='定积分'&&!movingBound?changeGraphBounds:undefined}/>}</section>}
 </div>
 <div className="calculus-inputs"><section className="module-input-panel">
 {vectorMode?<DifferentialIntegralField caption={curve?dimensionControl:undefined} values={vectorValues} units={surface?['dy dz','dz dx','dx dy']:['dx','dy','dz'].slice(0,vectorDimension)} prefix={integralPrefix} corner={<InputCornerSelect label="选择运算" value={kind} options={calculusOperations.map(value=>({value,label:value}))} onChange={value=>{cancel();setOperation(value as CalculusOperation);keyboard.close();setError('');}}/>} onChange={changeVector} onEdit={keyboard.open}/>: <CornerMathField caption={curve?dimensionControl:undefined} label="原始函数" value={expression} onChange={changeExpression} inlineKeyboard onEdit={keyboard.open} corner={<InputCornerSelect label="选择运算" value={kind} options={calculusOperations.map(value=>({value,label:value}))} onChange={value=>{cancel();setOperation(value as CalculusOperation);keyboard.close();setError('');}}/>} prefix={integralPrefix} suffix={isIntegral&&<span className="integral-differential math" role="status" aria-label="积分微分项">{integralDifferential(kind,values[inlineVariable?.key??'variable']??'')}</span>} footer={inlineVariable&&<><label><span>{inlineVariable.label}</span><FormulaFieldDisplay value={values[inlineVariable.key]} keepNotation><input inputMode="none" aria-label={inlineVariable.label} value={values[inlineVariable.key]} onChange={e=>change(inlineVariable.key,e.target.value)} onClick={e=>keyboard.open(e.currentTarget)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();keyboard.open(e.currentTarget);}}} autoComplete="off" spellCheck={false}/></FormulaFieldDisplay></label>{kind==='定积分'&&<LiquidGlassButton className="calculus-bounds-toggle" aria-expanded={showBounds} aria-controls="calculus-bounds" onClick={()=>setShowBounds(value=>!value)}>区间调节</LiquidGlassButton>}{multiple&&<InputCornerSelect label="积分域输入方式" value={domainMode} options={[{value:'bounds',label:'分别填上下限'},{value:'domain',label:'积分域表达式'}]} onChange={value=>change('domainMode',value)}/>}</>}/>}

 {!equationMode&&inlineRegion&&<div className="integral-domain-field"><CornerMathField label={inlineRegion.label} caption={<span className="input-corner-caption">{multiple?'积分域':'积分区域'}</span>} value={values[inlineRegion.key]} onChange={value=>change(inlineRegion.key,value)} inlineKeyboard onEdit={keyboard.open} corner={inputMethodControl}/></div>}
 {equationMode&&<><IntegralGeometryInput corner={inputMethodControl} resolvedLabel={geometryPreview.key===geometryKey?geometryPreview.label:undefined} resolvedDimension={geometryPreview.key===geometryKey?geometryPreview.graph?.dimension:undefined} curve={curve} oriented={kind.startsWith('第二类')} value={geometry} onChange={next=>{cancel();setGeometryDrafts(old=>({...old,[kind]:next}));setError('');}} onEdit={keyboard.open}/>{geometryPreview.key===geometryKey&&geometryPreview.error&&<p className="calculus-feedback" role="alert">{geometryPreview.error}</p>}</>}
 <form id="calculus-calculation-form" noValidate onSubmit={e=>{e.preventDefault();void run();}}><div className="module-fields">{parameters.filter(p=>!(kind==='极限'&&['variable','point'].includes(p.key))&&!(equationMode&&(curve||surface))&&(!(p.key==='orientation'||p.key==='normal')||kind.startsWith('第二类'))&&p!==inlineVariable&&p!==inlineRegion&&!(iterated&&/^(outer|middle|inner)(Lower|Upper)$/.test(p.key))&&!(kind==='定积分'&&['lower','upper'].includes(p.key))).map(p=>p.type==='direction'||p.type==='orientation'||p.type==='normal'?<div key={kind+'/'+p.key} className="module-field"><span>{p.label}</span><ThemeSelect label={p.label} value={values[p.key]} options={(p.type==='direction'?['双侧','左侧','右侧']:p.type==='orientation'?['参数 t 增大方向','反向']:['参数正向','反向','向上','向下']).map(v=>({value:v,label:v}))} onChange={v=>change(p.key,v)}/></div>:<AnalysisField key={kind+'/'+p.key} label={p.label} value={values[p.key]} wide={['domain','path','surface','interval'].includes(p.key)} onChange={value=>change(p.key,value)} math onEdit={keyboard.open}/>)}</div>
 {multiple&&domainMode==='domain'&&<details className="calculus-bound-adjustment"><summary>复杂区域的包围范围</summary><AnalysisField label="有限包围范围" value={values.box??''} placeholder="输入有限包围范围" onChange={value=>change('box',value)} math onEdit={keyboard.open}/></details>}
 {!!parameterNames.length&&<details className="calculus-parameters" open><summary>参数</summary><div className="module-fields">{parameterNames.map(name=><AnalysisField key={name} label={`参数 ${name}`} value={constants[name]??'1'} onChange={value=>{cancel();setConstants(old=>({...old,[name]:value}));setError('');}} math onEdit={keyboard.open}/>)}</div></details>}
 {kind==='定积分'&&<div id="calculus-bounds" className="calculus-bound-adjustment" hidden={!showBounds}><div className="calculus-bound-sliders">
 {(['lower','upper'] as const).map(key=>{
  const label=key==='lower'?'下限':'上限',value=boundNumber(values[key]),limit=Math.max(boundLimits[key]??10,Number.isFinite(value)?Math.abs(value):0);
  const formula=Boolean(movingBound&&Number.isNaN(value));
  return <div key={key} className="calculus-bound-row"><div className="calculus-bound-caption">{label}<small>{formula?'表达式':`±${Number(limit.toPrecision(4))}`}</small></div>
   <div className="calculus-bound-track"><button type="button" aria-label={`${label}设为负无穷`} disabled={formula} onClick={()=>change(key,'−∞')}>−∞</button>
    <button type="button" aria-label={`${label}减小上限`} title="减小调整上限" disabled={formula} onClick={()=>{
     const next=Math.max(.01,limit/2);setBoundLimits(old=>({...old,[key]:next}));
     if(Number.isFinite(value)&&Math.abs(value)>next)updateNumericBounds({[key]:String(Math.sign(value)*next)});
    }}>−</button>
    <input type="range" aria-label={`${label}滑动条`} disabled={formula} min={-limit} max={limit} step={limit/1000}
     value={Number.isFinite(value)?value:value===-Infinity?-limit:limit} onChange={event=>updateNumericBounds({[key]:event.target.value})}/>
    <button type="button" aria-label={`${label}增加上限`} title="增加调整上限" disabled={formula} onClick={()=>setBoundLimits(old=>({...old,[key]:Math.min(1e12,limit*2)}))}>+</button>
    <button type="button" aria-label={`${label}设为正无穷`} disabled={formula} onClick={()=>change(key,'+∞')}>+∞</button></div></div>;
 })}</div></div>}

 {error&&<p className="calculus-feedback calculus-error" role="alert">{error}</p>}
 </form></section></div>
 {keyboard.render({view:variables.length>1||curve||surface||multiple?'3d':'2d',keyboardLayout:kind==='定积分'?'definite-integral':'standard',className:'calculus-keyboard',confirmLabel:keyboard.field?.input.classList.contains('integral-limit')?`完成${keyboard.fieldLabel}输入`:keyboard.fieldLabel==='原始函数'?'填写原始函数':vectorMode&&keyboard.field?.input.closest('.differential-fields')?'完成系数输入':'完成对象表达式'})}
 </section>;
}











