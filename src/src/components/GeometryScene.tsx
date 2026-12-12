import {geometryNameLabel} from '../geometryNaming';
import {useCallback,useDeferredValue,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Box,Check,Circle,Dot,Hexagon,Info,Minus,Move,MoveUpRight,RotateCcw,Square,Triangle,SquareFunction,Link2,Pencil,Plus,Undo2,X,Zap} from 'lucide-react';
import {FloatingGlassToolbar,LiquidGlassButton} from './LiquidGlass';
import type {Dimension} from '../moduleCatalog';
import {connectionType,GEOMETRY_EXPRESSION,type GeometryObject} from '../geometryUi';
import {buildGeometry,geometryMotionFor,type GeometryShape} from '../geometryRuntime';
import {GeometryMotionHandle} from './GeometryMotionHandle';
import {readMotion} from '../geometryMotion';
import {clipGeometryLine,geometryEditLabels,screenArc,worldOnPlane,type ConstructionLinks,type DrawingDraft,type DrawingPlane,type GeometryEditTool} from '../geometryDrawing';
import {GeometryDrawingLayer,type GeometryDrawingMode} from './GeometryDrawingLayer';
import {GeometryCanvasInspector,type GeometryCanvasEditor} from './GeometryCanvasInspector';
import {GeometryDraftHandle,type DraftTransformPatch} from './GeometryDraftHandle';
import {useGeometryViewport} from './useGeometryViewport';
import {formatTick,gridStep,gridTicks,type ViewportCamera} from '../viewport';
import {sampleCurve,type Point3} from '../plotRuntime';
import {SpatialAxes,updateSpatialAxes} from './SpatialAxes';
import {useTheme} from '../ThemeContext';
import {arcPoint,projectedEllipsePath,sampleProjectedArc} from '../curveSampling';
import type {SketchMode} from '../geometrySketch';
import {GeometryInformationOverlay} from './GeometryInformationOverlay';
export function GeometryGlyph({type,size=18}:{type:string;size?:number}){
 const Icon=type===GEOMETRY_EXPRESSION?SquareFunction:type.includes('点')||['重心','垂心','内心','外心'].includes(type)?Dot:type.includes('向量')?MoveUpRight:type.includes('线')?Minus:type.includes('三角形')?Triangle:type.includes('圆')||type==='球体'?Circle:type.includes('多边形')?Hexagon:['正方体','长方体','其他空间几何体'].includes(type)?Box:Square;
 return <Icon size={size} strokeWidth={1.7} aria-hidden="true"/>;
}
type Props={dimension:Dimension;objects:GeometryObject[];selected:string;onSelect:(id:string)=>void;selecting:boolean;pointIds:string[];editingConnection:boolean;onToggleSelection:()=>void;onPickPoint:(id:string)=>void;onUndoPoint:()=>void;onClearPoints:()=>void;onCancelSelection:()=>void;onCommitConnection:()=>void;onAddPoint:()=>void;
 information:{open:boolean;picking:boolean;target:string};onInformationPick:()=>void;onInformation:(id?:string)=>void;onCancelInformation:()=>void;editingObject?:GeometryObject;
 canUndo:boolean;onUndo:()=>void;
 derivedPicking?:{kind:string;quick:boolean;ids:string[]};
 onDerivedCanvas?:(cursor:[number,number],project:(point:Point3)=>[number,number],shapes:ReadonlyMap<string,GeometryShape>)=>void;
 onMotionSource:(id:string,cursor:[number,number],project:(point:Point3)=>readonly number[],hint:[number,number])=>void;onMotionParameter:(id:string,t:number)=>void;
 drawing?:GeometryDrawingMode;sketchMode?:SketchMode;onSketchMode:(mode:SketchMode)=>void;plane:DrawingPlane|null;drawingKey:string;canvasEditor?:GeometryCanvasEditor;editingId?:string;
 editMode?:GeometryEditTool;editIdle:boolean;onToggleEdit:(tool?:GeometryEditTool)=>void;
 addPreview?:{type:string;editing?:boolean;object?:GeometryObject;onTransform:(patch:DraftTransformPatch)=>void;onMotionParameter?:(t:number)=>void;onConfirm:()=>void;onCancel:()=>void};
 onConstruct:(draft:DrawingDraft,links?:ConstructionLinks)=>void;onRecognize:(drafts:DrawingDraft[])=>void;onCancelDrawing:()=>void;
};
type ScreenPoint=[number,number];
function screenPath(points:ScreenPoint[],closed=false){
 return points.map(([x,y],index)=>`${index?'L':'M'}${x.toFixed(3)},${y.toFixed(3)}`).join(' ')+(closed?' Z':'');
}

