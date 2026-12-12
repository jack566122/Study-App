import {objectLabel} from '../plotRuntime';
import {functionColor} from '../functionColor';
import type { MathObject,View } from '../model';
import { useTheme } from '../ThemeContext';
import { LiquidGlassLabel } from './LiquidGlass';
import {EquationMath} from './EquationMath';
export function FunctionLabels({objects,view}:{objects:MathObject[];view:View}){
 const theme=useTheme();
 return <div className="graph-formula-labels" aria-label="图像公式标签">{objects.filter(o=>o.visible&&o.showFormula!==false).map(object=>{
  const label=objectLabel(object,view,false);
  return <LiquidGlassLabel key={object.id} className="graph-formula-label" data-function-id={object.id}><span className="tiny-dot" style={{background:functionColor(object,theme)}}/><span className="math"><EquationMath text={label}/></span></LiquidGlassLabel>;
 })}</div>;
}
