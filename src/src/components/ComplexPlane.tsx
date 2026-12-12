import {useEffect,useId,useMemo,useRef,type CSSProperties,type PointerEvent} from 'react';
import {Minus,Plus,RotateCcw} from 'lucide-react';
import {FloatingGlassToolbar,LiquidGlassButton} from './LiquidGlass';
import {useGeometryViewport} from './useGeometryViewport';
import {formatTick,gridStep,gridTicks,reprojectFrame,type ViewportCamera} from '../viewport';
import {screenPoint,type CircleRelation,type PlaneSize} from '../complexMapping';
import {algebraicText,isFiniteComplex} from '../complexExpression';
import {complex} from '../expansionComplex';
import type {ComplexValue} from '../expansionModel';
import type {MappingCircle} from '../complexImageRegion';
import type {ComplexMappingInput} from '../complexRenderFrame';
import {useComplexRender} from '../useComplexRender';
import type {PolarRegion,RegionAnalysis} from '../complexRegionAlgebra';

type MappingTone='source'|'image';
export type PlaneMark={id:string;label:string;value:ComplexValue;tone?:MappingTone;color?:string;vector?:boolean;onDrag?:(value:ComplexValue)=>void};
export type PlaneCircleRegion={id:string;color:string;center:ComplexValue;radius:number;relation:CircleRelation};
type Props={
 title:string;marks:PlaneMark[];regions?:PlaneCircleRegion[];
 mapping?:boolean;mappingInput?:ComplexMappingInput;onMappingStatus?:(status:{error:string|undefined;empty:boolean;analysis?:RegionAnalysis})=>void;
 sourceCircle?:MappingCircle;imageCircle?:MappingCircle;
 onPathDrag?:(value:ComplexValue)=>void;pathCenter?:ComplexValue;
};

function circleGeometry(region:MappingCircle,camera:ViewportCamera,size:PlaneSize){
 const center=screenPoint(region.center,camera,size),radius=region.radius*camera.s;
 const exterior=region.relation==='>'||region.relation==='≥';
 const strict=region.relation==='<'||region.relation==='>';
 const viewport=`M0 0H${size.w}V${size.h}H0Z`;
 const dx=Math.max(0,-center.re,center.re-size.w);
 const dy=Math.max(0,-center.im,center.im-size.h);
 const nearest=Math.hypot(dx,dy);
 const farthest=Math.hypot(Math.max(Math.abs(center.re),Math.abs(center.re-size.w)),Math.max(Math.abs(center.im),Math.abs(center.im-size.h)));
 const showBoundary=Number.isFinite(radius)&&nearest<=radius&&radius<=farthest;
 const clipArc=radius>8*Math.max(size.w,size.h);
 let path='',interior='';
 if(showBoundary){
  if(clipArc){
   // Keep projected coordinates on screen even when the circle centre is
   // millions of pixels away. SVG engines can round huge arc coordinates.
   const horizontal=Math.abs(center.re-size.w/2)>=Math.abs(center.im-size.h/2);
   const [normal,tangent,span,depth]=horizontal?[center.re,center.im,size.h,size.w]:[center.im,center.re,size.w,size.h];
   const direction=Math.sign(normal-depth/2),edge=direction>0?depth+24:-24;
   const point=(n:number,t:number)=>horizontal?`${n},${t}`:`${t},${n}`;
   const steps=Math.max(4,Math.ceil((span+48)/24));
   const points=Array.from({length:steps+1},(_,i)=>{
    const t=-24+(span+48)*i/steps,ratio=Math.min(1,Math.abs(t-tangent)/radius);
    const root=radius*Math.sqrt((1-ratio)*(1+ratio));
    return point(Math.max(-32,Math.min(depth+32,normal-direction*root)),t);
   });
   path='M'+points.join('L');
   interior=path+'L'+point(edge,span+24)+'L'+point(edge,-24)+'Z';
  }else{
   path=`M${center.re-radius} ${center.im}a${radius} ${radius} 0 1 0 ${2*radius} 0a${radius} ${radius} 0 1 0 ${-2*radius} 0Z`;
   interior=path;
  }
 }
 const fill=region.relation==='='?'':showBoundary?(exterior?viewport+interior:interior):(exterior?nearest>=radius:farthest<=radius)?viewport:'';
 return {strict,fill,path,center,radius,clipArc};
}

