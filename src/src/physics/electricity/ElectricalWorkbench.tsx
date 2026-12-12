import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {Activity,Check,ChevronRight,Download,FilePlus2,Focus,FolderOpen,House,Pause,Play,Redo2,RotateCcw,Scan,Settings2,StepForward,Undo2,Upload,X} from 'lucide-react';
import {MechanicsActionButton} from '../mechanics/MechanicsActionButton';
import {CircuitCanvas,type CanvasController} from './CircuitCanvas';
import {CircuitInventory} from './CircuitInventory';
import {PartInspector} from './PartInspector';
import {Instruments} from './Instruments';
import {copySelection,createPart,deleteSelection,emptyCircuit,exampleCircuit,exampleNames,parseCircuit,rotateSelection,toolLabel,
  type Circuit,type Example,type Part,type Tool} from './model';
import {useCircuitSimulation} from './useCircuitSimulation';
import './electricity.css';

const draftKey='mathspace.physics.electricity.v1';
const defaultDisplay={grid:true,snap:true,ids:true,nominal:true,flow:true,potentials:false,voltage:false,current:false,power:false,energy:false};
const displayNames:Record<keyof typeof defaultDisplay,string>={
  grid:'坐标网格',snap:'网格吸附',ids:'节点与元件编号',nominal:'元件标称参数',flow:'电流方向与流动',potentials:'节点电势',
  voltage:'元件电压',current:'元件电流',power:'元件功率',energy:'电容、电感储能',
};
type Panel='files'|'settings'|'analysis'|null;
function loadInitial() {
  try {const raw=localStorage.getItem(draftKey);if(raw)return {circuit:parseCircuit(raw),error:''};}
  catch {return {circuit:emptyCircuit(),error:'上次的电路未能读取。可通过实验文件重新打开。'};}
  return {circuit:exampleCircuit('divider'),error:''};
}
function Control({label,children,onClick,disabled,pressed,priority}:{label:string;children:ReactNode;onClick:()=>void;disabled?:boolean;pressed?:boolean;priority?:boolean}) {
  return <MechanicsActionButton aria-label={label} title={label} aria-pressed={pressed} disabled={disabled}
    className={priority?'el-primary':''} onActivate={onClick}>{children}</MechanicsActionButton>;
}
export default function ElectricalWorkbench({active,onHome}:{active:boolean;onHome:()=>void}) {
  const [initial]=useState(loadInitial);
  const [circuit,setCircuit]=useState(initial.circuit),[notice,setNotice]=useState(initial.error);
  const [panel,setPanel]=useState<Panel>(null),[selection,setSelection]=useState<string[]>([]),[tool,setTool]=useState<Tool|null>(null);
  const [multi,setMulti]=useState(false),[display,setDisplay]=useState(defaultDisplay),[step,setStep]=useState(1/480);
  const [canvasKey,setCanvasKey]=useState(0);
  const undo=useRef<Circuit[]>([]),redo=useRef<Circuit[]>([]),beforeRun=useRef<Circuit|null>(null);
  const controller=useRef<CanvasController|null>(null), upload=useRef<HTMLInputElement>(null);
  const onCanvasRef=useCallback((api:CanvasController|null)=>{controller.current=api;},[]);
  const simulation=useCircuitSimulation(circuit,active,step);
  const locked=simulation.mode!=='edit', running=simulation.mode==='running';
  const solution=simulation.history.at(-1);
  const part=selection.length===1?circuit.parts.find(p=>p.id===selection[0]):undefined;
  const onlyWires=selection.length>0&&selection.every(id=>circuit.wires.some(w=>w.id===id));
  useEffect(()=>{
    if(!active) {setPanel(null);setTool(null);setSelection([]);}
  },[active]);
  useEffect(()=>{
    if(!locked)beforeRun.current=null;
  },[locked]);
  function remember(next:Circuit) {
    if(locked||next===circuit) return;
    undo.current=[...undo.current.slice(-79),circuit];redo.current=[];updateDraft(next);
  }
  function updateDraft(next:Circuit) {
    setCircuit(next);setNotice('');simulation.dismiss();
    try{localStorage.setItem(draftKey,JSON.stringify(next));}
    catch{setNotice('当前设备无法自动保存，可在实验文件中导出电路。');}
  }
  function select(ids:string[]) {
    setSelection(ids);if(ids.length){setPanel(null);setTool(null);}
  }
  function travel(back:boolean) {
    if(locked) return;
    const from=back?undo:redo, to=back?redo:undo;
    const next=from.current.pop();if(!next)return;
    to.current.push(circuit);updateDraft(next);setSelection([]);setPanel(null);setTool(null);
  }
  function patchPart(id:string, patch:Part['p']) {
    const old=circuit.parts.find(p=>p.id===id);
    if(!old||Object.entries(patch).every(([k,v])=>v===old.p[k]))return;
    const next={...circuit,parts:circuit.parts.map(p=>p===old?{...p,p:{...p.p,...patch}}:p)};
    if(locked)setCircuit(next);else remember(next);
  }
  function remove() {remember(deleteSelection(circuit,selection));setSelection([]);}
  function duplicate() {
    const {circuit:next,selected}=copySelection(circuit,selection);
    if(selected.length){remember(next);setSelection(selected);}
  }
  function togglePanel(next:Panel) {setTool(null);setMulti(false);setPanel(panel===next?null:next);}
  function pickTool(next:Tool|null) {setTool(next);setSelection([]);setMulti(false);setPanel(null);}
  function replace(next:Circuit) {remember(next);pickTool(null);setCanvasKey(k=>k+1);}
  function exportFile() {
    const saved=locked?(beforeRun.current??circuit):circuit;
    const url=URL.createObjectURL(new Blob([JSON.stringify(saved,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='慧学-电路.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function play(single=false) {
    if(running){simulation.pause();return;}
    if(!locked)beforeRun.current=circuit;
    setTool(null);setMulti(false);
    if(panel!=='analysis')setPanel(null);
    simulation.play(single);
  }
  function reset() {
    if(beforeRun.current) setCircuit(beforeRun.current);
    beforeRun.current=null;simulation.reset();setNotice('');setPanel(null);
  }
  useEffect(()=>{
    if(!active)return;
    function key(e:KeyboardEvent) {
      if(e.target instanceof HTMLElement && (e.target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))) return;
      if(e.key==='Escape'){setPanel(null);setTool(null);setSelection([]);setMulti(false);return;}
      if(locked)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(!e.shiftKey);}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();travel(false);}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'&&selection.length){e.preventDefault();duplicate();}
      if((e.key==='Delete'||e.key==='Backspace')&&selection.length){e.preventDefault();remove();}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  });
  const message=simulation.error||notice||solution?.warnings?.join('；');
  return <main className="el-lab" aria-label="二维电路实验室" data-mode={simulation.mode}>
    <CircuitCanvas key={canvasKey} circuit={circuit} onChange={remember} selection={selection} onSelect={select}
      tool={tool} onPlaced={()=>setTool(null)} snap={display.snap} grid={display.grid} multi={multi} running={running} locked={locked}
      readings={solution} display={{...display,values:display.voltage||display.current||display.power}} onLive={patchPart} onCanvasRef={onCanvasRef}/>
    <header className="el-toolbar">
      <div className="el-group"><Control label="返回首页" onClick={onHome}><House/></Control>
        <Control label="实验文件" pressed={panel==='files'} onClick={()=>togglePanel('files')}><FolderOpen/></Control>
        <Control label="撤销" disabled={locked||!undo.current.length} onClick={()=>travel(true)}><Undo2/></Control>
        <Control label="重做" disabled={locked||!redo.current.length} onClick={()=>travel(false)}><Redo2/></Control></div>
      <div className="el-group el-run"><Control label={running?'暂停':locked?'继续':'开始'} priority onClick={()=>play()}>
        {running?<Pause/>:<Play/>}<span>{running?'暂停':locked?'继续':'开始'}</span></Control>
        <output aria-label="仿真时间">{Number((solution?.time??0).toFixed(4))} s</output>
        <Control label="单步推进" disabled={running} onClick={()=>play(true)}><StepForward/></Control>
        <Control label="重置实验" disabled={!locked} onClick={reset}><RotateCcw/></Control></div>
      <div className="el-group"><Control label="测量与分析" pressed={panel==='analysis'} onClick={()=>togglePanel('analysis')}><Activity/></Control>
        <Control label="电路设置" pressed={panel==='settings'} onClick={()=>togglePanel('settings')}><Settings2/></Control></div>
    </header>
    <div className="el-side"><Control label="多选" disabled={locked} pressed={multi} onClick={()=>{setMulti(!multi);setTool(null);setPanel(null);}}><Scan/></Control>
      <Control label="适合画布" onClick={()=>controller.current?.fit()}><Focus/></Control></div>
    {tool&&!panel&&<button className="el-tool-hint" onClick={()=>pickTool(null)}>{tool==='wire'?'连接端子或导线节点':'放置'+toolLabel(tool)} <X size={12}/></button>}
    {message&&<div className="el-notice" role={simulation.error||notice?'alert':'status'}>{message}
      {simulation.error&&locked&&<button onClick={reset}>重置并编辑</button>}
      {(simulation.error||notice)&&<button aria-label="关闭提示" onClick={()=>{simulation.dismiss();setNotice('');}}><X size={14}/></button>}</div>}
    {panel==='files'&&<section className="el-sheet el-files" role="dialog" aria-label="实验文件"><header><h2>实验文件</h2>
      <button className="el-close" aria-label="关闭实验文件" onClick={()=>setPanel(null)}><X size={18}/></button></header>
      <div className="el-sheet-content"><div className="el-actions">
        <button disabled={locked} onClick={()=>replace(emptyCircuit())}><FilePlus2/>新建</button>
        <button disabled={locked} onClick={()=>upload.current?.click()}><Upload/>打开</button>
        <button onClick={exportFile}><Download/>导出</button></div>
        <h3>示例电路</h3>{(Object.keys(exampleNames) as Example[]).map(k=><button className="el-example" key={k} disabled={locked} onClick={()=>replace(exampleCircuit(k))}>
          {exampleNames[k]}<ChevronRight size={15}/></button>)}</div>
    </section>}
    <input type="file" ref={upload} hidden accept=".json,application/json" aria-label="打开电路文件" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value='';if(!file)return;
      try{replace(parseCircuit(await file.text()));}catch(err){setNotice('电路未打开。'+(err as Error).message);}
    }}/>
    {panel==='settings'&&<section className="el-sheet el-settings" role="dialog" aria-label="电路设置"><header><h2>电路设置</h2>
      <button className="el-close" aria-label="关闭电路设置" onClick={()=>setPanel(null)}><X size={18}/></button></header>
      <div className="el-sheet-content">{(Object.keys(defaultDisplay) as (keyof typeof display)[]).map(k=>
        <button className="el-setting" role="switch" aria-checked={display[k]} key={k} onClick={()=>setDisplay({...display,[k]:!display[k]})}>
          {displayNames[k]}<i>{display[k]&&<Check size={11}/>}</i></button>)}
        <label className="el-number"><span>最大采样间隔</span><select aria-label="最大采样间隔" value={step} onChange={e=>setStep(+e.target.value)}>
          {[[1/480,'2.08 ms'],[0.001,'1 ms'],[0.0001,'100 μs'],[0.00001,'10 μs'],[0.000001,'1 μs']].map(([v,s])=><option key={v} value={v}>{s}</option>)}</select></label>
      </div></section>}
    {!!selection.length&&!panel&&<PartInspector key={selection.join(',')} part={part} count={selection.length} wire={onlyWires} locked={locked}
      solution={solution} onPatch={patch=>{if(part)patchPart(part.id,patch);}} onRotate={()=>remember(rotateSelection(circuit,selection))}
      onCopy={duplicate} onDelete={remove} onClose={()=>setSelection([])} onGraph={()=>setPanel('analysis')}/>}
    {panel==='analysis'&&<Instruments circuit={circuit} history={simulation.history} selectedId={part?.id??null} onClose={()=>setPanel(null)}/>}
    <CircuitInventory tool={tool} onTool={pickTool}
      locked={locked} onDrop={(item,x,y)=>{
        if(locked)return;
        if(item==='wire'){pickTool('wire');return;}
        const p=controller.current?.pointAt(x,y);if(!p)return;
        const at=(v:number)=>display.snap?Math.round(v/16)*16:v;
        remember({...circuit,parts:[...circuit.parts,createPart(item,at(p.x),at(p.y))]});pickTool(null);
      }}/>
  </main>;
}
