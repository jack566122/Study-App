import {useEffect,useRef,useState} from 'react';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';

type RegionField={key:string;label:string;value:string};
export function IntegralNotation({kind,lower,upper,onLowerChange,onUpperChange,onEdit,region,regionSymbol,onRegionChange,boundsLabel='',integrationVariable}:{kind:string;lower?:string;upper?:string;onLowerChange:(value:string)=>void;onUpperChange:(value:string)=>void;onEdit:(input:HTMLInputElement)=>void;region?:RegionField;regionSymbol?:string;onRegionChange:(value:string)=>void;boundsLabel?:string;integrationVariable?:string}){
 const [open,setOpen]=useState(false),[up,setUp]=useState(false),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),regionInput=useRef<HTMLInputElement>(null);
 const definite=kind==='定积分',symbol=kind==='三重积分'?'∭':kind==='二重积分'||kind.includes('曲面积分')?'∬':'∫';
 useEffect(()=>{setOpen(false);},[kind]);
 useEffect(()=>{if(!open)return;regionInput.current?.focus({preventScroll:true});function outside(event:PointerEvent){if(!root.current?.contains(event.target as Node))setOpen(false);}document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
 function close(){setOpen(false);trigger.current?.focus({preventScroll:true});}
 function toggle(){if(!open&&root.current){const box=root.current.getBoundingClientRect();setUp(window.innerHeight-box.bottom<170&&box.top>window.innerHeight-box.bottom);}setOpen(value=>!value);}
 function limit(side:'upper'|'lower',value:string,onChange:(value:string)=>void){
  const label=boundsLabel+(side==='upper'?'上限':'下限');
  return <span className="integral-bound-field">
   <FormulaFieldDisplay value={value} keepNotation standardNotation>
    <input className={`integral-limit integral-${side} math`} inputMode="none" aria-label={label}
     title={`${integrationVariable?`${integrationVariable} · `:''}${label}`} value={value} placeholder={side==='upper'?'b':'a'}
     onClick={event=>onEdit(event.currentTarget)} onKeyDown={event=>{
      if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();onEdit(event.currentTarget);}
     }} onChange={event=>onChange(event.target.value)} spellCheck={false} autoComplete="off"/>
   </FormulaFieldDisplay>
  </span>;
 }
 return <div ref={root} className={`integral-notation ${definite?'integral-with-bounds':''} ${symbol!=='∫'?'multiple-integral':''}`} role="group" aria-label={boundsLabel?`${boundsLabel}积分记号`:`${kind}记号`} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}} onKeyDown={event=>{if(event.key==='Escape'&&open){event.preventDefault();close();}}}>
 {definite&&limit('upper',upper??'',onUpperChange)}
 <span className="integral-glyph math" aria-hidden="true">{symbol}</span>
 {definite&&limit('lower',lower??'',onLowerChange)}
 {region&&<button ref={trigger} className="integral-region-trigger math" type="button" aria-label={`编辑${region.label}`} title={`编辑${region.label}`} aria-expanded={open} onClick={toggle}>{regionSymbol}</button>}
 {open&&region&&<div className={`integral-region-editor ${up?'opens-up':''}`} role="group" aria-label={`编辑${region.label}`}><label className="module-field"><span>{region.label}</span><input ref={regionInput} aria-label={region.label} value={region.value} onChange={event=>onRegionChange(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing){event.preventDefault();close();}}} spellCheck={false}/></label><button type="button" className="integral-region-done" onClick={close}>完成</button></div>}
 </div>;
}

// Display metadata only. This never changes the integrand or evaluates an integral.
export function integralDifferential(kind:string,variables:string){
 if(kind==='第一类曲线积分')return 'ds';
 if(kind==='第二类曲线积分')return '· dr⃗';
 if(kind==='第一类曲面积分')return 'dS';
 if(kind==='第二类曲面积分')return '· n⃗ dS';
 return variables.split(/[,，、\s]+/u).filter(Boolean).map(variable=>'d'+variable).join(' ');
}