function polarGeometry(region:PolarRegion,camera:ViewportCamera,size:PlaneSize){
 const {inner,outer,start,end}=region;
 const circle=(radius:number)=>circleGeometry({center:complex(0),radius,relation:'<'},camera,size);
 const outside=circle(outer),inside=inner>0?circle(inner):undefined;
 const full=end-start>=2*Math.PI;
 const origin=screenPoint(complex(0),camera,size),far=Math.hypot(camera.x,camera.y)+Math.hypot(size.w,size.h)/camera.s;
 const point=(radius:number,angle:number)=>screenPoint(complex(radius*Math.cos(angle),radius*Math.sin(angle)),camera,size);
 const clips:string[]=[];
 if(!full){
  const pieces=Math.ceil((end-start)/Math.PI);
  for(let part=0;part<pieces;part++){
   let polygon=[complex(0,0),complex(size.w,0),complex(size.w,size.h),complex(0,size.h)];
   const lo=start+(end-start)*part/pieces,hi=start+(end-start)*(part+1)/pieces;
   for(const [angle,sign] of [[lo,1],[hi,-1]]){
    const residual=(p:ComplexValue)=>sign*(-Math.sin(angle)*(p.re-origin.re)-Math.cos(angle)*(p.im-origin.im));
    const next:ComplexValue[]=[];
    for(let i=0;i<polygon.length;i++){
     const a=polygon[i],b=polygon[(i+1)%polygon.length],fa=residual(a),fb=residual(b);
     if(fa>=0)next.push(a);
     if((fa>=0)!==(fb>=0)){const t=fa/(fa-fb);next.push(complex(a.re+(b.re-a.re)*t,a.im+(b.im-a.im)*t));}
    }
    polygon=next;
   }
   if(polygon.length)clips.push('M'+polygon.map(p=>p.re+','+p.im).join('L')+'Z');
  }
 }
 const rays=full?'':[start,end].map(angle=>{
  const a=point(inner,angle),b=point(Math.min(outer,far*2),angle);
  return `M${a.re},${a.im}L${b.re},${b.im}`;
 }).join('');
 return {fill:outside.fill+(inside?.fill??''),path:outside.path+(inside?.path??'')+rays,strict:false,clip:full?undefined:clips.join('')};
}

