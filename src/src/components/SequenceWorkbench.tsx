import {createContext,useContext,memo,useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ChevronUp,ChevronDown,MoreHorizontal,Pencil,Plus,Sigma,Trash2,X} from 'lucide-react';
import {EquationMath} from './EquationMath';
import {CornerMathField,InputCornerSelect} from './InputCorner';
import {AnalysisField,AnalysisNumber,useAnalysisKeyboard} from './AnalysisControls';
import {ObjectParameters} from './ObjectParameters';
import {LiquidGlassButton} from './LiquidGlass';
import {Plot2D,type ScatterPoint} from './Plot2D';
import {requestSequence} from '../sequenceClient';
import type {SequenceBand,SequenceRequest,SequenceResult,SequenceSource,SequenceViewport} from '../sequenceTypes';
import type {MathObject,Region} from '../model';
import {hueColor} from '../functionColor';
import {useTheme} from '../ThemeContext';
import {sequenceParameterNames} from '../sequenceCore';
import '../sequence.css';

type InputMode='通项公式'|'递推公式'|'自定义输入';
type Draft={formula:string;initial:string;parameters:Record<string,string>};
type Term={id:number;value:string};
type Trace='terms'|'sums';
type Tool='Tn'|'区间求和'|'分析'|'候选规律';

const modes:InputMode[]=['通项公式','递推公式','自定义输入'];
const emptyRegion:Region={kind:'rect',cx:0,cy:0,rx:1,ry:1,points:[]};
const emptyObjects:MathObject[]=[];
const sequenceBounds:[number,number]=[0,1];
const SequenceCanvas=memo(Plot2D);
const noop=()=>{};
const initialRange:[number,number]=[0,11];
const valueFormatter=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:12,useGrouping:false});
const scientificFormatter=new Intl.NumberFormat('zh-CN',{notation:'scientific',maximumSignificantDigits:10});
const formatValue=(value:number)=>value!==0&&(Math.abs(value)<1e-6||Math.abs(value)>=1e12)?scientificFormatter.format(value):valueFormatter.format(value);
const errorText=(error:unknown)=>error instanceof Error?error.message:String(error);
const validParameter=(value:string)=>value.trim()!==''&&Number.isFinite(Number(value));

