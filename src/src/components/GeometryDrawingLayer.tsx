import {useEffect,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {Check,Undo2,X} from 'lucide-react';
import type {Dimension} from '../moduleCatalog';
import type {GeometryObject} from '../geometryUi';
import type {GeometryShape} from '../geometryRuntime';
import {adjustSketch,clipGeometryLine,constructionDraft,distance,equilateralTriangle,geometrySnapTargets,localOnPlane,rotateSketch,screenArc,sketchCenter,sketchControls,sketchRotation,sketchSymmetryAxes,snapHit,snapSketchDrag,worldOnPlane,type ConstructionLinks,type ConstructionTool,type DrawingDraft,type DrawingHit,type DrawingPlane,type GeometryEditTool,type PlanePoint} from '../geometryDrawing';
import type {createGeometryPerspective} from '../geometryPerspective';
import type {ViewportCamera} from '../viewport';
import {recognizeSketch,type SketchMode,type SketchSample} from '../geometrySketch';
import {FloatingGlassToolbar} from './LiquidGlass';
import {arcPoint,projectedEllipsePath,sampleProjectedArc,type EllipticArc} from '../curveSampling';

export type GeometryDrawingMode=
 |{kind:'construct';tool:ConstructionTool}
 |{kind:'sketch';recognition:SketchMode}
 |{kind:'preview';type:string;shape?:GeometryShape;tool?:GeometryEditTool;showAxes?:boolean;color?:string;onEdit:(patch:Record<string,string>,editedKey?:string)=>void;onEditCoordinates:(key:string)=>void};

type Props={
 mode:GeometryDrawingMode;plane:DrawingPlane|null;dimension:Dimension;perspective:ReturnType<typeof createGeometryPerspective>|null;camera:ViewportCamera;
 overlay:HTMLElement|null;objects:GeometryObject[];shapes:ReadonlyMap<string,GeometryShape>;bounds:PlanePoint;editingId?:string;
 onConstruct:(draft:DrawingDraft,links?:ConstructionLinks)=>void;
 onRecognize:(drafts:DrawingDraft[])=>void;onCancel:()=>void;
};
type Gesture={id:number;ink?:SketchSample[]};
type Turn={previous?:number;total:number};
type EditGesture={
 id:number;start:PlanePoint;shape:GeometryShape;key:string;center:PlanePoint;
 control?:ReturnType<typeof sketchControls>[number];
 contacts:Map<number,PlanePoint>;turn?:Turn;finished?:boolean;moved?:boolean;coordinateKey?:string;
};
const coordinateKey=(control:ReturnType<typeof sketchControls>[number]|undefined)=>control?.kind==='vertex'?`vertex:${control.key}`:control?.kind==='move'?'position':undefined;
const targetCounts:Partial<Record<ConstructionTool,number>>={'点':1,'三角形':3};
const direction=(a:PlanePoint,b:PlanePoint)=>Math.atan2(b[1]-a[1],b[0]-a[0]);
function accumulateTurn(turn:Turn,angle:number){
 if(turn.previous!==undefined){
  const step=angle-turn.previous;
  turn.total+=Math.atan2(Math.sin(step),Math.cos(step));
 }
 turn.previous=angle;
}

export function GeometryDrawingLayer({mode,plane,dimension,perspective,camera,overlay,objects,shapes,bounds,editingId,onConstruct,onRecognize,onCancel}:Props){
 const [hits,setHits]=useState<DrawingHit[]>([]),[hover,setHover]=useState<DrawingHit|null>(null);
 const [ink,setInk]=useState<PlanePoint[]>([]),[warning,setWarning]=useState('');
 const [touchEditing,setTouchEditing]=useState(false),[rotation,setRotation]=useState<number|null>(null);
 const gesture=useRef<Gesture|null>(null),edit=useRef<EditGesture|null>(null),frame=useRef<number>(0);
 const tool=mode.kind==='construct'?mode.tool:undefined;
 const previewMode=mode.kind==='preview';
 const targets=useMemo(()=>(tool||previewMode)&&plane
  ?geometrySnapTargets(objects,shapes,plane,editingId).map(hit=>({hit,screenPoint:project(hit.point)})).filter(({screenPoint})=>screenPoint.every(Number.isFinite))
  :[],[tool,previewMode,plane,objects,shapes,perspective,camera,editingId]);
 const usable=!!plane&&(!perspective||perspective.canIntersect(plane));
 const axisName=(direction:readonly number[],fallback:string)=>{
  const index=direction.findIndex(value=>Math.abs(value)>1-1e-8);
  return index<0?fallback:'XYZ'[index];
 };
 const axisNames:readonly [string,string]=plane?[axisName(plane.u,'U'),axisName(plane.v,'V')]:['X','Y'];
 const snap=(point:PlanePoint,radius:number)=>snapHit(point,targets,project,radius,axisNames);
 function project(point:PlanePoint):PlanePoint{
  return perspective?perspective.project(worldOnPlane(point,plane!)):[(point[0]-camera.x)*camera.s,(camera.y-point[1])*(camera.sy??camera.s)];
 }
 function path(points:PlanePoint[],closed=false){
  const paths=perspective?perspective.planePath(points,plane!,closed):[{points:points.map(project),closed}];
  return paths.map(run=>run.points.map((point,i)=>`${i?'L':'M'}${point.join(',')}`).join(' ')+(run.closed?' Z':'')).join(' ');
 }
 function curvedPath(curve:EllipticArc,closed:boolean){
  const planar=([x,y]:[number,number,number]):PlanePoint=>[x,y];
  if(!perspective&&closed)return projectedEllipsePath(curve,point=>project(planar(point)));
  return path(sampleProjectedArc(t=>planar(arcPoint(curve,t)),project),closed);
 }

 useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
 function localPoint(event:{clientX:number;clientY:number},inverse:DOMMatrix){
  if(!plane)return null;
  const mapped=new DOMPoint(event.clientX,event.clientY).matrixTransform(inverse);
  return perspective?perspective.unproject([mapped.x,mapped.y],plane):[mapped.x/camera.s+camera.x,camera.y-mapped.y/(camera.sy??camera.s)] as PlanePoint;
 }
 function pointer(event:Pick<ReactPointerEvent<SVGGElement>,'clientX'|'clientY'|'currentTarget'>){
  if(!plane)return null;
  const matrix=event.currentTarget.ownerSVGElement?.getScreenCTM();
  if(!matrix)return null;
  const inverse=matrix.inverse(),local=localPoint(event,inverse);
  if(!local)return null;
  const screenScale=Math.hypot(matrix.a,matrix.b),radius=13/screenScale;
  return {local,inverse,radius,screenScale,hit:tool?snap(local,radius):{point:local}};
 }
 function finish(points:DrawingHit[]){
  if(!tool)return;
  try{
   const positions=points.map(item=>item.point),draft=constructionDraft(tool,positions);
   const links=tool==='点'?[]:points.flatMap((item,index)=>item.id?[{index,id:item.id,live:!!objects.find(o=>o.id===item.id)?.derived}]:[]);
   onConstruct(draft,links.length?{points:positions,links}:undefined);
   setHits([]);setHover(null);setWarning('');
  }catch(error){setWarning((error as Error).message);}
 }
 function addHit(hit:DrawingHit){
  if(!tool)return;
  if(tool==='多边形'&&hits.length>=3&&distance(hit.point,hits[0].point)<.22){finish(hits);return;}
  if(hits.some(item=>distance(item.point,hit.point)<.001)){setWarning('请选择与已有顶点不同的位置。');return;}
  const next=[...hits,hit];
  setWarning('');
  if(tool!=='多边形'&&next.length>=(targetCounts[tool]??2))finish(next);
  else if(next.length<80)setHits(next);
  else setWarning('请先完成当前多边形。');
 }
 function appendInk(stroke:SketchSample[],point:PlanePoint,time:number){
  const previous=stroke.at(-1)!;
  if(time<previous.time||time===previous.time&&distance(previous.point,point)<1e-6)return;
  if(stroke.length>=768)stroke.splice(0,stroke.length,...stroke.filter((_,i)=>i%2===0||i===stroke.length-1));
  stroke.push({point,time});
 }
 function clearGesture(){
  gesture.current=null;
  cancelAnimationFrame(frame.current);frame.current=0;setInk([]);
 }
 const preview=mode.kind==='preview'?mode.shape:undefined;
 const editTool=mode.kind==='preview'?mode.tool:undefined;
 const controls=mode.kind==='preview'&&preview?sketchControls(mode.type,preview,project,bounds).filter(control=>{
  if(editTool==='move'||editTool==='rotate')return control.kind===editTool;
  return editTool!=='parameters'||(control.kind!=='move'&&control.kind!=='rotate'&&(control.kind!=='edge'||mode.type!=='正方形'));
 }):[];
 const pivot=mode.kind==='preview'&&preview?sketchCenter(mode.type,preview):undefined;
 const rotatePoint=controls.find(control=>control.kind==='rotate')?.point;
 const rotateCenter=rotatePoint&&pivot?project(pivot):undefined;
 const baseAngle=editTool==='rotate'&&mode.kind==='preview'&&mode.type==='三角形'&&preview?sketchRotation(mode.type,preview)*180/Math.PI:null;
 const shownRotation=rotation??baseAngle;

 function trackRotation(active:EditGesture,radius:number){
  const [a,b]=active.contacts.values();
  if(b){
   if(distance(project(a),project(b))>=radius)accumulateTurn(active.turn!,direction(a,b));
   return;
  }
  const handle=active.control;
  if(!handle)return;
  const position:PlanePoint=[handle.point[0]+a[0]-active.start[0],handle.point[1]+a[1]-active.start[1]];
  if(distance(project(position),project(active.center))>radius*.35)accumulateTurn(active.turn!,direction(active.center,position));
 }

 function publishEdit(active:EditGesture,radius:number,immediate=false){
  if(mode.kind!=='preview')return;
  const {type,onEdit}=mode;
  function paint(){
   frame.current=0;
   if(edit.current!==active||active.finished)return;
   if(active.turn){
    const initial=baseAngle===null?0:sketchRotation(type,active.shape);
    const angle=(initial+active.turn.total)*180/Math.PI;
    setRotation(baseAngle===null?angle:((angle+180)%360+360)%360-180);
    const patch=rotateSketch(type,active.shape,active.turn.total);
    if(Object.keys(patch).length)onEdit(patch,'rotation');
    return;
   }
   const current=active.contacts.get(active.id)!;
   if(!active.moved&&distance(project(current),project(active.start))<.5)return;
   active.moved=true;
   let delta:PlanePoint=[current[0]-active.start[0],current[1]-active.start[1]];
   const control=active.control;
   const snapped=snapSketchDrag(type,active.shape,active.key,delta,targets,project,radius,axisNames);
   setHover(snapped.hit??null);delta=snapped.delta;
   if(editTool==='parameters'&&type==='矩形'&&control?.kind==='edge'){
    const [nx,ny]=[control.point[0]-active.center[0],control.point[1]-active.center[1]];
    const normalShift=(delta[0]*nx+delta[1]*ny)/(nx*nx+ny*ny);
    delta=[normalShift*nx,normalShift*ny];
   }
   const patch=adjustSketch(type,active.shape,active.key,delta);
   const key=/^\d+$/.test(active.key)?`vertex:${active.key}`:['radius','height','startAngle','endAngle'].includes(active.key)?active.key:active.key==='u'&&type==='圆形'?'radius':undefined;
   if(Object.keys(patch).length)onEdit(patch,key);
  }
  if(immediate){cancelAnimationFrame(frame.current);paint();}
  else if(!frame.current)frame.current=requestAnimationFrame(paint);
 }

 function endPointer(event:ReactPointerEvent<SVGGElement>){
  const active=edit.current;
  if(active?.contacts.has(event.pointerId)){
   event.stopPropagation();
   if(!active.finished&&event.type==='pointerup'){
    const mapped=pointer(event);
    if(mapped){
     active.contacts.set(event.pointerId,mapped.local);
     if(active.turn)trackRotation(active,mapped.radius);
     publishEdit(active,mapped.radius,true);
     if(mode.kind==='preview'&&active.coordinateKey&&!active.turn&&!active.moved)mode.onEditCoordinates(active.coordinateKey);
    }
   }
   cancelAnimationFrame(frame.current);frame.current=0;
   active.contacts.delete(event.pointerId);
   active.finished=true;
   if(!active.contacts.size){edit.current=null;setTouchEditing(false);}
   setHover(null);setRotation(null);
   return;
  }
  if(gesture.current?.id===event.pointerId)clearGesture();
 }
 let guide='';
 if(usable&&tool&&hits.length){
  const points=hits.map(item=>item.point);
  if(hover&&distance(points.at(-1)!,hover.point)>.001)points.push(hover.point);
  if(tool==='圆形'&&points.length>=2){
   const [center,edge]=points,r=distance(center,edge);
   guide=curvedPath({center:[...center,0],u:[r,0,0],v:[0,r,0],start:0,sweep:2*Math.PI},true);
  }else if(tool==='等边三角形'&&points.length>=2)guide=path(equilateralTriangle(points[0],points[1]),true);
  else if(points.length>=2)guide=path(points,points.length>=3);
 }
 const previewPath=usable&&preview?preview.paths.map(line=>{
  const points=line.points.map(([x,y]):PlanePoint=>[x,y]);
  if(preview.infinite){
   const runs=perspective?perspective.projectPath(points.map(point=>worldOnPlane(point,plane!)),false,preview.infinite)
    :[{points:clipGeometryLine(points.map(project),preview.infinite==='ray',bounds)}];
   return runs.map(run=>run.points.map((point,i)=>`${i?'L':'M'}${point.join(',')}`).join(' ')).join(' ');
  }
  if(preview.arc&&dimension==='2d')return screenArc(preview.arc,project(points[0]),project(points.at(-1)!),camera.s,camera.sy);
  return line.curve?curvedPath(line.curve,!!line.closed):path(points,line.closed);
 }).join(' '):'';
 const hint=!plane?'请选择构造平面':!usable?'当前视角与平面近乎平行，请退出后旋转视角'
  :warning||(!tool?mode.kind==='sketch'&&mode.recognition==='quick'?'画出图形，松手后直接添加':'画出图形，松手后可调整'
   :tool==='多边形'?'依次点击顶点，点击首点或「闭合多边形」完成'
   :tool==='圆形'?hits.length?'点击圆周上的一点':'点击圆心'
   :tool==='等边三角形'?hits.length?'点击底边端点 B':'点击底边端点 A'
   :tool==='点'?'点击画布放置点':`点击第 ${hits.length+1} 个位置`);

 return <>
  <g className="geometry-gesture-layer"
   onClick={event=>{
    if(mode.kind!=='construct')return;
    // The SVG viewport's click capture suppresses clicks after pan/pinch.
    // Recompute the hit in the current camera, keeping pending vertices in
    // mathematical coordinates while the user navigates between placements.
    const mapped=pointer(event);
    if(mapped){event.stopPropagation();addHit(mapped.hit);}
   }}
   onPointerDown={event=>{
    if(mode.kind==='construct')return;
    if(event.button!==0||gesture.current)return;
    const mapped=pointer(event);if(!mapped)return;
     const target=(event.target as Element).closest('[data-geometry-handle]');
     const key=target?.getAttribute('data-geometry-handle');
    if(mode.kind==='preview'){
     const active=edit.current;
     if(active){
      event.preventDefault();event.stopPropagation();
      if(editTool||active.finished||active.contacts.size!==1||event.pointerType!=='touch'||!key||!preview||!pivot)return;
      event.currentTarget.setPointerCapture(event.pointerId);
      cancelAnimationFrame(frame.current);frame.current=0;
      active.contacts.set(event.pointerId,mapped.local);
      active.shape=preview;active.center=pivot;active.turn={total:0};
      trackRotation(active,mapped.radius);setHover(null);setRotation(0);
      return;
     }
     if(!event.isPrimary||!key||!preview||!pivot)return;
     event.preventDefault();event.stopPropagation();
     event.currentTarget.setPointerCapture(event.pointerId);
     // Choose the closest mark when generous touch targets overlap.
     const cursor=project(mapped.local);
     let handle=key,nearest=mapped.radius;
     for(const control of controls){
      const gap=distance(project(control.point),cursor);
      if(gap<nearest){handle=control.key;nearest=gap;}
     }
     const control=controls.find(item=>item.key===handle);
     const turn=control?.kind==='rotate'?{total:0,previous:direction(pivot,control.point)}:undefined;
     edit.current={id:event.pointerId,start:mapped.local,shape:preview,key:handle,center:pivot,control,contacts:new Map([[event.pointerId,mapped.local]]),turn,
      coordinateKey:target?.hasAttribute('data-handle-kind')&&editTool!=='move'?coordinateKey(control):undefined};
     if(event.pointerType==='touch')setTouchEditing(true);
     return;
    }
    if(!event.isPrimary)return;
    event.preventDefault();event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current={id:event.pointerId,ink:mode.kind==='sketch'?[{point:mapped.local,time:event.timeStamp}]:undefined};
    if(mode.kind==='sketch'){setWarning('');setInk([mapped.local]);}
   }}
   onPointerMove={event=>{
    if(mode.kind==='preview'){
     const active=edit.current;
     if(!active?.contacts.has(event.pointerId))return;
     event.stopPropagation();
     if(active.finished)return;
     const mapped=pointer(event);if(!mapped)return;
     active.contacts.set(event.pointerId,mapped.local);
     if(active.turn)trackRotation(active,mapped.radius);
     publishEdit(active,mapped.radius);
     return;
    }
    const mapped=pointer(event);if(!mapped)return;
    const active=gesture.current;
    if(active&&active.id!==event.pointerId)return;
    if(tool)setHover(mapped.hit);
    if(active?.ink){
     const batch=event.nativeEvent.getCoalescedEvents?.()??[];
     for(const sample of batch){
      const point=localPoint(sample,mapped.inverse);
      if(point)appendInk(active.ink,point,sample.timeStamp);
     }
     appendInk(active.ink,mapped.local,event.timeStamp);
     const samples=active.ink;
     if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=0;setInk(samples.map(sample=>sample.point));});
    }
   }}
   onPointerUp={event=>{
    if(mode.kind==='construct')return;
    if(mode.kind==='preview'){endPointer(event);return;}
    const active=gesture.current;if(active?.id!==event.pointerId)return;
    const mapped=pointer(event);
    clearGesture();
    if(!mapped)return;
    if(active.ink&&mode.kind==='sketch'&&plane){
     appendInk(active.ink,mapped.local,event.timeStamp);
     const points=active.ink.map(sample=>sample.point),projected=points.map(project);
     const x=projected.map(point=>point[0]),y=projected.map(point=>point[1]);
     const screenSpan=Math.hypot(Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y))*mapped.screenScale;
     try{
      const drafts=recognizeSketch(points,active.ink.map(sample=>sample.time),screenSpan,{mode:mode.recognition,
       origin:localOnPlane([0,0,0],plane),screenDistance:(a,b)=>distance(project(a),project(b))*mapped.screenScale});
      if(drafts.length)onRecognize(drafts);
      else setWarning('笔迹未能明确识别，请重新绘制。');
     }catch(error){setWarning((error as Error).message);}
    }
   }}
   onPointerCancel={endPointer} onLostPointerCapture={endPointer}
   onPointerLeave={()=>{if(!gesture.current&&!edit.current)setHover(null);}}>
   {(mode.kind!=='preview'||touchEditing)&&<rect x="-100000" y="-100000" width="200000" height="200000" fill="transparent"/>}
   {usable&&dimension==='3d'&&<g pointerEvents="none" className="geometry-drawing-plane">
    <path d={path([[-6,-6],[6,-6],[6,6],[-6,6]],true)} fill="var(--ui-accent-primary)" fillOpacity=".055" stroke="var(--ui-accent-primary)" strokeOpacity=".45"/>
    <path d={Array.from({length:11},(_,i)=>i-5).map(i=>path([[i,-6],[i,6]])+path([[-6,i],[6,i]])).join(' ')} fill="none" stroke="var(--ui-accent-primary)" strokeOpacity=".17"/>
   </g>}
   {guide&&<path d={guide} className="geometry-construction-guide" pointerEvents="none" data-construction-preview="true"/>}
   {usable&&hits.map(({point},i)=>{const [x,y]=project(point);return Number.isFinite(x)&&Number.isFinite(y)&&<circle key={i} cx={x} cy={y} r="3.5" fill="var(--ui-accent-primary)" pointerEvents="none"/>;})}
   {usable&&hover?.label&&<g transform={`translate(${project(hover.point).join(',')})`} pointerEvents="none" data-snap-label={hover.label}>
    <circle r="6" fill="var(--ui-surface)" stroke="var(--ui-accent-primary)" strokeWidth="1.5"/>
    <text x="9" y="-8" fontSize="10" fill="var(--ui-text-primary)">{hover.label}</text>
   </g>}
   {usable&&ink.length>1&&<path d={path(ink)} className="geometry-sketch-ink" pointerEvents="none"/>}
   {previewPath&&<g data-geometry-handle={editTool?undefined:'move'} pointerEvents={editTool?'none':undefined}>
    <path d={previewPath} fill="none" stroke="transparent" strokeWidth="18" vectorEffect="non-scaling-stroke"/>
    <path d={previewPath} data-sketch-preview="true" className={`geometry-sketch-preview ${preview?.paths.some(line=>line.closed)?'geometry-sketch-closed':''}`} style={mode.kind==='preview'&&mode.color?{stroke:mode.color}:undefined}/>
   </g>}
   {usable&&preview&&mode.kind==='preview'&&mode.showAxes&&sketchSymmetryAxes(mode.type,preview).map((axis,i)=><path key={i} d={path(axis)} fill="none" stroke="var(--ui-accent-primary)" strokeDasharray="4 4" opacity=".65" pointerEvents="none"/>)}
   {usable&&pivot&&rotatePoint&&rotateCenter?.every(Number.isFinite)&&<g pointerEvents="none" stroke="var(--ui-accent-primary)">
    <path d={path([pivot,rotatePoint])} fill="none" strokeDasharray="4 4" opacity=".7"/>
    <circle cx={rotateCenter[0]} cy={rotateCenter[1]} r="3" fill="var(--ui-surface)"/>
   </g>}
   {usable&&controls.map(control=>{
    const [x,y]=project(control.point);
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    const editableCoordinates=editTool==='move'?undefined:coordinateKey(control);
    return <g key={control.key} data-geometry-handle={control.key} data-handle-kind={control.kind} transform={`translate(${x},${y})`} className="geometry-sketch-handle"
     role={editableCoordinates?'button':undefined} tabIndex={editableCoordinates?0:undefined} aria-label={editableCoordinates?`${control.label}坐标`:undefined}
     onKeyDown={event=>{if(mode.kind==='preview'&&editableCoordinates&&(event.key==='Enter'||event.key===' ')){event.preventDefault();mode.onEditCoordinates(editableCoordinates);}}}>
     <title>{control.label}</title><circle r="13" fill="transparent"/>
     {control.kind==='edge'?<rect x="-4" y="-4" width="8" height="8" rx="2" className="geometry-handle-mark"/>
      :control.kind==='rotate'?<path d="M0 -5L5 0L0 5L-5 0Z" className="geometry-handle-mark"/>
      :control.kind==='move'?<><circle r="7" className="geometry-handle-mark"/><path d="M-3 0H3M0 -3V3" stroke="var(--ui-accent-primary)" strokeWidth="1.4"/></>
      :<circle r="4.5" className="geometry-handle-mark"/>}
    </g>;
   })}
   {usable&&pivot&&shownRotation!==null&&<g data-geometry-rotation={shownRotation.toFixed(1)} pointerEvents="none"/>}
  </g>
  {mode.kind!=='preview'&&overlay&&createPortal(
   <FloatingGlassToolbar className="geometry-connect-tray geometry-drawing-tray" role="group" aria-label="绘图操作">
    <div className="geometry-connect-heading"><span role="status">{hint}</span><button type="button" aria-label="退出绘图" onClick={onCancel}><X size={16}/></button></div>
    {tool&&<div className="geometry-connect-actions">
     <button type="button" disabled={!hits.length} onClick={()=>{setHits(old=>old.slice(0,-1));setWarning('');}}><Undo2 size={14}/>撤回一点</button>
     {tool==='多边形'&&<button type="button" disabled={hits.length<3} onClick={()=>finish(hits)}><Check size={14}/>闭合多边形</button>}
    </div>}
   </FloatingGlassToolbar>,overlay)}
 </>;
}
