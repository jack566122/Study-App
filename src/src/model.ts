export type View = '2d'|'3d'|'polar'|'integral'|'region'|'taylor'|'fourier';
export type Formula = {kind:'slot';value:string}|{kind:'row'|'fraction'|'root'|'abs'|'logbase'|'derivative'|'indefinite'|'power'|'integral'|'sum'|'matrix';children:Formula[]};
export type MathObject = {id:string;name:string;expression:string;color:string;hue?:number;plot?:import('./plotTypes').PlotDefinition;restrictions?:{expression:string;plot?:import('./plotTypes').PlotDefinition;differentiable?:string}[];features?:import('./plotTypes').FunctionFeatures;visible:boolean;showFormula?:boolean;formula?:Formula;parameters?:ParameterValues;operation?:'derivative'|'antiderivative';sourceName?:string};
export type Region = {kind:'circle'|'rect'|'free';cx:number;cy:number;rx:number;ry:number;points:[number,number][]};
export type PageState={objects:MathObject[];bounds:[number,number];region:Region;order:number;surface:'wave'|'bowl';amplitude:number};
export type Workspace = PageState & {version:1;id:string;name:string;view:View;pages?:Partial<Record<View,PageState>>};
export const viewNames:Record<View,string>={'2d':'2D · 二维绘图','3d':'3D · 三维曲面',polar:'极坐标',integral:'定积分',region:'二重积分',taylor:'泰勒展开',fourier:'傅里叶级数'};
export function hasParameterA(expression:string){return (expression.match(/[a-zA-Z]+/g)??[]).some(t=>t==='a');}
export function parameterNames(expression:string,view:View):string[]{try{return plotParameters({expression} as MathObject,view);}catch{return [];}}
export function parameterValues(expression:string,view:View,previous:ParameterValues={}):ParameterValues{return Object.fromEntries(parameterNames(expression,view).map(name=>[name,previous[name]??1]));}
function sameParameters(a:ParameterValues={},b:ParameterValues={}){const keys=new Set([...Object.keys(a),...Object.keys(b)]);return [...keys].every(k=>(a[k]??1)===(b[k]??1));}
export function pageSnapshot(w:PageState):PageState{return structuredClone({objects:w.objects,bounds:w.bounds,region:w.region,order:w.order,surface:w.surface,amplitude:w.amplitude});}
export function emptyPage():PageState{return {objects:[],bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1};}
export function projectObjectCount(w:Workspace){return w.objects.length+Object.entries(w.pages??{}).reduce((count,[view,page])=>count+(view===w.view?0:page?.objects.length??0),0);}
export function switchPage(w:Workspace,view:View):Workspace{if(w.view===view)return w;const pages={...w.pages,[w.view]:pageSnapshot(w)};return {...w,...structuredClone(pages[view]??emptyPage()),pages,view};}
export function appendGeneratedFunction(current:Workspace,expected:{projectId:string;view:View;source:MathObject},expression:string,operation:'derivative'|'antiderivative'):Workspace{
 const source=current.objects.find(o=>o.id===expected.source.id);
 if(current.id!==expected.projectId||current.view!==expected.view||!source||source.expression!==expected.source.expression||!sameParameters(source.parameters,expected.source.parameters))throw Error('原函数或页面已改变，请重新计算');
 if(current.objects.length>=100)throw Error('已达到本页对象上限');
 const base=operation==='derivative'?source.name+'′':'F',names=new Set(current.objects.map(o=>o.name));let name=base,n=2;while(names.has(name))name=base+n++;
 const generated:MathObject={id:createId(),name,expression,formula:slot(expression),visible:true,color:palette[current.objects.length%palette.length],parameters:parameterValues(expression,current.view,source.parameters),operation,sourceName:source.name};
 const next={...current,objects:[...current.objects,generated]};parseProject(JSON.stringify(next));return next;
}
export const palette=['#587bea','#9d78cf','#38a9a1','#e3a355','#e7778d'];
let idSequence=0;
// LAN HTTP on Android is not a secure context: randomUUID may be absent.
// These identifiers distinguish local objects; they are not security tokens.
export function createId(){return globalThis.crypto?.randomUUID?.()??`ms-${Date.now().toString(36)}-${(++idSequence).toString(36)}-${Math.random().toString(36).slice(2,10)}`;}
export function deleteSelection(value:string,start:number,end:number){const caret=start===end?Math.max(0,start-1):start;return {value:value.slice(0,caret)+value.slice(end),caret};}
export function duplicateProject(w:Workspace):Workspace{return {...structuredClone(w),id:createId(),name:w.name.slice(0,97)+' 副本'};}
export function recoverProjects(raw:string):{projects:Workspace[];invalid:number}{const list=JSON.parse(raw);if(!Array.isArray(list))throw Error('项目列表格式无效');const projects:Workspace[]=[],seen=new Set<string>();let invalid=0;for(const item of list){try{const p=parseProject(JSON.stringify(item));if(seen.has(p.id))throw Error('重复 ID');projects.push(p);seen.add(p.id);}catch{invalid++;}}return {projects,invalid};}
export const slot=(value:string):Formula=>({kind:'slot',value});
export function template(name:string):Formula {
 const nodes:Record<string,Formula>={indefinite:{kind:'indefinite',children:[slot(''),slot('x')]},logbase:{kind:'logbase',children:[slot(''),slot('')]},derivative:{kind:'derivative',children:[slot(''),slot('x')]},abs:{kind:'abs',children:[slot('')]},fraction:{kind:'fraction',children:[slot('x'),slot('2')]},root:{kind:'root',children:[slot('x')]},power:{kind:'power',children:[slot('x'),slot('2')]},integral:{kind:'integral',children:[slot('0'),slot('1'),slot('x^2')]},sum:{kind:'sum',children:[slot('1'),slot('5'),slot('n')]},matrix:{kind:'matrix',children:[slot('1'),slot('0'),slot('0'),slot('1')]}};
 return structuredClone(nodes[name]??slot(name));
}
export function flattenFormula(f:Formula):string {
 if(f.kind==='slot')return f.value;
 const c=f.children.map(flattenFormula);
 switch(f.kind){case 'row':return c.join('');case 'fraction':return `(${c[0]})/(${c[1]})`;case 'root':return `sqrt(${c[0]})`;case 'abs':return `abs(${c[0]})`;case 'logbase':return `log(${c[1]},${c[0]})`;case 'indefinite':return `integral(${c[0]},${c[1]})`;case 'derivative':return `diff(${c[0]},${c[1]})`;case 'power':return `(${c[0]})^(${c[1]})`;case 'integral':return `integral(${c.join(',')})`;case 'sum':return `sum(${c.join(',')})`;case 'matrix':return `[${c.slice(0,2).join(',')};${c.slice(2).join(',')}]`;}
}
export const initialWorkspace:Workspace={version:1,id:'welcome',name:'我的数学空间',objects:[{id:'f',name:'f',expression:'sin(x)',color:palette[0],visible:true},{id:'g',name:'g',expression:'x^2',color:palette[1],visible:false}],view:'2d',bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1.5,ry:1.5,points:[]},order:5,surface:'wave',amplitude:1};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=10000;
function validFormula(f:any,depth=0):boolean {if(!f||depth>12)return false;if(f.kind==='slot')return typeof f.value==='string'&&f.value.length<300;const lengths:Record<string,number>={fraction:2,root:1,abs:1,logbase:2,derivative:2,indefinite:2,power:2,integral:3,sum:3,matrix:4};return (f.kind==='row'||f.kind in lengths)&&Array.isArray(f.children)&&f.children.length<=60&&(f.kind==='row'||f.children.length===lengths[f.kind])&&f.children.every((v:any)=>validFormula(v,depth+1));}
export function parseProject(text:string,migrateLegacy=true):Workspace {
 if(text.length>1000000)throw Error('项目过大');
 const p=JSON.parse(text);
 if(p.version!==1||typeof p.id!=='string'||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||!Array.isArray(p.objects)||p.objects.length>100||!['2d','3d','polar','integral','region','taylor','fourier'].includes(p.view)||!Array.isArray(p.bounds)||p.bounds.length!==2||!p.bounds.every((v:unknown)=>finite(v)&&Math.abs(v)<=10)||!finite(p.order)||!Number.isInteger(p.order)||p.order<1||p.order>20||!['wave','bowl'].includes(p.surface)||!finite(p.amplitude)||Math.abs(p.amplitude)>3)throw Error('项目格式不正确');
 const r=p.region;
 if(!r||!['circle','rect','free'].includes(r.kind)||![r.cx,r.cy,r.rx,r.ry].every(finite)||r.rx<=0||r.ry<=0||!Array.isArray(r.points)||r.points.length>10000||!r.points.every((pt:any)=>Array.isArray(pt)&&pt.length===2&&pt.every(finite)))throw Error('区域数据不正确');
 if(!p.objects.every((o:any)=>typeof o.id==='string'&&typeof o.name==='string'&&typeof o.expression==='string'&&o.expression.length<500&&/^#[0-9a-f]{6}$/i.test(o.color)&&typeof o.visible==='boolean'&&(o.showFormula===undefined||typeof o.showFormula==='boolean')&&(!o.formula||validFormula(o.formula))&&(!o.parameters||(typeof o.parameters==='object'&&!Array.isArray(o.parameters)&&Object.entries(o.parameters).length<=52&&Object.entries(o.parameters).every(([name,value])=>isLetter(name)&&finite(value)&&Math.abs(value)<=10)))&&(!o.operation||['derivative','antiderivative'].includes(o.operation))&&(o.sourceName===undefined||typeof o.sourceName==='string'))||new Set(p.objects.map((o:any)=>o.id)).size!==p.objects.length)throw Error('对象数据不正确');
 for(const object of p.objects){if(object.restrictions){if(!Array.isArray(object.restrictions)||object.restrictions.length>30)throw Error('派生定义域数据不正确');for(const r of object.restrictions){if(typeof r.expression!=='string'||r.expression.length>1500||(r.differentiable!==undefined&&!['x','y','t','u','v','θ'].includes(r.differentiable)))throw Error('派生定义域数据不正确');validatePlot({...object,expression:r.expression,plot:r.plot,restrictions:undefined},p.view);}}if(object.hue!==undefined&&(!Number.isFinite(object.hue)||object.hue<0||object.hue>360))throw Error('颜色数据不正确');if(object.features&&(!['zeros','extrema'].every(k=>typeof object.features[k]==='boolean')||!Array.isArray(object.features.range)||object.features.range.length!==2||!object.features.range.every(Number.isFinite)||object.features.range[0]>=object.features.range[1]||object.features.range[1]-object.features.range[0]>200))throw Error('分析范围不正确');object.parameters=object.plot?validatePlot(object,p.view):parameterValues(object.expression,p.view,object.parameters??{a:p.amplitude});}
 if(p.pages){if(typeof p.pages!=='object'||Array.isArray(p.pages))throw Error('页面数据不正确');for(const [view,page] of Object.entries(p.pages)){if(!(view in viewNames)||!page||typeof page!=='object')throw Error('未知页面');p.pages[view]=pageSnapshot(parseProject(JSON.stringify({...p,...page,view,pages:undefined}),false));}}
 if(migrateLegacy&&!p.pages&&p.view!=='2d'){p.pages={'2d':pageSnapshot(p)};p.objects=[];}
 return p;
}


import { isLetter,type ParameterValues } from './expression';
import { plotParameters,validatePlot } from './plotRuntime';

