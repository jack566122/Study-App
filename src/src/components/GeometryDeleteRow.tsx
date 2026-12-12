import {useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {Trash2} from 'lucide-react';

export function GeometryDeleteRow({name,children,onDelete,onRestoreFocus}:{name:string;children:ReactNode;onDelete:()=>void;onRestoreFocus:()=>void}){
 const gesture=useRef<{id:number;x:number;y:number;threshold:number}|null>(null);
 const [offset,setOffset]=useState(0),[ready,setReady]=useState(false);

 function start(event:PointerEvent<HTMLDivElement>){
  if(!event.isPrimary||event.button!==0||(event.target as Element).closest('button'))return;
  const row=event.currentTarget;
  gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY,threshold:Math.max(55,Math.min(100,row.clientWidth*.28))};
  row.setPointerCapture(event.pointerId);
 }
 function reset(){gesture.current=null;setOffset(0);setReady(false);}
 function move(event:PointerEvent<HTMLDivElement>){
  const drag=gesture.current;
  if(!drag||drag.id!==event.pointerId)return;
  const dx=event.clientX-drag.x,dy=Math.abs(event.clientY-drag.y);
  if(dx<-10||(dy>10&&dy>dx)){reset();return;}
  setOffset(dx<10?0:Math.min(dx,drag.threshold*1.35));
  setReady(dx>=drag.threshold&&dx>dy*1.2);
 }
 function finish(event:PointerEvent<HTMLDivElement>){
  const drag=gesture.current;
  if(!drag||drag.id!==event.pointerId)return;
  reset();
  const dx=event.clientX-drag.x,dy=Math.abs(event.clientY-drag.y);
  if(event.type==='pointerup'&&dx>=drag.threshold&&dx>dy*1.2)onDelete();
 }

 return <div className="geometry-object-row geometry-delete-row" data-swiping={offset>0} data-swipe-ready={ready} onPointerDown={start} onPointerMove={move}
  onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
  <span className="geometry-delete-track" aria-hidden="true"><Trash2 size={18}/></span>
  <div className="geometry-object-line geometry-delete-line" style={{transform:`translateX(${offset}px)`}}>
   <div className="geometry-delete-content">{children}</div>
   <button type="button" className="geometry-icon geometry-delete" aria-label={`删除${name}`} onClick={()=>{onDelete();onRestoreFocus();}}><Trash2 size={16}/></button>
  </div>
 </div>;
}
