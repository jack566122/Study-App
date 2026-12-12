import {useRef} from 'react';
import {GeometryEquationRows} from './GeometryEquationRows';
import {Plus,Trash2} from 'lucide-react';
import {AnalysisField} from './AnalysisControls';
import {ThemeSelect} from './ThemeSelect';
import {defaultMotion,readMotion,type MotionDefinition} from '../geometryMotion';
import type {Dimension} from '../moduleCatalog';

export function GeometryMotionInput({value,dimension,onChange,onEdit}:{value:string;dimension:Dimension;onChange:(value:string)=>void;onEdit:(input:HTMLInputElement)=>void}){
 const definition=readMotion(value);
 const drafts=useRef<Partial<Record<MotionDefinition['mode'],MotionDefinition>>>({});
 const update=(next:MotionDefinition)=>onChange(JSON.stringify(next));
 const field=(label:string,value:string,onChange:(value:string)=>void)=><AnalysisField label={label} value={value} onChange={onChange} onEdit={onEdit} math standardNotation/>;
 function select(mode:MotionDefinition['mode']){
  drafts.current[definition.mode]=definition;
  const fallback:MotionDefinition=mode==='parametric'?{mode,coordinates:dimension==='3d'?['','','']:['',''],lower:'0',upper:'2*pi',conditions:[]}:defaultMotion(dimension);
  update(drafts.current[mode]??fallback);
 }
 const rows=(key:'equations'|'conditions')=>definition.mode!=='object'&&(key==='conditions'||definition.mode==='equation')&&
  (key==='conditions'?definition.conditions:definition.mode==='equation'?definition.equations:[]).map((row,index)=><div className="geometry-motion-row" key={row.id}>
   {field(`${key==='equations'?'轨迹方程':'轨迹约束'} ${index+1}`,row.expression,text=>{
    if(definition.mode==='equation')update({...definition,[key]:definition[key].map(item=>item.id===row.id?{...item,expression:text}:item)});
    else if(definition.mode==='parametric')update({...definition,conditions:definition.conditions.map(item=>item.id===row.id?{...item,expression:text}:item)});
   })}
   <button type="button" className="geometry-icon" aria-label={`删除${key==='equations'?'轨迹方程':'轨迹约束'} ${index+1}`} disabled={key==='equations'&&definition.mode==='equation'&&definition.equations.length===1}
    onClick={()=>{if(definition.mode==='equation')update({...definition,[key]:definition[key].filter(item=>item.id!==row.id)});else if(definition.mode==='parametric')update({...definition,conditions:definition.conditions.filter(item=>item.id!==row.id)});}}><Trash2 size={15}/></button>
  </div>);
 return <section className="geometry-motion-input" aria-label="动点轨迹输入">
  <div className="geometry-inline-heading"><strong>运动轨迹</strong><ThemeSelect label="轨迹输入方式" value={definition.mode} onChange={value=>select(value as MotionDefinition['mode'])} topLayer
   options={[{value:'equation',label:'函数 / 方程'},{value:'parametric',label:'参数方程'},...(definition.mode==='object'?[{value:'object',label:'已有图形'}]:[])]}/></div>
  {definition.mode==='object'?<p>沿 {definition.name} 运动</p>:<>
   {definition.mode==='equation'?<GeometryEquationRows value={definition} onChange={rows=>update({...definition,...rows})} onEdit={onEdit} equationLabel="轨迹方程" conditionLabel="轨迹约束" addLabel="添加轨迹输入项"/>:<>
    {definition.coordinates.map((value,i)=><div key={i}>{field(`${'xyz'[i]}(t)`,value,text=>update({...definition,coordinates:definition.coordinates.map((old,index)=>index===i?text:old)}))}</div>)}
    <div className="module-fields">{field('参数下限',definition.lower,lower=>update({...definition,lower}))}{field('参数上限',definition.upper,upper=>update({...definition,upper}))}</div>
   </>}
   {definition.mode==='parametric'&&<>{rows('conditions')}<div className="integral-add-menu"><button type="button" aria-label="添加轨迹输入项" onClick={()=>update({...definition,conditions:[...definition.conditions,{id:crypto.randomUUID(),expression:''}]})}><Plus size={18}/></button></div></>}
  </>}
 </section>;
}
