import {ChevronUp,Plus,Trash2} from 'lucide-react';
import {useLayoutEffect,useRef,useState} from 'react';
import {ThemeSelect} from './ThemeSelect';
import {FormulaEditor} from './FormulaEditor';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {evaluate} from '../math';
import {freeVariables} from '../expression';
import {validatePlot} from '../plotRuntime';
import type {PlotDefinition,PiecewiseBranch} from '../plotTypes';
import type {Formula,MathObject,View} from '../model';
export type {PiecewiseBranch} from '../plotTypes';
export function PlotFunctionInput({object,view,onClose,onSave,workspaceHidden,onRestoreWorkspace}:{object?:MathObject;workspaceHidden?:boolean;onRestoreWorkspace?:()=>void;view:View;onClose:()=>void;onSave:(expression:string,formula:Formula,plot?:PlotDefinition)=>void}){
 const p=object?.plot,pieceLabel=view==='3d'?'分段平面':'分段函数';
 const [kind,setKind]=useState(p?.kind==='piecewise'?pieceLabel:p?.kind==='parametric'?'参数方程':'表达式');
 const [surface,setSurface]=useState(p?.kind==='parametric'&&p.variables.length===2);
 const [branches,setBranches]=useState<PiecewiseBranch[]>(p?.kind==='piecewise'?structuredClone(p.branches):[{expression:'',domain:''}]);
 const [values,setValues]=useState<Record<string,string>>(()=>p?.kind==='parametric'?{x:p.expressions[0],y:p.expressions[1],z:p.expressions[2]??'',lo:String(p.ranges[0][0]),hi:String(p.ranges[0][1]),lo2:String(p.ranges[1]?.[0]??0),hi2:String(p.ranges[1]?.[1]??6.283185307)}:{x:'',y:'',z:'',lo:'0',hi:'2*pi',lo2:'0',hi2:'2*pi'});
 const [polarRange,setPolarRange]=useState(p?.kind==='polar'?p.range.map(String):['0','2*pi']);
 const [message,setMessage]=useState('');const keyboard=useInlineFormulaKeyboard(true);const inputs=useRef(new Map<string,HTMLInputElement>());
 const piecewise=kind===pieceLabel,special=kind!=='表达式';
 useLayoutEffect(()=>{
  if(special&&!keyboard.field)inputs.current.get(piecewise?'e0':'x')?.click();
 },[special,kind]);
 const coordinates=view==='3d'?['x','y','z']:['x','y'];
 const fields=piecewise?branches.flatMap((b,i)=>[{key:`e${i}`,label:`分支 ${i+1} 表达式`,value:b.expression,placeholder:'输入表达式'},{key:`d${i}`,label:`分支 ${i+1} 定义域`,value:b.domain,placeholder:'输入定义域'}]):coordinates.map(c=>({key:c,label:`${c}(${surface?'u,v':'t'})`,value:values[c]??'',placeholder:''}));
 function setValue(key:string,value:string){setMessage('');if(/^[ed]\d+$/.test(key)){const i=Number(key.slice(1));setBranches(old=>old.map((b,j)=>j===i?{...b,[key[0]==='e'?'expression':'domain']:value}:b));}else setValues(old=>({...old,[key]:value}));}
 function advance(target:HTMLInputElement){
  const next=fields[fields.findIndex(field=>field.key===target.dataset.field)+1];
  const input=next&&inputs.current.get(next.key);
  if(input)keyboard.open(input);else keyboard.close();
 }
 function number(s:string){if(freeVariables(s,[]).length)throw Error('参数范围请使用数值或 pi');const n=evaluate(s,0);if(!Number.isFinite(n))throw Error('请输入有限范围');return n;}
 function save(expression:string,formula:Formula,plot?:PlotDefinition){try{const value=plot??(view==='polar'?{kind:'polar' as const,range:polarRange.map(number) as [number,number]}:undefined);validatePlot({id:'draft',name:'f',expression,plot:value,color:'#587bea',visible:true,parameters:object?.parameters},view);onSave(expression,formula,value);}catch(e){setMessage((e as Error).message);}}
 function complete(){
  const missing=fields.find(f=>!f.value.trim());if(missing){setMessage('请填写'+missing.label);inputs.current.get(missing.key)?.focus();return;}
  try{const plot:PlotDefinition=piecewise?{kind:'piecewise',branches}:{kind:'parametric',expressions:coordinates.map(c=>values[c]),variables:surface?['u','v']:['t'],ranges:[[number(values.lo),number(values.hi)],...(surface?[[number(values.lo2),number(values.hi2)] as [number,number]]:[])]};save(piecewise?pieceLabel:'参数方程',{kind:'slot',value:piecewise?pieceLabel:'参数方程'},plot);}catch(e){setMessage((e as Error).message);}
 }
 const input=(field:typeof fields[number])=><label key={field.key} className="module-field"><span>{field.label}</span><FormulaFieldDisplay value={field.value} keepNotation><input inputMode="none" className="math" ref={el=>{if(el)inputs.current.set(field.key,el);else inputs.current.delete(field.key);}} data-field={field.key} aria-label={field.label} value={field.value} placeholder={field.placeholder} onClick={e=>keyboard.open(e.currentTarget)} onChange={e=>setValue(field.key,e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();keyboard.open(e.currentTarget);}}} autoComplete="off" spellCheck={false}/></FormulaFieldDisplay></label>;
 return <><div className="plot-input-type">{workspaceHidden&&<button className="portrait-input-restore" aria-label="展开工作区" onClick={onRestoreWorkspace}><ChevronUp size={21}/></button>}{view==='polar'?<span>极坐标 · r(θ)</span>:<ThemeSelect topLayer label="添加函数的输入形式" value={kind} options={['表达式','参数方程',pieceLabel].map(v=>({value:v,label:v}))} onChange={v=>{keyboard.close();setKind(v);setMessage('');}}/>}</div>
 {special&&<div className="plot-special-input">{piecewise?<>{branches.map((_,i)=><fieldset className="piecewise-branch" key={i}><legend>分支 {i+1}</legend>{fields.slice(i*2,i*2+2).map(input)}{branches.length>1&&<button aria-label={`删除分支 ${i+1}`} onClick={()=>{keyboard.close();setBranches(old=>old.filter((_,j)=>i!==j));}}><Trash2 size={13}/></button>}</fieldset>)}<button className="add-piecewise-branch" disabled={branches.length>=30} onClick={()=>setBranches(old=>[...old,{expression:'',domain:''}])}><Plus size={15}/>添加分支</button></>:<>{view==='3d'&&<ThemeSelect topLayer label="参数方程对象" value={surface?'surface':'curve'} options={[{value:'curve',label:'空间曲线 · t'},{value:'surface',label:'参数曲面 · u,v'}]} onChange={v=>{setSurface(v==='surface');setMessage('');}}/>}{fields.map(input)}{(surface?['u','v']:['t']).map((v,i)=><div className="plot-range-fields" key={v}>{['下限','上限'].map((label,j)=><label key={j}><span>{v} {label}</span><input aria-label={`${v} ${label}`} value={values[(j?'hi':'lo')+(i?'2':'')]} onChange={e=>setValue((j?'hi':'lo')+(i?'2':''),e.target.value)}/></label>)}</div>)}</>}<button className="primary complete-piecewise" onClick={complete}>完成</button></div>}
 {view==='polar'&&<div className="plot-range-fields">{['θ 下限','θ 上限'].map((label,i)=><label key={label}><span>{label}</span><input aria-label={label} value={polarRange[i]} onChange={e=>setPolarRange(old=>old.map((s,j)=>j===i?e.target.value:s))}/></label>)}</div>}
 {message&&<p className="plot-input-error" role="alert">{message}</p>}
 {special?keyboard.render({view,onConfirm:advance,confirmLabel:'确认当前方框',onClose}):<FormulaEditor key="expression" inline view={view} validation="draft" object={object} onClose={onClose} onSave={save}/>}
 </>;
}
