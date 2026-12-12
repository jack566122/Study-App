import {useEffect,useState} from 'react';
import {Check,RotateCcw,X} from 'lucide-react';
import type {DerivedKind} from '../geometryDerived';
import {GEOMETRY_EXPRESSION,isGeometryPoint,type GeometryObject} from '../geometryUi';
import {ThemeSelect} from './ThemeSelect';
import '../geometry-derived.css';

type Props={
 kind:DerivedKind;objects:GeometryObject[];sources:string[];quick:boolean;editing?:boolean;initialBranch?:number;error?:string;count:number;
 onSources:(ids:string[])=>void;onConfirm:(branch?:number)=>void;onCancel:()=>void;
};
type InputMode='object'|'points';
const centerKinds=['重心','垂心','内心','外心'];
const lineKinds=['线段','空间线段','直线','射线','垂线','垂直平分线','切线','角平分线'];
const segment=(object:GeometryObject)=>['线段','空间线段'].includes(object.type);
const line=(object:GeometryObject)=>lineKinds.includes(object.type);
const triangle=(object:GeometryObject)=>['三角形','空间三角形','等边三角形'].includes(object.type);
const conic=(object:GeometryObject)=>['圆形','椭圆','圆弧',GEOMETRY_EXPRESSION].includes(object.type);
const curve=(object:GeometryObject)=>!isGeometryPoint(object)&&[...lineKinds,'圆形','椭圆','圆弧','三角形','空间三角形','矩形','正方形','多边形','空间多边形',GEOMETRY_EXPRESSION].includes(object.type);

function instruction(kind:DerivedKind){
 if(kind==='交点')return '点击两个图形的相交位置，添加附近交点。';
 if(kind==='垂线')return '先点击一个点，再点击一条线。';
 if(kind==='中点')return '点击线段中部，或依次点击两个端点。';
 if(kind==='垂直平分线')return '点击一条线段，或依次点击两个端点。';
 if(kind==='切线')return '先点击一个点，再点击圆或椭圆。';
 if(kind==='角平分线')return '依次点击三个点，第二个点是角的顶点。';
 return '点击一个三角形，或依次点击它的三个顶点。';
}

/** Selects source identities, never copies source coordinates into an input. */
export function GeometryDerivedInput({kind,objects,sources,quick,editing,initialBranch,error,count,onSources,onConfirm,onCancel}:Props){
 const supportsMode=kind==='中点'||kind==='垂直平分线'||centerKinds.includes(kind);
 const [mode,setMode]=useState<InputMode>(()=>{const first=objects.find(object=>object.id===sources[0]);return sources.length>1||first&&isGeometryPoint(first)?'points':'object';});
 const [branch,setBranch]=useState('all');
 useEffect(()=>{setBranch(editing?String(initialBranch??0):'all');},[kind,editing,initialBranch]);
 useEffect(()=>{if(!editing&&branch!=='all'&&Number(branch)>=count)setBranch('all');},[branch,count,editing]);
 const pointMode=mode==='points';
 const slots:{label:string;accept:(object:GeometryObject)=>boolean}[]=kind==='交点'?[{label:'曲线 1',accept:curve},{label:'曲线 2',accept:curve}]
  :kind==='垂线'?[{label:'经过点',accept:isGeometryPoint},{label:'参考线',accept:line}]
  :kind==='切线'?[{label:'经过点',accept:isGeometryPoint},{label:'参考曲线',accept:conic}]
  :kind==='角平分线'?[{label:'点 A',accept:isGeometryPoint},{label:'顶点 B',accept:isGeometryPoint},{label:'点 C',accept:isGeometryPoint}]
  :pointMode?Array.from({length:centerKinds.includes(kind)?3:2},(_,i)=>({label:`点 ${'ABC'[i]}`,accept:isGeometryPoint}))
  :[{label:centerKinds.includes(kind)?'三角形':'线段',accept:centerKinds.includes(kind)?triangle:segment}];
 const setSource=(index:number,value:string)=>{const next=Array.from({length:slots.length},(_,i)=>i===index?value:sources[i]??'');onSources(next);};
 const selected=sources.filter(Boolean);
 return <section className="geometry-derived-input" aria-label={`${kind}来源设置`}>
  <div className="geometry-inline-heading">
   <h2>{quick?'快速构造':editing?'编辑':'添加'}{quick?' · ':''}{kind}</h2>
   <button type="button" className="geometry-icon" aria-label={`取消${kind}构造`} onClick={onCancel}><X size={16}/></button>
  </div>
  {quick?<>
   <p className="geometry-derived-hint" role="status">{instruction(kind)}</p>
   {selected.length>0&&<div className="geometry-derived-sources" role="group" aria-label="已选来源">{selected.map((id,index)=>{
    const object=objects.find(item=>item.id===id);
    return <button key={`${id}:${index}`} type="button" aria-label={`移除来源${object?.name??index+1}`} onClick={()=>onSources(selected.filter((_,i)=>i!==index))}><span>{object?.name??'来源已删除'}</span><X size={12}/></button>;
   })}<button type="button" className="geometry-derived-reset" aria-label="重新选择来源" onClick={()=>onSources([])}><RotateCcw size={13}/></button></div>}
  </>:<>
   {supportsMode&&<div className="geometry-derived-mode"><ThemeSelect topLayer label="来源方式" value={mode}
    options={[{value:'object',label:centerKinds.includes(kind)?'选择三角形':'选择线段'},{value:'points',label:centerKinds.includes(kind)?'选择三个点':'选择两个点'}]}
    onChange={value=>{setMode(value as InputMode);setBranch('all');onSources([]);}}/></div>}
   <div className="geometry-derived-fields">{slots.map((slot,index)=><div className="geometry-derived-field" key={index}>
    <span>{slot.label}</span><ThemeSelect topLayer label={`源对象 ${index+1}`} value={sources[index]??''}
     options={[{value:'',label:`选择${slot.label}`},...objects.filter(object=>slot.accept(object)&&(!selected.includes(object.id)||sources[index]===object.id)).map(object=>({value:object.id,label:object.name}))]}
     onChange={value=>setSource(index,value)}/>
   </div>)}</div>
   {kind==='角平分线'&&<p className="geometry-derived-hint">B 是角的顶点，构造内角平分线。</p>}
   {(count>1||editing&&(initialBranch??0)>=count)&&<div className="geometry-derived-field geometry-derived-branches"><span>结果</span><ThemeSelect topLayer label="构造结果" value={branch}
    options={[...(!editing?[{value:'all',label:`全部 ${count} 个候选`}]:[]),...(editing&&(initialBranch??0)>=count?[{value:String(initialBranch??0),label:'原分支（当前不存在）'}]:[]),...Array.from({length:count},(_,index)=>({value:String(index),label:`${kind} ${index+1}`}))]} onChange={setBranch}/></div>}
  </>}
  {error&&<p className="geometry-error" role="status">{error}</p>}
  {!quick&&<div className="geometry-derived-actions"><button type="button" disabled={!count||branch!=='all'&&Number(branch)>=count} className="primary" onClick={()=>onConfirm(branch==='all'?undefined:Number(branch))}><Check size={14}/>{editing?'保存构造':'完成添加'}</button></div>}
 </section>;
}
