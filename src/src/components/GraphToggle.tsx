import {LiquidGlassButton} from './LiquidGlass';
export function GraphToggle({checked,onChange,controls}:{checked:boolean;onChange:(checked:boolean)=>void;controls:string}){
 return <LiquidGlassButton role="switch" aria-label="显示图像" aria-checked={checked} aria-controls={checked?controls:undefined} className="graph-toggle" onClick={()=>onChange(!checked)}><span>显示图像</span><span className="graph-toggle-track" aria-hidden="true"><span/></span></LiquidGlassButton>;
}