function rows(items:[string,ReactNode][]){
 return <dl className="analysis-property-list">{items.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function makeSource(mode:InputMode,draft:Draft,terms:Term[],continuation:string):SequenceSource|undefined{
 const parameters:Record<string,number>={};
 for(const [name,value] of Object.entries(draft.parameters)){
  if(!validParameter(value))return;
  parameters[name]=Number(value);
 }
 if(mode==='自定义输入'){
  if(!terms.every(term=>term.value.trim()))return;
  return {kind:'finite',terms:terms.map(term=>term.value),continuation:continuation||undefined,parameters};
 }
 if(!draft.formula.trim()||mode==='递推公式'&&!draft.initial.trim())return;
 if(mode==='通项公式')return {kind:'formula',formula:draft.formula,parameters};
 return {kind:'recurrence',formula:draft.formula,initial:draft.initial,parameters};
}

type SequenceJob={request:SequenceRequest;result?:SequenceResult;error?:string};
function useSequenceJob(request:SequenceRequest|undefined,delay=0,enabled=true){
 const [settled,setSettled]=useState<SequenceJob>();
 useEffect(()=>{
  if(!request||!enabled)return;
  const controller=new AbortController();
  const timer=setTimeout(()=>{
   requestSequence(request,controller.signal).then(result=>{
    if(!controller.signal.aborted)setSettled({request,result});
   },error=>{
    if(!controller.signal.aborted)setSettled({request,error:errorText(error)});
   });
  },delay);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[request,delay,enabled]);
 const current=settled?.request===request?settled:undefined;
 return {result:current?.result,error:current?.error,pending:!!request&&!current};
}

type SequenceTrace={id:string;name:string;color:string;source:SequenceSource;trace:Trace;sumStart?:0|1;sumOrder?:number;dragging?:boolean;isSum?:boolean};
type TraceFrame={points:ScatterPoint[];coverage?:SequenceBand[];fit:ScatterPoint[];note?:string;reference?:number};
type SequenceWindow={range:[number,number];viewport?:SequenceViewport};

function sequenceDefinition(source:SequenceSource){
 switch(source.kind){
  case 'formula': return JSON.stringify([source.kind,source.formula]);
  case 'recurrence': return JSON.stringify([source.kind,source.formula,source.initial]);
  case 'finite': return JSON.stringify([source.kind,source.terms,source.continuation]);
 }
}

function useSequenceGraph(request:Extract<SequenceRequest,{action:'graph'}>){
 const definition=sequenceDefinition(request.source);
 const [settled,setSettled]=useState<SequenceJob & {definition:string}>();
 const latest=useRef(request),wake=useRef<()=>void>(()=>{});
 latest.current=request;
 useEffect(()=>{
  const controller=new AbortController();
  let animation=0,running=false,lastRequest:SequenceRequest|undefined;
  function schedule(){
   if(controller.signal.aborted||running||animation||latest.current===lastRequest)return;
   animation=requestAnimationFrame(async()=>{
    animation=0;
    running=true;
    const job=latest.current;
    lastRequest=job;
    try{
     const result=await requestSequence(job,controller.signal);
     if(!controller.signal.aborted)setSettled({request:job,definition,result});
    }catch(error){
     if(!controller.signal.aborted)setSettled({request:job,definition,error:errorText(error)});
    }finally{
     running=false;
     schedule();
    }
   });
  }
  wake.current=schedule;
  schedule();
  return ()=>{cancelAnimationFrame(animation);controller.abort();};
 },[definition,request.trace,request.withSum,request.sumStart,request.sumOrder]);
 useEffect(()=>wake.current(),[request]);
 const job=settled?.request;
 return settled?.definition===definition&&job?.action==='graph'&&job.trace===request.trace&&job.withSum===request.withSum&&
  job.sumStart===request.sumStart&&job.sumOrder===request.sumOrder?settled:undefined;
}

function SequenceTraceLoader({series,sum,window,onFrames}:{series:SequenceTrace;sum?:SequenceTrace;window:SequenceWindow;onFrames:(frames:Record<string,TraceFrame>)=>void}){
 const {id,name,color,source,trace,sumOrder}=series;
 const fit=useRef<Record<string,ScatterPoint[]>>({});
 const sumId=sum?.id,sumName=sum?.name,sumColor=sum?.color,sumStart=sum?.sumStart??series.sumStart;
 const withSum=!!sumId;
 const request=useMemo(()=>({action:'graph' as const,source,...window,trace,withSum,sumStart,sumOrder}),[source,window,trace,withSum,sumStart,sumOrder]);
 const inspectRequest=useMemo<SequenceRequest|undefined>(()=>sumStart!==undefined?{action:'inspect',source,sumStart,sumOrder}:undefined,[source,sumStart,sumOrder]);
 const graph=useSequenceGraph(request),inspection=useSequenceJob(inspectRequest,180,!series.dragging);
 const reference=inspection.result?.limitValue;
 const frame=graph?.result,error=graph?.error;
 useEffect(()=>{
  if(!frame&&!error)return;
  function traceFrame(traceId:string,quantity:string,tint:string,result?:Pick<SequenceResult,'points'|'coverage'|'graphNote'>,isSum=false):TraceFrame{
   const points=result?.points?.map(point=>({
    id:`${traceId}:${point.n}`,seriesId:traceId,...point,display:formatValue(point.value),quantity,color:tint,
    valueKind:isSum?'部分和':source.kind==='finite'&&!source.continuation?'输入值':undefined,
   }))??[];
   if(!fit.current[traceId]){
    // Keep auto-fit anchored to the first few terms instead of feeding viewport expansion back into the camera.
    const firstTerms=points.filter(point=>point.n<6);
    if(firstTerms.length)fit.current[traceId]=firstTerms;
   }
   return {points,coverage:result?.coverage,fit:fit.current[traceId]??[],note:error??result?.graphNote,reference:isSum?reference:undefined};
  }
  const next:Record<string,TraceFrame>={[id]:traceFrame(id,name,color,frame,trace==='sums'||series.isSum)};
  if(sumId&&sumName&&sumColor)next[sumId]=traceFrame(sumId,sumName,sumColor,frame?.partialSumGraph,true);
  else for(const key of Object.keys(fit.current))if(key!==id)delete fit.current[key];
  onFrames(next);
 },[id,name,color,trace,series.isSum,source.kind,source.kind==='finite'?source.continuation:undefined,sumId,sumName,sumColor,frame,error,reference,onFrames]);
 return null;
}

function SequencePlot({series}:{series:SequenceTrace[]}){
 const [window,setWindow]=useState<SequenceWindow>({range:initialRange}),[selected,setSelected]=useState<string>();
 const [frames,setFrames]=useState<Record<string,TraceFrame>>({});
 const onFrames=useCallback((next:Record<string,TraceFrame>)=>setFrames(previous=>({...previous,...next})),[]);
 const sums=new Map(series.filter(item=>item.sumOrder===1).map(item=>[item.source,item]));
 const termSources=new Set(series.filter(item=>item.trace==='terms').map(item=>item.source));
 const traceIds=series.map(item=>item.id).join(',');
 // A slider event alone has no new geometry; keep the last canvas props stable until the worker replies.
 const {activeFrames,fitPoints,points,density,references}=useMemo(()=>{
  const activeFrames=series.map(item=>frames[item.id]);
  return {
   activeFrames,
   fitPoints:activeFrames.flatMap(frame=>frame?.fit??[]),
   points:activeFrames.flatMap(frame=>frame?.points??[]),
   density:series.flatMap(item=>{
    const bands=frames[item.id]?.coverage;
    return bands?.length?[{id:item.id,color:item.color,bands}]:[];
   }),
   references:series.flatMap(item=>{
    const value=frames[item.id]?.reference;
    return value===undefined?[]:[{id:item.id,value,color:item.color}];
   }),
  };
 },[frames,traceIds]);
 const noteIndex=activeFrames.findIndex(frame=>frame?.note);
 const note=noteIndex<0?undefined:`${series[noteIndex].name} · ${activeFrames[noteIndex].note}`;
 const onRangeChange=useCallback((first:number,last:number,viewport:SequenceViewport)=>{
  if(![first,last,viewport.top,viewport.bottom].every(Number.isFinite))return;
  setWindow(previous=>{
   const left=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,first));
   const right=Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,last));
   const width=Math.max(1,right-left);
   const before=previous.viewport;
   if(before&&before.xScale===viewport.xScale&&before.yScale===viewport.yScale&&before.width===viewport.width&&before.height===viewport.height&&
      left>=previous.range[0]&&right<=previous.range[1]&&before.bottom<=viewport.bottom&&before.top>=viewport.top)return previous;
   const padding=Math.max(4,Math.ceil(width/4));
   const verticalPadding=viewport.top/4-viewport.bottom/4;
   return {range:[Math.max(0,left-padding),Math.min(Number.MAX_SAFE_INTEGER,right+padding)],
    viewport:{...viewport,bottom:viewport.bottom-verticalPadding,top:viewport.top+verticalPadding}};
  });
 },[]);
 const scatter=useMemo(()=>({points,density,fitPoints,selected,onSelect:setSelected,onRangeChange,references}),
  [points,density,fitPoints,selected,onRangeChange,references]);
 useEffect(()=>{
  const activeIds=new Set(traceIds.split(','));
  setFrames(previous=>Object.keys(previous).every(id=>activeIds.has(id))?previous:Object.fromEntries(Object.entries(previous).filter(([id])=>activeIds.has(id))));
 },[traceIds]);
 return <section className="sequence-scene" aria-label="数列散点图像">
  {series.filter(item=>item.trace==='terms').map(item=><SequenceTraceLoader key={item.id} series={item} sum={sums.get(item.source)} window={window} onFrames={onFrames}/>)}
  {series.filter(item=>item.trace==='sums'&&((item.sumOrder??0)>1||!termSources.has(item.source))).map(item=><SequenceTraceLoader key={item.id} series={item} window={window} onFrames={onFrames}/>)}
  <SequenceCanvas view="2d" objects={emptyObjects} selected="" onSelect={noop} bounds={sequenceBounds} onBounds={noop} region={emptyRegion} onRegion={noop} mode="observe" tool="rect" order={1} amplitude={1} grid axes scatter={scatter}/>
  {!!series.length&&!points.length&&!density.length&&<div className="sequence-empty" role="status">{note??(activeFrames.some(frame=>!frame)?'正在绘制…':'当前范围内没有可绘制的数列项')}</div>}
  {!!(points.length||density.length)&&note&&<span className="sequence-unplotted" role="status">{note}</span>}
 </section>;
}

