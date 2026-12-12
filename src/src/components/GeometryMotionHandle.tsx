import {useEffect,useRef,type PointerEvent} from 'react';
import {nearestMotionParameter,type MotionPath} from '../geometryMotion';
import type {Point3} from '../plotRuntime';

export function GeometryMotionHandle({motion,parameter,position,project,hint,onChange,onSelect}:{motion:MotionPath;parameter:number;position:readonly number[];project:(point:Point3)=>readonly number[];hint:[number,number];onChange:(t:number)=>void;onSelect:()=>void}){
 const drag=useRef<{id:number;matrix:DOMMatrix;start:[number,number];cursor:[number,number];moved:boolean;paint:()=>void}|undefined>(undefined);
 const frame=useRef(0);
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
 if(!position.slice(0,2).every(Number.isFinite))return null;
 function end(event:PointerEvent<SVGGElement>){
  const active=drag.current;if(active?.id!==event.pointerId)return;
  event.stopPropagation();cancelAnimationFrame(frame.current);frame.current=0;
  if(event.type==='pointerup'){
   const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(active.matrix);active.cursor=[point.x,point.y];
   if(active.moved)active.paint();else onSelect();
  }
  drag.current=undefined;
 }
 return <g className="geometry-motion-handle" data-moving-point-handle transform={`translate(${position[0]},${position[1]})`} role="button" tabIndex={0} aria-label="沿轨迹移动动点"
  onPointerDown={event=>{
   if(event.button!==0||!event.isPrimary)return;
   const matrix=event.currentTarget.ownerSVGElement?.getScreenCTM()?.inverse();if(!matrix)return;
   const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix);
   event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);
   const active={id:event.pointerId,matrix,start:[p.x,p.y] as [number,number],cursor:[p.x,p.y] as [number,number],moved:false,paint:()=>{
    frame.current=0;try{onChange(nearestMotionParameter(motion,active.cursor,project,hint,parameter));}catch{/* Retain the last valid point when no visible constrained branch is available. */}
   }};drag.current=active;
  }} onPointerMove={event=>{
   const active=drag.current;if(active?.id!==event.pointerId)return;event.stopPropagation();
   const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(active.matrix);active.cursor=[p.x,p.y];
   if(!active.moved&&Math.hypot(p.x-active.start[0],p.y-active.start[1])<3)return;active.moved=true;
   if(!frame.current)frame.current=requestAnimationFrame(active.paint);
  }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
  onClick={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect();}}}>
  <circle r="16" fill="transparent"/><circle r="8" fill="none" stroke="var(--ui-accent-primary)" strokeWidth="1.2"/>
 </g>;
}
