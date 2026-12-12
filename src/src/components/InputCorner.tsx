import {useId,type ReactNode} from 'react';
import {ThemeSelect} from './ThemeSelect';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import type {Formula} from '../model';

export function InputCornerSelect({label,value,options,onChange,topLayer=false}:{topLayer?:boolean;label:string;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void}){
 return <div className="input-corner-control"><ThemeSelect topLayer={topLayer} label={label} value={value} options={options} onChange={onChange} popupPlacement="auto"/></div>;
}
export function CornerMathField({label,value,onChange,onEdit,corner,footer,prefix,suffix,caption,error,placeholder,inlineKeyboard=false,standardNotation=false,notation}:{label:string;value:string;onChange:(value:string)=>void;onEdit:(input:HTMLInputElement)=>void;corner:ReactNode;footer?:ReactNode;prefix?:ReactNode;suffix?:ReactNode;caption?:ReactNode;error?:string;placeholder?:string;inlineKeyboard?:boolean;standardNotation?:boolean;notation?:Formula}){
 const id=useId();
 const input=<FormulaFieldDisplay value={value} keepNotation={inlineKeyboard} standardNotation={standardNotation} notation={notation}><input id={id} aria-label={label} aria-invalid={!!error||undefined} aria-describedby={error?id+'-error':undefined} className="math" value={value} placeholder={placeholder} inputMode={inlineKeyboard?'none':undefined} onChange={e=>onChange(e.target.value)} onClick={e=>onEdit(e.currentTarget)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();onEdit(e.currentTarget);}}} spellCheck={false} autoComplete="off"/></FormulaFieldDisplay>;
 return <div className={`corner-math-field ${footer?'has-corner-footer':''}`}><div className="input-corner-header">{caption??<label htmlFor={id}>{label}</label>}{corner}</div>{prefix||suffix?<div className="corner-formula-line">{prefix}<div className="corner-expression math" style={{width:`${Math.max(4,value.length+3)}ch`}}>{input}</div>{suffix}</div>:input}{error&&<p id={id+'-error'} className="analysis-field-error">{error}</p>}{footer&&<div className="corner-math-footer">{footer}</div>}</div>;
}

