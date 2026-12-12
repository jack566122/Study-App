import {hueColor,hueFromHex,functionColor} from '../functionColor';
import type {MathObject} from '../model';
import {useTheme} from '../ThemeContext';
export function FunctionColorPicker({object,onChange}:{object:MathObject;onChange:(color:string,hue:number)=>void}){
 const theme=useTheme(),hue=object.hue??hueFromHex(object.color),color=functionColor(object,theme);
 return <div className="function-color-picker"><div><span style={{background:color}} className="color-dot"/><output>{color.toUpperCase()}</output></div><input aria-label={`${object.name} 颜色色相`} type="range" min="0" max="359" step="1" value={Math.round(hue)} aria-valuetext={`${Math.round(hue)} 度，${color}`} style={{background:`linear-gradient(to right,${[0,60,120,180,240,300,359].map(h=>hueColor(h,theme)).join(',')})`}} onChange={e=>onChange(hueColor(+e.target.value,theme),+e.target.value)}/></div>;
}