type SequenceRow={id:number;symbol:string;name:string;summary:string;source?:SequenceSource};
type SumEdit={name:string;summary:string;source:SequenceSource;sumOrder?:number};
type PartialSumRow={id:number;sourceId:number;start:0|1;order:number;edit?:SumEdit};
function resolveSumRows(rows:PartialSumRow[],original:SequenceSource){
 let source=original,baseOrder=0,ownerId=rows[0]?.sourceId??0;
 return rows.map(row=>{
  if(row.edit){source=row.edit.source;baseOrder=row.order-(row.edit.sumOrder??0);ownerId=row.id;}
  return {...row,source,effectiveOrder:row.order-baseOrder,ownerId};
 });
}
function sequenceSymbol(index:number):string{
 const letter=String.fromCharCode(97+(index-1)%26);
 return index<=26?letter:sequenceSymbol(Math.floor((index-1)/26))+letter;
}
const sumSuperscript=(order:number)=>order>1?`⁽${String(order).replace(/\d/g,digit=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)])}⁾`:'';
const sumName=(symbol:string,order:number,index='ₙ')=>`S${sumSuperscript(order)}${index}(${symbol})`;

const SequenceParameters=createContext<{values:Record<string,number>;change:(name:string,value:number)=>void}>({values:{},change:()=>{}});
export function SequenceWorkbench({active}:{active:boolean}){
 const [values,setValues]=useState<Record<string,number>>({});
 const change=useCallback((name:string,value:number)=>{if(Number.isFinite(value))setValues(old=>old[name]===value?old:{...old,[name]:value});},[]);
 const scope=useMemo(()=>({values,change}),[values,change]);
 return <SequenceParameters.Provider value={scope}><SequenceCollection active={active}/></SequenceParameters.Provider>;
}
function linkedSequenceSource(source:SequenceSource,values:Record<string,number>):SequenceSource{
 const parameters=Object.fromEntries(Object.entries(source.parameters??{}).map(([name,value])=>[name,values[name]??value]));
 return Object.entries(parameters).some(([name,value])=>value!==source.parameters?.[name])?{...source,parameters}:source;
}
function SequenceCollection({active}:{active:boolean}){
 const [draggingId,setDraggingId]=useState(0);
 const onDrag=useCallback((id:number,dragging:boolean)=>setDraggingId(current=>dragging?id:current===id?0:current),[]);
 const [storedItems,setItems]=useState<SequenceRow[]>([]),[current,setCurrent]=useState(0),[editing,setEditing]=useState(0);
 const [storedSums,setSums]=useState<PartialSumRow[]>([]);
 const {values:sharedParameters}=useContext(SequenceParameters);
 const items=useMemo(()=>storedItems.map(item=>{if(!item.source)return item;const source=linkedSequenceSource(item.source,sharedParameters);return source===item.source?item:{...item,source};}),[storedItems,sharedParameters]);
 const sums=useMemo(()=>storedSums.map(sum=>{if(!sum.edit)return sum;const source=linkedSequenceSource(sum.edit.source,sharedParameters);return source===sum.edit.source?sum:{...sum,edit:{...sum.edit,source}};}),[storedSums,sharedParameters]);
 const draggingSource=items.find(item=>item.id===draggingId)?.source??sums.find(sum=>sum.id===draggingId)?.edit?.source;
 const draggingNames=Object.keys(draggingSource?.parameters??{});
 const isDragging=(id:number,source?:SequenceSource)=>id===draggingId||draggingId!==0&&draggingNames.some(name=>source?.parameters?.[name]!==undefined);
 const [collapsed,setCollapsed]=useState(false),[menu,setMenu]=useState(0);
 const [keyboardDock,setKeyboardDock]=useState<HTMLDivElement|null>(null);
 const next=useRef(1);
 const nextSum=useRef(-1);
 const theme=useTheme();
 function add(){
  const id=next.current++;
  const used=new Set(items.map(item=>item.symbol));
  let index=1;
  while(used.has(sequenceSymbol(index)))index++;
  const symbol=sequenceSymbol(index);
  setItems(old=>[...old,{id,symbol,name:`${symbol}ₙ`,summary:''}]);
  setCurrent(id);
  setEditing(id);
  setCollapsed(false);
  setMenu(0);
 }
 function update(id:number,patch:Partial<SequenceRow>){
  setItems(old=>old.map(item=>item.id===id?{...item,...patch}:item));
 }
 function remove(id:number){
  setItems(old=>old.filter(item=>item.id!==id));
  setSums(old=>old.filter(item=>item.sourceId!==id));
  if(current===id)setCurrent(0);
  setMenu(0);
 }
 function addSum(sourceId:number,start:0|1,order=1){
  const id=nextSum.current--;
  setSums(old=>old.some(sum=>sum.sourceId===sourceId&&sum.order===order)?old:[...old,{id,sourceId,start,order}]);
 }
 function openMenu(id:number){
  setMenu(menu===id?0:id);
  setCurrent(id);
 }
 const sumsBySource=new Map<number,PartialSumRow[]>();
 for(const sum of sums){
  const list=sumsBySource.get(sum.sourceId);
  if(list)list.push(sum);
  else sumsBySource.set(sum.sourceId,[sum]);
 }
 const colorFor=(id:number,offset=226)=>hueColor(((id-1)*137.508+offset)%360,theme);
 const sumColor=(sum:PartialSumRow)=>colorFor(sum.sourceId,293+(sum.order-1)*137.508);
 const series=items.flatMap<SequenceTrace>(item=>{
  if(!item.source)return [];
  const traces:SequenceTrace[]=[{id:`${item.id}-terms`,name:item.name,source:item.source,color:colorFor(item.id),trace:'terms',dragging:isDragging(item.id,item.source)}];
  for(const sum of resolveSumRows(sumsBySource.get(item.id)??[],item.source))traces.push({
   id:`${sum.id}-sums`,name:sum.edit?.name??sumName(item.symbol,sum.order),source:sum.source,color:sumColor(sum),
   trace:sum.effectiveOrder?'sums':'terms',isSum:true,
   sumStart:sum.effectiveOrder?sum.start:undefined,sumOrder:sum.effectiveOrder||undefined,dragging:isDragging(sum.ownerId,sum.source),
  });
  return traces;
 });
 return <section className="sequence-collection" aria-label="数列与级数工作区" data-panel-level={collapsed?0:1}>
  <div className="sequence-stage" aria-label="数列绘图区">{active&&<SequencePlot series={series}/>}</div>
  <section className="sequence-collection-panel" aria-label="数列工作区">
   <header>
    <button type="button" aria-label="添加数列" onClick={add} disabled={!!editing}><Plus size={18}/></button>
    <button type="button" aria-label={collapsed?'展开数列输入区':'收起数列输入区'} aria-expanded={!collapsed} onClick={()=>{setCollapsed(!collapsed);setMenu(0);}}>
     {collapsed?<ChevronUp size={18}/>:<ChevronDown size={18}/>}
    </button>
   </header>
   <div className="sequence-collection-scroll" hidden={collapsed}>{items.flatMap(item=>{
    const sumRows=sumsBySource.get(item.id)??[];
    const original=<SequenceListRow key={item.id} name={item.name} summary={item.summary&&<EquationMath text={item.summary}/>} color={colorFor(item.id)}
     selected={current===item.id} disabled={!!editing} menuOpen={menu===item.id} onMenu={()=>openMenu(item.id)} onCloseMenu={()=>setMenu(0)}
     onSelect={()=>{setCurrent(current===item.id?0:item.id);setMenu(0);}}>
     <SequenceItem active={active&&!collapsed&&current===item.id} editing={editing===item.id} initialName={item.name} symbol={item.symbol} hasSum={sumRows.length>0}
      keyboardDock={keyboardDock}
      preserveKeyboard={!active}
      itemId={item.id} dragging={isDragging(item.id,item.source)} onDrag={onDrag} menuOpen={menu===item.id} onDelete={()=>remove(item.id)}
      onAddSum={start=>addSum(item.id,start)} onSource={source=>update(item.id,{source})} onSave={(name,summary,source)=>{
       update(item.id,{name,summary,source});
       setEditing(0);
      }} onCancel={()=>{
       setEditing(0);
       if(!item.summary){setItems(old=>old.filter(row=>row.id!==item.id));setCurrent(0);}
      }} onEdit={()=>{setEditing(item.id);setMenu(0);}}/>
    </SequenceListRow>;
    const source=item.source;
    if(!source)return [original];
    return [original,...resolveSumRows(sumRows,source).map((sum,index)=>{
     const name=sum.edit?.name??sumName(item.symbol,sum.order);
     const term=sum.order===1?`${item.symbol}(k)`:sumName(item.symbol,sum.order-1,'ₖ');
     const summary=sum.edit?.summary??`Σₖ₌${sum.start===1?'₁':'₀'}ⁿ ${term}`;
     return <SequenceListRow key={sum.id} name={name} summary={sum.edit?<EquationMath text={summary}/>:<span className="math">{summary}</span>} color={sumColor(sum)}
      selected={current===sum.id} disabled={!!editing} menuOpen={menu===sum.id} onMenu={()=>openMenu(sum.id)} onCloseMenu={()=>setMenu(0)}
      onSelect={()=>openMenu(sum.id)}>
      <PartialSumTools active={active&&!collapsed&&current===sum.id} source={sum.source} start={sum.start} order={sum.effectiveOrder}
       symbol={item.symbol} name={name} summary={summary} dragging={isDragging(sum.ownerId,sum.source)} hasSum={index+1<sumRows.length}
       onAddSum={()=>addSum(item.id,sum.start,sum.order+1)} menuOpen={menu===sum.id} editing={editing===sum.id} edited={sum.edit}
       itemId={sum.id} onDrag={onDrag} keyboardDock={keyboardDock} preserveKeyboard={!active}
       onEdit={()=>{setCurrent(sum.id);setEditing(sum.id);setMenu(0);}}
       onCancel={()=>{setEditing(0);setMenu(sum.id);}}
       onSave={(edit)=>{setSums(old=>old.map(row=>row.id===sum.id?{...row,edit}:row));setEditing(0);setMenu(0);}}
       onSource={source=>setSums(old=>old.map(row=>row.id===sum.id&&row.edit?{...row,edit:{...row.edit,source}}:row))}
       onDelete={()=>{
        setSums(old=>old.filter(row=>row.sourceId!==item.id||row.order<sum.order));
        setCurrent(0);
        setMenu(0);
       }}/>
     </SequenceListRow>;
    })];
   })}</div>
   <div className="sequence-keyboard-dock" ref={setKeyboardDock}/>
  </section>
 </section>;
}

