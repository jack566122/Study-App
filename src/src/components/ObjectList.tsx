import {EquationMath} from './EquationMath';
import { ChevronDown, Palette, Copy, EyeOff, MoreHorizontal, Pencil, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { type MathObject, type View } from '../model';
import type { Analysis } from '../calculus';
import { useTheme } from '../ThemeContext';
import {plotParameters,objectLabel} from '../plotRuntime';
import {functionColor} from '../functionColor';
import {FunctionColorPicker} from './FunctionColorPicker';
import { ObjectParameters } from './ObjectParameters';
import { FunctionToolsPreview } from './FunctionToolsPreview';

export type FunctionOperation = 'zeros' | 'extrema' | 'derivative' | 'antiderivative';
type Props = { objects: MathObject[]; selected: string; view: View; select: (id: string) => void; edit: (o: MathObject) => void; update: (id: string, p: Partial<MathObject>) => void; duplicate: (o: MathObject) => void; remove: (id: string) => void; add: () => void; operate: (o: MathObject, operation: FunctionOperation, range: [number, number],order?:number,variable?:string) => Promise<string>; pending: boolean; analyses: Record<string, Analysis> };

export function ObjectList(p: Props) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState('');
  const [menu, setMenu] = useState('');
  const [tools, setTools] = useState('');
  const [colors,setColors]=useState('');
  return <section className="objects-section">
    <div className="section-heading"><h3>函数</h3><span className="small-label">{p.objects.length}</span></div>
    <div className="object-list">{p.objects.map(o => {
      const show = expanded === o.id;
      const color=functionColor(o,theme),label=objectLabel(o,p.view);
      return <article key={o.id} className={`object-card ${p.selected === o.id ? 'selected' : ''} ${show ? 'expression-expanded' : ''}`} style={{ '--object-color': color } as React.CSSProperties}>
        <div className="object-card-top">
          <button className="visibility-button" aria-label={`${o.visible ? '隐藏' : '显示'} ${o.name}`} onClick={() => p.update(o.id, { visible: !o.visible })} style={{ color }}>{o.visible ? <span className="color-dot" style={{ background: color }} /> : <EyeOff size={16} />}</button>
          <button className="object-formula math" aria-label={`选择函数 ${o.name}`} aria-expanded={show} title={label} onClick={() => { p.select(o.id); setExpanded(show ? '' : o.id); setTools(''); setMenu('');setColors(''); }}><EquationMath text={objectLabel(o,p.view,false)}/></button>
          <button className="object-more" aria-label={`${o.name} 对象菜单`} aria-expanded={menu === o.id} onClick={() => {setMenu(menu === o.id ? '' : o.id);setTools('');setColors('');}}><MoreHorizontal size={17} /></button>
        </div>

        {show&&<ObjectParameters object={o} names={plotParameters(o,p.view)} update={values=>p.update(o.id,values)}/>}
        {o.operation && show && <p className="object-origin">{o.sourceName} 的{o.operation === 'derivative' ? '导函数' : '不定积分 · 绘图取 C = 0'}</p>}
        {menu === o.id && <div className="object-actions">
          <div className="object-action-row object-edit-actions">
            <button onClick={() => p.duplicate(o)}><Copy size={14} />复制</button>
            <button onClick={() => p.remove(o.id)}><Trash2 size={14} />删除</button>
            <button aria-label={`编辑函数 ${o.name}`} onClick={() => { setMenu(''); p.edit(o); }}><Pencil size={14} />编辑</button>
          </div>
          <div className="object-action-row object-setting-actions">
            <button type="button" aria-label={`${o.name} 调整颜色`} aria-expanded={colors===o.id} aria-controls={colors===o.id?`function-colors-${o.id}`:undefined} onClick={()=>{setColors(colors===o.id?'':o.id);setTools('');}}><Palette size={14}/>调整颜色<ChevronDown size={12}/></button>
            <button type="button" className="function-tools-trigger" aria-label={`${o.name} 函数工具`} aria-expanded={tools===o.id} aria-controls={tools===o.id?`function-tools-${o.id}`:undefined} onClick={()=>{setTools(tools===o.id?'':o.id);setColors('');}}><SlidersHorizontal size={13}/>函数工具<ChevronDown size={12}/></button>
          </div>
          {colors===o.id&&<div className="color-options object-color-panel" id={`function-colors-${o.id}`} aria-label={`${o.name} 颜色选项`}><FunctionColorPicker object={o} onChange={(color,hue)=>p.update(o.id,{color,hue})}/></div>}
          {tools===o.id&&<div className="function-tools-menu-panel" id={`function-tools-${o.id}`}><FunctionToolsPreview key={`${o.id}:${o.expression}`} object={o} view={p.view} onShowFormulaChange={showFormula=>p.update(o.id,{showFormula})} onUpdate={values=>p.update(o.id,values)} onOperate={(operation,order,variable)=>p.operate(o,operation,o.features?.range??[-10,10],order,variable)} analysis={p.analyses[o.id]} pending={p.pending}/></div>}
        </div>}
      </article>;
    })}</div>
    <button className="add-expression" onClick={p.add}><Plus size={16} />添加函数</button>
  </section>;
}
