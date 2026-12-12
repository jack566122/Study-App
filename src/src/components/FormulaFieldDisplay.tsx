import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {Formula} from '../model';
import {EquationMath} from './EquationMath';
import {FormulaNotation} from './FormulaLayout';
import {structuredFormula} from '../structuredFormula';

/** Keeps the native input and its original value available for editing. */
export function FormulaFieldDisplay({value,children,keepNotation=false,standardNotation=false,notation}:{value:string;children:ReactNode;keepNotation?:boolean;standardNotation?:boolean;notation?:Formula}){
 const field=useRef<HTMLSpanElement>(null);
 const [draft,setDraft]=useState<{value:string;formula:Formula;sequence?:boolean}>();
 useEffect(()=>{
  const node=field.current;
  if(!keepNotation||!node)return;
  const receive=(event:Event)=>setDraft((event as CustomEvent<NonNullable<typeof draft>>).detail);
  node.addEventListener('formula-display',receive);
  return ()=>node.removeEventListener('formula-display',receive);
 },[keepNotation]);
 const formula=useMemo(()=>{
  if(!keepNotation||!value||standardNotation)return;
  if(notation)return notation;
  if(draft?.value===value&&draft.formula.kind!=='slot')return draft.formula;
  return structuredFormula(value);
 },[keepNotation,value,draft,standardNotation,notation]);
 return <span ref={field} className="formula-field-display" data-keep-notation={keepNotation||undefined} data-has-value={Boolean(value.trim())} onClick={keepNotation?event=>{
  if(event.target!==event.currentTarget)return;
  const input=event.currentTarget.querySelector<HTMLInputElement>(':scope > input');
  if(!input)return;
  input.focus({preventScroll:true});
  input.click();
 }:undefined}>
  {children}
  {value.trim()&&(formula?<span className="reference-keyboard-editor formula-field-notation" aria-hidden="true">
   <span className="structured-formula"><FormulaNotation formula={formula} sequence={draft?.sequence}/></span>
  </span>:<span className="formula-field-notation math" aria-hidden="true"><EquationMath text={value} named={standardNotation}/></span>)}
  {keepNotation&&<span className="formula-field-editor-host"/>}
 </span>;
}
