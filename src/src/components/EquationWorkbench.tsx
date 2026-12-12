import {InputCornerSelect} from './InputCorner';
import {GraphToggle} from './GraphToggle';
import {useEffect,useId,useRef,useState,type ComponentProps} from 'react';
import {Plus,Trash2} from 'lucide-react';
import {equationParameterNames,isDifferentialCondition} from '../equationSyntax';
import {functionNames} from '../expression';
import {ThemeSelect} from './ThemeSelect';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {EquationResultGraph} from './EquationResultGraph';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import {EquationMath} from './EquationMath';
import {requestMath} from '../mathClient';
import type {EquationRequest,EquationResult} from '../equationSolveTypes';

type Row={id:number;text:string};
type RowList='equations'|'conditions';
type Parameter={numeric:boolean;value:string};
type Draft={equations:Row[];conditions:Row[];variables:string[];count:number;domain:EquationRequest['domain'];representation:EquationRequest['representation'];parameters:Record<string,Parameter>;independent:string;unknown:string;start:string;end:string;step:string;rootMin:string;rootMax:string};
type Snapshot={signature:string;result:EquationResult};
const equationTypes=['一元方程','二元方程','多元方程','微分方程'];
const options=(items:string[])=>items.map(value=>({value,label:value}));
const realOption={value:'real',label:'实数域'};
const ordinarySolutionOptions=[realOption,{value:'algebraic',label:'复数代数式'},{value:'polar',label:'复数模角式'}];
const differentialSolutionOptions=[realOption,{value:'algebraic',label:'实虚部形式'},{value:'exponential',label:'复指数形式'}];
const variableName=/^\p{L}[\p{L}\p{N}_]*$/u;
const reservedNames=['i','e','pi','π',...functionNames];
const isAvailableName=(name:string)=>variableName.test(name)&&!reservedNames.includes(name.toLowerCase());
const solutionStatus:Record<EquationResult['status'],string>={
 solved:'',empty:'当前范围内无解',family:'解集 / 通解',approximate:'数值近似解',
 unsupported:'暂未求得解',insufficient:'条件不足',conflict:'条件冲突','numerical-failure':'数值求解未完成',
};
function initialDraft(rows:number):Draft{
 return {equations:Array.from({length:rows},(_,i)=>({id:i+1,text:''})),conditions:[],variables:['x','y','z'],count:3,domain:'real',representation:'algebraic',parameters:{},independent:'',unknown:'',start:'',end:'',step:'',rootMin:'',rootMax:''};
}
export function EquationWorkbench({active}:{active:boolean}){
 const [equationType,setEquationType]=useState('一元方程'),[showGraph,setShowGraph]=useState(false);
 const [drafts,setDrafts]=useState<Record<string,Draft>>(()=>Object.fromEntries(equationTypes.map((k,i)=>[k,initialDraft([1,2,3,1][i])])));
 const [results,setResults]=useState<Record<string,Snapshot>>({}),[issues,setIssues]=useState<Record<string,string>>({});
 const [pending,setPending]=useState(false),[error,setError]=useState(''),[cancelled,setCancelled]=useState(false);
 const keyboard=useInlineFormulaKeyboard(active); const [order,setOrder]=useState('3'),[symbolVariable,setSymbolVariable]=useState('');
 const nextId=useRef(4),inputs=useRef(new Map<number,HTMLInputElement>());
 const task=useRef<AbortController|undefined>(undefined),workbench=useRef<HTMLElement>(null);
 const differential=equationType==='微分方程',scope=equationType,ordinary=equationType,draft=drafts[scope];
 const count=differential?0:ordinary==='一元方程'?1:ordinary==='二元方程'?2:draft.count,variables=draft.variables.slice(0,count).map(name=>name.trim());
 const rowParameters=draft.equations.map(row=>differential?[]:equationParameterNames([row.text],variables,[]));
 const snapshot=results[scope],signature=JSON.stringify(draft);
 const result=!pending&&!error&&!cancelled&&snapshot?.signature===signature?snapshot.result:undefined;
 const hasSearch=count===1&&draft.domain==='real';
 const errorId='equation-input-error';
 const solveFormId=useId();
 function cancel(){task.current?.abort();task.current=undefined;setPending(false);}
 function clearFeedback(){cancel();setIssues({});setError('');setCancelled(false);}
 useEffect(()=>{if(!active)cancel();},[active]);
 useEffect(()=>()=>task.current?.abort(),[]);
 function update(patch:Partial<Draft>){clearFeedback();setDrafts(old=>({...old,[scope]:{...old[scope],...patch}}));}
 function changeSolutionFormat(value:string){
  const domain=value==='real'?'real':'complex';
  const representation=value==='polar'||value==='exponential'?value:'algebraic';
  if(domain===draft.domain&&representation===draft.representation)return;
  const patch={domain,representation} satisfies Partial<Draft>;
  update(patch);
  if(draft.equations.some(row=>row.text.trim()))void submit({...draft,...patch},true);
 }
 function changeUnknownCount(amount:number){
  const equations=draft.equations.filter((row,i)=>i<amount||row.text.trim());
  while(equations.length<amount)equations.push({id:nextId.current++,text:''});
  const variables=Array.from({length:Math.max(amount,draft.variables.length)},(_,i)=>draft.variables[i]??['x','y','z','u','v','w'][i]??`x${i+1}`);
  update({count:amount,variables,equations});
 }
 function changeRow(list:RowList,id:number,text:string){update({[list]:draft[list].map(row=>row.id===id?{...row,text}:row)});}
 function switchScope(change:()=>void){clearFeedback();change();keyboard.close();}
 function removeRow(list:RowList,id:number){
  if(list==='equations'&&draft.equations.length===1)return;
  if(Number(keyboard.field?.input.dataset.equationId)===id)keyboard.close();
  update({[list]:draft[list].filter(row=>row.id!==id)});
 }
 function addRow(list:RowList){
  const id=nextId.current++;
  update({[list]:[...draft[list],{id,text:''}]});
  requestAnimationFrame(()=>{
   const input=inputs.current.get(id);
   if(!input)return;
   input.focus();
   if(keyboard.field)keyboard.open(input,variables);
  });
 }
 function select(label:string,value:string,items:{value:string;label:string}[],onChange:(v:string)=>void){return <div className="module-field"><span>{label}</span><ThemeSelect label={label} value={value} options={items} onChange={onChange} popupPlacement="auto"/></div>;}
 function inlineKeyboard():ComponentProps<'input'>{
  return {
   inputMode:'none',autoComplete:'off',spellCheck:false,
   onClick:e=>keyboard.open(e.currentTarget,variables),
   onKeyDown:e=>{
    if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();keyboard.open(e.currentTarget,variables);}
   },
  };
 }
 function field(key:'independent'|'unknown'|'start'|'end'|'step'|'rootMin'|'rootMax',label:string,wide=false,placeholder?:string){
  const inline=differential;
  const input=<input {...(inline?inlineKeyboard():undefined)} data-field={key} data-error-key={key} aria-label={label} value={draft[key]}
   placeholder={placeholder} aria-invalid={!!issues[key]||undefined} aria-describedby={issues[key]?errorId:undefined}
   onChange={e=>update({[key]:e.target.value})}/>;
  return <label className={`module-field ${wide?'wide':''}`}><span>{label}</span>
   {inline?<FormulaFieldDisplay value={draft[key]} keepNotation>{input}</FormulaFieldDisplay>:input}
  </label>;
 }
 function formulaRow(list:RowList,row:Row,index:number){
  const isCondition=list==='conditions'||differential&&isDifferentialCondition(row.text,v);
  const label=`${isCondition?'条件':'方程'} ${index+1}`,key=`${isCondition?'condition':'eq'}-${row.id}`;
  return <div className="equation-row">
   <label className="module-field wide"><span>{label}</span><FormulaFieldDisplay value={row.text} keepNotation>
    <input {...inlineKeyboard()} ref={input=>{if(input)inputs.current.set(row.id,input);else inputs.current.delete(row.id);}}
     data-equation-id={row.id} data-error-key={key} className="math" aria-label={label}
     aria-invalid={!!issues[key]||undefined} aria-describedby={issues[key]?errorId:undefined}
     value={row.text} placeholder={isCondition?'输入初始条件或边界条件':undefined}
     onChange={event=>changeRow(list,row.id,event.target.value)}/>
   </FormulaFieldDisplay></label>
   <button type="button" className="equation-delete" aria-label={`删除${label}`} title={`删除${label}`}
    disabled={!isCondition&&draft.equations.length===1} onClick={()=>removeRow(list,row.id)}><Trash2 aria-hidden="true" size={16}/></button>
  </div>;
 }
 async function submit(current=draft,quiet=false){
  if(!active||task.current)return;
  setError('');setCancelled(false);
  const errors:Record<string,string>={};
  const search:[number,number]=[Number(current.rootMin.trim()||'-10'),Number(current.rootMax.trim()||'10')];
  const searchEnabled=count===1&&current.domain==='real';
  const allRows=[...current.equations,...current.conditions].filter(row=>row.text.trim());
  const independent=current.independent.trim()||v;
  const equations=(differential?allRows.filter(row=>!isDifferentialCondition(row.text,independent)):current.equations).filter(row=>row.text.trim());
  const parameters=differential?[]:equationParameterNames(equations.map(row=>row.text),variables,[]);
  if(!equations.length)errors[`eq-${current.equations[0].id}`]='请填写方程。';
  if(!differential){
   if(variables.some(v=>!isAvailableName(v))||new Set(variables).size!==variables.length)errors.variables='未知数需以字母开头且互不重复，请避开常量和函数名。';
   if(searchEnabled){
    if(!Number.isFinite(search[0]))errors.rootMin='请填写有限的搜索区间起点。';
    if(!Number.isFinite(search[1]))errors.rootMax='请填写有限的搜索区间终点。';
    else if(search[1]<=search[0])errors.rootMax='搜索区间终点需大于起点。';
   }
   for(const name of parameters){const p=draft.parameters[name];if(p?.numeric&&(!p.value.trim()||!Number.isFinite(Number(p.value))))errors[`param-${name}`]=`请填写参数 ${name} 的有限数值，或关闭数值设置以保留符号。`;}
  }
  setIssues(errors);
  const first=Object.keys(errors)[0];
  if(first){
   if(quiet)return;
   keyboard.close();
   requestAnimationFrame(()=>{
    const input=workbench.current?.querySelector<HTMLInputElement>(`[data-error-key="${first}"]`);
    const details=input?.closest('details');
    if(details)details.open=true;
    input?.focus();
   });
   return;
  }
  const request:EquationRequest={
   equations:equations.map(row=>row.text.trim()),variables,
   constants:Object.fromEntries(parameters.filter(name=>draft.parameters[name]?.numeric).map(name=>[name,Number(draft.parameters[name].value)])),
   domain:current.domain,representation:current.representation,
   search:searchEnabled?search:undefined,
   differential:differential?{independent:current.independent.trim(),unknown:current.unknown.trim(),
    conditions:allRows.filter(row=>isDifferentialCondition(row.text,independent)).map(row=>row.text.trim()),
    start:current.start.trim()||undefined,end:current.end.trim()||undefined,step:current.step.trim()||undefined}:undefined,
  };
  const controller=new AbortController();
  task.current=controller;keyboard.close();setPending(true);
  try{
   const solved=await requestMath<EquationResult>({operation:'equations',expression:'',amplitude:{},equations:request},controller.signal);
   if(task.current===controller)setResults(old=>({...old,[scope]:{signature:JSON.stringify(current),result:solved}}));
  }catch(issue){
   if(task.current===controller)setError(issue instanceof Error?issue.message:'求解失败，请检查方程后重试。');
  }finally{
   if(task.current===controller){task.current=undefined;setPending(false);}
  }
 }
 function parameterControls(names:string[]){
  if(!names.length)return null;
  return <details className="equation-parameters"><summary>调参</summary>{names.map(name=>{const parameter=draft.parameters[name]??{numeric:false,value:'1'},number=Number(parameter.value),valid=parameter.value.trim()!==''&&Number.isFinite(number);const set=(patch:Partial<Parameter>)=>update({parameters:{...draft.parameters,[name]:{...parameter,...patch}}});return <div className="equation-parameter" key={name}><div className="equation-parameter-top"><strong className="math">{name}</strong><label className="equation-check"><input type="checkbox" aria-label={`参数 ${name} 使用数值`} checked={parameter.numeric} onChange={e=>set({numeric:e.target.checked})}/>数值</label>{!parameter.numeric&&<span>保留符号</span>}</div>{parameter.numeric&&<div className="equation-parameter-value"><input type="range" aria-label={`参数 ${name} 滑动条`} min={Math.min(-10,valid?number:-10)} max={Math.max(10,valid?number:10)} step="0.1" value={valid?number:0} onChange={e=>set({value:e.target.value})}/><input data-error-key={`param-${name}`} aria-label={`参数 ${name} 数值`} inputMode="decimal" aria-invalid={!!issues[`param-${name}`]||undefined} aria-describedby={issues[`param-${name}`]?errorId:undefined} value={parameter.value} onChange={e=>set({value:e.target.value})}/></div>}</div>;})}</details>;
 }
 const derivative=draft.equations.map(row=>row.text.match(/(\p{L}[\p{L}\p{N}_]*)['′″‴]+(?:\(\s*(\p{L}[\p{L}\p{N}_]*)\s*\))?/u)).find(Boolean);
 const derivativeName=derivative&&(derivative[2]?derivative[1]:Array.from(derivative[1]).at(-1));
 const functionName=draft.unknown.match(/^\s*(\p{L}[\p{L}\p{N}_]*)/u)?.[1]??derivativeName??'y',n=/^[1-6]$/.test(order)?order:'3';
 const v=symbolVariable.trim()||draft.independent.trim().split(/[,，]/u)[0]||draft.unknown.match(/\(\s*(\p{L}[\p{L}\p{N}_]*)\s*\)/u)?.[1]||derivative?.[2]||'x';
 const derivatives=[{label:`${functionName}′`,text:`${functionName}'`},{label:`${functionName}″`,text:`${functionName}''`},{label:`${functionName}⁽ⁿ⁾`,text:`${functionName}^(${n})`}];
 const symbols=[...derivatives,{label:`d/d${v}`,text:`d/d${v}()`},{label:`d²/d${v}²`,text:`d^2/d${v}^2()`},{label:`∂/∂${v}`,text:`∂/∂${v}()`},{label:`∂²/∂${v}²`,text:`∂^2/∂${v}^2()`}];
 const symbolToolbar=(insert:(text:string)=>void)=><div className="equation-symbols"><div className="equation-symbol-heading"><span>微分符号</span><label>n<input aria-label="符号导数阶数" type="number" min="1" max="6" step="1" value={order} onChange={e=>setOrder(e.target.value)}/></label><label>变量<input aria-label="符号求导变量" value={symbolVariable} placeholder={v} onChange={e=>setSymbolVariable(e.target.value)}/></label></div><div className="equation-symbol-buttons">{symbols.map(item=><button type="button" key={item.label} aria-label={`插入 ${item.label}`} onPointerDown={e=>e.preventDefault()} onClick={()=>insert(item.text)}>{item.label}</button>)}</div></div>;
 function solutionOutput(solutions:string[],label:string){
  return <output className="equation-solutions" aria-label={label} aria-live="off">{solutions.map((solution,index)=><span className="equation-solution math" key={index}><EquationMath text={solution} differential={differential} named/></span>)}</output>;
 }
 let completedStatus=result&&solutionStatus[result.status];
 if(result?.status==='approximate'&&!result.solutions.length&&!differential)completedStatus='数值搜索完成';
 if(result?.status==='family'&&differential&&[...draft.equations,...draft.conditions].some(row=>isDifferentialCondition(row.text,v)))completedStatus='条件下的解族';
 const status=pending?'正在求解…':cancelled?'已取消求解。':error?'求解失败':completedStatus??(snapshot?'输入或设置已修改，请重新求解。':'');
 const graphMessage=pending?'正在求解…':count>3?'四元及以上方程组仅显示求解结果。':!result?'求解后显示可用的图像。':!result.solutions.length?'当前结果没有可绘制的解。':'当前结果仅提供表达式或数值。';
 const conditions=result?.note?.match(/^(.*?)成立条件 (.+)。$/);
 return <section ref={workbench} className="equation-workbench" aria-label="方程求解工作区" data-graph-visible={showGraph}>

 <div className="equation-layout">
 <div className="equation-output">
 <section className="module-result equation-results" aria-label="方程求解结果" aria-busy={pending}>
  <div className="module-panel-heading equation-result-controls">
   <ThemeSelect label="求解范围" value={draft.domain==='real'?'real':draft.representation}
    options={differential?differentialSolutionOptions:ordinarySolutionOptions} popupPlacement="auto" topLayer
    onChange={changeSolutionFormat}/>
   <GraphToggle checked={showGraph} onChange={setShowGraph} controls="equation-graph"/>
  </div>
  <div className="equation-result-content">
   <p className="equation-result-status" role="status">{status}</p>
   {!!result?.solutions.length&&solutionOutput(result.solutions,'方程的解')}
   {result?.note&&<p className="equation-result-note">{conditions?<>{conditions[1]}成立条件 <EquationMath text={conditions[2]}/>。</>:result.note}</p>}
   {differential&&!!result?.generalSolutions?.length&&<details className="equation-parameters">
    <summary>原始通解</summary>
    {solutionOutput(result.generalSolutions,'原始通解表达式')}
    {result.conditionSteps?.map((step,index)=><p className="equation-result-note" key={index}><EquationMath text={step} differential named/></p>)}
   </details>}
   {differential&&!!result?.numericalSolutions?.length&&<>
    <p className="equation-result-note">数值近似</p>
    {solutionOutput(result.numericalSolutions,'数值近似表达式')}
   </>}
   {differential&&result?.numericalNote&&<p className="equation-result-note">{result.numericalNote}</p>}
   {error&&<p className="equation-error" role="alert">{error}</p>}
  </div>
  <div className="module-form-actions equation-result-actions">
   {pending&&<button type="button" onClick={()=>{cancel();setCancelled(true);}}>取消求解</button>}
   <button className="primary equation-solve" type="submit" form={solveFormId} disabled={pending}>求解</button>
  </div>
 </section>
 {showGraph&&<section id="equation-graph" className="calculus-graph equation-graph" aria-label="方程图像"><EquationResultGraph graph={result?.graph} differential={differential} emptyMessage={graphMessage}/></section>}
 </div>
 <section className="module-input-panel equation-entry" aria-label="方程输入"><div className="input-corner-header">
 <span className="input-corner-caption">表达式</span>
 <InputCornerSelect label="方程类型" value={equationType} options={options(equationTypes)} onChange={value=>switchScope(()=>setEquationType(value))}/>
 </div>
 {!differential&&<>{ordinary==='多元方程'&&<div className="module-fields equation-multivariate">{select('未知数数量',String(draft.count),options(Array.from({length:10},(_,i)=>String(i+3))),value=>changeUnknownCount(Number(value)))}</div>}
 <div className="equation-variables">{variables.map((name,i)=>{
  const label=count===1?'未知数':`未知数 ${i+1}`;
  return <label className="module-field" key={i}><span>{label}</span>
   <FormulaFieldDisplay value={name} keepNotation>
    <input {...inlineKeyboard()} aria-label={label} data-error-key={i===0?'variables':undefined}
     aria-invalid={!!issues.variables||undefined} aria-describedby={issues.variables?errorId:undefined}
     value={name} onChange={e=>update({variables:draft.variables.map((v,index)=>index===i?e.target.value:v)})}/>
   </FormulaFieldDisplay>
  </label>;
 })}</div></>}
 <div className="equation-rows">{draft.equations.map((row,i)=><div className="equation-item" key={row.id}>{formulaRow('equations',row,i)}{parameterControls(rowParameters[i])}</div>)}</div>
 <button type="button" className="equation-add" onClick={()=>addRow('equations')}><Plus aria-hidden="true" size={15}/>{differential?'添加方程或条件':'添加方程'}</button>
 {differential&&<>
  {!!draft.conditions.length&&<div className="equation-rows equation-conditions" role="group" aria-label="初始条件与边界条件">
   {draft.conditions.map((row,i)=><div key={row.id}>{formulaRow('conditions',row,i)}</div>)}
  </div>}
 </>}
 <form id={solveFormId} noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
 {differential&&<details className="equation-search">
  <summary>变量与数值区间</summary>
  <div className="module-fields equation-options">
   {field('independent','自变量（可选）',false,'自动识别')}{field('unknown','未知函数（可选）',false,'自动识别')}
   {field('start','区间起点',false,'由初值确定')}{field('end','区间终点',false,'自动选择')}{field('step','最大步长',false,'自动选择')}
  </div>
 </details>}
 {hasSearch&&<details className="equation-search"><summary>数值搜索区间</summary><p className="equation-hint">用于一元方程的数值找根，默认区间为 [−10, 10]。</p><div className="module-fields">{field('rootMin','搜索区间起点',false,'-10')}{field('rootMax','搜索区间终点',false,'10')}</div></details>}
 {Object.keys(issues).length>0&&<p id={errorId} className="equation-error" role="alert">{Object.values(issues)[0]}</p>}
 </form></section></div>
 {keyboard.render({className:'equation-keyboard',keyboardLayout:'equation',differentialTools:symbolToolbar,
  differentialShortcuts:differential?derivatives:undefined,confirmLabel:'完成方程输入'})}
 </section>;
}
