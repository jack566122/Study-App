import {useEffect,useRef,type PointerEvent} from 'react';
import {axisPlane,worldOnPlane,type PlanePoint} from '../geometryDrawing';
import type {GeometryObject} from '../geometryUi';
import type {createGeometryPerspective} from '../geometryPerspective';
import type {Point3} from '../plotRuntime';
import type {ViewportCamera} from '../viewport';

type Transform=GeometryObject['transform'];
export type DraftTransformPatch=Partial<Pick<Transform,'x'|'y'|'z'|'rotation'>>;
type Props={mode:'move'|'rotate';center:Point3;position:PlanePoint;halfWidth:number;transform:Transform;
 camera:ViewportCamera;perspective:ReturnType<typeof createGeometryPerspective>|null;onTransform:(patch:DraftTransformPatch)=>void};

export function GeometryDraftHandle({mode,center,position,halfWidth,transform,camera,perspective,onTransform}:Props){
 const drag=useRef<{id:number;update:(x:number,y:number)=>void}|undefined>(undefined),frame=useRef(0);
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
 const [px,py]=position;
 if(!position.every(Number.isFinite))return null;
 const handleX=mode==='move'?px:px+(px+36<halfWidth?36:-36);

 function start(event:PointerEvent<SVGGElement>){
  if(event.button!==0||!event.isPrimary)return;
  const matrix=event.currentTarget.ownerSVGElement?.getScreenCTM()?.inverse();
  if(!matrix)return;
  const local=(x:number,y:number):PlanePoint=>{const p=new DOMPoint(x,y).matrixTransform(matrix);return [p.x,p.y];};
  const initial=local(event.clientX,event.clientY);
  const facing=perspective?.camera.position.toArray().map((n,i)=>n-center[i]*perspective.stretch[i]);
  let update:(x:number,y:number)=>void;
  if(mode==='rotate'){
   const axis='xyz'.indexOf(transform.rotationAxis??'z'),direction=(facing?.[axis]??1)<0?-1:1;
   const angle=([x,y]:PlanePoint)=>Math.atan2(py-y,x-px);
   let previous=angle(initial),rotation=transform.rotation??0;
   update=(x,y)=>{
    const point=local(x,y);
    if(Math.hypot(point[0]-px,point[1]-py)<4)return;
    const next=angle(point),delta=next-previous;
    rotation+=direction*Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI;previous=next;
    onTransform({rotation});
   };
  }else{
   // Drag on the most directly visible coordinate plane through the object center.
   const planes=['YZ','XZ','XY'] as const;
   const normal=facing?facing.reduce((best,n,i)=>Math.abs(n)>Math.abs(facing[best])?i:best,0):2;
   const plane={...axisPlane(planes[normal]),origin:center};
   const world=(point:PlanePoint):Point3|null=>{
    if(!perspective)return [point[0]/camera.s,-point[1]/(camera.sy??camera.s),0];
    const local=perspective.unproject(point,plane);return local?worldOnPlane(local,plane):null;
   };
   const origin=world(initial);
   if(!origin)return;
   update=(x,y)=>{
    const next=world(local(x,y));
    if(next)onTransform({x:transform.x+next[0]-origin[0],y:transform.y+next[1]-origin[1],z:transform.z+next[2]-origin[2]});
   };
  }
  event.preventDefault();event.stopPropagation();event.currentTarget.setPointerCapture(event.pointerId);
  drag.current={id:event.pointerId,update};
 }
 function end(event:PointerEvent<SVGGElement>){
  const active=drag.current;if(active?.id!==event.pointerId)return;
  event.stopPropagation();cancelAnimationFrame(frame.current);drag.current=undefined;
  if(event.type==='pointerup')active.update(event.clientX,event.clientY);
 }
 return <>
  {mode==='rotate'&&<g pointerEvents="none" stroke="var(--ui-accent-primary)"><line x1={px} y1={py} x2={handleX} y2={py} strokeDasharray="4 4"/><circle cx={px} cy={py} r="3" fill="var(--ui-surface)"/></g>}
  <g className="geometry-sketch-handle" data-geometry-handle={mode} data-handle-kind={mode} transform={`translate(${handleX},${py})`}
   onPointerDown={start} onPointerMove={event=>{
    const active=drag.current;if(active?.id!==event.pointerId)return;
    event.stopPropagation();const {clientX,clientY}=event;cancelAnimationFrame(frame.current);
    frame.current=requestAnimationFrame(()=>active.update(clientX,clientY));
   }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
   <title>{mode==='move'?'移动图形':'旋转图形'}</title><circle r="14" fill="transparent"/>
   {mode==='move'?<><circle r="7" className="geometry-handle-mark"/><path d="M-3 0H3M0 -3V3" stroke="var(--ui-accent-primary)" strokeWidth="1.4"/></>:<path className="geometry-handle-mark" d="M0 -5L5 0L0 5L-5 0Z"/>}
  </g>
 </>;
}
