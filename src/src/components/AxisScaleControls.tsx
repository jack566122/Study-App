import {MoveHorizontal,MoveVertical} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {LiquidGlassButton} from './LiquidGlass';

function RepeatButton({label,children,onStep}:{label:string;children:string;onStep:()=>void}){
 const action=useRef(onStep);action.current=onStep;
 const delay=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const repeat=useRef<ReturnType<typeof setInterval>|undefined>(undefined);
 function stop(){clearTimeout(delay.current);clearInterval(repeat.current);}
 useEffect(()=>{const hidden=()=>{if(document.hidden)stop();};window.addEventListener('blur',stop);document.addEventListener('visibilitychange',hidden);return()=>{stop();window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',hidden);};},[]);
 return <LiquidGlassButton className="axis-step" aria-label={label} onContextMenu={e=>e.preventDefault()} onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();stop();e.currentTarget.setPointerCapture(e.pointerId);action.current();delay.current=setTimeout(()=>{repeat.current=setInterval(()=>action.current(),80);},300);}} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onClick={e=>{if(e.detail===0)action.current();}}>{children}</LiquidGlassButton>;
}

type Axis='x'|'y'|'z';
type Props={spatial?:false;onZoom:(axis:'x'|'y',factor:number)=>void}|{spatial:true;onZoom:(axis:Axis,factor:number)=>void};
export function AxisScaleControls(props:Props){
 const {spatial}=props;
 const [selected,setSelected]=useState<Axis|null>(null);
 function zoom(axis:Axis,factor:number){
  if(props.spatial)props.onZoom(axis,factor);
  else if(axis!=='z')props.onZoom(axis,factor);
 }
 return <div className="axis-inline-controls" role="group" aria-label="坐标轴缩放控制">
  {(spatial?['x','y','z'] as const:['x','y'] as const).map(axis=><div className="axis-inline-row" key={axis}>
   <LiquidGlassButton className="axis-choice" aria-label={`选择 ${axis.toUpperCase()} 轴`} aria-expanded={selected===axis} aria-pressed={selected===axis} onClick={()=>setSelected(selected===axis?null:axis)}>{(spatial?axis==='z':axis==='y')?<MoveVertical size={18}/>:<MoveHorizontal size={18}/>}<small className="axis-letter">{axis}</small></LiquidGlassButton>
   {selected===axis&&<div className="axis-step-row" key={axis}><RepeatButton label={`${axis.toUpperCase()}轴缩小`} onStep={()=>zoom(axis,1/1.12)}>−</RepeatButton><RepeatButton label={`${axis.toUpperCase()}轴放大`} onStep={()=>zoom(axis,1.12)}>+</RepeatButton></div>}
  </div>)}
 </div>;
}
