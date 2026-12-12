import {useId,useRef} from 'react';
import {Plus,Trash2} from 'lucide-react';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import {updateGeometryInput,type GeometryInputRows} from '../geometryInputRows';

export function GeometryEquationRows({value,onChange,onEdit,equationLabel,conditionLabel,addLabel}:{value:GeometryInputRows;onChange:(rows:GeometryInputRows)=>void;onEdit:(input:HTMLInputElement)=>void;equationLabel:string;conditionLabel:string;addLabel:string}){
 const prefix=useId(),order=useRef(new Map<string,number>());
 const rows=[...value.equations,...value.conditions];
 for(const row of rows)if(!order.current.has(row.id))order.current.set(row.id,order.current.size);
 rows.sort((a,b)=>order.current.get(a.id)!-order.current.get(b.id)!);
 return <><div className="integral-geometry-rows">{rows.map((row,index)=>{
  const condition=value.conditions.some(item=>item.id===row.id),ids=new Set((condition?value.conditions:value.equations).map(item=>item.id));
  const label=`${condition?conditionLabel:equationLabel} ${rows.slice(0,index+1).filter(item=>ids.has(item.id)).length}`;
  return <div className="integral-geometry-row" key={row.id}><div className="module-field"><label className="sr-only" htmlFor={`${prefix}-${row.id}`}>{label}</label>
   <FormulaFieldDisplay value={row.expression} keepNotation><input id={`${prefix}-${row.id}`} inputMode="none" className="math" aria-label={label} placeholder="输入方程、不等式或范围" value={row.expression} onChange={e=>onChange(updateGeometryInput(value,row.id,e.target.value))} onClick={e=>onEdit(e.currentTarget)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();onEdit(e.currentTarget);}}}/></FormulaFieldDisplay>
   </div><button type="button" aria-label={`删除${label}`} disabled={rows.length===1} onClick={()=>onChange({equations:value.equations.filter(v=>v.id!==row.id),conditions:value.conditions.filter(v=>v.id!==row.id)})}><Trash2 size={15}/></button></div>;
 })}</div><div className="integral-add-menu"><button type="button" aria-label={addLabel} onClick={()=>onChange({...value,equations:[...value.equations,{id:crypto.randomUUID(),expression:''}]})}><Plus size={18}/></button></div></>;
}
