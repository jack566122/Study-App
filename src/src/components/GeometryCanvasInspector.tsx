import {useLayoutEffect,useState} from 'react';
import {Check,Undo2,X} from 'lucide-react';
import type {GeometryShape} from '../geometryRuntime';
import {sketchSymmetryAxes,type DrawingDraft,type GeometryEditTool} from '../geometryDrawing';
import {FloatingGlassToolbar} from './LiquidGlass';
import {ThemeSelect} from './ThemeSelect';
import type {GeometryParameterLocks} from '../geometryParameterLocks';

export type GeometryCanvasEditor={
 type:string;shape:GeometryShape;name?:string;planeLabel?:string;tool?:GeometryEditTool;adding?:boolean;
 candidates?:DrawingDraft[];candidateIndex?:number;onCandidate:(index:number)=>void;
 axes:boolean;onAxes:()=>void;onEdit:(key:string,input:string)=>string|undefined;
 revision:number;locks:GeometryParameterLocks;onToggleLock:(key:string)=>void;
 onConfirm:()=>void;onCancel:()=>void;onRedraw?:()=>void;error?:string;
};
type Bounds={left:number;right:number;top:number;bottom:number};

export function GeometryCanvasInspector({editor,bounds,size}:{editor:GeometryCanvasEditor;bounds:Bounds;size:{w:number;h:number}}){
 const [panel,setPanel]=useState<HTMLDivElement|null>(null),[height,setHeight]=useState(92),[header,setHeader]=useState(0);
 const symmetryAxes=editor.type!=='圆形'?sketchSymmetryAxes(editor.type,editor.shape).length:0;
 const width=Math.min(178,Math.max(0,size.w-16)),rightSpace=size.w-bounds.right,leftSpace=bounds.left;
 const beside=rightSpace>=width+32||leftSpace>=width+32;
 const targetX=beside?(rightSpace>=width+32?bounds.right+24:bounds.left-width-24):(bounds.left+bounds.right-width)/2;
 const minY=Math.min(header+6,Math.max(8,size.h-height-8)),maxY=Math.max(minY,size.h-height-8);
 // If neither side has the full preferred clearance, use the roomier side
 // before clamping. Clamping an above-only choice can cover the upper axis
 // handle even though there is ample room below the shape.
 const clearance=56,below=bounds.bottom+clearance+height<=size.h
  ||bounds.top-height-clearance<minY&&size.h-bounds.bottom>bounds.top-minY;
 const targetY=beside?(bounds.top+bounds.bottom-height)/2:below?bounds.bottom+clearance:bounds.top-height-clearance;
 const toolbar={width,height,left:Math.max(8,Math.min(size.w-width-8,targetX)),top:Math.max(minY,Math.min(maxY,targetY))};
 useLayoutEffect(()=>{
  if(!panel)return;
  const observer=new ResizeObserver(()=>setHeight(panel.offsetHeight));
  setHeader(parseFloat(getComputedStyle(panel).getPropertyValue('--floating-header-height'))||0);
  observer.observe(panel);
  return ()=>observer.disconnect();
 },[panel,size.w,size.h]);
 return <div ref={setPanel} className="geometry-canvas-editor" style={{left:toolbar.left,top:toolbar.top,width}}>
  <FloatingGlassToolbar className="geometry-inspector" role="region" aria-label="画布图形编辑">
   <div className="geometry-inspector-header">
    <h2>{editor.name??`${editor.adding?'预览':'识别预览'} · ${editor.type}`}</h2>
    <button type="button" className="geometry-icon" aria-label={editor.name?'取消编辑':editor.adding?'取消添加':'取消预览'} onClick={editor.onCancel}><X size={15}/></button>
   </div>
   {!!editor.candidates&&editor.candidates.length>1&&<ThemeSelect label="识别候选" value={String(editor.candidateIndex)} options={editor.candidates.map((draft,index)=>({value:String(index),label:draft.type}))}
    onChange={value=>editor.onCandidate(Number(value))} topLayer/>}
   {!!editor.planeLabel&&<small className="geometry-inspector-plane">坐标基于{editor.planeLabel}</small>}
   <div className="geometry-inspector-actions">
    {editor.onRedraw&&<button type="button" aria-label="重画" onClick={editor.onRedraw}><Undo2 size={14}/></button>}
    <button type="button" className="geometry-inspector-confirm" onClick={editor.onConfirm}><Check size={14}/>{editor.name?'保存编辑':editor.adding?'完成添加':'确认添加'}</button>
   </div>
   {symmetryAxes>0&&<button type="button" className="geometry-inspector-axes" aria-pressed={editor.axes} onClick={editor.onAxes}>{editor.axes?'隐藏对称轴':`显示对称轴 · ${symmetryAxes}`}</button>}
   {editor.error&&<p className="geometry-error" role="status">{editor.error}</p>}
  </FloatingGlassToolbar>
 </div>;
}