function SequenceListRow({name,summary,color,selected,disabled,menuOpen,onMenu,onCloseMenu,onSelect,children}:{
 name:string;summary:ReactNode;color:string;selected:boolean;disabled:boolean;menuOpen:boolean;onMenu:()=>void;onCloseMenu:()=>void;onSelect:()=>void;children:ReactNode;
}){
 const more=useRef<HTMLButtonElement>(null);
 return <div className={`sequence-saved-row ${selected?'active':''}`} onKeyDown={e=>{
  if(e.key!=='Escape'||!menuOpen)return;
  e.stopPropagation();
  more.current?.focus();
  onCloseMenu();
 }}>
  {summary&&<div className="sequence-row-actions">
   <button type="button" className="sequence-row-trigger" aria-label={`选择${name}`} aria-expanded={selected&&!disabled} disabled={disabled} onClick={onSelect}>
    <span aria-hidden="true" className="sequence-swatch" style={{backgroundColor:color}}/><strong className="math">{name}</strong><span>{summary}</span>
   </button>
   <button ref={more} type="button" className="object-more" aria-label={`${name} 对象菜单`} aria-expanded={menuOpen} disabled={disabled} onClick={onMenu}><MoreHorizontal size={17}/></button>
  </div>}
  <div hidden={!selected}>{children}</div>
 </div>;
}

