import type {MathObject,View} from './model';
import type {ViewportCamera} from './viewport';
export {reprojectFrame} from './viewport';
import {compilePlot,relationSource,sampleCurve,type CompiledPlot} from './plotRuntime';
import {periodicPeriod} from './periodicForm';
import {periodicDensityRows,type DensityStripe} from './periodicRendering';
import {compileRelation,contourPaths,isImplicit2D,type Residual} from './implicit';
import {implicitLineRendering} from './implicitLineRendering';
import {composedPeriodicForm,isolatePlotY} from './plotIsolation';
import {ellipseEquation2D} from './equationGeometry';
import {curvePixelTolerance,ellipsePath} from './curveSampling';
export type PlotAnchor={x:number;y:number};
export type PlotFrameInput={anchors?:readonly PlotAnchor[];objects:MathObject[];view:View;camera:ViewportCamera;selected?:string;size:{w:number;h:number}};
export type PlotFrame=Pick<PlotFrameInput,'view'|'camera'|'size'>&{coverages?:Record<string,boolean>;paths:Record<string,string>;regions:Record<string,string>;errors:string[];signature:string;periods:Record<string,number>;densities:Record<string,DensityStripe[]>};
export function plotSignature(objects:MathObject[],view:View,anchors?:readonly PlotAnchor[]){return JSON.stringify([view,objects.map(o=>[o.id,o.expression,o.plot,o.parameters,o.restrictions,o.visible]),anchors?.map(({x,y})=>[x,y])]);}
// One renderer per Worker. Compiled expressions survive camera, color and tool changes.
export function createPlotRenderer(){
 const cache=new Map<string,{key:string;plot:CompiledPlot;residual?:Residual;ellipse?:ReturnType<typeof ellipseEquation2D>;exterior?:boolean}>();
 return (input:PlotFrameInput):PlotFrame=>{
  const {objects,view,camera,size}=input,paths:Record<string,string>={},regions:Record<string,string>={},coverages:Record<string,boolean>={},periods:Record<string,number>={},densities:Record<string,DensityStripe[]>={},errors:string[]=[],padding=80;
  const px=(x:number)=>size.w/2+(x-camera.x)*camera.s,py=(y:number)=>size.h/2-(y-camera.y)*(camera.sy??camera.s);
  const wx=(x:number)=>(x-size.w/2)/camera.s+camera.x,wy=(y:number)=>(size.h/2-y)/(camera.sy??camera.s)+camera.y;
  const limits={left:wx(-padding),right:wx(size.w+padding),top:wy(-padding),bottom:wy(size.h+padding)};
  const screen={left:-padding,right:size.w+padding,top:-padding,bottom:size.h+padding,origin:[px(0),py(0)] as [number,number],scale:[camera.s,-(camera.sy??camera.s)] as [number,number]};
  const anchors=input.anchors?.filter(({x,y})=>x>=limits.left&&x<=limits.right&&y>=limits.bottom&&y<=limits.top);
  const live=new Set(objects.map(o=>o.id));for(const id of cache.keys())if(!live.has(id))cache.delete(id);
  for(const object of objects.filter(o=>o.visible))try{
   const key=plotSignature([object],view);let entry=cache.get(object.id);
   if(!entry||entry.key!==key){
    let plot=compilePlot(object,view);
    if(view==='2d'&&!object.plot&&!object.restrictions?.length){
     if(plot.kind==='implicit'){
      const {left,right}=relationSource(object.expression,view);
      const isolated=isolatePlotY(left,right,object.parameters);
      if(isolated!==undefined)plot=compilePlot({...object,expression:`y=${isolated}`},view);
     }
     if(plot.kind==='explicit'&&!plot.periodic)plot.periodic=composedPeriodicForm(plot.source,object.parameters);
    }
    entry={key,plot,residual:plot.kind==='implicit'&&!object.plot&&isImplicit2D(object.expression)?compileRelation(object.expression,object.parameters):undefined};
    if(view==='2d'&&!object.plot&&!object.restrictions?.length&&(plot.kind==='implicit'||plot.kind==='region')){
     const relation=relationSource(object.expression,view);
     if(relation.operator!=='!='){
      entry.ellipse=ellipseEquation2D(plot.source,object.parameters);
      if(entry.ellipse&&plot.kind==='region')entry.exterior=(entry.ellipse.sign>0)===relation.operator.startsWith('>');
     }
    }
    cache.set(object.id,entry);
   }
   const {plot}=entry;
   
   if(plot.periodic){
    const stroke=!input.selected||input.selected===object.id?3:2.2;
    periods[object.id]=periodicPeriod(plot.periodic);
    densities[object.id]=periodicDensityRows(plot.periodic,screen,stroke);
    if(plot.periodic.vertical&&periods[object.id]*camera.s<stroke/4&&densities[object.id].length){
     paths[object.id]='';
     continue;
    }
   }
   if(plot.kind==='implicit'||plot.kind==='region'){
    const sy=camera.sy??camera.s;
    const dense=plot.kind==='implicit'&&!object.restrictions?.length&&entry.residual?implicitLineRendering(entry.residual,camera,size,padding,input.selected===object.id?3:2.2):undefined;
    if(dense){
     paths[object.id]=dense.path;
     if(dense.covered){coverages[object.id]=true;regions[object.id]=`M${-padding},${-padding}H${size.w+padding}V${size.h+padding}H${-padding}Z`;}
     continue;
    }
    if(entry.ellipse){
     const {center,u,v}=entry.ellipse;
     const outline=ellipsePath([px(center[0]),py(center[1])],[u[0]*camera.s,-u[1]*sy],[v[0]*camera.s,-v[1]*sy]);
     if(outline){
      paths[object.id]=outline;
      if(plot.kind==='region')regions[object.id]=(entry.exterior?`M${-padding},${-padding}H${size.w+padding}V${size.h+padding}H${-padding}Z `:'')+outline;
      continue;
     }
    }
    const lines=contourPaths(entry.residual??plot.residual,limits,[camera.s,sy],anchors);
    paths[object.id]=lines.map(line=>line.map(([x,y],i)=>`${i?'L':'M'}${px(x).toFixed(2)},${py(y).toFixed(2)}`).join(' ')).join(' ');
    if(plot.kind==='region'){
     const cell=6;let d='';
     // Combine adjacent filled cells into row spans instead of emitting a rectangle per cell.
     for(let y=-padding;y<size.h+padding;y+=cell){let start:number|null=null;for(let x=-padding;x<=size.w+padding+cell;x+=cell){const inside=x<size.w+padding&&plot.contains(wx(x+cell/2),wy(y+cell/2));if(inside&&start===null)start=x;if(!inside&&start!==null){d+=`M${start} ${y}h${x-start}v${cell}h-${x-start}Z`;start=null;}}}regions[object.id]=d;
    }
   }else{
    const interval=plot.kind==='parametric'||plot.kind==='polar'?plot.range:[limits.left,limits.right] as [number,number];
    const explicitAnchors=plot.kind==='explicit'?anchors?.filter(({x,y})=>{
     const value=plot.value(x);
     return Number.isFinite(value)&&Math.abs(py(value)-py(y))<=.1;
    }):undefined;
    paths[object.id]=sampleCurve(plot,interval,Math.ceil((size.w+padding*2)/2),curvePixelTolerance,p=>[px(p[0]),py(p[1]),0],screen,explicitAnchors).map(line=>line.map((p,i)=>`${i?'L':'M'}${px(p[0]).toFixed(2)},${py(p[1]).toFixed(2)}`).join(' ')).join(' ');
   }
  }catch(e){errors.push(`${object.name}：${(e as Error).message}`);}
  return {view,camera,size,signature:plotSignature(objects,view,input.anchors),paths,regions,coverages,periods,densities,errors};
 };
}
