import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import type {Dimension} from '../moduleCatalog';
import {geometryUnit,type PlanePoint} from '../geometryDrawing';
import {createGeometryPerspective,geometryOrbitHome,type GeometryOrbit} from '../geometryPerspective';
import {zoomViewport,type ViewportCamera} from '../viewport';

const defaultCamera:ViewportCamera={x:0,y:0,s:geometryUnit};
type Gesture={camera:ViewportCamera;start:PlanePoint;distance?:number;orbit?:boolean};
const midpoint=(a:PlanePoint,b:PlanePoint):PlanePoint=>[(a[0]+b[0])/2,(a[1]+b[1])/2];

export function useGeometryViewport(dimension:Dimension,drawing:boolean){
 const svg=useRef<SVGSVGElement>(null),[size,setSize]=useState({w:440,h:360});
 const [camera,setCamera]=useState(defaultCamera),[view,setView]=useState<GeometryOrbit>(geometryOrbitHome),[pan3d,setPan3d]=useState(false);
 const perspective=useMemo(()=>dimension==='3d'?createGeometryPerspective(view,camera,size.w,size.h):null,[dimension,view,camera,size]);
 const latest=useRef(defaultCamera),frame=useRef(0),pointers=useRef(new Map<number,PlanePoint>());
 const gesture=useRef<Gesture|undefined>(undefined),moved=useRef(false);
 function schedule(next:ViewportCamera){
  if(![next.x,next.y].every(Number.isFinite)||![next.s,next.sy??next.s].every(scale=>scale>=1e-8&&scale<=1e8))return;
  latest.current=next;
  if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=0;setCamera(latest.current);});
 }
 function reset(){
  cancelAnimationFrame(frame.current);frame.current=0;latest.current=defaultCamera;
  setCamera(defaultCamera);setView(geometryOrbitHome);
 }
 useEffect(()=>{
  const node=svg.current;
  if(!node)return;
  const observer=new ResizeObserver(([entry])=>{
   const {width:w,height:h}=entry.contentRect;
   if(w>0&&h>0)setSize({w,h});
  });
  observer.observe(node);
  return ()=>{observer.disconnect();cancelAnimationFrame(frame.current);};
 },[]);
 useEffect(()=>{reset();setPan3d(false);},[dimension]);
 useEffect(()=>{pointers.current.clear();gesture.current=undefined;moved.current=false;},[dimension,drawing]);
 useEffect(()=>{
  const node=svg.current;
  if(!node)return;
  function wheel(e:WheelEvent){
   if(drawing)return;
   e.preventDefault();
   const rect=node!.getBoundingClientRect();
   const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?size.h:1);
   schedule(zoomViewport(latest.current,-delta*.002,size,{x:e.clientX-rect.left,y:e.clientY-rect.top}));
  }
  node.addEventListener('wheel',wheel,{passive:false});
  return ()=>node.removeEventListener('wheel',wheel);
 },[drawing,size]);
 function zoom(factor:number){schedule(zoomViewport(latest.current,Math.log(factor),size));}
 function local(e:PointerEvent<SVGSVGElement>):PlanePoint{
  const bounds=e.currentTarget.getBoundingClientRect();
  return [e.clientX-bounds.left,e.clientY-bounds.top];
 }
 function start(e:PointerEvent<SVGSVGElement>){
  if(drawing||e.button!==0||pointers.current.size>=2)return;
  const point=local(e);
  pointers.current.set(e.pointerId,point);
  if(pointers.current.size===2){
   const [a,b]=[...pointers.current.values()];
   gesture.current={camera:latest.current,start:midpoint(a,b),distance:Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1]))};
   moved.current=true;
   for(const id of pointers.current.keys())e.currentTarget.setPointerCapture(id);
  }else{
   moved.current=false;
   gesture.current={camera:latest.current,start:point,orbit:dimension==='3d'&&!pan3d&&!e.shiftKey};
  }
 }
 function move(e:PointerEvent<SVGSVGElement>){
  const active=gesture.current;
  if(drawing||!active||!pointers.current.has(e.pointerId))return;
  const point=local(e);
  pointers.current.set(e.pointerId,point);
  let next=active.camera,center=point;
  if(active.distance&&pointers.current.size===2){
   const [a,b]=[...pointers.current.values()];
   center=midpoint(a,b);
   next=zoomViewport(next,Math.log(Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1]))/active.distance),size,{x:active.start[0],y:active.start[1]});
  }
  const dx=center[0]-active.start[0],dy=center[1]-active.start[1];
  if(!moved.current){
   if(Math.hypot(dx,dy)<4)return;
   moved.current=true;e.currentTarget.setPointerCapture(e.pointerId);
  }
  if(active.orbit){
   const radians=2*Math.PI/size.h;
   setView(old=>({...old,azimuth:old.azimuth-dx*radians,elevation:Math.max(-Math.PI/2+1e-4,Math.min(Math.PI/2-1e-4,old.elevation+dy*radians))}));
   active.start=point;
  }else schedule({...next,x:next.x-dx/next.s,y:next.y+dy/(next.sy??next.s)});
 }
 function end(e:PointerEvent<SVGSVGElement>){
  if(e.type==='lostpointercapture'&&e.target!==e.currentTarget)return;
  if(!pointers.current.delete(e.pointerId))return;
  const remaining=pointers.current.values().next().value;
  gesture.current=remaining?{camera:latest.current,start:remaining}:undefined;
 }
 return {svg,size,camera,perspective,pan3d,setPan3d,reset,zoom,start,move,end,moved};
}