type SequenceItemProps={
 initialSource?:SequenceSource;sumStart?:0|1;sumOrder?:number;deleteLabel?:string;
 active:boolean;editing:boolean;initialName:string;symbol:string;hasSum:boolean;onAddSum:(start:0|1)=>void;
 menuOpen:boolean;onDelete:()=>void;
 keyboardDock:HTMLDivElement|null;
 preserveKeyboard:boolean;
 itemId:number;dragging:boolean;onDrag:(id:number,dragging:boolean)=>void;
 onSource:(source:SequenceSource)=>void;onSave:(name:string,summary:string,source:SequenceSource)=>void;
 onCancel:()=>void;onEdit:()=>void;
};
function SequenceItem({active,editing,initialName,initialSource,sumStart,sumOrder,deleteLabel,symbol,hasSum,itemId,dragging,onDrag,menuOpen,onDelete,onAddSum,onSource,onSave,onCancel,onEdit,keyboardDock,preserveKeyboard}:SequenceItemProps){
 const [name,setName]=useState(initialName),[saveError,setSaveError]=useState('');
 const [mode,setMode]=useState<InputMode>(initialSource?.kind==='recurrence'?'递推公式':initialSource?.kind==='finite'?'自定义输入':'通项公式');
 const initialParameters=Object.fromEntries(Object.entries(initialSource?.parameters??{}).map(([key,value])=>[key,String(value)]));
 const [drafts,setDrafts]=useState<Record<InputMode,Draft>>({
  '通项公式':{formula:initialSource?.kind==='formula'?initialSource.formula:'',initial:'',parameters:initialParameters},
  '递推公式':{formula:initialSource?.kind==='recurrence'?initialSource.formula:'',initial:initialSource?.kind==='recurrence'?initialSource.initial:'',parameters:initialParameters},
  '自定义输入':{formula:'',initial:'',parameters:initialParameters},
 });
 const [terms,setTerms]=useState<Term[]>(initialSource?.kind==='finite'?initialSource.terms.map((value,i)=>({id:i+1,value})):[{id:1,value:''}]);
 const nextId=useRef(terms.length+1);
 const [hypothesis,setHypothesis]=useState(''),[acknowledged,setAcknowledged]=useState(false);
 const [continuation,setContinuation]=useState(initialSource?.kind==='finite'?initialSource.continuation??'':'');
 const [candidateError,setCandidateError]=useState(''),[validating,setValidating]=useState(false);
 const [validated,setValidated]=useState<{key:string;result:SequenceResult}>();
 const snapshot=useRef<{drafts:typeof drafts;terms:Term[];mode:InputMode;name:string;hypothesis:string;acknowledged:boolean;continuation:string}|undefined>(undefined);
 const validation=useRef<AbortController|undefined>(undefined);
 const parameterScope=useContext(SequenceParameters);
 const keyboard=useAnalysisKeyboard(active,'2d','sequence',symbol,preserveKeyboard),localDraft=drafts[mode],custom=mode==='自定义输入';
 const parameters=useMemo(()=>{
  const definition=makeSource(mode,{formula:localDraft.formula,initial:localDraft.initial,parameters:{}},terms,continuation);
  if(!definition)return [];
  try{return sequenceParameterNames(definition);}catch{return [];}
 },[mode,localDraft.formula,localDraft.initial,terms,continuation]);
 const draft=useMemo(()=>({...localDraft,parameters:Object.fromEntries(parameters.map(name=>[name,parameterScope.values[name]===undefined?localDraft.parameters[name]??'1':String(parameterScope.values[name])]))}),[localDraft,parameters,parameterScope.values]);
 const entry=useRef<HTMLElement>(null);
 const keyboardField=active?keyboard.fieldLabel:undefined;
 useLayoutEffect(()=>{
  if(!keyboardField||!keyboardDock)return;
  const scroll=entry.current?.closest<HTMLElement>('.sequence-collection-scroll');
  const field=entry.current?.querySelector<HTMLInputElement>(`input[aria-label="${CSS.escape(keyboardField)}"]`);
  const panel=keyboardDock.parentElement;
  if(!scroll||!field||!panel)return;
  const inputGroup=field.closest('label.module-field')??field.closest('.corner-math-field')??field;
  const topInset=10;
  const keyboardGap=6;
  const reveal=()=>{
   const panelChrome=scroll.offsetTop+panel.clientTop;
   const inputHeight=inputGroup.getBoundingClientRect().height;
   const requiredHeight=keyboardDock.offsetHeight+panelChrome+inputHeight+topInset+keyboardGap;
   panel.style.setProperty('--sequence-editor-space',`${requiredHeight}px`);
   const visible=scroll.getBoundingClientRect();
   const target=inputHeight+topInset+keyboardGap<=visible.height
    ?inputGroup.getBoundingClientRect():field.getBoundingClientRect();
   if(target.bottom>visible.bottom-keyboardGap)scroll.scrollTop+=target.bottom-visible.bottom+keyboardGap;
   else if(target.top<visible.top+topInset)scroll.scrollTop+=target.top-visible.top-topInset;
  };
  reveal();
  const observer=new ResizeObserver(reveal);
  observer.observe(scroll);
  observer.observe(keyboardDock);
  observer.observe(inputGroup);
  return ()=>{
   observer.disconnect();
   panel.style.removeProperty('--sequence-editor-space');
  };
 },[keyboardField,keyboardDock]);
 const source=useMemo(()=>makeSource(mode,draft,terms,continuation),[mode,draft,terms,continuation]);
 const sourceKey=useMemo(()=>source?JSON.stringify(source):'', [source]);
 const validationResult=validated?.key===sourceKey?validated.result:undefined;
 const live=useRef({source,name,hypothesis,acknowledged});
 live.current={source,name,hypothesis,acknowledged};
 const inspectRequest=useMemo<SequenceRequest|undefined>(()=>active&&!editing&&source&&!validationResult?{action:'inspect',source,sumStart,sumOrder}:undefined,[active,editing,source,sumStart,sumOrder,validationResult]);
 const inspect=useSequenceJob(inspectRequest,180,!dragging);
 const inspected=validationResult??inspect.result;
 const parameterObject:MathObject={id:symbol,name,expression:draft.formula,visible:true,color:'#587bea',parameters:source?.parameters};
 const onSliderDrag=useCallback((active:boolean)=>onDrag(itemId,active),[itemId,onDrag]);
 const parameterControls=parameters.length>0&&<ObjectParameters object={parameterObject} names={parameters} onSliderDrag={onSliderDrag} update={patch=>{
  if(!patch.parameters)return;
  for(const [name,value] of Object.entries(patch.parameters))if(value!==source?.parameters?.[name])parameterScope.change(name,value);
  const next={...draft,parameters:Object.fromEntries(Object.entries(patch.parameters).map(([key,value])=>[key,String(value)]))};
  update(next);
  if(!editing){
   const input=makeSource(mode,next,terms,continuation);
   if(input)onSource(input);
  }
 }}/>;
 const rawSource=custom?continuation||`有限数列 · ${terms.length} 项`:draft.formula;
 const originalFinite=custom&&!continuation;
 const inspectStatus=inspect.error??(inspect.pending?(dragging?'松手后更新':'正在分析…'):'暂无法分析');
 const missingSource=Object.values(draft.parameters).some(v=>!validParameter(v))?'请将参数填写为有限数值。':`请输入${custom?'所有数列项':mode==='递推公式'?'递推关系及初始项':'通项公式'}`;
 useEffect(()=>()=>validation.current?.abort(),[]);
 function update(patch:Partial<Draft>){
  setSaveError('');
  setDrafts(old=>{
   const parameters=patch.parameters??Object.fromEntries(Object.entries(old[mode].parameters).filter(([,value])=>validParameter(value)));
   return {...old,[mode]:{...old[mode],...patch,parameters}};
  });
 }
 function invalidateTerms(){update({});setContinuation('');setAcknowledged(false);setCandidateError('');}
 function changeTerm(id:number,value:string){
  setTerms(old=>old.map(t=>t.id===id?{...t,value}:t));
  invalidateTerms();
 }
 function changeMode(next:string){
  setMode(next as InputMode);
  setSaveError('');
  keyboard.close();
 }
 function beginEdit(){
  snapshot.current={drafts,terms,mode,name,hypothesis,acknowledged,continuation};
  onEdit();
 }
 function cancel(){
  validation.current?.abort();
  setValidating(false);
  const saved=snapshot.current;
  if(saved){
   setDrafts(saved.drafts);
   setTerms(saved.terms);
   setMode(saved.mode);
   setName(saved.name);
   setHypothesis(saved.hypothesis);
   setAcknowledged(saved.acknowledged);
   setContinuation(saved.continuation);
  }
  keyboard.close();
  setSaveError('');
  onCancel();
 }
 function validate(input:SequenceSource,onValid:(result:SequenceResult)=>void,onError:(message:string)=>void){
  validation.current?.abort();
  const controller=new AbortController();
  validation.current=controller;
  setValidating(true);
  requestSequence({action:'inspect',source:input,sumStart,sumOrder},controller.signal).then(result=>{
   if(!controller.signal.aborted)onValid(result);
  },error=>{
   if(!controller.signal.aborted)onError(errorText(error));
  }).finally(()=>{
   if(validation.current===controller&&!controller.signal.aborted)setValidating(false);
  });
 }
 function summary(result:SequenceResult,input:SequenceSource){
  if(input.kind==='finite')return input.continuation?`= ${input.continuation}`:`有限数列 · ${input.terms.length} 项`;
  if(input.kind==='recurrence')return result.general&&!result.parameterNames?.length?`= ${result.general}`:input.formula;
  return /[=＝]/.test(input.formula)?input.formula:`= ${input.formula}`;
 }
 function complete(){
  const cleanName=name.trim();
  if(!cleanName||!source){setSaveError(!cleanName?'请填写数列名称。':missingSource);return;}
  setSaveError('');
  validate(source,result=>{
   if(live.current.source!==source||live.current.name!==name)return;
   setValidated({key:sourceKey,result});
   keyboard.close();
   onSave(cleanName,summary(result,source),source);
  },message=>{if(live.current.source===source)setSaveError(message);});
 }
 function confirmCandidate(){
  if(source?.kind!=='finite'||!hypothesis.trim()||!acknowledged){
   setCandidateError('请填写所有数列项及延拓公式，并确认采用此假设。');
   return;
  }
  const input={...source,continuation:hypothesis.trim()};
  setCandidateError('');
  validate(input,result=>{
   if(live.current.source!==source||live.current.hypothesis!==hypothesis||!live.current.acknowledged)return;
   setValidated({key:JSON.stringify(input),result});
   setContinuation(input.continuation);
   onSave(name.trim(),summary(result,input),input);
  },message=>{if(live.current.source===source&&live.current.hypothesis===hypothesis)setCandidateError(message);});
 }
 function revokeCandidate(){
  validation.current?.abort();
  setValidating(false);
  update({});
  setContinuation('');
  setAcknowledged(false);
  setCandidateError('');
  const input=makeSource(mode,draft,terms,'');
  if(input)onSave(name.trim(),`有限数列 · ${terms.length} 项`,input);
 }
 const mathField=(label:string,text:string,onChange:(next:string)=>void)=><AnalysisField label={label} value={text} onChange={onChange} math onEdit={input=>keyboard.open(label,text,onChange,input)}/>;
 const formulaLabel=mode==='通项公式'?`通项 ${symbol}ₙ`:sumOrder?'递推关系（被求和数列）':'递推关系';
 const modePicker=<InputCornerSelect topLayer label="数列输入方式" value={mode} options={modes.map(value=>({value,label:value}))} onChange={changeMode}/>;
 const nameField=<label>名称<input aria-label="数列名称" value={name} onChange={e=>{setName(e.target.value);setSaveError('');}} autoComplete="off"/></label>;
 if(!editing&&!menuOpen&&!parameterControls)return null;
 return <section className="analysis-workbench sequence-item-detail">
  <section ref={entry} className="module-input-panel analysis-entry sequence-entry" aria-label="数列输入">
   {editing?<>
    {custom?<div className="corner-math-field has-corner-footer">
     <div className="input-corner-header"><span className="input-corner-caption">从 n = 0 编号</span>{modePicker}</div>
     <div className="analysis-term-list">{terms.map((term,i)=><div className="analysis-term-row" key={term.id}>
      {mathField(`数列项 ${symbol}(${i})`,term.value,value=>changeTerm(term.id,value))}
      <button type="button" className="analysis-icon" aria-label={`删除数列项 ${symbol}(${i})`} disabled={terms.length===1} onClick={()=>{setTerms(old=>old.filter(t=>t.id!==term.id));invalidateTerms();keyboard.close();}}><Trash2 size={16}/></button>
     </div>)}</div>
     <button type="button" className="analysis-add" onClick={()=>{setTerms(old=>[...old,{id:nextId.current++,value:''}]);invalidateTerms();}}><Plus size={15}/>添加数列项</button>
     <div className="corner-math-footer">{nameField}</div>
    </div>:<CornerMathField label={formulaLabel} value={draft.formula} onChange={formula=>update({formula})}
     inlineKeyboard onEdit={input=>keyboard.open(formulaLabel,draft.formula,formula=>update({formula}),input)} corner={modePicker} footer={nameField}/>}
    {mode==='递推公式'&&<>{mathField('初始项 / 初始条件',draft.initial,initial=>update({initial}))}<p className="analysis-note">多个初始项用逗号分隔，例如 a(0)=0, a(1)=1。</p></>}
    {parameterControls}
    {saveError&&<p role="alert" className="analysis-field-error">{saveError}</p>}
    <div className="sequence-save-actions"><button type="button" onClick={cancel}>取消</button><button type="button" className="primary" disabled={validating} onClick={complete}>{validating?'正在验证…':'完成添加'}</button></div>
   </>:<>
    {parameterControls}
    {menuOpen&&active&&<>
    <SequenceTools source={source} rawSource={rawSource} symbol={symbol} result={inspected} inspectStatus={inspectStatus}
     sumStart={sumStart} sumOrder={sumOrder}
     dragging={dragging} onAddSum={()=>onAddSum(inspected?.sumStart??0)} hasSum={hasSum}
     actions={<>
      <button type="button" aria-label={`编辑数列 ${initialName}`} onClick={beginEdit}><Pencil size={14}/>编辑</button>
      <button type="button" aria-label={deleteLabel??`删除${initialName}`} onClick={onDelete}><Trash2 size={14}/>删除</button>
     </>}
     finiteLength={originalFinite?terms.length:undefined}
     general={inspected&&(inspected.general??(mode==='通项公式'?draft.formula:continuation||(originalFinite?'仅有有限项':undefined)))}
     candidate={custom?<>
      <p className="analysis-note">候选公式匹配已输入的数列项。请确认是否采用为无限延拓假设。</p>
      {!!inspected?.candidates?.length&&<div className="analysis-inline-actions">{inspected.candidates.map(candidate=><button key={candidate.formula} type="button" onClick={()=>{setHypothesis(candidate.formula);setAcknowledged(false);setCandidateError('');}}>{candidate.label} · {candidate.formula}</button>)}</div>}
      {inspected&&!inspected.candidates?.length&&!continuation&&<p className="analysis-note">未找到匹配的等差或等比规律，可手动输入延拓公式。</p>}
      {mathField('延拓假设通项',hypothesis,next=>{setHypothesis(next);setAcknowledged(false);setCandidateError('');})}
      <label className="analysis-check"><input type="checkbox" aria-label="确认这是延拓假设而非已证明规律" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)}/>确认采用此延拓假设</label>
      <div className="analysis-inline-actions"><button className="analysis-add" type="button" disabled={validating} onClick={confirmCandidate}>{validating?'正在校验…':'确认采用此规律'}</button>{continuation&&<button type="button" onClick={revokeCandidate}>取消延拓</button>}</div>
      {continuation&&<p role="status" className="analysis-note">当前按延拓假设 {continuation} 计算。</p>}
      {candidateError&&<p role="alert" className="analysis-field-error">{candidateError}</p>}
     </>:undefined} onCloseCandidate={keyboard.close}/>
    </>}
   </>}
  </section>
  {(keyboardField||preserveKeyboard)&&keyboardDock&&createPortal(keyboard.editor,keyboardDock)}
 </section>;
}

