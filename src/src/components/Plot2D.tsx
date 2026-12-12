import {periodicBlend} from '../periodicRendering';
import {AxisScaleControls} from './AxisScaleControls';
import { FloatingGlassToolbar, LiquidGlassButton, LiquidGlassLabel } from './LiquidGlass';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, Check, X } from 'lucide-react';
import type { MathObject, Region, View } from '../model';
import {compileExpression,evaluate} from '../math';
import type { Analysis, SeriesData } from '../calculus';
import { useTheme } from '../ThemeContext';
import {usePlotRender} from '../usePlotRender';
import {functionColor} from '../functionColor';
import {type ViewportCamera,zoomViewport,gridStep,gridTicks,formatTick} from '../viewport';
import type {SequenceBand, SequenceViewport} from '../sequenceTypes';
import {scatterBodyDiameter,scatterBridgeWidth,scatterCoverageFull,scatterDiameter} from '../sequenceMarks';
import {curvePixelTolerance} from '../curveSampling';
import {sampleCurve,type Point3} from '../plotRuntime';
export type RegionMode='observe'|'select'|'draw';
export type ScatterPoint={id:string;seriesId:string;n:number;value:number;display?:string;color?:string;quantity?:string;valueKind?:string};
type ScatterDensity={id:string;color:string;bands:SequenceBand[]};
type Scatter={points:ScatterPoint[];density?:ScatterDensity[];fitPoints?:ScatterPoint[];selected?:string;onSelect:(id:string)=>void;onRangeChange?:(first:number,last:number,viewport:SequenceViewport)=>void;references?:{id:string;value:number;color:string}[]};
function ScatterCoverage({density,camera,size}:{density:ScatterDensity;camera:ViewportCamera;size:{w:number;h:number}}){
 const {bands}=density;
 // Build the path once per worker frame and reproject it while the camera moves.
 const base=useMemo(()=>{
  const yScale=camera.sy??camera.s;
  const x=(n:number)=>size.w/2+(n-camera.x)*camera.s;
  const y=(value:number)=>size.h/2-(value-camera.y)*yScale;
  let path='';
  for(const band of bands){
   const left=Math.max(-size.w,x(band.left)),right=Math.min(2*size.w,x(band.right));
   const top=Math.max(-size.h,y(band.top)),bottom=Math.min(2*size.h,y(band.bottom));
   if(right<left||bottom<top)continue;
   const l=left.toFixed(1),r=right.toFixed(1),t=top.toFixed(1),b=bottom.toFixed(1);
   // A single occupied point has zero span: the round cap supplies its normal diameter.
   path+=l===r||t===b?`M${l} ${t}L${r} ${b}`:`M${l} ${t}H${r}V${b}H${l}Z`;
  }
  return {path,camera,size,yScale};
 },[bands]);
 const yScale=camera.sy??camera.s,sx=camera.s/base.camera.s,sy=yScale/base.yScale;
 const tx=size.w/2+(base.camera.x-camera.x)*camera.s-sx*base.size.w/2;
 const ty=size.h/2-(base.camera.y-camera.y)*yScale-sy*base.size.h/2;
 if(![sx,sy,tx,ty].every(Number.isFinite))return null;
 return <path data-sequence-coverage={density.id} d={base.path} transform={`translate(${tx} ${ty}) scale(${sx} ${sy})`}
  fill={density.color} stroke={density.color} strokeWidth={scatterBodyDiameter} strokeLinejoin="round" strokeLinecap="round"
  vectorEffect="non-scaling-stroke" pointerEvents="none"/>;
}

type ScreenPoint={point:ScatterPoint;x:number;y:number};
function beadPath(points:ScreenPoint[],radius:number){
 let path='',previous:ScreenPoint|undefined;
 const diameter=radius*2;
 for(const current of points){
  const {x,y,point}=current;
  path+=`M${x-radius} ${y}a${radius} ${radius} 0 1 0 ${diameter} 0a${radius} ${radius} 0 1 0 ${-diameter} 0Z`;
  if(previous){
   const dx=x-previous.x,dy=y-previous.y;
   const halfWidth=scatterBridgeWidth(point.n-previous.point.n,dx,dy)/2;
   const distance=Math.hypot(dx,dy);
   if(halfWidth>0&&distance>0){
    const width=(halfWidth+(radius-4))*Math.min(1,halfWidth);
    const ox=width*dy/distance,oy=width*dx/distance;
    path+=`M${previous.x-ox} ${previous.y+oy}L${x-ox} ${y+oy}L${x+ox} ${y-oy}L${previous.x+ox} ${previous.y-oy}Z`;
   }
  }
  previous=current;
 }
 return path;
}