export function ComplexPlane({title,marks,regions,mapping,mappingInput,sourceCircle,imageCircle,onMappingStatus,onPathDrag,pathCenter}:Props){
 const imageHatchId=`complex-image-hatch-${useId()}`;
 const view=useGeometryViewport('2d',false),{camera,size}=view;
 const input=useMemo(()=>mappingInput?{...mappingInput,camera,size}:undefined,[mappingInput,camera,size]);
 const {frame,ready,error}=useComplexRender(input);
 const statusError=error??frame?.error,empty=ready&&!!frame?.empty;
 const analysisKey=JSON.stringify(frame?.analysis);
 const analysis=useMemo(()=>frame?.analysis,[analysisKey]);
 useEffect(()=>{onMappingStatus?.({error:statusError,empty,analysis});},[onMappingStatus,statusError,empty,analysis]);
 const drag=useRef<{pointer:number;start:ComplexValue;point:ComplexValue;onDrag:(value:ComplexValue)=>void}|null>(null);
 const pointers=useRef(new Set<number>());
 const dragFrame=useRef(0),position=useRef<ComplexValue|null>(null);
 useEffect(()=>()=>cancelAnimationFrame(dragFrame.current),[]);
 const positionOf=(e:PointerEvent<SVGSVGElement>)=>{
  const box=e.currentTarget.getBoundingClientRect();
  return complex(camera.x+(e.clientX-box.left-size.w/2)/camera.s,camera.y-(e.clientY-box.top-size.h/2)/camera.s);
 };
 function start(e:PointerEvent<SVGSVGElement>){
  if(e.button!==0||pointers.current.size>=2)return;
  pointers.current.add(e.pointerId);
  e.currentTarget.setPointerCapture(e.pointerId);
  view.start(e);
  if(pointers.current.size===2){
   cancelAnimationFrame(dragFrame.current);dragFrame.current=0;position.current=null;drag.current=null;
   return;
  }
  const hit=(e.target as Element).closest<SVGElement>('[data-complex-handle]')?.dataset.complexHandle;
  const point=marks.find(mark=>mark.id===hit);
  const callback=point?.onDrag??(hit==='shape-path'?onPathDrag:undefined);
  const startPoint=point?.value??pathCenter;
  if(callback&&startPoint){
   drag.current={pointer:e.pointerId,start:positionOf(e),point:startPoint,onDrag:callback};
  }
 }
 function move(e:PointerEvent<SVGSVGElement>){
  const active=drag.current;
  if(!active){view.move(e);return;}
  if(active.pointer!==e.pointerId)return;
  position.current=positionOf(e);
  if(!dragFrame.current)dragFrame.current=requestAnimationFrame(()=>{dragFrame.current=0;applyDrag();});
 }
 function applyDrag(){
  const active=drag.current,p=position.current;
  position.current=null;
  if(active&&p)active.onDrag(complex(active.point.re+p.re-active.start.re,active.point.im+p.im-active.start.im));
 }
 function end(e:PointerEvent<SVGSVGElement>){
  if(e.type==='lostpointercapture'&&e.target!==e.currentTarget)return;
  pointers.current.delete(e.pointerId);
  if(drag.current?.pointer===e.pointerId){
   cancelAnimationFrame(dragFrame.current);dragFrame.current=0;applyDrag();drag.current=null;
  }
  view.end(e);
 }
 const screen=(p:ComplexValue)=>screenPoint(p,camera,size);
 const o=screen(complex(0)),step=gridStep(camera.s);
 const axisX=Math.max(15,Math.min(size.w-16,o.re)),axisY=Math.max(24,Math.min(size.h-12,o.im));
 const xs=gridTicks(camera.x-size.w/2/camera.s,camera.x+size.w/2/camera.s,step);
 const ys=gridTicks(camera.y-size.h/2/camera.s,camera.y+size.h/2/camera.s,step);
 const plottedCircles=regions?.map(region=>({...circleGeometry(region,camera,size),id:region.id,color:region.color}));
 const {scale,x,y}=frame?reprojectFrame(frame,{camera,size}):{scale:1,x:0,y:0};
 const transform=`translate(${x} ${y}) scale(${scale})`;
 const layers=mapping?(['image','source'] as const).map(tone=>{
  const sampled=frame?.[tone],circle=(tone==='image'?imageCircle:sourceCircle)??sampled?.circle;
  return sampled?.polar?{tone,...polarGeometry(sampled.polar,camera,size),transform:undefined}:
   circle?{tone,...circleGeometry(circle,camera,size),transform:undefined,clip:undefined}:
   {tone,path:sampled?.path,fill:sampled?.area,strict:false,transform,clip:undefined};
 }):[];
 const imageLayer=layers.find(layer=>layer.tone==='image');
 const hatchTransform=imageLayer?.transform?`scale(${1/scale}) translate(${-x} ${-y}) rotate(45)`:'rotate(45)';
 const frameMarks=frame?.points.flatMap(({source,image},i):PlaneMark[]=>{
  const suffix=frame.points.length>1?String(i+1):'';
  return [...(image?[{id:'image'+suffix,label:'w'+suffix,value:image,tone:'image' as const,vector:true}]:[]),
   {id:'source'+suffix,label:'z'+suffix,value:source,tone:'source',vector:true}];
 })??[];
 return <section className="complex-plane-card" aria-label={title}>
  {mapping&&<div className="complex-plane-legend" aria-label="图例"><span data-tone="source">原像 <b>z</b></span><span data-tone="image">像 <b>w</b></span></div>}
  <FloatingGlassToolbar className="canvas-tools" role="toolbar" aria-label="图像工具">
   <LiquidGlassButton aria-label={title+' 放大'} title="放大" onClick={()=>view.zoom(1.25)}><Plus size={19}/></LiquidGlassButton>
   <LiquidGlassButton aria-label={title+' 缩小'} title="缩小" onClick={()=>view.zoom(.8)}><Minus size={19}/></LiquidGlassButton>
   <LiquidGlassButton aria-label={title+' 重置视图'} title="恢复视图" onClick={view.reset}><RotateCcw size={18}/></LiquidGlassButton>
  </FloatingGlassToolbar>
  <svg ref={view.svg} className="complex-plane" aria-label={title+'画布'} role="img" data-complex-camera={[camera.x,camera.y,camera.s].join(',')} data-complex-ready={!input||ready}
   onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
   {mapping&&<defs>
    {layers.filter(layer=>layer.clip!==undefined).map(layer=><clipPath key={layer.tone} id={imageHatchId+'-'+layer.tone}><path d={layer.clip}/></clipPath>)}
    <pattern id={imageHatchId} data-tone="image" className="complex-image-hatch" patternUnits="userSpaceOnUse"
     width="9" height="9" patternTransform={hatchTransform}>
     <line x1="0" y1="0" x2="0" y2="9"/>
    </pattern>
   </defs>}
   {plottedCircles?.map(({id,fill,color})=>fill&&<path key={id} d={fill} fill={color} fillRule="evenodd"
    className="complex-plot-fill" data-complex-area="plot" data-complex-element={id}/>)}
   <g className="complex-grid">
    {xs.map(x=><line key={x} x1={screen(complex(x)).re} x2={screen(complex(x)).re} y1={0} y2={size.h}/>)}
    {ys.map(y=><line key={y} y1={screen(complex(0,y)).im} y2={screen(complex(0,y)).im} x1={0} x2={size.w}/>)}
   </g>
   <path className="calc-axis" d={`M0 ${o.im}H${size.w} M${o.re} 0V${size.h}`}/>
   <g className="complex-ticks">
    {xs.filter(x=>x!==0).map(x=><text key={x} x={screen(complex(x)).re} y={Math.min(size.h-3,axisY+14)} textAnchor="middle">{formatTick(x,step)}</text>)}
    {ys.filter(y=>y!==0).map(y=><text key={y} x={axisX-5} y={screen(complex(0,y)).im+4} textAnchor="end">{formatTick(y,step)}</text>)}
    <text x={size.w-63} y={axisY-8} textAnchor="end">Re</text><text x={axisX+5} y={Math.min(72,size.h/4)}>Im</text>
   </g>
   {layers.map(({tone,fill,transform,clip})=>fill&&<path key={tone} d={fill} transform={transform} fillRule={transform?'nonzero':'evenodd'} clipPath={clip!==undefined?`url(#${imageHatchId}-${tone})`:undefined}
    fill={tone==='image'?`url(#${imageHatchId})`:undefined}
    className="complex-region-fill" data-tone={tone} data-complex-area={tone}/>)}
   {plottedCircles?.map(({id,path,color,strict,center,radius,clipArc})=>{
    if(!path)return null;
    const style={className:'complex-plot-boundary',stroke:color,strokeDasharray:strict?'5 4':undefined,'data-complex-boundary':id};
    return clipArc?<path key={id} d={path} {...style}/>:
     <circle key={id} cx={center.re} cy={center.im} r={radius} {...style}/>;
   })}
   {layers.map(({tone,path,strict,transform,clip})=><g key={tone} data-tone={tone} data-complex-layer={tone} clipPath={clip!==undefined?`url(#${imageHatchId}-${tone})`:undefined}>
    {path&&<path d={path} transform={transform} vectorEffect="non-scaling-stroke" strokeDasharray={strict?'5 4':undefined} className="complex-mapped-path" data-complex-path/>}
    {path&&tone==='source'&&onPathDrag&&<path d={path} transform={transform} vectorEffect="non-scaling-stroke" className="complex-path-hit" data-complex-handle="shape-path"/>}
   </g>)}
   {[...marks,...frameMarks].filter(mark=>isFiniteComplex(mark.value)).map(mark=>{
    const tip=screen(mark.value),dx=tip.re-o.re,dy=tip.im-o.im,length=Math.hypot(dx,dy);
    if(!isFiniteComplex(tip)||Math.max(Math.abs(tip.re),Math.abs(tip.im))>1e6)return null;
    const arrow=Math.min(9,length*.45),ux=length?dx/length:0,uy=length?dy/length:0;
    const labelLeft=mark.tone==='image';
    const labelX=mapping?Math.max(labelLeft?16:4,Math.min(size.w-(labelLeft?4:18),tip.re+(labelLeft?-9:9))):tip.re+8;
    const labelY=mapping?Math.max(14,Math.min(size.h-5,tip.im-9)):tip.im-8;
    return <g key={mark.id} className="complex-mark" data-tone={mark.tone} data-complex-mark={mark.id}
     style={mark.color?{'--mark':mark.color} as CSSProperties:undefined}
     data-value={`${mark.value.re},${mark.value.im}`}>
     <title>{mark.label+' = '+algebraicText(mark.value)}</title>
     {mark.vector&&length>1&&<>
      <line x1={o.re} y1={o.im} x2={tip.re} y2={tip.im}/>
      <path d={`M${tip.re-arrow*ux+arrow*.5*uy},${tip.im-arrow*uy-arrow*.5*ux} L${tip.re},${tip.im} L${tip.re-arrow*ux-arrow*.5*uy},${tip.im-arrow*uy+arrow*.5*ux}Z`}/>
     </>}
     <circle cx={tip.re} cy={tip.im} r={5}/>
     {(!mapping||tip.re>=0&&tip.re<=size.w&&tip.im>=0&&tip.im<=size.h)&&
      <text x={labelX} y={labelY} textAnchor={labelLeft?'end':undefined}>{mark.label}</text>}
     {mark.onDrag&&<circle data-complex-handle={mark.id} cx={tip.re} cy={tip.im} r={17} className="complex-drag-hit"/>}
    </g>;
   })}
  </svg>
 </section>;
}
