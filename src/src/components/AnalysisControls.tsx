import {useEffect,useId,useState,type ReactNode} from 'react';
import {Plus,X} from 'lucide-react';
import {freeVariables} from '../expression';
import {FormulaEditor,type FormulaKeyboardLayout} from './FormulaEditor';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {ThemeSelect} from './ThemeSelect';
import type {Formula,View} from '../model';

export type AnalysisParameters={manual:string[];values:Record<string,string>};
export const emptyParameters=():AnalysisParameters=>({manual:[],values:{}});
export function suggestedParameters(source:string,exclude:string[]){
 const names=new Set<string>();
 for(const side of source.split(/[=,;]/))try{freeVariables(side,exclude).forEach(name=>names.add(name));}catch{/* Parameter entry remains available for free notation. */}
 return [...names].filter(name=>!exclude.includes(name)).sort();
}
export function AnalysisSelect({label,value,items,onChange}:{label:string;value:string;items:string[];onChange:(value:string)=>void}){
 return <div className="module-field"><span>{label}</span><ThemeSelect label={label} value={value} options={items.map(value=>({value,label:value}))} onChange={onChange} popupPlacement="auto"/></div>;
}
export function AnalysisField({label,value,onChange,math=false,onEdit,error,placeholder,wide=false,standardNotation=false,notation}:{label:string;value:string;onChange:(value:string)=>void;math?:boolean;onEdit?:(input:HTMLInputElement)=>void;error?:string;placeholder?:string;wide?:boolean;standardNotation?:boolean;notation?:Formula}){
 const id=useId();
 return <label className={`module-field ${wide?'wide':''}`}><span>{label}</span><FormulaFieldDisplay value={math?value:''} keepNotation={math&&!!onEdit} standardNotation={standardNotation} notation={notation}><input inputMode={math&&onEdit?'none':undefined} className={math?'math':''} aria-label={label} value={value} placeholder={placeholder} aria-invalid={!!error||undefined} aria-describedby={error?id:undefined} onChange={e=>onChange(e.target.value)} onClick={onEdit?event=>onEdit(event.currentTarget):undefined} onKeyDown={e=>{if(onEdit&&e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();onEdit(e.currentTarget);}}} autoComplete="off" spellCheck={false}/></FormulaFieldDisplay>{error&&<span id={id} className="analysis-field-error">{error}</span>}</label>;
}
export function AnalysisNumber({label,value,onChange,min=0,max=50,step=1,error}:{label:string;value:string;onChange:(value:string)=>void;min?:number;max?:number;step?:number;error?:string}){
 const number=Number(value),valid=value.trim()!==''&&Number.isFinite(number);
 return <div className="analysis-number"><AnalysisField label={label} value={value} onChange={onChange} error={error}/><input type="range" aria-label={`${label}滑动条`} min={Math.min(min,valid?number:min)} max={Math.max(max,valid?number:max)} step={step} disabled={!valid} value={valid?number:min} onChange={e=>onChange(e.target.value)}/></div>;
}
export function AnalysisParameterControls({source,exclude,value,onChange}:{source:string;exclude:string[];value:AnalysisParameters;onChange:(value:AnalysisParameters)=>void}){
 const [name,setName]=useState(''),[error,setError]=useState(''),id=useId();
 const automatic=suggestedParameters(source,exclude),names=[...new Set([...automatic,...value.manual])].filter(name=>!exclude.includes(name));
 return <details className="analysis-parameters"><summary>参数调整{names.length?` · ${names.length}`:''}</summary><div className="analysis-parameter-list">{names.map(name=><div className="analysis-parameter-row" key={name}><AnalysisNumber label={`参数 ${name}`} value={value.values[name]??'1'} error={(value.values[name]??'1').trim()!==''&&Number.isFinite(Number(value.values[name]??'1'))?undefined:'请输入有限数值。'} min={-10} max={10} step={.1} onChange={next=>onChange({...value,values:{...value.values,[name]:next}})}/>{value.manual.includes(name)&&!automatic.includes(name)&&<button type="button" className="analysis-icon" aria-label={`移除参数 ${name}`} onClick={()=>onChange({...value,manual:value.manual.filter(item=>item!==name)})}><X aria-hidden="true" size={15}/></button>}</div>)}</div>{!names.length&&<p className="analysis-note">可手动添加表达式中的参数。</p>}<div className="analysis-add-parameter"><label className="module-field"><span>参数名称</span><input aria-label="参数名称" value={name} aria-invalid={!!error||undefined} aria-describedby={error?id:undefined} onChange={e=>{setName(e.target.value);setError('');}}/></label><button type="button" className="analysis-add" onClick={()=>{const next=name.trim();if(!/^\p{L}[\p{L}\p{N}_]*$/u.test(next)||exclude.includes(next)||names.includes(next)){setError('请填写不与变量或现有参数重复的名称。');return;}onChange({...value,manual:[...value.manual,next]});setName('');setError('');}}><Plus aria-hidden="true" size={14}/>添加参数</button></div>{error&&<p className="analysis-field-error" id={id} role="alert">{error}</p>}</details>;
}
export function AnalysisTabs<T extends string>({label,value,items,onChange}:{label:string;value:T;items:readonly T[];onChange:(value:T)=>void}){
 return <div className="calculus-view-tabs analysis-tabs" role="group" aria-label={label}>{items.map(item=><button type="button" key={item} aria-pressed={value===item} className={value===item?'active':''} onClick={()=>onChange(item)}>{item}</button>)}</div>;
}
export function AnalysisResults({label,children,action}:{label:string;children:ReactNode;action?:ReactNode}){
 return <section className="module-result analysis-results" aria-label={label}><div className={`module-panel-heading ${action?'result-panel-heading':''}`}><span>UI 演示 · 未计算</span>{action}</div>{children}</section>;
}
export function useAnalysisKeyboard(active:boolean,view:View='2d',keyboardLayout:FormulaKeyboardLayout='standard',sequenceSymbol?:string,preserveOnHide=false){
 const [editing,setEditing]=useState<{label:string;source:string;onSave:(value:string)=>void}>();
 const [version,setVersion]=useState(0);
 const inline=useInlineFormulaKeyboard(active);
 useEffect(()=>{if(!active&&!preserveOnHide)setEditing(undefined);},[active,preserveOnHide]);
 function open(label:string,source:string,onSave:(value:string)=>void,input?:HTMLInputElement){
  if(input){setEditing(undefined);inline.open(input);return;}
  inline.close();setEditing({label,source,onSave});setVersion(n=>n+1);
 }
 const editor=editing?<div className="input-dock module-keyboard analysis-keyboard"><FormulaEditor key={version} inline view={view} validation="draft" confirmLabel="完成输入" keyboardLayout={keyboardLayout} sequenceSymbol={sequenceSymbol} object={{id:'analysis-field',name:editing.label,expression:editing.source,visible:true,color:'#587bea'}} onClose={()=>setEditing(undefined)} onSave={value=>{editing.onSave(value);setEditing(undefined);}}/></div>:inline.render({view,keyboardLayout,sequenceSymbol,className:'analysis-keyboard'});
 return {open,close:()=>{setEditing(undefined);inline.close();},editor,fieldLabel:editing?.label??inline.fieldLabel};
}