function PlanarGrid({camera,bounds:[w,h]}:{camera:ViewportCamera;bounds:ScreenPoint}){
 const sy=camera.sy??camera.s,sx=camera.s;
 const px=(x:number)=>(x-camera.x)*sx,py=(y:number)=>(camera.y-y)*sy;
 const stepX=gridStep(sx),stepY=gridStep(sy);
 const xs=gridTicks(camera.x-w/sx,camera.x+w/sx,stepX),ys=gridTicks(camera.y-h/sy,camera.y+h/sy,stepY);
 const xAxis=py(0),yAxis=px(0);
 const labelX=Math.max(-w+4,Math.min(w-34,yAxis+6)),labelY=Math.max(-h+12,Math.min(h-5,xAxis+15));
 return <g pointerEvents="none">
  <path data-geometry-grid="true" stroke="var(--ui-graph-grid)" strokeWidth=".7" fill="none"
   d={xs.map(x=>`M${px(x)} ${-h}V${h}`).join('')+ys.map(y=>`M${-w} ${py(y)}H${w}`).join('')}/>
  <path stroke="var(--ui-graph-axis)" fill="none" d={`M${-w} ${xAxis}H${w}M${yAxis} ${-h}V${h}`}/>
  <g fill="var(--ui-graph-axis)" fontSize="11">
   {xs.filter(x=>x!==0&&px(x)<w-20&&px(x)>-w+14).map(x=><text key={x} x={px(x)} y={labelY} textAnchor="middle">{formatTick(x,stepX)}</text>)}
   {ys.filter(y=>y!==0&&py(y)>-h+18&&py(y)<h-12).map(y=><text key={y} x={labelX} y={py(y)} dominantBaseline="middle">{formatTick(y,stepY)}</text>)}
   {xAxis>=-h&&xAxis<=h&&<text x={w-13} y={Math.max(-h+12,xAxis-5)}>x</text>}
   {yAxis>=-w&&yAxis<=w&&<text x={labelX} y={-h+16}>y</text>}
  </g>
 </g>;
}

