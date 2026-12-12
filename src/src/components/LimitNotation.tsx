import {FormulaFieldDisplay} from './FormulaFieldDisplay';

export function LimitNotation({variable,point,direction,onChange,onEdit}:{variable:string;point:string;direction:string;onChange:(key:'variable'|'point',value:string)=>void;onEdit:(input:HTMLInputElement)=>void}){
 function field(key:'variable'|'point',value:string,label:string){
  return <FormulaFieldDisplay value={value} keepNotation standardNotation><input className="math" inputMode="none" aria-label={label} value={value} onChange={e=>onChange(key,e.target.value)} onClick={e=>onEdit(e.currentTarget)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();onEdit(e.currentTarget);}}} spellCheck={false} autoComplete="off"/></FormulaFieldDisplay>;
 }
 return <div className="limit-notation" role="group" aria-label="极限记号"><span className="limit-glyph math">lim</span><div className="limit-approach">{field('variable',variable,'趋近变量')}<span aria-hidden="true">→</span>{field('point',point,'趋近点')}{direction!=='双侧'&&<sup>{direction==='左侧'?'−':'+'}</sup>}</div></div>;
}
