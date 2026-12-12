import {useEffect,useRef,useState} from 'react';
import type {MathObject} from '../model';

export function ObjectParameters({object,names,update,onSliderDrag}:{object:MathObject;names:string[];update:(p:Partial<MathObject>)=>void;onSliderDrag?:(active:boolean)=>void}){
 const [limits,setLimits]=useState<Record<string,number>>({});
 const pointer=useRef<number|undefined>(undefined);
 useEffect(()=>{
  if(!onSliderDrag)return;
  function finish(){
   if(pointer.current===undefined)return;
   pointer.current=undefined;
   onSliderDrag?.(false);
  }
  const end=(event:PointerEvent)=>{if(event.pointerId===pointer.current)finish();};
  window.addEventListener('pointerup',end,true);
  window.addEventListener('pointercancel',end,true);
  window.addEventListener('blur',finish);
  return ()=>{
   window.removeEventListener('pointerup',end,true);
   window.removeEventListener('pointercancel',end,true);
   window.removeEventListener('blur',finish);
   finish();
  };
 },[onSliderDrag]);
 return <div className="inline-object-parameters">{names.map(name=>{
  const value=object.parameters?.[name]??1,limit=Math.max(limits[name]??10,Math.abs(value));
  const set=(v:number)=>{if(Number.isFinite(v))update({parameters:{...object.parameters,[name]:v}});};
  return <div className="inline-parameter-row" key={name}>
   <label>{name}<input type="number" step="any" aria-label={`${object.name} 参数 ${name} 数值`} value={value} onChange={e=>{if(e.target.value)set(+e.target.value);}}/></label>
   <button aria-label={`${object.name} 参数 ${name} 减小上限`} title="减小调整上限" onClick={()=>{const next=Math.max(.01,limit/2);setLimits({...limits,[name]:next});if(Math.abs(value)>next)set(Math.sign(value)*next);}}>−</button>
   <input type="range" aria-label={`${object.name} 参数 ${name} 滑块`} min={-limit} max={limit} step={limit/1000} value={value} onChange={e=>set(+e.target.value)}
    onPointerDown={onSliderDrag?e=>{if(e.button===0){pointer.current=e.pointerId;onSliderDrag(true);}}:undefined}/>
   <button aria-label={`${object.name} 参数 ${name} 增加上限`} title="增加调整上限" onClick={()=>setLimits({...limits,[name]:Math.min(1e12,limit*2)})}>+</button>
   <small title="调整上限">±{Number(limit.toPrecision(4))}</small>
  </div>;
 })}</div>;
}