function ScatterMarks({scatter,scale,points,background,defaultColor}:{scatter:Scatter;scale:number;points:ScreenPoint[];background:string;defaultColor:string}){
 const separate=scale>=scatterDiameter;
 const layers=new Map<string,ScreenPoint[]>();
 for(const entry of points){
  const list=layers.get(entry.point.seriesId);
  if(list)list.push(entry);
  else layers.set(entry.point.seriesId,[entry]);
 }
 return <g className="sequence-scatter-points">{[...layers].map(([id,list])=>{
  const color=list[0].point.color??defaultColor;
  return <g key={id}>
   {!separate&&<g data-sequence-beads={id} pointerEvents="none">
    <path d={beadPath(list,6)} fill={background}/>
    <path d={beadPath(list,4)} fill={color}/>
   </g>}
   {list.map(({point,x,y},i)=>{
    const active=point.id===scatter.selected;
    const hasTarget=scale>=scatterDiameter/2||scale>=scatterCoverageFull&&list.slice(Math.max(0,i-4),i+5).every(other=>other.point===point||Math.hypot(x-other.x,y-other.y)>=scatterDiameter);
    if(!active&&!hasTarget)return null;
    return <g key={point.id} data-scatter-point={point.id}>
     {separate&&<circle cx={x} cy={y} r="5" fill={color} stroke={background} strokeWidth="2"/>}
     {hasTarget&&<foreignObject x={x-18} y={y-18} width="36" height="36"><button className="scatter-point-hit" type="button"
      aria-label={`${point.valueKind==='部分和'?'部分和点':'数列点'} n=${point.n}，${point.quantity??'aₙ'}=${point.display??point.value}`}
      aria-pressed={active} onClick={e=>{if(e.detail===0)scatter.onSelect(point.id);}}/></foreignObject>}
    </g>;
   })}
  </g>;
 })}</g>;
}
export type PlotMarker={x:number;y:number;label?:string};
const finiteMarker=({x,y}:PlotMarker)=>Number.isFinite(x)&&Number.isFinite(y);

