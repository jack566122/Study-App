import { useState } from 'react';
import {compilePlot} from '../plotRuntime';
import {ThemeSelect} from './ThemeSelect';
import {format} from '../math';
import type {Analysis} from '../calculus';
import type {FunctionFeatures} from '../plotTypes';
import { Minus, Plus } from 'lucide-react';
import { type MathObject, type View } from '../model';

function PreviewSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <button type="button" className="function-preview-switch" role="switch" aria-label={label} aria-checked={checked} onClick={onChange}>
    <span className="switch-track" aria-hidden="true"><span /></span>
  </button>;
}

export function FunctionToolsPreview({ object, view,onShowFormulaChange,onUpdate,onOperate,analysis,pending }: { object: MathObject; view: View;onShowFormulaChange:(shown:boolean)=>void;onUpdate:(values:Partial<MathObject>)=>void;onOperate:(operation:'derivative'|'antiderivative',order:number,variable:string)=>Promise<string>;analysis?:Analysis;pending:boolean }) {
  const features=object.features??{zeros:false,extrema:false,range:[-10,10] as [number,number]};
  const [order,setOrder]=useState(1),[orderDraft,setOrderDraft]=useState('1'),[feedback,setFeedback]=useState('');
  const variables=object.plot?.kind==='parametric'?object.plot.variables:view==='polar'?['θ']:view==='3d'?['x','y']:['x'];
  const [variable,setVariable]=useState(variables[0]),[rangeDraft,setRangeDraft]=useState(features.range.map(String));
  function changeOrder(value:number){const n=Math.max(1,Math.min(99,Math.trunc(value)));setOrder(n);setOrderDraft(String(n));}
  function toggle(key:'zeros'|'extrema'){onUpdate({features:{...features,[key]:!features[key]}});}
  function rangeChange(index:number,value:string){const draft=rangeDraft.map((s,i)=>i===index?value:s);setRangeDraft(draft);const nums=draft.map(Number);if(draft.every(s=>s.trim())&&nums.every(Number.isFinite)&&nums[0]<nums[1]&&nums[1]-nums[0]<=200){onUpdate({features:{...features,range:nums as FunctionFeatures['range']}});setFeedback('');}else setFeedback('搜索范围应递增，长度不超过 200');}
  async function run(operation:'derivative'|'antiderivative'){setFeedback('');try{setFeedback(await onOperate(operation,order,variable));}catch(e){setFeedback((e as Error).message);}}
  const implicit=['implicit','region'].includes(compilePlot(object,view).kind);
  return <div className="function-tools-preview" role="region" aria-label={`${object.name} 函数工具面板`}>
    <div className="function-tool-row"><span>显示公式</span><PreviewSwitch label={`${object.name} 显示公式`} checked={object.showFormula!==false} onChange={()=>onShowFormulaChange(object.showFormula===false)}/></div>
    <div className="function-tool-row"><span>零点</span><PreviewSwitch label={`${object.name} 零点`} checked={features.zeros} onChange={()=>toggle('zeros')}/></div>
    <div className="function-tool-row"><span>极值点</span><PreviewSwitch label={`${object.name} 极值点`} checked={features.extrema} onChange={()=>toggle('extrema')}/></div>
    {(features.zeros||features.extrema)&&<><div className="plot-range-fields">{rangeDraft.map((value,i)=><label key={i}><span>{i?'搜索上限':'搜索下限'}</span><input aria-label={`${object.name} 搜索${i?'上限':'下限'}`} value={value} onChange={e=>rangeChange(i,e.target.value)}/></label>)}</div>{analysis?<div className="function-analysis-output" role="status">{analysis.points.map((point,i)=><div key={i}>{point.kind==='zero'?'零点':point.kind==='min'?'极小':'极大'} ({[point.x,point.y,...(point.z!==undefined?[point.z]:[])].map(format).join(', ')})</div>)}<small>{analysis.note}</small></div>:<small role="status">正在搜索…</small>}</>}
    {variables.length>1&&<ThemeSelect label={`${object.name} 运算变量`} value={variable} options={variables.map(v=>({value:v,label:`变量 ${v}`}))} onChange={setVariable}/>}
    <div className="function-tool-row derivative-row"><span>{view==='3d'?'偏导数':'导数'}</span><div className="derivative-controls"><div className="derivative-order"><button type="button" aria-label={`${object.name} 降低求导阶数`} disabled={order===1} onClick={()=>changeOrder(order-1)}><Minus size={11}/></button><input aria-label={`${object.name} 求导阶数`} type="number" min="1" max="99" step="1" value={orderDraft} onChange={e=>{setOrderDraft(e.target.value);if(/^\d+$/.test(e.target.value)&&+e.target.value>=1&&+e.target.value<=99)setOrder(+e.target.value);}} onBlur={()=>changeOrder(Number(orderDraft)||1)}/><span>阶</span><button type="button" aria-label={`${object.name} 提高求导阶数`} disabled={order===99} onClick={()=>changeOrder(order+1)}><Plus size={11}/></button></div><button type="button" className="function-tool-action" disabled={pending} onClick={()=>run('derivative')}>求导</button></div></div>
    <div className="function-tool-row"><span>不定积分</span><button type="button" className="function-tool-action" disabled={pending} onClick={()=>run('antiderivative')}>积分</button></div>
    {object.plot?.kind==='parametric'&&<small>按参数 {variable} 对各坐标分量运算。</small>}
    {object.plot?.kind==='parametric'&&object.plot.variables.length===1&&<small>零点与极值按 y 分量分析。</small>}
    {view==='3d'&&object.plot?.kind!=='parametric'&&<small>零点取 z = 0；极值按高度 z 分析。</small>}
    {implicit&&<small>隐式求导显示关系式；积分需先确定显式分支。</small>}
    {feedback&&<div className="function-preview-feedback math" role="status">{feedback}</div>}
  </div>;
}