export function GeometryScene(p:Props){
 const {dimension,objects,selected,onSelect,selecting,pointIds,drawing}=p;
 const trigger=useRef<HTMLButtonElement>(null),quickSketch=useRef<HTMLButtonElement>(null),preciseSketch=useRef<HTMLButtonElement>(null),editToolbar=useRef<HTMLDivElement>(null);
 // Only handwriting owns the full gesture; construction adds points on taps
 // after the viewport has rejected drags and multi-touch navigation.
 const viewport=useGeometryViewport(dimension,drawing?.kind==='sketch'&&!p.derivedPicking),{camera,perspective,size}=viewport;
 const theme=useTheme(),axes=useRef<SVGSVGElement>(null);
 useLayoutEffect(()=>{
  if(axes.current&&perspective)updateSpatialAxes(axes.current,perspective.camera,perspective.distance,size.w,size.h,perspective.stretch);
 },[perspective,size]);
 const bounds=useMemo<ScreenPoint>(()=>[size.w/2,size.h/2],[size]);
 const [overlay,setOverlay]=useState<HTMLElement|null>(null);
 const revealedPreview=useRef<string>(undefined);
 const sceneCamera=useDeferredValue(camera);
 const {fixedShapes,fixedProblems}=useMemo(()=>{
  const shapes=new Map<string,ReturnType<typeof buildGeometry>>(),problems:string[]=[];
  for(const object of objects.filter(item=>item.visible&&(!item.componentOf||!item.connections||objects.find(parent=>parent.id===item.componentOf)?.visible!==false)&&(dimension==='3d'||item.type!==GEOMETRY_EXPRESSION))){
   try{
    const shape=buildGeometry(object,objects);
    if(!shape.point&&!shape.paths.length)problems.push(`${object.name}：当前范围内没有可绘制的图形`);
    else shapes.set(object.id,shape);
   }catch(error){problems.push(`${object.name}：${(error as Error).message}`);}
  }
  return {fixedShapes:shapes,fixedProblems:problems};
 },[objects,dimension]);
 const {shapes,problems}=useMemo(()=>{
  if(dimension==='3d')return {shapes:fixedShapes,problems:fixedProblems};
  const shapes=new Map(fixedShapes),problems=[...fixedProblems],{x,y,s,sy=s}=sceneCamera;
  for(const object of objects.filter(item=>item.visible&&item.type===GEOMETRY_EXPRESSION)){
   try{
    const shape=buildGeometry(object,objects,{left:x-size.w/s,right:x+size.w/s,bottom:y-size.h/sy,top:y+size.h/sy,xScale:s,yScale:sy});
    if(shape.note)problems.unshift(`${object.name}：${shape.note}`);
    if(shape.paths.length)shapes.set(object.id,shape);
   }catch(error){problems.push(`${object.name}：${(error as Error).message}`);}
  }
  return {shapes,problems};
 },[objects,dimension,fixedShapes,fixedProblems,sceneCamera,size]);
 const points=objects.filter(object=>shapes.get(object.id)?.point);
 const informationShapes=useMemo(()=>{
  if(!p.editingObject)return shapes;
  const current=new Map(shapes);
  try{current.set(p.editingObject.id,buildGeometry(p.editingObject,objects));}catch{current.delete(p.editingObject.id);}
  return current;
 },[shapes,p.editingObject,objects]);
 const picked=pointIds.map(id=>points.find(point=>point.id===id)).filter((point):point is GeometryObject=>!!point);
 const kind=connectionType(picked.length,dimension);
 const project=useCallback((point:Point3):ScreenPoint=>perspective?perspective.project(point):[(point[0]-camera.x)*camera.s,(camera.y-point[1])*(camera.sy??camera.s)],[perspective,camera]);
 const previewObject=p.addPreview?.object;
 const pickingMotion=drawing?.kind==='construct'&&drawing.tool==='动点';
 const motionHint:[number,number]=[camera.x-size.w/camera.s,camera.x+size.w/camera.s];
 const motions=useMemo(()=>{
  const result=new Map<string,ReturnType<typeof geometryMotionFor>>();
  for(const object of [...objects,...(previewObject?[previewObject]:[])].filter(item=>item.type==='动点')){
   try{result.set(object===previewObject?'add-preview':object.id,geometryMotionFor(object,objects));}catch{/* Invalid definitions are reported by the parameter editor. */}
  }
  return result;
 },[objects,previewObject]);
 const draftShape=useMemo(()=>{
  if(!previewObject)return;
  const {x,y,s,sy=s}=sceneCamera;
  const window=dimension==='2d'&&previewObject.type===GEOMETRY_EXPRESSION
   ?{left:x-size.w/s,right:x+size.w/s,bottom:y-size.h/sy,top:y+size.h/sy,xScale:s,yScale:sy}:undefined;
  try{return buildGeometry(previewObject,objects,window);}catch{/* A partial parameter edit has no drawable geometry. */}
 },[previewObject,objects,sceneCamera,size,dimension]);
 const previewCenter=draftShape?.point??draftShape?.center??p.canvasEditor?.shape.center;
 const previewType=p.addPreview?.type;
 useLayoutEffect(()=>{
  if(!previewType){revealedPreview.current=undefined;return;}
  if(!previewCenter||revealedPreview.current===previewType)return;
  revealedPreview.current=previewType;
  const [x,y]=project(previewCenter);
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>bounds[0]||Math.abs(y)>bounds[1])viewport.reset();
 },[previewType,previewCenter,project,bounds,viewport.reset]);
 const projectedShapes=useMemo(()=>{
  const entries=new Map<string,{location:ScreenPoint;openPaths:string;filledPaths:string}>();
  const renderShapes=draftShape?[...shapes,['add-preview',draftShape] as const]:shapes;
  for(const [id,shape] of renderShapes){
   const paths=shape.paths.flatMap(line=>{
    if(perspective){
     const curve=line.curve;
     const points=curve?sampleProjectedArc(t=>arcPoint(curve,t),project):line.points;
     return perspective.projectPath(points,line.closed,shape.infinite).map(path=>({d:screenPath(path.points,path.closed),filled:false}));
    }
    if(line.closed&&line.curve){
     const d=projectedEllipsePath(line.curve,project);
     if(d)return {d,filled:true};
    }
    const points=line.points.map(project);
    const clipped=shape.infinite?clipGeometryLine(points,shape.infinite==='ray',bounds):points;
    const d=shape.arc&&dimension==='2d'?screenArc(shape.arc,clipped[0],clipped.at(-1)!,camera.s,camera.sy):screenPath(clipped,line.closed);
    return {d,filled:line.closed&&dimension==='2d'};
   });
   entries.set(id,{location:project(shape.point??shape.center),openPaths:paths.filter(line=>!line.filled).map(line=>line.d).join(' '),
    filledPaths:paths.filter(line=>line.filled).map(line=>line.d).join(' ')});
  }
  return entries;
 },[shapes,draftShape,project,bounds,dimension,camera.s,camera.sy]);
 const projectedDraft=projectedShapes.get('add-preview');
 function finish(action:()=>void){action();requestAnimationFrame(()=>trigger.current?.focus());}
 function cancelDrawing(){
  p.onCancelDrawing();
  const focus=p.sketchMode==='quick'?quickSketch:p.sketchMode==='precise'?preciseSketch:null;
  if(focus)requestAnimationFrame(()=>focus.current?.focus());
 }
 const [w,h]=bounds;
 const editorPoints=p.canvasEditor&&p.plane?p.canvasEditor.shape.paths.flatMap(line=>line.points.map(([x,y])=>project(worldOnPlane([x,y],p.plane!)))).filter(point=>point.every(Number.isFinite)):[];
 const connection=picked.length>=2?picked.map(point=>shapes.get(point.id)!.point!):[];
 const connectionPath=perspective?perspective.projectPath(connection,connection.length>=3).map(run=>screenPath(run.points,run.closed)).join(' '):screenPath(connection.map(project),connection.length>=3);
 const xs=editorPoints.map(([x])=>x+w),ys=editorPoints.map(([,y])=>y+h);
 const editorBounds=xs.length?{left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)}:{left:w,right:w,top:h,bottom:h};
 const prefix=useId();
 const drawingBlocksPicking=!!drawing&&!p.editMode&&!pickingMotion&&!p.derivedPicking;
 const trajectory=useMemo(()=>{
  const id=previewObject?.type==='动点'?'add-preview':selected,motion=motions.get(id),object=id==='add-preview'?previewObject:objects.find(item=>item.id===id);
  if(!motion||!object||readMotion(object.values.motion).mode==='object')return '';
  return motion.ranges.flatMap(([lo,hi])=>sampleCurve({kind:'parametric',point:motion.at},[Number.isFinite(lo)?lo:motionHint[0],Number.isFinite(hi)?hi:motionHint[1]],96,.6,point=>[...project(point),0] as Point3))
   .map(points=>screenPath(points.map(project))).join(' ');
 },[motions,selected,previewObject,objects,project,motionHint[0],motionHint[1]]);
 return <section ref={setOverlay} className={`geometry-scene ${selecting?'geometry-selecting':''} ${drawingBlocksPicking?'geometry-drawing-active':''}`} aria-label="几何画布" onKeyDown={e=>{
  if(e.key==='Escape'&&p.information.open){e.preventDefault();e.stopPropagation();p.onCancelInformation();return;}
  if(e.key!=='Escape'||(!drawing&&!selecting&&!p.editMode&&!p.addPreview))return;
  e.preventDefault();e.stopPropagation();
  if(p.addPreview)p.addPreview.onCancel();
  else if(p.editMode){editToolbar.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();p.onToggleEdit();}
  else if(drawing)cancelDrawing();else finish(p.onCancelSelection);
 }}>
  <svg ref={viewport.svg} viewBox={`${-w} ${-h} ${size.w} ${size.h}`} role="group" aria-label={`${dimension==='3d'?'三维':'二维'}几何对象图`}
   className={drawing&&drawing.kind!=='preview'?'geometry-gesture-canvas':'geometry-orbit'} data-geometry-view-center={`${camera.x},${camera.y}`} data-geometry-axis-scale={`${camera.s},${camera.sy??camera.s}`}
   onPointerDown={viewport.start} onPointerMove={viewport.move} onPointerUp={viewport.end} onPointerCancel={viewport.end} onLostPointerCapture={viewport.end}
   onClickCapture={event=>{
    if(viewport.moved.current&&event.detail>0){event.preventDefault();event.stopPropagation();return;}
    if(event.detail>0&&p.derivedPicking?.quick&&p.derivedPicking.kind==='交点'&&p.onDerivedCanvas){
     const inverse=event.currentTarget.getScreenCTM()?.inverse();
     if(!inverse)return;
     const cursor=new DOMPoint(event.clientX,event.clientY).matrixTransform(inverse);
     if(![cursor.x,cursor.y].every(Number.isFinite))return;
     event.preventDefault();event.stopPropagation();
     p.onDerivedCanvas([cursor.x,cursor.y],project,shapes);
    }
   }}>
   <rect x={-w} y={-h} width={size.w} height={size.h} fill="transparent"/>
   {dimension==='2d'&&<PlanarGrid camera={camera} bounds={bounds}/>}
   {trajectory&&<path data-motion-trajectory d={trajectory} fill="none" stroke="var(--ui-accent-primary)" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="5 4" pointerEvents="none"/>}
   {selecting&&connectionPath&&<path data-connection-preview="true" d={connectionPath} stroke="var(--ui-accent-primary)" strokeWidth="2" strokeDasharray="5 4" fill={dimension==='2d'&&picked.length>=3?'var(--ui-accent-primary)':'none'} fillOpacity=".08" pointerEvents="none"/>}
   {[...objects.filter(object=>!shapes.get(object.id)?.point),...objects.filter(object=>shapes.get(object.id)?.point)].map(object=>{
    const shape=shapes.get(object.id);
    if(!shape||object.id===p.editingId)return null;
    const point=shape.point,order=p.derivedPicking?p.derivedPicking.ids.indexOf(object.id):picked.findIndex(item=>item.id===object.id),pressed=p.derivedPicking||selecting?order>=0:selected===object.id||p.information.target===object.id;
    const {location,openPaths,filledPaths}=projectedShapes.get(object.id)!,arrowId=`${prefix}-${object.id}-arrow`;
    if(point&&!location.every(Number.isFinite))return null;
    function activate(event?:{clientX:number;clientY:number}){
     if(p.derivedPicking){onSelect(object.id);return;}
     if(pickingMotion){
      if(point)return;
      const matrix=viewport.svg.current?.getScreenCTM()?.inverse(),cursor=event&&matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix):null;
      p.onMotionSource(object.id,cursor?[cursor.x,cursor.y]:location,project,motionHint);return;
     }
     if(selecting){if(point)p.onPickPoint(object.id);}else onSelect(object.id);
    }
    const blockedPicking=drawingBlocksPicking||!p.derivedPicking&&selecting&&!point;
    return <g key={object.id}><g role={blockedPicking?undefined:'button'} tabIndex={blockedPicking?-1:0}
     aria-label={p.derivedPicking?`选择来源${object.name}`:selecting&&point?`选取${object.name}`:`在图像中选择${object.name}`} aria-pressed={pressed}
     onClick={activate} onKeyDown={e=>{if((e.key==='Enter'||e.key===' ')&&!e.nativeEvent.isComposing){e.preventDefault();activate();}}}
     data-geometry-object={object.id} data-point-target={point?true:undefined} data-point-position={point?.join(',')} data-connection-object={object.connections?object.id:undefined} className="geometry-sample-object">
     {shape.arrow&&<defs><marker id={arrowId} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill={object.color}/></marker></defs>}
     <g data-shape="true" stroke={object.color} fill={object.color} strokeWidth={pressed?2.5:1.8} strokeLinejoin="round">
      {point?<><circle cx={location[0]} cy={location[1]} r={pressed?6:5}/><circle cx={location[0]} cy={location[1]} r="15" fill="transparent" stroke="none"/></>:<>
       {filledPaths&&<path d={filledPaths} fillOpacity=".09"/>}
       {openPaths&&<path d={openPaths} fill="none" markerEnd={shape.arrow?`url(#${arrowId})`:undefined}/>}
       <path d={`${openPaths} ${filledPaths}`} fill="none" stroke="transparent" strokeWidth="14"/>
      </>}
     </g>
     </g>
     {point&&!selecting&&<text x={location[0]+8} y={location[1]-8} fill={object.color} fontSize="11" pointerEvents="none">{geometryNameLabel(object.name)}</text>}
     {(selecting||p.derivedPicking)&&order>=0&&<g data-selection-order={order+1} transform={`translate(${location[0]+14},${location[1]+14})`} pointerEvents="none"><circle r="9" fill="var(--ui-text-primary)"/><text textAnchor="middle" y="3.5" fill="var(--ui-surface)" fontSize="10">{order+1}</text></g>}
    </g>;
   })}
   {!selecting&&!drawing&&!p.addPreview&&!p.derivedPicking&&objects.filter(object=>object.visible&&object.type==='动点'&&shapes.get(object.id)?.point&&motions.has(object.id)).map(object=><GeometryMotionHandle key={object.id} motion={motions.get(object.id)!} parameter={Number(object.values.parameter)} position={project(shapes.get(object.id)!.point!)} project={project} hint={motionHint} onChange={t=>p.onMotionParameter(object.id,t)} onSelect={()=>onSelect(object.id)}/>)}
   {previewObject&&projectedDraft&&draftShape&&<g data-geometry-add-preview="true">
   <g className="geometry-catalog-ghost" stroke={previewObject.color} pointerEvents="none">
    {draftShape?.point&&projectedDraft.location.every(Number.isFinite)&&<circle cx={projectedDraft.location[0]} cy={projectedDraft.location[1]} r="5" fill={previewObject.color}/>}
    {draftShape?.arrow&&<defs><marker id={`${prefix}-draft-arrow`} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10Z" fill={previewObject.color}/></marker></defs>}
    {projectedDraft.filledPaths&&<path d={projectedDraft.filledPaths} fill={previewObject.color} fillOpacity=".09"/>}
    {projectedDraft.openPaths&&<path d={projectedDraft.openPaths} fill="none" markerEnd={draftShape?.arrow?`url(#${prefix}-draft-arrow)`:undefined}/>}
   </g>
   {previewObject.type==='动点'&&motions.has('add-preview')&&<GeometryMotionHandle motion={motions.get('add-preview')!} parameter={Number(previewObject.values.parameter)} position={projectedDraft.location} project={project} hint={motionHint} onChange={t=>p.addPreview?.onMotionParameter?.(t)} onSelect={()=>{}}/>}
   {previewObject.type!=='动点'&&p.addPreview&&(['move',...(!draftShape.point?['rotate']:[])] as ('move'|'rotate')[]).map(mode=><GeometryDraftHandle key={mode} mode={mode}
    center={draftShape.point??draftShape.center} position={projectedDraft.location} halfWidth={w} transform={previewObject.transform}
    camera={camera} perspective={perspective} onTransform={p.addPreview!.onTransform}/>)}
   </g>}
   {drawing&&!pickingMotion&&!p.derivedPicking&&<g data-geometry-add-preview={p.canvasEditor?.adding?true:undefined}><GeometryDrawingLayer key={p.drawingKey} mode={drawing} plane={p.plane} dimension={dimension} perspective={perspective} camera={camera} bounds={bounds}
    overlay={overlay} objects={objects} shapes={shapes} editingId={p.editingId} onConstruct={p.onConstruct} onRecognize={p.onRecognize} onCancel={cancelDrawing}/></g>}
  </svg>
  {perspective&&<SpatialAxes ref={axes} visible theme={theme.id}/>}
  {p.canvasEditor&&p.plane&&<GeometryCanvasInspector key={`${p.editingId??'sketch'}:${p.editMode??''}`} editor={p.canvasEditor} bounds={editorBounds} size={size}/>}
  {p.addPreview&&!p.canvasEditor&&<FloatingGlassToolbar className="geometry-connect-tray geometry-add-confirm" role="group" aria-label="添加对象预览">
   <div className="geometry-connect-heading"><span>{p.addPreview.editing?'编辑':'预览'} · {p.addPreview.type}</span><button type="button" aria-label={p.addPreview.editing?'取消编辑':'取消添加'} onClick={p.addPreview.onCancel}><X size={16}/></button></div>
   <div className="geometry-connect-actions"><button type="button" onClick={p.addPreview.onConfirm}><Check size={15}/>{p.addPreview.editing?'保存编辑':'完成添加'}</button></div>
  </FloatingGlassToolbar>}
  <GeometryInformationOverlay dimension={dimension} active={p.information.open} objects={objects} shapes={informationShapes} target={p.information.target} selecting={p.information.picking} onPick={p.onInformationPick} onTarget={p.onInformation} onCancel={p.onCancelInformation}/>
  <FloatingGlassToolbar className="canvas-tools geometry-view-tools" role="group" aria-label="几何视图控制">
   <LiquidGlassButton ref={trigger} aria-label="连接" title="连接" aria-pressed={selecting} onClick={p.onToggleSelection}><Link2 size={17}/></LiquidGlassButton>
   <LiquidGlassButton aria-label="信息显示" title="信息显示" aria-pressed={p.information.open} onClick={()=>p.onInformation()}><Info size={17}/></LiquidGlassButton>
   {dimension==='3d'&&<LiquidGlassButton aria-label="平移视图" title="切换单指平移" aria-pressed={viewport.pan3d} onClick={()=>viewport.setPan3d(old=>!old)}><Move size={17}/></LiquidGlassButton>}
   <LiquidGlassButton aria-label="恢复几何视图" onClick={viewport.reset}><RotateCcw size={17}/></LiquidGlassButton>
   <LiquidGlassButton aria-label="撤销几何操作" title="撤销上一步操作" disabled={!p.canUndo} onClick={p.onUndo}><Undo2 size={17}/></LiquidGlassButton>
   <LiquidGlassButton ref={quickSketch} className="geometry-sketch-toggle" aria-label="快速识别" title="快速识别" aria-pressed={p.sketchMode==='quick'} onClick={()=>p.onSketchMode('quick')}><span className="geometry-quick-pencil"><Pencil size={17}/><Zap className="geometry-quick-bolt" size={9}/></span></LiquidGlassButton>
   <LiquidGlassButton ref={preciseSketch} className="geometry-sketch-toggle" aria-label="精确识别" title="精确识别" aria-pressed={p.sketchMode==='precise'} onClick={()=>p.onSketchMode('precise')}><Pencil size={17}/></LiquidGlassButton>
  </FloatingGlassToolbar>
  {problems.length>0&&<p className="geometry-scene-status" role="status">{problems[0]}{problems.length>1?` · 另有 ${problems.length-1} 个对象`:''}</p>}
  {p.editIdle&&p.editMode&&<FloatingGlassToolbar className="geometry-connect-tray geometry-edit-hint" role="status">{shapes.size?`点击图形以调整${geometryEditLabels[p.editMode]}`:'请先添加图形'}</FloatingGlassToolbar>}
  {pickingMotion&&<FloatingGlassToolbar className="geometry-connect-tray" role="group" aria-label="选择动点轨迹"><span>点击线段、直线或圆等图形，作为动点轨迹</span><button type="button" onClick={p.onCancelDrawing}>取消</button></FloatingGlassToolbar>}
  {selecting&&<FloatingGlassToolbar className="geometry-connect-tray" role="group" aria-label="选点连接"><div className="geometry-connect-heading"><span role="status">{kind?`${picked.length} 个点 · ${kind}`:points.length<2?'添加至少两个点':picked.length?'已选 1 个点 · 至少需要 2 个':'依次点击已有点'}</span><button type="button" aria-label="取消选点" onClick={()=>finish(p.onCancelSelection)}><X size={16}/></button></div><div className="geometry-connect-actions"><button type="button" aria-label="撤回上一个点" disabled={!picked.length} onClick={p.onUndoPoint}><Undo2 size={15}/><span>撤回</span></button><button type="button" aria-label="清空选点" disabled={!picked.length} onClick={p.onClearPoints}>清空</button>{points.length<2&&<button type="button" onClick={p.onAddPoint}>添加点</button>}<button type="button" aria-label={p.editingConnection?'更新图像':'添加图像'} disabled={picked.length<2} onClick={()=>finish(p.onCommitConnection)}><Plus size={15}/>{p.editingConnection?'更新图像':'添加图像'}</button></div></FloatingGlassToolbar>}
 </section>;
}
