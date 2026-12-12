import {useEffect,useRef,useState} from 'react';
import {Copy,History} from 'lucide-react';
import {EquationMath} from './EquationMath';
import {FormulaEditor} from './FormulaEditor';
import {requestMath} from '../mathClient';
import {slot} from '../model';
import {structuredFormula} from '../structuredFormula';
import {formatScientific,type AngleMode,type ScientificResult} from '../scientificCalculator';

type Entry={source:string;mode:AngleMode;result:ScientificResult};
const historyKey='mathspace:scientific-history';
const historyLimit=30;

function loadHistory():Entry[]{
 try{
  const saved=JSON.parse(localStorage.getItem(historyKey)??'[]') as Entry[];
  if(Array.isArray(saved))return saved.filter(entry=>typeof entry?.source==='string'&&
   (entry.mode==='DEG'||entry.mode==='RAD')&&Number.isFinite(entry.result?.value?.re)&&Number.isFinite(entry.result?.value?.im)&&
   (entry.result.exact===undefined||typeof entry.result.exact==='string')).slice(0,historyLimit);
 }catch{/* Calculation also works without local storage. */}
 return [];
}

export function ScientificCalculator(){
 const [history,setHistory]=useState(loadHistory);
 const [current,setCurrent]=useState<Entry|undefined>(()=>history[0]);
 const [draft,setDraft]=useState({source:'',revision:0});
 const [mode,setMode]=useState<AngleMode>(()=>history[0]?.mode??'RAD');
 const [output,setOutput]=useState<'exact'|'decimal'>('exact');
 const [precision,setPrecision]=useState(12);
 const [scientific,setScientific]=useState(false);
 const [showHistory,setShowHistory]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [copyStatus,setCopyStatus]=useState('');
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>{try{localStorage.setItem(historyKey,JSON.stringify(history));}catch{/* Keep this session's history in memory. */}},[history]);

 async function calculate(source:string){
  pending.current?.abort();
  const job=new AbortController();
  pending.current=job;
  setBusy(true);
  setError('');
  setCopyStatus('');
  try{
   const result=await requestMath<ScientificResult>({operation:'scientific',source,mode,ans:history[0]?.result},job.signal);
   if(job.signal.aborted)return;
   const entry={source,mode,result};
   setCurrent(entry);
   setHistory(previous=>[entry,...previous].slice(0,historyLimit));
  }catch(reason){
   if(!job.signal.aborted)setError((reason as Error).message);
  }finally{
   if(pending.current===job){pending.current=null;setBusy(false);}
  }
 }

 async function copy(text:string){
  try{await navigator.clipboard.writeText(text);setCopyStatus('已复制');}
  catch{
   // Older Android WebViews may only expose the synchronous copy command.
   const previous=document.activeElement;
   const field=document.createElement('textarea');
   field.value=text;
   field.readOnly=true;
   field.style.cssText='position:fixed;left:-9999px;top:0';
   document.body.append(field);
   try{
    field.select();
    setCopyStatus(document.execCommand('copy')?'已复制':'无法写入剪贴板');
   }catch{setCopyStatus('无法写入剪贴板');}
   finally{
    field.remove();
    if(previous instanceof HTMLElement)previous.focus({preventScroll:true});
   }
  }
 }

 function edit(entry:Entry){
  pending.current?.abort();
  setCurrent(entry);
  setMode(entry.mode);
  setError('');
  setCopyStatus('');
  setDraft(previous=>({source:entry.source,revision:previous.revision+1}));
  setShowHistory(false);
 }

 const decimal=(result:ScientificResult)=>formatScientific(result.value,precision,scientific);
 const display=(result:ScientificResult)=>output==='exact'&&result.exact!==undefined?result.exact:decimal(result);
 const value=current&&display(current.result);
 const approximation=current&&decimal(current.result);
 const exact=output==='exact'&&current?.result.exact!==undefined;
 return <div className="ordinary-calculator scientific-calculator">
  <div className="scientific-display">
   <div className="scientific-controls" aria-label="科学计算设置">
    <button type="button" title="切换度数与弧度" aria-label="角度制" onClick={()=>setMode(mode==='RAD'?'DEG':'RAD')}>{mode}</button>
    <select aria-label="结果格式" value={output} onChange={event=>setOutput(event.target.value==='exact'?'exact':'decimal')}>
     <option value="exact">精确</option><option value="decimal">小数</option>
    </select>
    <select aria-label="小数精度" title="显示的有效数字位数" value={precision} onChange={event=>setPrecision(Number(event.target.value))}>
     {Array.from({length:15},(_,index)=>index+1).map(digits=><option key={digits} value={digits}>{digits} 位</option>)}
    </select>
    <button type="button" aria-label="科学计数法" title="科学计数法" aria-pressed={scientific} onClick={()=>setScientific(!scientific)}>SCI</button>
    <button type="button" aria-label="计算历史" title="计算历史" aria-expanded={showHistory} onClick={()=>setShowHistory(!showHistory)}><History size={17}/></button>
   </div>
   <div className="calculator-number-display" aria-busy={busy}>
    <span>{busy?'计算中…':value&&!error?(exact?'精确结果':'小数近似'):'\u00a0'}</span>
    {error?<p role="alert" className="scientific-error">{error}</p>:<output aria-label="计算结果" className="math"><EquationMath text={value??'0'}/></output>}
    <div className="scientific-result-meta">
     <span role="status">{copyStatus}</span>
     {!error&&exact&&value!==approximation&&<span className="math"><EquationMath text={`≈ ${approximation}`}/></span>}
     {value&&!error&&<button type="button" aria-label="复制结果" title="复制结果" onClick={()=>void copy(value)}><Copy size={15}/></button>}
    </div>
    {current&&!error&&(current.result.value.im!==0||/\b(?:sqrt|root|ln|log|arg|arc\w+)\s*\(|\^/i.test(current.source))&&
     <small title="幂、开方、对数和反函数采用各自的主分支。辐角取 (−π, π] 或 (−180°, 180°]。">主值</small>}
   </div>
   {showHistory&&<section className="scientific-history" aria-label="计算历史">
    {history.length===0?<p>暂无计算记录</p>:<ol>{history.map((entry,index)=><li key={index}>
     <button type="button" className="scientific-history-entry" aria-label={`编辑历史算式 ${entry.source}`} onClick={()=>edit(entry)}>
      <span className="math"><EquationMath text={entry.source} named/></span>
      <strong className="math"><EquationMath text={`${output==='exact'&&entry.result.exact!==undefined?'=':'≈'} ${display(entry.result)}`}/></strong>
     </button>
     <button type="button" aria-label="复制历史算式" title="复制历史算式" onClick={()=>void copy(entry.source)}><Copy size={14}/></button>
    </li>)}</ol>}
   </section>}
  </div>
  <FormulaEditor key={draft.revision} object={draft.source?{id:'scientific-draft',name:'',expression:draft.source,
   formula:/\bsqrt\s*\(/.test(draft.source)?structuredFormula(draft.source,['Ans']):slot(draft.source),color:'',visible:true}:undefined}
   inline keyboardLayout="scientific" confirmLabel="计算" validation="draft" onClose={()=>{}} onSave={calculate}
   onFormulaChange={()=>{if(error)setError('');}}/>
 </div>;
}
