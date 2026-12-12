import { LiquidGlassButton } from './LiquidGlass';
import { useEffect,useId,useLayoutEffect,useRef,useState,type CSSProperties } from 'react';
import { Check,ChevronDown } from 'lucide-react';
export function ThemeSelect({label,value,options,onChange,appearance='default',popupPlacement='bottom',topLayer=false}:{label:string;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void;appearance?:'default'|'glass';popupPlacement?:'bottom'|'auto';topLayer?:boolean}){
 const popup=useRef<HTMLDivElement>(null);
 const Trigger=appearance==='glass'?LiquidGlassButton:'button';
 const [open,setOpen]=useState(false),[active,setActive]=useState(0);const root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
 const [popupStyle,setPopupStyle]=useState<CSSProperties>();
 function show(index=Math.max(0,options.findIndex(option=>option.value===value))){
  const rect=trigger.current?.getBoundingClientRect();
  if(rect&&topLayer){
   const up=rect.top>window.innerHeight/2;
   const width=Math.min(Math.max(160,rect.width),window.innerWidth-16);
   setPopupStyle({
    position:'fixed',margin:0,minWidth:0,width,right:'auto',
    left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),
    top:up?'auto':rect.bottom+6,bottom:up?window.innerHeight-rect.top+6:'auto',
    maxHeight:Math.max(80,Math.min(260,up?rect.top-20:window.innerHeight-rect.bottom-20)),
   });
  }else if(rect&&popupPlacement==='auto'){
   const below=window.innerHeight-rect.bottom-12,above=rect.top-12,up=below<280&&above>below;
   setPopupStyle({top:up?'auto':'calc(100% + 6px)',bottom:up?'calc(100% + 6px)':'auto',maxHeight:Math.max(72,Math.min(280,up?above:below))});
  }
  setActive(index);
  setOpen(true);
 }
 useLayoutEffect(()=>{if(open&&topLayer)popup.current?.showPopover();},[open,topLayer]);
 function choose(index:number){onChange(options[index].value);setOpen(false);trigger.current?.focus();}
 useEffect(()=>{if(!open)return;function outside(e:PointerEvent){if(!root.current?.contains(e.target as Node))setOpen(false);}document.addEventListener('pointerdown',outside);return()=>document.removeEventListener('pointerdown',outside);},[open]);
 return <div ref={root} className="theme-select" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false);}}><Trigger type="button" ref={trigger} className="theme-select-trigger" role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={open?id:undefined} aria-activedescendant={open?`${id}-${active}`:undefined} onClick={()=>open?setOpen(false):show()} onKeyDown={e=>{if(['ArrowDown','ArrowUp','Home','End','Enter',' ','Escape'].includes(e.key)){e.preventDefault();if(e.key==='Escape'){setOpen(false);return;}if(!open){show();return;}if(e.key==='Enter'||e.key===' '){choose(active);return;}setActive(e.key==='Home'?0:e.key==='End'?options.length-1:(active+(e.key==='ArrowUp'?-1:1)+options.length)%options.length);}else if(e.key.length===1){const index=options.findIndex(o=>o.label.toLowerCase().startsWith(e.key.toLowerCase()));if(index>=0){if(open)setActive(index);else show(index);}}}}><span>{options.find(o=>o.value===value)?.label}</span><ChevronDown size={12}/></Trigger>{open&&<div ref={popup} popover={topLayer?'manual':undefined} id={id} role="listbox" aria-label={label} className="theme-select-popup" style={popupStyle}>{options.map((o,i)=><div key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value===value} className={i===active?'highlighted':''} onPointerMove={()=>setActive(i)} onPointerDown={e=>e.preventDefault()} onClick={()=>choose(i)}><span>{o.label}</span>{o.value===value&&<Check size={14}/>}</div>)}</div>}</div>;
}
