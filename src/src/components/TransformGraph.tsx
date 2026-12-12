import {useEffect,useRef,useState} from 'react';
import {Minus,Plus,RotateCcw} from 'lucide-react';
import {requestMath} from '../mathClient';
import type {TransformPoint,TransformRequest,TransformResult} from '../transformModel';
import {formatTick,gridStep,gridTicks} from '../viewport';
import {useGeometryViewport} from './useGeometryViewport';
import {ThemeSelect} from './ThemeSelect';
import {LiquidGlassButton} from './LiquidGlass';
import {EquationMath} from './EquationMath';

// The range is a viewport sampling window, never a restriction on F(ω).
export function TransformGraph({request,result,spectrum,onSpectrum}:{request:TransformRequest;result:TransformResult;spectrum:string;onSpectrum:(value:string)=>void}){
 const viewport=useGeometryViewport('2d',false),{camera,size}=viewport;
 const [view,setView]=useState('output');
 const [data,setData]=useState(result.samples??[]),[error,setError]=useState(''),[pending,setPending]=useState(false);
 const [picked,setPicked]=useState<TransformPoint>();
 const version=useRef(0);
 const source=JSON.stringify(request),left=camera.x-size.w/(2*camera.s),right=camera.x+size.w/(2*camera.s);
 const distribution=result.distribution;
 const impulses=(view==='input'?distribution?.inputImpulses:distribution?.impulses)??[];
 const principalValues=(view==='input'?distribution?.inputPrincipalValues:distribution?.principalValues)??[];
 const singular=!!(impulses.length||principalValues.length);
 const realModes=['实部','虚部','实部与虚部'];
 const shownSpectrum=singular&&!realModes.includes(spectrum)?'实部与虚部':spectrum;
 useEffect(()=>{
  const controller=new AbortController(),current=++version.current;
  const timer=setTimeout(()=>{
   setPending(true);setError('');
   const input:TransformRequest={...JSON.parse(source),graph:true,graphInput:view==='input',output:{...request.output,lower:String(left),upper:String(right)}};
   void requestMath<TransformResult>({operation:'transforms',expression:input.source,amplitude:1,transform:input},controller.signal).then(next=>{
    if(controller.signal.aborted||current!==version.current)return;
    const samples=view==='input'?next.inputSamples:next.samples;
    if(samples||next.distribution){setData(samples??[]);setPicked(undefined);}else setError(next.note??'当前图窗无法可靠采样。');
    setPending(false);
   },failure=>{if(!controller.signal.aborted&&current===version.current){setError(failure.message);setPending(false);}});
  },100);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[source,left,right,view]);
 const w=size.w/2,h=size.h/2,sy=camera.sy??camera.s;
 const px=(x:number)=>(x-camera.x)*camera.s,py=(y:number)=>(camera.y-y)*sy;
 const stepX=gridStep(camera.s),stepY=gridStep(sy);
 const xs=gridTicks(left,right,stepX),ys=gridTicks(camera.y-h/sy,camera.y+h/sy,stepY);
 function path(imaginary=false){
  let connect=false;
  return data.map((point,index)=>{
   const magnitude=Math.hypot(point.re,point.im);
   const value=imaginary?point.im:shownSpectrum==='幅度谱'?magnitude:shownSpectrum==='幅值平方'?magnitude*magnitude:
    shownSpectrum==='相位谱'?magnitude?Math.atan2(point.im,point.re):NaN:shownSpectrum==='虚部'?point.im:point.re;
   const x=px(point.x),y=py(value);
   if(!Number.isFinite(x)||!Number.isFinite(y)){connect=false;return '';}
   // Phase is discontinuous across the principal-argument cut.
   const previous=data[index-1];
   const cut=shownSpectrum==='相位谱'&&previous&&Math.abs(Math.atan2(previous.im,previous.re)-value)>Math.PI;
   const command=connect&&!point.breakBefore&&!cut?'L':'M';connect=true;
   return `${command}${x},${y}`;
  }).join(' ');
 }
 return <div className="transform-live-graph" aria-label="变换函数交互图像" aria-busy={pending}>
  <div className="transform-spectrum-control">
   {(request.kind==='fourier'||distribution)&&<ThemeSelect label="图像内容" value={view} options={[{value:'output',label:'变换结果'},{value:'input',label:'输入信号'}]} onChange={value=>{setData([]);setPicked(undefined);setView(value);}}/>}
   <ThemeSelect label="频谱显示" value={shownSpectrum} options={(singular?realModes:['幅度谱','相位谱',...realModes,'幅值平方']).map(value=>({value,label:value}))} onChange={onSpectrum}/>
  </div>
  <svg ref={viewport.svg} viewBox={`${-w} ${-h} ${size.w} ${size.h}`} role="img" aria-label="变换函数图像" data-view-range={`${left},${right}`} data-sampled-range={data.length?`${data[0].x},${data.at(-1)!.x}`:undefined} data-view-center={`${camera.x},${camera.y}`} data-view-scale={camera.s}
   onPointerDown={viewport.start} onPointerMove={viewport.move} onPointerUp={viewport.end} onPointerCancel={viewport.end} onLostPointerCapture={viewport.end}
   onClick={event=>{if(viewport.moved.current||!data.length||singular)return;const box=event.currentTarget.getBoundingClientRect(),x=camera.x+(event.clientX-box.left-w)/camera.s;
    const valid=data.filter(point=>Number.isFinite(point.re)&&Number.isFinite(point.im));if(valid.length)setPicked(valid.reduce((best,point)=>Math.abs(point.x-x)<Math.abs(best.x-x)?point:best));}}>
   <g stroke="var(--ui-graph-grid)" strokeWidth=".7">{xs.map(x=><path key={'x'+x} d={`M${px(x)} ${-h}V${h}`}/>)}{ys.map(y=><path key={'y'+y} d={`M${-w} ${py(y)}H${w}`}/>)}</g>
   <path d={`M${-w} ${py(0)}H${w}M${px(0)} ${-h}V${h}`} stroke="var(--ui-graph-axis)"/>
   <g fill="var(--ui-graph-axis)" fontSize="11">{xs.map(x=><text key={x} x={px(x)+3} y={Math.min(h-6,Math.max(-h+15,py(0)+15))}>{formatTick(x,stepX)}</text>)}
    {ys.filter(y=>y!==0).map(y=><text key={y} x={Math.min(w-50,Math.max(-w+4,px(0)+5))} y={py(y)-4}>{formatTick(y,stepY)}</text>)}
    <text x={w-40} y={h-8}>{view==='input'?request.variable:request.kind==='laplace'&&!request.inverse?`Im(${request.target})`:request.target}</text></g>
   <path data-transform-trace="real" d={path()} fill="none" stroke="var(--ui-graph-curve)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"/>
   {shownSpectrum==='实部与虚部'&&<path data-transform-trace="imaginary" d={path(true)} fill="none" stroke="var(--ui-accent-secondary)" strokeWidth="2.2" strokeDasharray="5 3" pointerEvents="none"/>}
   {impulses.map((atom,index)=>{
    const component=shownSpectrum==='实部'?atom.re:shownSpectrum==='虚部'?atom.im:atom.re||atom.im;
    const x=px(atom.position),base=py(0),tip=base-(component<0?-1:1)*50;
    if(component===0||x< -w||x>w||base< -h||base>h)return null;
    const color=shownSpectrum==='虚部'||(!atom.re&&atom.im)?'var(--ui-accent-secondary)':'var(--ui-graph-curve)';
    return <g key={index} data-transform-impulse={atom.position} data-impulse-order={atom.order} data-impulse-weight={atom.weight} pointerEvents="none">
     <path d={`M${x} ${base}V${tip}m-5 ${component<0?-8:8}L${x} ${tip}l5 ${component<0?-8:8}`} stroke={color} fill="none" strokeWidth="2"/>
     <foreignObject x={Math.max(-w+4,Math.min(w-110,x+6))} y={Math.max(-h+4,Math.min(h-42,tip-24))} width="104" height="42"><div className="transform-impulse-label"><EquationMath text={atom.weight} named/>{atom.order>0&&<small> δ<sup>{atom.order<3?'′'.repeat(atom.order):`(${atom.order})`}</sup></small>}</div></foreignObject>
    </g>;
   })}
  </svg>
  {singular&&<p className="transform-distribution-graph-note">{impulses.length>0?'冲激箭头为符号示意，标注为权重，不代表有限高度。':''}{principalValues.length>0?'PV 项只绘制奇点外的表达式，不代表普通反常积分。':''}</p>}
  <div className="transform-viewport-tools">
   <LiquidGlassButton aria-label="放大变换图像" onClick={()=>viewport.zoom(1.4)}><Plus size={17}/></LiquidGlassButton>
   <LiquidGlassButton aria-label="缩小变换图像" onClick={()=>viewport.zoom(1/1.4)}><Minus size={17}/></LiquidGlassButton>
   <LiquidGlassButton aria-label="重置变换图像" onClick={viewport.reset}><RotateCcw size={17}/></LiquidGlassButton>
  </div>
  {error&&<p className="transform-graph-status" role="alert">{error}</p>}
  {picked&&<output className="transform-graph-status" aria-label="采样点">{request.target} ≈ {picked.x.toPrecision(6)}，Re ≈ {picked.re.toPrecision(6)}，Im ≈ {picked.im.toPrecision(6)}</output>}
 </div>;
}
