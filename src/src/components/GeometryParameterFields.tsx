import {useEffect,useRef,useState} from 'react';
import {sketchParameterFields,type SketchMeasurement} from '../geometryMeasurements';
import {AnalysisField} from './AnalysisControls';
import type {GeometryCanvasEditor} from './GeometryCanvasInspector';
import {ThemeSelect} from './ThemeSelect';
import {LockKeyhole,LockKeyholeOpen} from 'lucide-react';
import {parameterLockReason} from '../geometryParameterLocks';

type Props={
 editor:GeometryCanvasEditor;
 activeField?:string;
 onOpen:(label:string,value:string,onSave:(value:string)=>void,input:HTMLInputElement)=>void;
 onEdit:(key:string,value:string)=>string|undefined;
};

function ParameterField({row,active,revision,onEdit,onOpen}:{row:SketchMeasurement;active:boolean;revision:number;onEdit:Props['onEdit'];onOpen:Props['onOpen']}){
 const [draft,setDraft]=useState(row.value),[error,setError]=useState<string>();
 const previousRevision=useRef(revision);
 // Preserve incomplete keyboard input, while valid edits and canvas drags share
 // the same geometric source of truth. Normalize only after input completes.
 useEffect(()=>{const recomputed=previousRevision.current!==revision;previousRevision.current=revision;if(!active&&(!error||recomputed)){setDraft(row.value);setError(undefined);}},[row.value,active,error,revision]);
 function change(value:string){setDraft(value);setError(onEdit(row.key,value));}
 return <AnalysisField label={row.label} value={draft} onChange={change} error={error} math standardNotation
  onEdit={input=>onOpen(row.label,draft,change,input)}/>;
}

export function GeometryParameterFields({editor,activeField,onOpen,onEdit}:Props){
 return <div className="geometry-compact-fields" role="group" aria-label={`${editor.type}参数`}>
  {sketchParameterFields(editor.type,editor.shape).map(row=>{
   const locked=row.key in editor.locks,reason=parameterLockReason(editor.type,editor.shape,editor.locks,row.key);
   return <div key={row.key} className="geometry-lock-field" data-parameter={row.key} data-value={row.value} data-locked={locked}>
   <fieldset>
   {row.key==='direction'?<div className="module-field"><span>{row.label}</span><ThemeSelect label={row.label} value={row.value}
    options={['逆时针','顺时针'].map(value=>({value,label:value}))} onChange={value=>onEdit(row.key,value)} topLayer/></div>
    :<ParameterField row={row} active={activeField===row.label} revision={editor.revision} onEdit={onEdit} onOpen={onOpen}/>}
   </fieldset>
   <button type="button" className="geometry-parameter-lock" aria-label={`${locked?'解锁':'锁定'}${row.label}`} aria-pressed={locked}
    title={locked?'保护此参数不被其他参数联动改变；仍可直接编辑，点击解锁':reason??'保护此参数不被其他参数联动改变'} onClick={()=>editor.onToggleLock(row.key)}>
    {locked?<LockKeyhole size={13}/>:<LockKeyholeOpen size={13}/>}</button>
  </div>;})}
 </div>;
}