function PartialSumTools({active,source,start,order,symbol,name,summary,dragging,hasSum,onAddSum,onDelete,menuOpen,editing,edited,
 itemId,onDrag,keyboardDock,preserveKeyboard,onEdit,onCancel,onSave,onSource}:{
 source:SequenceSource;start:0|1;order:number;symbol:string;name:string;summary:string;dragging:boolean;hasSum:boolean;onAddSum:()=>void;onDelete:()=>void;
 active:boolean;menuOpen:boolean;editing:boolean;edited?:SumEdit;itemId:number;onDrag:(id:number,dragging:boolean)=>void;
 keyboardDock:HTMLDivElement|null;preserveKeyboard:boolean;onEdit:()=>void;onCancel:()=>void;onSave:(edit:SumEdit)=>void;onSource:(source:SequenceSource)=>void;
}){
 const [draft,setDraft]=useState<{source:SequenceSource;order?:number}>();
 const [preparing,setPreparing]=useState(false),[editError,setEditError]=useState('');
 const pendingEdit=useRef<AbortController|undefined>(undefined);
 useEffect(()=>()=>pendingEdit.current?.abort(),[]);
 useEffect(()=>{
  pendingEdit.current?.abort();
  setPreparing(false);
 },[active,menuOpen,source]);
 const request=useMemo<SequenceRequest|undefined>(()=>active&&menuOpen&&!edited?{action:'inspect',source,sumStart:start,sumOrder:order}:undefined,[active,menuOpen,edited,source,start,order]);
 const inspect=useSequenceJob(request,180,!dragging);
 const finiteLength=source.kind==='finite'&&!source.continuation?source.terms.length:undefined;
 async function beginEdit(){
  pendingEdit.current?.abort();
  const controller=new AbortController();
  pendingEdit.current=controller;
  setPreparing(true);
  setEditError('');
  try{
   const result=await requestSequence({action:'edit',source,sumStart:start,sumOrder:order},controller.signal);
   if(controller.signal.aborted||!result.editableSource)return;
   setDraft({source:result.editableSource,order:result.editableSumOrder});
   onEdit();
  }catch(error){if(!controller.signal.aborted)setEditError(errorText(error));}
  finally{if(!controller.signal.aborted)setPreparing(false);}
 }
 const editorSource=edited?.source??draft?.source;
 const editorOrder=edited?.sumOrder??draft?.order;
 if(editorSource&&(editing||edited))return <SequenceItem active={active} editing={editing} initialName={name} initialSource={editorSource}
  key={edited?'saved':'draft'} symbol={symbol} hasSum={hasSum} itemId={itemId} dragging={dragging} onDrag={onDrag}
  menuOpen={menuOpen} onDelete={onDelete} onAddSum={onAddSum} onSource={onSource} keyboardDock={keyboardDock} preserveKeyboard={preserveKeyboard}
  deleteLabel={`删除部分和 ${name}`}
  sumStart={editorOrder?start:undefined} sumOrder={editorOrder}
  onCancel={()=>{setDraft(undefined);onCancel();}} onEdit={onEdit}
  onSave={(name,summary,source)=>onSave({name,summary,source,sumOrder:editorOrder})}/>;
 if(!active||!menuOpen)return null;
 return <div className="analysis-workbench sequence-item-detail">
  <SequenceTools source={source} rawSource={summary} symbol={symbol} result={inspect.result}
   inspectStatus={inspect.error??(dragging?'松手后更新':'正在分析…')} dragging={dragging}
   finiteLength={finiteLength} sumStart={start} sumOrder={order} general={inspect.result?.general}
   onAddSum={onAddSum} hasSum={hasSum}
   actions={<>
    <button type="button" aria-label={`编辑数列 ${name}`} disabled={preparing} onClick={beginEdit}><Pencil size={14}/>{preparing?'正在准备…':'编辑'}</button>
    <button type="button" aria-label={`删除部分和 ${name}`} onClick={onDelete}><Trash2 size={14}/>删除</button>
   </>}/>
  {editError&&<p role="alert" className="analysis-field-error">{editError}</p>}
 </div>;
}

