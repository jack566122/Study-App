import {useLayoutEffect,useRef,useState,type ComponentProps} from 'react';
import {flattenFormula,type Formula,type View} from '../model';
import {structuredFormula} from '../structuredFormula';
import {FormulaEditor,type FormulaKeyboardLayout} from './FormulaEditor';

export function useInlineFormulaKeyboard(active:boolean,extraFunctions?:readonly string[]){
 const [field,setField]=useState<{input:HTMLInputElement;host:HTMLElement;formula:Formula;label:string}|null>(null);
 const drafts=useRef(new WeakMap<HTMLInputElement,{formula:Formula;sequence?:boolean}>());
 const dock=useRef<HTMLDivElement>(null);
 function close(){setField(null);}
 function open(input:HTMLInputElement,protectedNames?:readonly string[]){
  if(field?.input===input)return;
  const host=input.parentElement?.querySelector<HTMLElement>('.formula-field-editor-host');
  if(!host)return;
  const last=drafts.current.get(input);
  const formula=last&&flattenFormula(last.formula)===input.value?last.formula:structuredFormula(input.value,protectedNames,extraFunctions);
  publish(host,input.value,formula,last?.sequence);
  setField({input,host,formula,label:input.getAttribute('aria-label')??'表达式'});
 }
 function publish(host:HTMLElement,value:string,formula:Formula,sequence?:boolean){
  host.dispatchEvent(new CustomEvent('formula-display',{bubbles:true,detail:{value,formula,sequence}}));
 }
 function update(formula:Formula,sequence:boolean){
  if(!field?.input.isConnected)return;
  const {input}=field,value=flattenFormula(formula);
  drafts.current.set(input,{formula,sequence});
  publish(field.host,value,formula,sequence);
  if(input.value===value)return;
  input.setRangeText(value,0,input.value.length);
  input.dispatchEvent(new Event('input',{bubbles:true}));
 }
 useLayoutEffect(()=>{
  const panel=dock.current,host=field?.host.closest<HTMLElement>('.module-host');
  if(!active||!panel||!host||!field)return;
  const {host:editor}=field;
  const reveal=()=>{
   if(!editor.isConnected)return;
   host.style.setProperty('--inline-formula-keyboard-space',`${panel.offsetHeight}px`);
   const delta=editor.getBoundingClientRect().bottom-panel.getBoundingClientRect().top+8;
   if(delta>0)host.scrollTop+=delta;
  };
  reveal();
  const observer=new ResizeObserver(reveal);observer.observe(panel);
  return ()=>{observer.disconnect();host.style.removeProperty('--inline-formula-keyboard-space');};
 },[active,field]);
 function render({view='2d',keyboardLayout='standard',sequenceSymbol,confirmLabel='完成输入',differentialTools,differentialShortcuts,className='',onConfirm,onClose}:{view?:View;keyboardLayout?:FormulaKeyboardLayout;sequenceSymbol?:string;confirmLabel?:string;differentialTools?:ComponentProps<typeof FormulaEditor>['differentialTools'];differentialShortcuts?:ComponentProps<typeof FormulaEditor>['differentialShortcuts'];className?:string;onConfirm?:(input:HTMLInputElement)=>void;onClose?:()=>void}={}){
  if(!field)return null;
  const {input,host,formula,label}=field;
  const editor=<FormulaEditor key={input.id||label} inline keyboardOnly fieldHost={host} onFormulaChange={next=>update(next,keyboardLayout==='sequence')}
    object={{id:'inline-field',name:label,expression:input.value,formula,visible:true,color:'#587bea'}}
    view={view} keyboardLayout={keyboardLayout} sequenceSymbol={sequenceSymbol} differentialTools={differentialTools} differentialShortcuts={differentialShortcuts}
    confirmLabel={confirmLabel} validation="draft" onClose={onClose??close} onSave={onConfirm?()=>onConfirm(input):close}/>;
  if(onClose)return editor;
  return <div ref={dock} className={`input-dock module-keyboard inline-formula-keyboard ${className}`}>
   {editor}
  </div>;
 }
 return {field,fieldLabel:field?.label,open,close,render};
}