type Props={markers?:readonly PlotMarker[];view:View;objects:MathObject[];selected:string;onSelect:(id:string)=>void;bounds:[number,number];onBounds:(b:[number,number])=>void;region:Region;onRegion:(r:Region)=>void;mode:RegionMode;tool:Region['kind'];order:number;amplitude:number;grid:boolean;axes:boolean;errorView?:boolean;series?:SeriesData;analyses?:Record<string,Analysis>;scatter?:Scatter};
export function Plot2D(p:Props){
 const integralFillId=useId();
 const theme=useTheme(),ui=theme.tokens,curveColor=(color:string)=>color==='#587bea'?ui.graphCurve:color;
 const host=useRef<HTMLDivElement>(null),svg=useRef<SVGSVGElement>(null);
 const [size,setSize]=useState({w:800,h:600});
 const [camera,setCamera]=useState<ViewportCamera>({x:0,y:0,s:65});
 function axisZoom(axis:'x'|'y',factor:number){autoFit.current=false;setCamera(c=>{const next=(axis==='x'?c.s:c.sy??c.s)*factor;if(!Number.isFinite(next)||next<=0)return c;return axis==='x'?{...c,s:next,sy:c.sy??c.s}:{...c,sy:next};});}
 const cameraFrame=useRef(0),pendingCamera=useRef<typeof camera|null>(null);
 function scheduleCamera(value:typeof camera){pendingCamera.current=value;if(!cameraFrame.current)cameraFrame.current=requestAnimationFrame(()=>{cameraFrame.current=0;const next=pendingCamera.current;pendingCamera.current=null;if(next)setCamera(next);});}
 useEffect(()=>()=>cancelAnimationFrame(cameraFrame.current),[]);
 const autoFit=useRef(true),scatterData=useRef(p.scatter);scatterData.current=p.scatter;
 const markerData=useRef(p.markers);markerData.current=p.markers;
 const [draft,setDraft]=useState<[number,number][]>([]);
 const pointers=useRef(new Map<number,{x:number;y:number}>());
 const drag=useRef<{kind:string;start:[number,number];r:Region;cam:typeof camera;pixel:[number,number]}|null>(null);
 const pinch=useRef<{distance:number;mid:[number,number];cam:typeof camera}|null>(null);
 useEffect(()=>{let measured=false;const ro=new ResizeObserver(entries=>{const {width,height}=entries[0].contentRect;setSize({w:width,h:height});if((!measured||(scatterData.current||markerData.current?.length)&&autoFit.current)&&width&&height){measured=true;if(!scatterData.current||width>100&&height>160)setCamera(defaultCamera(width,height));}});if(host.current)ro.observe(host.current);return()=>ro.disconnect();},[]);
 function defaultCamera(width=size.w,height=size.h):ViewportCamera{
  const scatter=scatterData.current;
  if(scatter){
   const points=scatter.fitPoints??scatter.points;
   if(!points.length)return {x:0,y:0,s:60};
   const right=Math.max(5,...points.map(point=>point.n));
   const ys=points.map(point=>point.value),bottom=Math.min(0,...ys),top=Math.max(2,...ys);
   const xScale=(width-100)/Math.max(6,right);
   const yScale=Math.max(10,height-100)/2/Math.max(5,top/2-bottom/2);
   return {x:right/2,y:top/2+bottom/2,s:Math.max(Number.MIN_VALUE,Math.min(60,xScale,yScale))};
  }
  if(p.view==='region'){const r=p.region,s=Math.max(12,Math.min(60,(height-65)/(2*r.ry),(width-90)/(2*r.rx)));return {x:r.cx,y:r.cy,s};}
  const s=p.view==='integral'?Math.max(20,Math.min(60,height/4,width/7)):60;
  const markers=markerData.current?.filter(finiteMarker);
  if(markers?.length){
   // Leave room for the toolbar at the right edge of the plot.
   const halfWidth=Math.max(1,width/2-Math.min(64,width/4)),halfHeight=Math.max(1,height/2-24);
   if(markers.some(point=>Math.abs(point.x)>halfWidth/s||Math.abs(point.y)>halfHeight/s)){
    const xs=markers.map(point=>point.x),ys=markers.map(point=>point.y);
    const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
    return {x:left/2+right/2,y:bottom/2+top/2,s:Math.min(s,halfWidth/(right/2-left/2),halfHeight/(top/2-bottom/2))};
   }
  }
  return {x:0,y:p.view==='integral'?height*.20/s:0,s};
 }
 function resetCamera(){
  cancelAnimationFrame(cameraFrame.current);
  cameraFrame.current=0;
  pendingCamera.current=null;
  setCamera(defaultCamera());
 }
 useEffect(()=>{resetCamera();setDraft([]);},[p.view]);
 const px=(x:number)=>size.w/2+(x-camera.x)*camera.s,py=(y:number)=>size.h/2-(y-camera.y)*(camera.sy??camera.s);
 const world=(x:number,y:number):[number,number]=>[(x-size.w/2)/camera.s+camera.x,(size.h/2-y)/(camera.sy??camera.s)+camera.y];
 const local=(e:React.PointerEvent)=>{const r=svg.current!.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 const limits={left:world(0,0)[0],right:world(size.w,0)[0],top:world(0,0)[1],bottom:world(0,size.h)[1]};
 const scatterFirst=Math.floor(limits.left),scatterLast=Math.ceil(limits.right),onScatterRange=p.scatter?.onRangeChange;
 const scatterYScale=camera.sy??camera.s;
 useEffect(()=>{
  if(onScatterRange&&size.w>0&&size.h>0)onScatterRange(scatterFirst,scatterLast,{
   xScale:camera.s,yScale:scatterYScale,bottom:limits.bottom,top:limits.top,width:size.w,height:size.h,
  });
 },[onScatterRange,scatterFirst,scatterLast,camera.s,scatterYScale,limits.bottom,limits.top,size.w,size.h]);
 const scatterFit=p.scatter?.fitPoints;
 useEffect(()=>{
  if(!scatterFit?.length||!autoFit.current||size.w<=100||size.h<=160)return;
  const next=defaultCamera();
  setCamera(previous=>previous.x===next.x&&previous.y===next.y&&previous.s===next.s&&previous.sy===next.sy?previous:next);
 },[scatterFit]);
 function start(e:React.PointerEvent,kind='pan'){
  if(e.button!==0)return;
  const pos=local(e);pointers.current.set(e.pointerId,pos);svg.current?.setPointerCapture(e.pointerId);
  if(pointers.current.size===2){if(p.scatter||p.markers?.length)autoFit.current=false;const [a,b]=[...pointers.current.values()];pinch.current={distance:Math.hypot(b.x-a.x,b.y-a.y),mid:[(a.x+b.x)/2,(a.y+b.y)/2],cam:camera};drag.current=null;return;}
  if(p.view==='region'&&kind==='pan'&&p.mode==='draw')kind='draw';
  const w=world(pos.x,pos.y);
  drag.current={kind,start:w,r:structuredClone(p.region),cam:camera,pixel:[pos.x,pos.y]};
  if(kind==='draw'){if(p.tool==='free')setDraft([w]);else p.onRegion({kind:p.tool,cx:w[0],cy:w[1],rx:.01,ry:.01,points:[]});}
 }
 function move(e:React.PointerEvent){
  if(!pointers.current.has(e.pointerId))return;
  const pos=local(e);pointers.current.set(e.pointerId,pos);
  if(pointers.current.size===2&&pinch.current){const [a,b]=[...pointers.current.values()],g=pinch.current,s=zoomViewport(g.cam,Math.log(Math.hypot(b.x-a.x,b.y-a.y)/Math.max(.001,g.distance)),size).s,mx=(a.x+b.x)/2,my=(a.y+b.y)/2;const sy=g.cam.sy===undefined?s:g.cam.sy*s/g.cam.s;const wx=g.cam.x+(g.mid[0]-size.w/2)/g.cam.s,wy=g.cam.y+(size.h/2-g.mid[1])/(g.cam.sy??g.cam.s);scheduleCamera({s,...(!p.scatter||g.cam.sy!==undefined?{sy}:{}),x:wx-(mx-size.w/2)/s,y:wy-(size.h/2-my)/sy});return;}
  const d=drag.current;if(!d)return;const w=world(pos.x,pos.y);
  if(p.scatter&&d.kind==='pan'){
   if(autoFit.current&&Math.hypot(pos.x-d.pixel[0],pos.y-d.pixel[1])<6)return;
   autoFit.current=false;
  }
  if(d.kind==='pan')scheduleCamera({...d.cam,x:d.cam.x-(pos.x-d.pixel[0])/d.cam.s,y:d.cam.y+(pos.y-d.pixel[1])/(d.cam.sy??d.cam.s)});
  if(d.kind==='a'||d.kind==='b'){const b:[number,number]=[...p.bounds];b[d.kind==='a'?0:1]=Math.round(Math.max(-10,Math.min(10,w[0]))*100)/100;p.onBounds(b);}
  if(d.kind==='move'){const dx=w[0]-d.start[0],dy=w[1]-d.start[1];p.onRegion({...d.r,cx:d.r.cx+dx,cy:d.r.cy+dy,points:d.r.points.map(([x,y])=>[x+dx,y+dy])});}
  if(d.kind==='resize'){const rx=Math.max(.05,Math.abs(w[0]-d.r.cx)),ry=p.region.kind==='circle'?rx:Math.max(.05,Math.abs(w[1]-d.r.cy));if(d.r.kind==='free'){const sx=rx/d.r.rx,sy=ry/d.r.ry;p.onRegion({...d.r,rx,ry,points:d.r.points.map(([x,y])=>[d.r.cx+(x-d.r.cx)*sx,d.r.cy+(y-d.r.cy)*sy])});}else p.onRegion({...d.r,rx,ry});}
  if(d.kind==='draw'){if(p.tool==='free')setDraft(old=>old.length<3000?[...old,w]:old);else{const rx=Math.max(.03,Math.abs(w[0]-d.start[0])/2),ry=p.tool==='circle'?rx:Math.max(.03,Math.abs(w[1]-d.start[1])/2);p.onRegion({kind:p.tool,cx:(w[0]+d.start[0])/2,cy:p.tool==='circle'?d.start[1]+Math.sign(w[1]-d.start[1])*rx:(w[1]+d.start[1])/2,rx,ry,points:[]});}}
 }
 function end(e:React.PointerEvent){const d=drag.current;if(p.scatter&&e.type==='pointerup'&&d?.kind==='pan'){const pos=local(e);if(Math.hypot(pos.x-d.pixel[0],pos.y-d.pixel[1])<6){const closest=p.scatter.points.reduce<ScatterPoint|undefined>((best,t)=>Math.hypot(px(t.n)-pos.x,py(t.value)-pos.y)<Math.hypot(best?px(best.n)-pos.x:Infinity,best?py(best.value)-pos.y:Infinity)?t:best,undefined);if(closest&&Math.hypot(px(closest.n)-pos.x,py(closest.value)-pos.y)<=22)p.scatter.onSelect(closest.id);}}pointers.current.delete(e.pointerId);drag.current=null;pinch.current=null;}
 function finish(){if(draft.length<3)return;const xs=draft.map(p=>p[0]),ys=draft.map(p=>p[1]),minx=Math.min(...xs),maxx=Math.max(...xs),miny=Math.min(...ys),maxy=Math.max(...ys);p.onRegion({kind:'free',cx:(minx+maxx)/2,cy:(miny+maxy)/2,rx:Math.max(.05,(maxx-minx)/2),ry:Math.max(.05,(maxy-miny)/2),points:draft});setDraft([]);}
 const curve=(fn:(x:number)=>number,breakInterval?:[number,number])=>{
  const lo=world(-6,0)[0],hi=world(size.w+6,0)[0],intervals:[number,number][]=[];
  if(breakInterval){
   const [start,period]=breakInterval;
   if(!(period*camera.s>=1))return '';
   const first=Math.floor((lo-start)/period),last=Math.floor((hi-start)/period);
   if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||last-first>size.w+16)return '';
   for(let k=0;k<=last-first;k++){
    const a=start+(first+k)*period,b=a+period;
    const end=b<=hi?b-4*Number.EPSILON*Math.max(period,Math.abs(b)):hi;
    if(end>Math.max(a,lo))intervals.push([Math.max(a,lo),end]);
   }
  }else intervals.push([lo,hi]);
  const sampler={kind:'explicit' as const,point:(x:number):Point3=>[x,fn(x),0]};
  const project=([x,y]:Point3):Point3=>[px(x),py(y),0];
  const clip={left:-6,right:size.w+6,top:-6,bottom:size.h+6};
  return intervals.flatMap(range=>sampleCurve(sampler,range,Math.ceil((range[1]-range[0])*camera.s/2),curvePixelTolerance,project,clip))
   .map(line=>line.map(([x,y],i)=>`${i?'L':'M'}${px(x).toFixed(2)},${py(y).toFixed(2)}`).join(' ')).join(' ');
 };
 const regionPath=p.region.points.map(([x,y],i)=>`${i?'L':'M'}${px(x)},${py(y)}`).join(' ')+' Z';
 const chosen=p.objects.find(o=>o.id===p.selected)??p.objects[0];
 const value=(x:number)=>{try{return chosen?evaluate(chosen.expression,x,chosen.parameters??{}):NaN;}catch{return NaN;}};
 const seriesSource=useMemo(()=>{
  if(!chosen||p.view!=='taylor'&&p.view!=='fourier')return;
  try{return compileExpression(chosen.expression,chosen.parameters??{});}catch{return;}
 },[chosen,p.view]);
 const originalSeries=(x:number)=>{
  const series=p.series;
  if(!series?.interval)return seriesSource?.(x)??NaN;
  const [lo,hi]=series.interval,length=hi-lo,half=series.extension==='odd'||series.extension==='even',period=half?2*length:length;
  const time=((x-lo)%period+period)%period;
  const reverse=half&&time>length;
  return (reverse&&series.extension==='odd'?-1:1)*(seriesSource?.(lo+(reverse?period-time:time))??NaN);
 };
 const approximation=(x:number)=>{const s=p.series;if(!s)return NaN;const u=x-(s.center??0);if(s.coefficients)return s.coefficients.reduceRight((sum,c)=>sum*u+c,0);let sum=(s.a0??0)/2;for(let k=0;k<(s.a?.length??0);k++){const angle=(k+1)*u*(s.frequency??1);sum+=s.a![k]*Math.cos(angle)+s.b![k]*Math.sin(angle);}return sum;};
 const fillPath=(lo:number,hi:number,positive:boolean)=>{let path='',started=false,last=lo;for(let i=0;i<=240;i++){const x=lo+(hi-lo)*i/240,y=value(x);if(!Number.isFinite(y)||Math.abs(py(y))>size.h*5){if(started)path+=`L ${px(last)} ${py(0)} Z `;started=false;continue;}if(!started){path+=`M ${px(x)} ${py(0)} `;started=true;}path+=`L ${px(x)} ${py(positive?Math.max(0,y):Math.min(0,y))} `;last=x;}if(started)path+=`L ${px(last)} ${py(0)} Z`;return path;};
 const step=gridStep(camera.s,Boolean(p.scatter));
 const stepY=gridStep(camera.sy??camera.s,Boolean(p.scatter));
 const ticks=(lo:number,hi:number)=>gridTicks(lo,hi,step);
 const yTicks=()=>gridTicks(limits.bottom,limits.top,stepY);
 const r=p.region;const active=p.view==='region';
 const visibleScatter=p.scatter?.points.flatMap(point=>{
  const x=px(point.n),y=py(point.value);
  return x>-20&&x<size.w+20&&y>-20&&y<size.h+20?[{point,x,y}]:[];
 })??[];
 const selectedPoint=camera.s>scatterCoverageFull?p.scatter?.points.find(point=>point.id===p.scatter?.selected):undefined;
 const rendered=usePlotRender({view:p.view,objects:p.objects,selected:p.selected,camera,size,anchors:p.markers});
 const geometryTransform=`translate(${rendered.transform.x} ${rendered.transform.y}) scale(${rendered.transform.scale} ${rendered.transform.scaleY})`;

 return <div className={`plot-host ${p.mode==='draw'&&active?'drawing':''}`} ref={host}>
  <svg ref={svg} width="100%" height="100%" data-axis-scale={`${camera.s},${camera.sy??camera.s}`} data-world-view={`${camera.x},${camera.y},${camera.s}`} data-plot-ready={rendered.ready} data-render-camera={rendered.baseCamera?`${rendered.baseCamera.x},${rendered.baseCamera.y},${rendered.baseCamera.s}`:undefined} aria-label={p.scatter?'数列散点画布':active?'XY 积分域编辑画布':'二维数学绘图画布'} tabIndex={p.scatter?0:undefined} onKeyDown={e=>{if(!p.scatter||e.target!==e.currentTarget)return;const delta:Record<string,[number,number]>={ArrowLeft:[-45,0],ArrowRight:[45,0],ArrowUp:[0,45],ArrowDown:[0,-45]};if(delta[e.key]){autoFit.current=false;e.preventDefault();const [x,y]=delta[e.key];setCamera(c=>({...c,x:c.x+x/c.s,y:c.y+y/(c.sy??c.s)}));}}} onPointerDown={e=>start(e)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onWheel={e=>{if(p.scatter||p.markers?.length)autoFit.current=false;const rect=e.currentTarget.getBoundingClientRect();setCamera(c=>zoomViewport(c,-e.deltaY*.001,size,{x:e.clientX-rect.left,y:e.clientY-rect.top}));}}>
   <defs><linearGradient id={integralFillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a183d9" stopOpacity=".28"/><stop offset="1" stopColor="#a183d9" stopOpacity=".08"/></linearGradient></defs>
   {p.objects.filter(o=>o.visible&&rendered.densities?.[o.id]?.length>0).map(o=><g key={o.id} className="periodic-density" data-density={o.id} transform={geometryTransform} opacity={periodicBlend(rendered.periods[o.id]*camera.s,o.id===p.selected?3:2.2)*(o.id===p.selected?1:.65)} style={{pointerEvents:'none'}}>{rendered.densities[o.id].map((r,i)=><rect key={i} x={r.left} y={r.top} width={r.right-r.left} height={r.bottom-r.top} fill={functionColor(o,theme)} fillOpacity={r.opacity}/>)}</g>)}
   {p.grid&&<g data-grid-step={step} stroke={ui.graphGrid} strokeWidth="1">{ticks(limits.left,limits.right).map(x=><line key={'x'+x} x1={px(x)} x2={px(x)} y1={0} y2={size.h}/>)}{yTicks().map(y=><line key={'y'+y} y1={py(y)} y2={py(y)} x1={0} x2={size.w}/>)}</g>}
   {p.scatter?.density?.map(density=><ScatterCoverage key={density.id} density={density} camera={camera} size={size}/>)}
   {p.axes&&<g><path d={`M 0 ${py(0)} H ${size.w} M ${px(0)} 0 V ${size.h}`} stroke={ui.graphAxis} strokeWidth="1.3"/><g fill={ui.graphAxis} fontSize="11" fontFamily="system-ui">{ticks(limits.left,limits.right).filter(x=>x!==0&&(!p.scatter||Number.isInteger(x))).map(x=><text key={x} x={px(x)} y={Math.max(16,Math.min(size.h-10,py(0)+19))} textAnchor="middle">{formatTick(x,step)}</text>)}{yTicks().filter(y=>y!==0&&(!p.scatter||(py(y)>65&&py(y)<size.h-20))).map(y=><text key={y} x={Math.max(18,Math.min(size.w-12,px(0)-12))} y={py(y)+4} textAnchor="end">{formatTick(y,stepY)}</text>)}<text x={size.w-16} y={Math.max(20,Math.min(size.h-10,py(0)-10))}>{p.scatter?'n':'x'}</text><text x={Math.max(15,Math.min(size.w-25,px(0)+12))} y={p.scatter?56:20}>{p.scatter?'值':'y'}</text><text x={px(0)-13} y={py(0)+19}>0</text></g></g>}
   {p.scatter?.references?.filter(line=>limits.right>=0&&line.value>=limits.bottom&&line.value<=limits.top).map(line=>
    <line key={line.id} x1={Math.max(0,px(0))} y1={py(line.value)} x2={size.w} y2={py(line.value)} stroke={line.color} strokeDasharray="5 4" aria-label="级数极限参考线"/>)}
   {p.scatter&&<ScatterMarks scatter={p.scatter} scale={camera.s} points={visibleScatter} background={ui.background} defaultColor={ui.graphCurve}/>}
   {p.view==='integral'&&chosen?.visible&&<><path d={fillPath(Math.min(...p.bounds),Math.max(...p.bounds),true)} fill={`url(#${integralFillId})`}/><path d={fillPath(Math.min(...p.bounds),Math.max(...p.bounds),false)} fill="#e7778d28"/>{p.bounds.map((b,i)=>{const y=value(b);return <g key={i} className="boundary" onPointerDown={e=>{e.stopPropagation();start(e,i===0?'a':'b');}}><line x1={px(b)} x2={px(b)} y1={0} y2={size.h} stroke="#9d78cf" strokeWidth="24" opacity="0"/><line x1={px(b)} x2={px(b)} y1={py(0)} y2={Number.isFinite(y)?py(y):py(0)} stroke="#9d78cf" strokeWidth="2" strokeDasharray="5 4"/><circle cx={px(b)} cy={py(0)} r="9" fill="white" stroke="#9d78cf" strokeWidth="3"/><text x={px(b)} y={py(0)+30} fill="#8766bc" textAnchor="middle" fontSize="12">{i===0?'下限':'上限'} = {b.toFixed(2)}</text></g>;})}</>}
   {(p.view==='taylor'||p.view==='fourier')&&chosen?.visible&&<><path className="graph-curve" d={curve(x=>p.errorView?(p.view==='taylor'?originalSeries(x)-approximation(x):(p.series?.a?.[0]??0)*Math.cos(x)+(p.series?.b?.[0]??0)*Math.sin(x)):originalSeries(x),p.errorView?undefined:p.series?.interval?[p.series.interval[0],p.series.interval[1]-p.series.interval[0]]:chosen.expression==='sign(sin(x))'?[0,Math.PI]:undefined)} fill="none" stroke={p.errorView?ui.accentSecondary:curveColor(chosen.color)} strokeWidth="2.5" strokeDasharray={p.errorView?'5 3':undefined}/>{!p.errorView&&p.series&&<path data-series-partial="true" d={curve(approximation)} fill="none" stroke={ui.accentSecondary} strokeWidth="2.6"/>}</>}
   {(['2d','polar','integral'].includes(p.view))&&p.objects.filter(o=>o.visible).map(o=>{let d='';try{d=['2d','polar'].includes(p.view)?rendered.paths[o.id]??'':curve(x=>evaluate(o.expression,x,o.parameters??{}));}catch{return null;}const stroke=o.id===p.selected?3:2.2,blend=rendered.periods?.[o.id]?periodicBlend(rendered.periods[o.id]*camera.s,stroke):0;return <g key={o.id} data-curve={o.id} transform={['2d','polar'].includes(p.view)&&!rendered.coverages?.[o.id]?geometryTransform:undefined}>{rendered.regions[o.id]&&<path d={rendered.regions[o.id]} fill={functionColor(o,theme)} fillOpacity={rendered.coverages?.[o.id]?(o.id===p.selected?1:.65):.13} fillRule="evenodd" pointerEvents="none"/>}<path vectorEffect="non-scaling-stroke" className="graph-curve" style={{pointerEvents:'none'}} d={d} fill="none" stroke={functionColor(o,theme)} strokeDasharray={/[<>](?!=)/.test(o.expression)?'6 4':undefined} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" opacity={(o.id===p.selected?1:.65)*(1-blend)}/></g>;})}
   {(['2d','polar','integral'].includes(p.view))&&p.objects.filter(o=>o.visible).flatMap(o=>(p.analyses?.[o.id]?.points??[]).map((point,i)=><g key={o.id+i} data-analysis={point.kind}><circle cx={px(point.x)} cy={py(point.y)} r="5" fill="white" stroke={functionColor(o,theme)} strokeWidth="2"/><text x={px(point.x)+(px(point.x)>size.w-120?-9:9)} y={Math.max(18,py(point.y)-10)} textAnchor={px(point.x)>size.w-120?'end':'start'} fill={functionColor(o,theme)} fontSize="11">{point.kind==='zero'?'零点':point.kind==='min'?'极小':'极大'} ({Number(point.x.toFixed(3))}, {Number(point.y.toFixed(3))})</text></g>))}
   {p.markers?.filter(finiteMarker).map((point,index)=><circle key={index} data-plot-marker cx={px(point.x)} cy={py(point.y)}
    r={5} fill={ui.graphCurve} stroke={ui.graphBackground} strokeWidth={2} pointerEvents="none" role="img"
    aria-label={point.label??`(${point.x}, ${point.y})`}/>)}
   {active&&<g className={p.mode==='select'?'region-select':''} onPointerDown={e=>{if(p.mode==='select'){e.stopPropagation();start(e,'move');}}}>
    {r.kind==='circle'?<circle cx={px(r.cx)} cy={py(r.cy)} r={r.rx*camera.s} fill="#5378e829" stroke="#6486eb" strokeWidth="2"/>:r.kind==='rect'?<rect x={px(r.cx-r.rx)} y={py(r.cy+r.ry)} width={2*r.rx*camera.s} height={2*r.ry*camera.s} fill="#5378e829" stroke="#6486eb" strokeWidth="2"/>:<path d={regionPath} fill="#5378e829" stroke="#6486eb" strokeWidth="2"/>}
    {p.mode==='select'&&<><circle cx={px(r.cx)} cy={py(r.cy)} r="5" fill="#5378e8"/><rect x={px(r.cx+r.rx)-7} y={py(r.cy+r.ry)-7} width="14" height="14" rx="4" fill="white" stroke="#5378e8" strokeWidth="2" onPointerDown={e=>{e.stopPropagation();start(e,'resize');}}/><circle cx={px(r.cx+r.rx)} cy={py(r.cy+r.ry)} r="22" fill="transparent" onPointerDown={e=>{e.stopPropagation();start(e,'resize');}}/></>}
    <text x={px(r.cx)} y={py(r.cy)-18} fill="#5378e8" textAnchor="middle" fontFamily="Cambria Math,serif" fontStyle="italic" fontSize="24" pointerEvents="none">D</text>
   </g>}
   {draft.length>0&&<path d={draft.map(([x,y],i)=>`${i?'L':'M'} ${px(x)} ${py(y)}`).join(' ')} fill="none" stroke="#5378e8" strokeWidth="2" strokeDasharray="4 3"/>}
  </svg>
  {rendered.errors.length>0&&<div className="plot-runtime-error" role="alert">{rendered.errors.join("；")}</div>}
  {selectedPoint&&px(selectedPoint.n)>=0&&px(selectedPoint.n)<=size.w&&py(selectedPoint.value)>=0&&py(selectedPoint.value)<=size.h&&<LiquidGlassLabel className="scatter-value-label" role="status" style={{left:Math.max(8,Math.min(size.w-170,px(selectedPoint.n)+14)),top:Math.max(8,Math.min(size.h-70,py(selectedPoint.value)-62))}}><span>n = {selectedPoint.n} · {selectedPoint.quantity??'aₙ'} = {selectedPoint.display??selectedPoint.value}</span>{selectedPoint.valueKind&&<small>{selectedPoint.valueKind}</small>}</LiquidGlassLabel>}
  {draft.length>0&&<div className="draft-actions"><button className="primary" onClick={finish} disabled={draft.length<3}><Check size={16}/>完成区域</button><button onClick={()=>setDraft([])}><X size={16}/>取消</button></div>}
  <FloatingGlassToolbar className="canvas-tools"><LiquidGlassButton aria-label="放大" title="放大" onClick={()=>{if(p.scatter||p.markers?.length)autoFit.current=false;setCamera(c=>zoomViewport(c,Math.log(1.25),size));}}><Plus size={19}/></LiquidGlassButton><LiquidGlassButton aria-label="缩小" title="缩小" onClick={()=>{if(p.scatter||p.markers?.length)autoFit.current=false;setCamera(c=>zoomViewport(c,-Math.log(1.25),size));}}><Minus size={19}/></LiquidGlassButton><AxisScaleControls onZoom={axisZoom}/><span/><LiquidGlassButton aria-label={p.scatter?'恢复数列视图':'恢复二维视图'} title="恢复视图" onClick={()=>{autoFit.current=true;resetCamera();}}><RotateCcw size={18}/></LiquidGlassButton></FloatingGlassToolbar>


 </div>;
}