function SequenceTools({source,rawSource,symbol,result,inspectStatus,dragging,finiteLength,sumStart,sumOrder=1,general,onAddSum,hasSum,actions,candidate,onCloseCandidate}:{
 source?:SequenceSource;rawSource:string;symbol:string;result?:SequenceResult;inspectStatus:string;dragging:boolean;
 finiteLength?:number;sumStart?:0|1;sumOrder?:number;general?:string;onAddSum:()=>void;hasSum:boolean;actions:ReactNode;candidate?:ReactNode;onCloseCandidate?:()=>void;
}){
 const first=sumStart??result?.domainStart??0;
 const [tool,setTool]=useState<Tool>();
 const [target,setTarget]=useState(String(Math.min(5,(finiteLength??Infinity)-1)));
 const [lower,setLower]=useState(String(first)),[upper,setUpper]=useState('n');
 const toolTrigger=useRef<HTMLButtonElement|null>(null),closeButton=useRef<HTMLButtonElement|null>(null);
 const toolPanel=useRef<HTMLElement|null>(null);
 const panelId=`${useId()}-panel`;
 const numericUpper=upper.trim()==='n'?target:upper;
 const request=useMemo<SequenceRequest|undefined>(()=>{
  if(!source)return;
  if(tool==='分析'||tool==='Tn')return {action:'value',source,sumStart,sumOrder,target,product:tool==='Tn'};
  if(tool==='区间求和')return {action:'value',source,sumStart,sumOrder,lower,upper:numericUpper};
 },[source,sumStart,sumOrder,tool,target,lower,numericUpper]);
 const value=useSequenceJob(request,180,!dragging);
 const property=result?.properties;
 const answer=(number:number|undefined)=>number===undefined
  ?value.pending?(dragging?'松手后更新':'正在计算…'):value.error??'暂未得到数值'
  :formatValue(number);
 const wantsIndex=tool==='Tn'||tool==='分析'||(tool==='区间求和'&&upper.trim()==='n');
 const indexError=!/^\+?\d+$/.test(target.trim())||!Number.isSafeInteger(Number(target))||Number(target)<first;
 useLayoutEffect(()=>{
  if(!tool)return;
  closeButton.current?.focus({preventScroll:true});
  if(tool==='分析'){
   const panel=toolPanel.current,scroll=panel?.closest<HTMLElement>('.sequence-collection-scroll');
   if(panel&&scroll)scroll.scrollTop+=panel.getBoundingClientRect().top-scroll.getBoundingClientRect().top;
  }
 },[tool]);
 function closeTool(){
  if(tool==='候选规律')onCloseCandidate?.();
  setTool(undefined);
  requestAnimationFrame(()=>toolTrigger.current?.focus());
 }
 function chooseTool(next:Tool,trigger:HTMLButtonElement){
  if(tool===next){closeTool();return;}
  if(tool==='候选规律')onCloseCandidate?.();
  toolTrigger.current=trigger;
  setTool(next);
 }
 function toolButton(kind:Tool,label:string,content=label){
  return <LiquidGlassButton aria-label={label} aria-expanded={tool===kind} aria-controls={tool===kind?panelId:undefined}
   onClick={e=>chooseTool(kind,e.currentTarget)}>{content}</LiquidGlassButton>;
 }
 const displayTerm=(index:string)=>sumStart===undefined?`${symbol}(${index})`:<>S{sumSuperscript(sumOrder)}<sub>{index}</sub>({symbol})</>;
 return <>
  <div className="object-actions sequence-object-actions">
   <div className="object-action-row object-setting-actions">
    {actions}
    {candidate&&toolButton('候选规律','候选规律')}
   </div>
  </div>
  <div className="sequence-tools" role="toolbar" aria-label="数列工具">
   <LiquidGlassButton aria-label="求和函数" title={hasSum?'已添加部分和':'添加部分和'} disabled={hasSum||!result} onClick={onAddSum}><Sigma size={17}/><span>Sₙ</span></LiquidGlassButton>
   {toolButton('Tn','求 Tn','Tₙ')}
   {toolButton('区间求和','区间求和')}
   {toolButton('分析','数列分析','分析')}
  </div>
  {tool&&<section ref={toolPanel} id={panelId} className="module-input-panel sequence-tool-panel" aria-label={`数列工具：${tool}`} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();closeTool();}}}>
   <header><strong>{tool==='Tn'?'Tₙ · 连乘积':tool}</strong><button ref={closeButton} type="button" className="analysis-icon" aria-label="关闭数列工具" onClick={closeTool}><X size={17}/></button></header>
   <p className="sequence-tool-source math" title={rawSource}><EquationMath text={rawSource}/></p>
   {tool==='分析'&&rows([
    ['定义域',`n ≥ ${first}，n 为整数`],
    ['单调性',property?.monotonicity??inspectStatus],
    ['收敛性',property?.convergence??inspectStatus],
    ['有界性',property?.boundedness??inspectStatus],
    ['上确界',property?.supremum??inspectStatus],
    ['下确界',property?.infimum??inspectStatus],
    ['极限',property?.limit??inspectStatus],
    ...(property?.limitError!==undefined?[['数值误差估计',`约 ±${formatValue(property.limitError)}`] as [string,ReactNode]]:[]),
    ...(property?.asymptote?[['渐近函数',<EquationMath text={`y ${property.asymptote.startsWith('≈')?'':'= '}${property.asymptote}`}/>] as [string,ReactNode]]:[]),
    ...(general?[['通项公式',<EquationMath text={general}/>] as [string,ReactNode]]:[]),
    ...(result?.recurrence?[['递推公式',<EquationMath text={result.recurrence}/>] as [string,ReactNode]]:[]),
    ...(result?.initial?[['初始条件',<EquationMath text={result.initial}/>] as [string,ReactNode]]:[]),
   ])}
   {wantsIndex&&<AnalysisNumber label={tool==='分析'?'指定项下标':'下标 n'} value={target} onChange={setTarget}
    min={first} max={finiteLength!==undefined?finiteLength-1:Math.max(50,Number(target)||0)}
    error={indexError?`请输入不小于 ${first} 的整数。`:undefined}/>}
   {tool==='分析'&&<output className="sequence-value math">{displayTerm(target)} = {answer(value.result?.term)}</output>}
   {tool==='Tn'&&<><div className="analysis-symbolic math">Tₙ = ∏ₖ₌{first===1?'₁':'₀'}ⁿ {displayTerm('k')}</div><output className="sequence-value math">T({target}) = {answer(value.result?.product)}</output></>}
   {tool==='区间求和'&&<>
    <div className="module-fields"><AnalysisField label="求和起点" value={lower} onChange={setLower}/><AnalysisField label="求和终点" value={upper} onChange={setUpper}/></div>
    <output className="sequence-value math">Σ（{lower} 至 {numericUpper}）= {answer(value.result?.sum)}</output>
    {property?.sumFormula&&rows([['部分和公式',<EquationMath text={property.sumFormula}/>]])}
   </>}
   {tool==='候选规律'&&candidate}
  </section>}
 </>;
}
