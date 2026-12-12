import type {ReactNode} from 'react';
import {GeometryEquationRows} from './GeometryEquationRows';
import {ThemeSelect} from './ThemeSelect';
import {curveDirectionLabel,spatialCurveDirections,type GeometryDefinition} from '../equationGeometry';
import {AnalysisField} from './AnalysisControls';
export function defaultIntegralGeometry(curve:boolean):GeometryDefinition{return {mode:'equation',dimension:curve?'2d':'3d',equations:[{id:'eq1',expression:''}],conditions:[],direction:curve?'逆时针':''};}
export function IntegralGeometryInput({value,onChange,curve,oriented,onEdit,resolvedLabel,resolvedDimension,corner}:{value:GeometryDefinition;onChange:(value:GeometryDefinition)=>void;curve:boolean;oriented:boolean;onEdit:(input:HTMLInputElement)=>void;resolvedLabel?:string;resolvedDimension?:2|3;corner?:ReactNode}){
 const dimension=resolvedDimension??(value.dimension==='3d'?3:2);
 const openCurve=resolvedLabel==='两平面交线'||resolvedLabel?.includes('显式平面');
 const directions=curve?(openCurve?['起点到终点']:[...(dimension===3?spatialCurveDirections:['逆时针','顺时针']),...(!resolvedLabel?['起点到终点']:[])]):resolvedLabel?.includes('球面')?['向外','向内']:resolvedLabel?.includes('显式曲面')?['向上','向下']:['向上','向下','向外','向内'];
 return <section className="integral-geometry-input" aria-label="积分对象定义">
<div className="integral-region-box" role="group" aria-label="积分区域输入框"><div className="integral-region-header"><span>积分区域</span>{corner}</div><GeometryEquationRows value={value} onChange={rows=>onChange({...value,...rows})} onEdit={onEdit} equationLabel="积分区域" conditionLabel="约束条件" addLabel="添加积分对象输入项"/>
 </div>
 {oriented&&<div className="module-field"><span>{curve?'路径方向':'法向方向'}</span><ThemeSelect label="积分对象方向" value={curve?curveDirectionLabel(value.direction,dimension):value.direction} options={['',...directions].map(v=>({value:v,label:v||'请选择方向'}))} onChange={direction=>onChange({...value,direction})}/></div>}
 {curve&&<details><summary>开放曲线起终点</summary><div className="module-fields">{(['start','end'] as const).map(key=><AnalysisField key={key} label={key==='start'?'曲线起点':'曲线终点'} value={value[key]??''} placeholder={dimension===3?'(x,y,z)':'x 值或 (x,y)'} onChange={next=>onChange({...value,[key]:next})} math onEdit={onEdit}/>)}</div></details>}
 </section>;
}





