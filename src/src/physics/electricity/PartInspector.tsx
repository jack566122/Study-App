import {useEffect,useId,useState} from 'react';
import {Activity,Copy,RotateCw,Trash2,X} from 'lucide-react';
import {PhysicsParameterInput} from '../PhysicsParameterKeyboard';
import {parameterValue,type ParameterDrafts} from '../parameterValue';
import {compileExpression} from '../mechanics/fieldExpressions';
import {isSource,labels,partLabel,type Part} from './model';
import type {Solution} from './solver';
import {engineering} from './traces';

type Param={key:string;label:string;unit?:string;positive?:boolean;min?:number;max?:number;live?:boolean};
function parameters(part:Part):Param[] {
  const kind=part.kind;
  if(isSource(kind)) {
    const unit=kind==='current'?'A':'V';
    const wave=part.p.wave;
    return [
      ...(wave!=='custom'?[{key:'value',label:wave==='dc'?'设定值':'峰值',unit,live:true}]:[]),
      ...(!['dc','custom'].includes(String(wave))?[{key:'frequency',label:'频率',unit:'Hz',positive:true,live:true},
        {key:'offset',label:'直流偏置',unit,live:true}]:[]),
      ...(wave==='square'||wave==='pulse'?[{key:'duty',label:'占空比',min:0,max:1,live:true}]:[]),
      {key:'acAmplitude',label:'小信号幅值',unit,min:0,live:true},{key:'phase',label:'相位',unit:'°',live:true},
    ];
  }
  if(['resistor','pot','lamp'].includes(kind)) return [{key:'value',label:kind==='pot'?'总电阻':kind==='lamp'?'额定等效电阻':'电阻',unit:'Ω',positive:true}];
  if(kind==='capacitor') return [{key:'value',label:'电容量',unit:'F',positive:true},{key:'initial',label:'初始电压',unit:'V'}];
  if(kind==='inductor') return [{key:'value',label:'电感量',unit:'H',positive:true},{key:'initial',label:'初始电流',unit:'A'}];
  if(kind==='diode'||kind==='zener') return [
    ...(kind==='zener'?[{key:'value',label:'反向击穿电压',unit:'V',positive:true}]:[]),
    {key:kind==='diode'?'value':'is',label:'饱和电流',unit:'A',positive:true},{key:'ideality',label:'理想因子',positive:true}];
  if(kind==='npn'||kind==='pnp') return [{key:'value',label:'正向电流增益 β',positive:true},{key:'is',label:'饱和电流',unit:'A',positive:true}];
  if(kind==='nmos'||kind==='pmos') return [{key:'value',label:'跨导参数 K',unit:'A/V²',positive:true},{key:'threshold',label:'阈值电压绝对值',unit:'V',min:0}];
  return [];
}
function Numeric({field,value,disabled,onSave}:{field:Param;value:number|string;disabled:boolean;onSave:(n:number)=>void}) {
  const [draft,setDraft]=useState(String(value)),[error,setError]=useState('');
  const id=useId();
  useEffect(()=>{setDraft(String(value));setError('');},[value]);
  function apply(expression:string,parameters?:ParameterDrafts) {
    let n:number;
    try {n=parameterValue(expression,parameters);}
    catch(e) {return (e as Error).message;}
    if(field.positive&&n<=0||n<(field.min??-Infinity)||n>(field.max??Infinity)) {
      return field.positive?'请输入大于零的有限数值':'数值超出范围';
    }
    setError('');setDraft(String(n));if(n!==value)onSave(n);
  }
  return <div className="el-number"><label htmlFor={id}>{field.label}{field.unit&&<small>{field.unit}</small>}</label>
    <PhysicsParameterInput id={id} type="text" label={field.label} unit={field.unit} numeric onApply={apply}
      aria-label={field.label} aria-invalid={!!error||undefined}
      value={draft} disabled={disabled} onChange={e=>setDraft(e.target.value)}
      onBlur={()=>{if(draft!==String(value))setError(apply(draft)??'');}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>
    {error&&<small role="alert">{error}</small>}</div>;
}
const waveNames={dc:'恒定',sine:'正弦波',square:'方波',triangle:'三角波',pulse:'脉冲',custom:'自定义函数'};
const units={voltage:'V',current:'A',power:'W',energy:'J'} as const;
const quantityNames={voltage:'电压',current:'电流',power:'功率',energy:'储能'} as const;
export function PartInspector({part,count,wire,locked,solution,onPatch,onRotate,onCopy,onDelete,onClose,onGraph}:{
  part?:Part;count:number;wire:boolean;locked:boolean;solution?:Solution;onPatch:(p:Part['p'])=>void;
  onRotate:()=>void;onCopy:()=>void;onDelete:()=>void;onClose:()=>void;onGraph:()=>void;
}) {
  const [error,setError]=useState('');
  const expression=String(part?.p.expression??'');
  const [draft,setDraft]=useState(expression);
  useEffect(()=>{setDraft(expression);setError('');},[part?.id,expression]);
  function saveExpression(s:string) {
    try {
      if(/\b[xy]\b/i.test(s)) throw new Error('信号函数的自变量为 t');
      compileExpression(s);
      setDraft(s);if(s!==expression)onPatch({expression:s});setError('');
    } catch(e) {return (e as Error).message;}
  }
  const reading=part&&solution?.parts[part.id];
  const switching=part&&['spst','spdt','button'].includes(part.kind);
  return <aside className="el-sheet el-inspector" aria-label="元件编辑">
      <header><h2>{part?<><b>{partLabel(part)}</b> {labels[part.kind]}</>:wire?'导线':'已选择 '+count+' 项'}</h2>
        <button className="el-close" onClick={onClose} aria-label="关闭元件面板"><X size={18}/></button></header>
      <div className="el-inspector-body">
        {part&&<>
          {isSource(part.kind)&&<label className="el-number"><span>信号波形</span><select aria-label="信号波形" value={part.p.wave}
            onChange={e=>onPatch({wave:e.target.value})}>{Object.entries(waveNames).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
          {isSource(part.kind)&&part.p.wave==='custom'&&<div className="el-expression">
            <label htmlFor="el-wave">时间函数 f(t) · {part.kind==='current'?'A':'V'}</label><div>
              <PhysicsParameterInput id="el-wave" type="text" label="信号函数" value={draft} onApply={saveExpression}
                onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(draft!==expression)setError(saveExpression(draft)??'');}}
                onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/></div></div>}
          {parameters(part).map(f=><Numeric key={f.key} field={f} value={part.p[f.key]} disabled={locked&&!f.live} onSave={n=>onPatch({[f.key]:n})}/>)}
          {error&&<p role="alert">{error}</p>}
          {part.kind==='pot'&&<label className="el-number"><span>滑片位置 <small>{Math.round(Number(part.p.position)*100)}%</small></span>
            <input aria-label="滑片位置" type="range" min="0" max="1" step=".001" value={part.p.position} onChange={e=>onPatch({position:+e.target.value})}/></label>}
          {switching&&(part.kind==='button'?<button className="el-momentary"
            onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);onPatch({closed:1});}}
            onPointerUp={()=>onPatch({closed:0})} onPointerCancel={()=>onPatch({closed:0})}
            onKeyDown={e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();onPatch({closed:1});}}}
            onKeyUp={e=>{if([' ','Enter'].includes(e.key))onPatch({closed:0});}} onBlur={()=>{if(part.p.closed)onPatch({closed:0});}}>按住接通</button>:
            <button aria-pressed={!!part.p.closed} onClick={()=>onPatch({closed:part.p.closed?0:1})}>
              {part.kind==='spdt'?('连接触点 '+(part.p.closed?'B':'A')):(part.p.closed?'开关已闭合':'开关已断开')}</button>)}
          {reading&&<dl className="el-reading">
            {(Object.keys(units) as (keyof typeof units)[]).map(k=>reading[k]!==undefined&&<div key={k}><dt>{quantityNames[k]}</dt>
              <dd>{engineering(reading[k]!,units[k],6)}</dd></div>)}</dl>}
        </>}
        <div className="el-actions">
          {part&&<button onClick={onGraph}><Activity size={15}/>测量</button>}
          {!locked&&<>{!wire&&<><button onClick={onRotate}><RotateCw size={15}/>旋转</button><button onClick={onCopy}><Copy size={15}/>复制</button></>}
          <button onClick={onDelete}><Trash2 size={15}/>删除</button></>}
        </div>
      </div>
    </aside>;
}
