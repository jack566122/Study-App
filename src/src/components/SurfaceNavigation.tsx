import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,ChevronDown,ChevronLeft,ChevronRight,ChevronUp,Check,Layers3,Navigation,Orbit,RotateCcw} from 'lucide-react';
import {FloatingGlassToolbar,LiquidGlassButton} from './LiquidGlass';
import type {FlightAction} from '../spectator';
import type {PlaneMask} from '../coordinatePlaneModel';
export type NavigationMode='orbit'|'spectator';
export type NavigationRuntime={setMode:(mode:NavigationMode)=>void;hold:(action:FlightAction,token:string)=>void;release:(token:string)=>void};
export function SurfaceNavigation({mode,onMode,planes,onPlanes,runtime,onReset}:{mode:NavigationMode;onMode:(mode:NavigationMode)=>void;planes:PlaneMask;onPlanes:(planes:PlaneMask)=>void;runtime:React.RefObject<NavigationRuntime>;onReset:(axis?:string)=>void}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close);},[open]);
 function movement(action:FlightAction,label:string,icon:React.ReactNode){return <LiquidGlassButton key={action} className={`flight-key flight-${action}`} aria-label={label} title={label}
  onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);runtime.current.hold(action,`pad:${e.pointerId}`);}}
  onPointerUp={e=>runtime.current.release(`pad:${e.pointerId}`)} onPointerCancel={e=>runtime.current.release(`pad:${e.pointerId}`)} onLostPointerCapture={e=>runtime.current.release(`pad:${e.pointerId}`)}
  onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{if(e.code==='Space'||e.code==='Enter'){e.preventDefault();runtime.current.hold(action,`pad-key:${action}`);}}} onKeyUp={()=>runtime.current.release(`pad-key:${action}`)} onBlur={()=>runtime.current.release(`pad-key:${action}`)}>{icon}</LiquidGlassButton>;}
 return <>
  <FloatingGlassToolbar className="canvas-tools spatial-mode-tools">
   <LiquidGlassButton aria-label="旁观者视角" aria-pressed={mode==='spectator'} title={mode==='orbit'?'切换至旁观者视角':'返回轨道视角'} onClick={()=>{onMode(mode==='orbit'?'spectator':'orbit');setOpen(false);}}>{mode==='orbit'?<Orbit size={16}/>:<Navigation size={16}/>}</LiquidGlassButton>
   <div ref={root} className="spatial-plane-control">
    <LiquidGlassButton aria-label="坐标平面" aria-expanded={open} title="坐标平面" onClick={()=>setOpen(!open)}><Layers3 size={18}/></LiquidGlassButton>
    {open&&<div className="spatial-plane-picker" role="group" aria-label="坐标平面开关" onKeyDown={e=>{if(e.key==='Escape')setOpen(false);}}>{['X','Y','Z'].map((name,i)=><button key={name} aria-label={`显示 ${name} 坐标平面`} aria-pressed={planes[i]} onClick={()=>{const next=[...planes] as PlaneMask;next[i]=!next[i];onPlanes(next);}}><b className={`plane-axis-${name.toLowerCase()}`}>{name}</b><span>{['YZ','XZ','XY'][i]} 平面<small>{['x','y','z'][i]} = 0</small></span><span className="plane-check">{planes[i]&&<Check size={16}/>}</span></button>)}</div>}
   </div>
   {['X','Y','Z'].map(axis=><LiquidGlassButton key={axis} aria-label={`${axis} 轴视图`} onClick={()=>onReset(axis)}>{axis}</LiquidGlassButton>)}
   <LiquidGlassButton aria-label="恢复三维视图" onClick={()=>onReset()}><RotateCcw size={18}/></LiquidGlassButton>
  </FloatingGlassToolbar>
 {mode==='spectator'&&<>
  <div className="spectator-pad spectator-move" role="group" aria-label="旁观者前后左右移动">{movement('forward','向前移动',<ChevronUp size={21}/>)}{movement('left','向左移动',<ChevronLeft size={21}/>)}{movement('backward','向后移动',<ChevronDown size={21}/>)}{movement('right','向右移动',<ChevronRight size={21}/>)}</div>
  <div className="spectator-pad spectator-height" role="group" aria-label="旁观者升降">{movement('up','向上移动',<><ArrowUp size={18}/><span>升</span></>)}{movement('down','向下移动',<><ArrowDown size={18}/><span>降</span></>)}</div>
 </>}
 </>;
}
