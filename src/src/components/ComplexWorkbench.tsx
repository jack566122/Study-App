import {useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {ChevronDown,ChevronUp,Plus,Trash2} from 'lucide-react';
import {AnalysisField,AnalysisNumber} from './AnalysisControls';
import {CornerMathField,InputCornerSelect} from './InputCorner';
import {LiquidGlassButton} from './LiquidGlass';
import {EquationMath} from './EquationMath';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {ComplexPlane,type PlaneCircleRegion,type PlaneMark} from './ComplexPlane';
import {algebraicText,compileComplex,isFiniteComplex,type ComplexEnvironment} from '../complexExpression';
import {compileMappingObject} from '../complexMapping';
import {compileMappingDefinition,type MappingDefinition} from '../complexMappingDefinition';
import {mappedCircle,type MappingCircle} from '../complexImageRegion';
import type {RegionAnalysis} from '../complexRegionAlgebra';
import {structuredFormula} from '../structuredFormula';
import type {Formula} from '../model';
import {complex} from '../expansionComplex';
import {hueColor} from '../functionColor';
import {useTheme} from '../ThemeContext';
import type {ComplexValue} from '../expansionModel';
import '../complex-plane.css';

type Values=Record<string,string>;
type Keyboard=ReturnType<typeof useInlineFormulaKeyboard>;
const modes=['复数与区域','函数映射'] as const;
const modeOptions=modes.map(value=>({value,label:value}));
type Mode=typeof modes[number];
type ModePanelProps={keyboard:Keyboard;modeSelector:ReactNode;inputHidden:boolean};
const makeCompiler=(source:string)=>{
 if(!source.trim())return {program:undefined,error:''};
 try{return {program:compileComplex(source),error:''};}
 catch(error){return {program:undefined,error:(error as Error).message};}
};
type Program=ReturnType<typeof compileComplex>;
const namesOf=(program:Program|undefined)=>program?.names??[];
const MathLine=({text}:{text:string})=><EquationMath className="math" text={text} named/>;
const environment=(names:string[],values:Values):ComplexEnvironment=>Object.fromEntries(names.map(name=>[name,complex((values[name]??'1').trim()?Number(values[name]??1):NaN)]));
const paramsValid=(env:ComplexEnvironment)=>Object.values(env).every(isFiniteComplex);

function Parameters({names,values,onChange,initiallyOpen,inline=false}:{names:string[];values:Values;onChange:(name:string,value:string)=>void;initiallyOpen?:boolean;inline?:boolean}){
 if(!names.length)return null;
 if(inline)return <div className="complex-inline-parameters">{names.map(name=><AnalysisNumber key={name} label={'参数 '+name} value={values[name]??'1'}
  onChange={value=>onChange(name,value)} min={-5} max={5} step={.05}/>)}</div>;
 return <details className="analysis-parameters complex-parameters" open={initiallyOpen}>
  <summary>参数 · {names.join('、')}</summary>
  <div className="module-fields">{names.map(name=><AnalysisNumber key={name} label={'参数 '+name} value={values[name]??'1'}
   onChange={value=>onChange(name,value)} min={-5} max={5} step={.05}/>)}</div>
 </details>;
}

type ComplexElement={id:number;source:string;program?:ReturnType<typeof compileMappingObject>;error?:string};
const elementLabel=(id:number)=>`复数或区域 ${id}`;

function ComplexPlot({keyboard,modeSelector,inputHidden}:ModePanelProps){
 const [entries,setEntries]=useState<ComplexElement[]>([]);
 const [parameters,setParameters]=useState<Values>({});
 const theme=useTheme(),nextId=useRef(1),pendingEntry=useRef<number|null>(null);
 const panel=useRef<HTMLElement>(null);
 useLayoutEffect(()=>{
  if(pendingEntry.current===null)return;
  const input=panel.current?.querySelector<HTMLInputElement>(`[data-complex-entry="${pendingEntry.current}"] input.math`);
  pendingEntry.current=null;
  if(input)keyboard.open(input);
 },[entries,keyboard]);

 function addElement(){
  const id=nextId.current++;
  pendingEntry.current=id;
  setEntries(old=>[...old,{id,source:''}]);
 }
 function editElement(id:number,source:string){
  const entry:ComplexElement={id,source};
  if(source.trim()){
   try{entry.program=compileMappingObject(source,true);}
   catch(error){entry.error=(error as Error).message;}
  }
  setEntries(old=>old.map(item=>item.id===id?entry:item));
 }
 function removeElement(id:number){
  if(keyboard.fieldLabel===elementLabel(id))keyboard.close();
  setEntries(old=>old.filter(entry=>entry.id!==id));
 }

 const names=[...new Set(entries.flatMap(entry=>entry.program?.names??[]))].sort();
 const env=environment(names,parameters);
 const marks:PlaneMark[]=[],regions:PlaneCircleRegion[]=[];
 const rows=entries.map(entry=>{
  const id=String(entry.id),color=hueColor((218+(entry.id-1)*137.508)%360,theme);
  const label='z'+id.replace(/\d/g,digit=>'₀₁₂₃₄₅₆₇₈₉'[Number(digit)]);
  let error=entry.error;
  if(entry.program){
   try{
    const shape=entry.program.evaluate(env);
    if(entry.program.relation)regions.push({id,color,center:shape.center,radius:shape.width/2,relation:entry.program.relation});
    else marks.push({id,label,color,value:shape.center,vector:true});
   }catch(reason){error=(reason as Error).message;}
  }
  return {...entry,label,color,error};
 });
 return <div className="complex-plot">
  <ComplexPlane title="复平面图" marks={marks} regions={regions}/>
  <section ref={panel} id="complex-plot-input" className="complex-input-panel" aria-label="复数或区域输入" hidden={inputHidden}>
   <div className="input-corner-header">
    <LiquidGlassButton className="complex-add-element" aria-label="添加元素" title="添加元素" onClick={addElement}><Plus size={20}/></LiquidGlassButton>
    {modeSelector}
   </div>
   <ol className="complex-element-list" aria-label="复平面元素">
    {rows.map(({id,source,label,color,error})=><li className="complex-element" data-complex-entry={id} key={id}>
     <span className="complex-element-label math" style={{color}} aria-hidden="true">{label}</span>
     <AnalysisField math label={elementLabel(id)} value={source} onChange={value=>editElement(id,value)} onEdit={keyboard.open}
      placeholder="输入复数、方程或不等式" error={error}/>
     <button className="analysis-icon complex-remove-element" type="button" aria-label={`删除元素 ${id}`} title="删除元素" onClick={()=>removeElement(id)}>
      <Trash2 size={16}/>
     </button>
    </li>)}
   </ol>
   <Parameters names={names} values={parameters} onChange={(name,value)=>setParameters(old=>({...old,[name]:value}))} initiallyOpen/>
  </section>
 </div>;
}

function MappingDefinitionInput({value,onChange,errors,keyboard,parameters,onParameter}:{value:MappingDefinition;onChange:(value:MappingDefinition)=>void;errors:Record<string,string>;keyboard:Keyboard;parameters:Values;onParameter:(name:string,value:string)=>void}){
 const pending=useRef<string|null>(null),root=useRef<HTMLElement>(null);
 const entries=useMemo(()=>[...value.equations,...value.constraints].map(row=>({
  row,names:compileMappingDefinition({equations:[row],constraints:[]}).names,
 })),[value]);
 const update=(equations:MappingDefinition['equations'])=>onChange({equations,constraints:[]});
 useLayoutEffect(()=>{
  if(!pending.current)return;
  const input=root.current?.querySelector<HTMLInputElement>(`[data-mapping-row="${pending.current}"] input`);
  if(input){pending.current=null;input.focus({preventScroll:true});input.scrollIntoView({block:'nearest'});keyboard.open(input);}
 },[value,keyboard]);
 const add=()=>{const id=crypto.randomUUID();pending.current=id;update([...entries.map(({row})=>row),{id,expression:''}]);};
 return <section ref={root} className="complex-mapping-definition" aria-label="原像定义">
  <div className="complex-definition-header"><span>原像</span></div>
  {entries.map(({row,names},index)=>{
   const label=index===0?'原像 z':`原像输入 ${index+1}`;
   return <div className="complex-definition-row" data-mapping-row={row.id} key={row.id}>
    <AnalysisField math label={label} value={row.expression} placeholder="输入原像方程、不等式或约束"
     onChange={expression=>update(entries.map(({row:item})=>item.id===row.id?{...item,expression}:item))} onEdit={keyboard.open} error={errors[row.id]}/>
    <button type="button" className="analysis-icon" aria-label={`删除${label}`} title="删除输入项" disabled={entries.length===1}
     onClick={()=>{keyboard.close();update(entries.map(({row})=>row).filter(item=>item.id!==row.id));}}><Trash2 size={16}/></button>
    <Parameters inline names={names} values={parameters} onChange={onParameter}/>
   </div>;
  })}
  <div className="complex-definition-add"><LiquidGlassButton aria-label="添加原像输入项" title="添加表达式" onClick={add}><Plus size={18}/></LiquidGlassButton></div>
 </section>;
}

const mappingStatusEmpty={empty:false,error:undefined as string|undefined,analysis:undefined as RegionAnalysis|undefined};

function MappingRegionAnalysis({analysis}:{analysis:RegionAnalysis}){
 const [open,setOpen]=useState(false),[stepsOpen,setStepsOpen]=useState(false);
 return <details className="complex-region-analysis" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>{analysis.kind==='exact'?'像域表达式':'数值近似像域'}</summary>
  {open&&<>
   {analysis.inequalities.map((expression,i)=><MathLine key={i} text={expression}/>)}
   <details onToggle={event=>{event.stopPropagation();setStepsOpen(event.currentTarget.open);}}>
    <summary>变换过程</summary>
    {stepsOpen&&analysis.steps.map((expression,i)=><MathLine key={i} text={expression}/>)}
   </details>
  </>}
 </details>;
}

function Mapping({keyboard,modeSelector,inputHidden,active}:ModePanelProps&{active:boolean}){
 const [source,setSource]=useState('');
 const [definition,setDefinition]=useState<MappingDefinition>({equations:[{id:'1',expression:''}],constraints:[]});
 const [definitionRevision,setDefinitionRevision]=useState(0);
 const [parameters,setParameters]=useState<Values>({});
 const [status,setStatus]=useState<{empty:boolean;error:string|undefined;analysis?:RegionAnalysis}>(mappingStatusEmpty);
 const objectSource=definition.equations[0].expression;
 const hasDefinition=[...definition.equations,...definition.constraints].some(row=>row.expression.trim());
 const formula=useMemo(()=>makeCompiler(source),[source]);
 const notation=useMemo(()=>{
  const symbols=(formula:Formula):Formula=>formula.kind==='slot'?
   {...formula,value:formula.value.replace(/\bpi\b/g,'π').replace(/\*/g,'·')}:
   {...formula,children:formula.children.map(symbols)};
  return symbols(structuredFormula(source.replace(/π/g,'(pi)')));
 },[source]);
 const single=definition.equations.length===1&&!definition.constraints.length;
 const object=useMemo(()=>{
  if(single&&objectSource.trim())try{return compileMappingObject(objectSource,true);}catch{/* General relations use the definition parser. */}
 },[single,objectSource]);
 const definitionProgram=useMemo(()=>compileMappingDefinition(definition),[definition]);
 const namesOfFunction=namesOf(formula.program).filter(name=>name!=='z');
 const names=[...new Set([...namesOfFunction,...(object?.names??definitionProgram.names)])].sort();
 const config=JSON.stringify(names.map(name=>[name,parameters[name]??'1']));
 const env=useMemo(()=>{
  const activeValues:Values=Object.fromEntries(JSON.parse(config));
  return environment(Object.keys(activeValues),activeValues);
 },[config]);
 const changeParameter=(name:string,value:string)=>setParameters(old=>({...old,[name]:value}));
 const typed=useMemo(()=>{
  if(!object)return;
  try{return {shape:object.evaluate(env),error:undefined};}
  catch(error){return {shape:undefined,error:(error as Error).message};}
 },[object,env]);
 const shape=typed?.shape;
 const point=shape?.kind==='point'?shape.center:undefined;
 const sourceCircle=useMemo<MappingCircle|undefined>(()=>shape&&object?.relation?
  {center:shape.center,radius:shape.width/2,relation:object.relation}:undefined,[shape,object]);
 const imageCircle=useMemo(()=>sourceCircle&&formula.program&&paramsValid(env)?
  mappedCircle(sourceCircle,formula.program,env):undefined,[sourceCircle,formula.program,env]);
 const image=point&&paramsValid(env)?formula.program?.evaluate({...env,z:point}).value:undefined;
 const hasImage=image&&isFiniteComplex(image);
 const moveCenter=object?(center:ComplexValue)=>{
  const expression=object.relocate(center);
  setDefinition(old=>({...old,equations:old.equations.map((row,i)=>i?row:{...row,expression})}));
 }:undefined;
 const marks:PlaneMark[]=point?[
  ...(hasImage?[{id:'image',value:image,label:'w',vector:true,tone:'image' as const}]:[]),
  {id:'source',value:point,label:'z',vector:true,tone:'source',onDrag:moveCenter},
 ]:[];
 const drawInWorker=active&&hasDefinition&&!point&&!typed?.error&&!Object.keys(definitionProgram.errors).length&&
  (!sourceCircle||!!formula.program&&paramsValid(env)&&!imageCircle);
 // Geometry dragging can reuse the last sampled frame while it updates.
 // Edits to the equations or the mapping function invalidate that frame.
 const drawing=useMemo(()=>drawInWorker?{source,definition,definitionRevision,environment:env}:undefined,[drawInWorker,source,definition,definitionRevision,env]);
 const displayedStatus=drawing?status:mappingStatusEmpty;
 return <div className="complex-mapping">
  <ComplexPlane title="映射图" marks={marks} mapping mappingInput={drawing} sourceCircle={sourceCircle} imageCircle={imageCircle} onMappingStatus={setStatus} pathCenter={shape?.center}
   onPathDrag={shape&&shape.kind!=='point'?moveCenter:undefined}/>
  <section id="complex-mapping-input" className="complex-input-panel" aria-label="映射设置" hidden={inputHidden}>
   <CornerMathField inlineKeyboard label="映射函数 w = f(z)" value={source} notation={notation} onChange={setSource} onEdit={keyboard.open}
    prefix={<span className="math complex-function-prefix" aria-hidden="true">w =</span>}
    corner={modeSelector}/>
   <Parameters inline names={namesOfFunction} values={parameters} onChange={changeParameter}/>
   <MappingDefinitionInput value={definition} onChange={next=>{setDefinition(next);setDefinitionRevision(n=>n+1);}}
    errors={hasDefinition?{...definitionProgram.errors,...(typed?.error?{[definition.equations[0].id]:typed.error}:{})}:{}} keyboard={keyboard}
    parameters={parameters} onParameter={changeParameter}/>
   {displayedStatus.analysis&&<MappingRegionAnalysis analysis={displayedStatus.analysis}/>}
   {displayedStatus.error&&<p role="status" className="analysis-field-error">{displayedStatus.error}</p>}
   {displayedStatus.empty&&<p role="status" className="complex-definition-note">当前视野内没有满足各行条件的原像。</p>}
   {(formula.error||!paramsValid(env))&&
    <p role="status" className="complex-mapping-value">{formula.error||'请输入有限的参数值。'}</p>}
   {source.trim()&&!formula.error&&point&&<output className="complex-mapping-value" aria-label="像点结果">
    <MathLine text={'z='+algebraicText(point)}/><span aria-hidden="true">→</span>{hasImage?<MathLine text={'w≈'+algebraicText(image)}/>:<span>w 未定义</span>}
   </output>}
  </section>
 </div>;
}

export function ComplexWorkbench({active}:{active:boolean}){
 const [mode,setMode]=useState<Mode>(modes[0]);
 const [inputHidden,setInputHidden]=useState(false);
 const keyboard=useInlineFormulaKeyboard(active);
 const root=useRef<HTMLElement>(null);
 const restoreModeFocus=useRef(false);
 useLayoutEffect(()=>{
  if(!restoreModeFocus.current)return;
  restoreModeFocus.current=false;
  root.current?.querySelector<HTMLButtonElement>('.complex-mode-panel:not([hidden]) [aria-label="复平面模式"]')?.focus({preventScroll:true});
 },[mode]);
 const selectMode=(value:string)=>{
  if(value===mode)return;
  keyboard.close();
  restoreModeFocus.current=true;
  setMode(value as Mode);
 };
 function toggleInput(){
  keyboard.close();
  root.current?.closest('.module-host')?.scrollTo(0,0);
  setInputHidden(hidden=>!hidden);
 }
 const modeSelector=<InputCornerSelect topLayer label="复平面模式" value={mode} options={modeOptions} onChange={selectMode}/>;
 const inputAction=inputHidden?'展开输入区':'收起输入区';
 return <section ref={root} className="complex-workbench" aria-label="复平面工作区" data-input-hidden={inputHidden}>
  <div className="complex-mode-panel" hidden={mode!==modes[0]}><ComplexPlot keyboard={keyboard} modeSelector={modeSelector} inputHidden={inputHidden}/></div>
  <div className="complex-mode-panel" hidden={mode!==modes[1]}><Mapping active={active&&mode===modes[1]} keyboard={keyboard} modeSelector={modeSelector} inputHidden={inputHidden}/></div>
  <LiquidGlassButton className="complex-input-toggle" title={inputAction} aria-label={inputAction} aria-expanded={!inputHidden}
   aria-controls={mode===modes[0]?'complex-plot-input':'complex-mapping-input'} onClick={toggleInput}>
   {inputHidden?<ChevronUp size={21}/>:<ChevronDown size={21}/>}
  </LiquidGlassButton>
  {keyboard.render({keyboardLayout:'complex',className:'complex-keyboard'})}
 </section>;
}
