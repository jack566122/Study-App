import {formatTick,gridStep,gridTicks} from '../viewport';
import type {EquationResult} from '../equationSolveTypes';
import {CalculusGraph} from './CalculusGraph';

type Graph=NonNullable<EquationResult['graph']>;
type Point={x:number;y:number;label?:string};
type Axis='x'|'y';
const plot={left:66,right:408,top:22,bottom:250};
const finite=(point:Point)=>Number.isFinite(point.x)&&Number.isFinite(point.y);
const unitFor=(points:Point[],axis:Axis)=>points.reduce((unit,point)=>Math.max(unit,Math.abs(point[axis])),0);

function ComplexVector({origin,tip,label}:{origin:{x:number;y:number};tip:{x:number;y:number};label:string}){
 const dx=tip.x-origin.x,dy=tip.y-origin.y,length=Math.hypot(dx,dy);
 if(!length)return <circle className="equation-plot-point" data-equation-zero cx={tip.x} cy={tip.y} r={5}><title>{label}</title></circle>;
 const ux=dx/length,uy=dy/length,head=Math.min(9,length*.45),wing=head*.5;
 const baseX=tip.x-head*ux,baseY=tip.y-head*uy;
 return <g className="equation-complex-vector" data-equation-vector>
  <title>{label}</title>
  <line x1={origin.x} y1={origin.y} x2={tip.x} y2={tip.y}/>
  <path d={`M${baseX-wing*uy} ${baseY+wing*ux} L${tip.x} ${tip.y} L${baseX+wing*uy} ${baseY-wing*ux} Z`}/>
 </g>;
}

function extent(points:Point[],axis:Axis,unit:number,includeOrigin:boolean){
 let low=includeOrigin?0:Infinity,high=includeOrigin?0:-Infinity;
 for(const point of points){const value=point[axis]/unit;low=Math.min(low,value);high=Math.max(high,value);}
 return {center:(low+high)/2,radius:Math.max(.08,(high-low)*.6)};
}

function CoordinateGraph({graph,differential,points,paths}:{graph:Graph;differential:boolean;points:Point[];paths:Point[][]}){
 const coordinates=[...points,...paths.flat()].filter(finite);
 if(!coordinates.length)return null;
 const complex=!!graph.complex,width=plot.right-plot.left,height=plot.bottom-plot.top;
 const maxX=unitFor(coordinates,'x'),maxY=unitFor(coordinates,'y'),sharedUnit=Math.max(maxX,maxY)||1;
 const xUnit=complex?sharedUnit:maxX||1,yUnit=complex?sharedUnit:maxY||1;
 const x=extent(coordinates,'x',xUnit,complex),y=extent(coordinates,'y',yUnit,complex);
 const equalScale=Math.min(width/(2*x.radius),height/(2*y.radius));
 const sx=complex?equalScale:width/(2*x.radius),sy=complex?equalScale:height/(2*y.radius);
 const screenX=(v:number)=>(plot.left+plot.right)/2+(v-x.center)*sx;
 const screenY=(v:number)=>(plot.top+plot.bottom)/2-(v-y.center)*sy;
 const px=(v:number)=>screenX(v/xUnit),py=(v:number)=>screenY(v/yUnit);
 const xStep=gridStep(sx),yStep=gridStep(sy);
 const xs=gridTicks(x.center-width/(2*sx),x.center+width/(2*sx),xStep);
 const ys=gridTicks(y.center-height/(2*sy),y.center+height/(2*sy),yStep);
 const axisX=Math.max(plot.left,Math.min(plot.right,px(0))),axisY=Math.max(plot.top,Math.min(plot.bottom,py(0)));
 const chartLabel=complex?'复数解的向量图':differential?'微分方程解曲线':paths.length?'方程解集图像':'方程解点';
 const xLabel=graph.xLabel??(complex?'Re':'x'),yLabel=graph.yLabel??(complex?'Im':'y');
 return <svg className="equation-coordinate-graph" viewBox="0 0 430 292" role="img" aria-label={chartLabel}>
  <g className="equation-plot-grid">
   {xs.map(value=><path key={value} d={`M${screenX(value)} ${plot.top}V${plot.bottom}`}/>)}
   {ys.map(value=><path key={value} d={`M${plot.left} ${screenY(value)}H${plot.right}`}/>)}
  </g>
  <path className="calc-axis" d={`M${plot.left} ${axisY}H${plot.right} M${axisX} ${plot.top}V${plot.bottom}`}/>
  <g className="equation-plot-labels">
   {xs.filter(value=>Number.isFinite(value*xUnit)).map(value=><text key={value} x={screenX(value)} y={plot.bottom+16} textAnchor="middle">{formatTick(value*xUnit,xStep*xUnit)}</text>)}
   {ys.filter(value=>Number.isFinite(value*yUnit)).map(value=><text key={value} x={plot.left-7} y={screenY(value)+4} textAnchor="end">{formatTick(value*yUnit,yStep*yUnit)}</text>)}
   <text x={plot.right} y={plot.bottom+33} textAnchor="end">{xLabel}</text>
   <text x={plot.left} y={plot.top-7}>{yLabel}</text>
  </g>
  {paths.map((path,index)=>{
   let connected=false;
   const data=path.map(point=>{
    if(!finite(point)){connected=false;return '';}
    const command=connected?'L':'M';connected=true;
    return `${command}${px(point.x).toFixed(2)} ${py(point.y).toFixed(2)}`;
   }).join(' ');
   const label=graph.pathLabels?.[index];
   const endpoint=label?path.at(-1):undefined;
   return <g key={index} aria-label={label}>
    <path className="calc-curve equation-plot-path" data-equation-path={index} strokeLinejoin="round" strokeLinecap="round" d={data}
      strokeDasharray={label&&index?`${2+index*2} ${2+index}`:undefined}/>
    {endpoint&&finite(endpoint)&&<text className="equation-plot-labels" x={px(endpoint.x)-3} y={py(endpoint.y)-5} textAnchor="end">{label}</text>}
   </g>;
  })}
  {points.filter(finite).map((point,index)=>{
   const label=point.label??`(${point.x}, ${point.y})`;
   return complex
    ? <ComplexVector key={index} origin={{x:px(0),y:py(0)}} tip={{x:px(point.x),y:py(point.y)}} label={label}/>
    : <circle key={index} className="equation-plot-point" data-equation-point={index} cx={px(point.x)} cy={py(point.y)} r={5}><title>{label}</title></circle>;
  })}
 </svg>;
}

export function EquationResultGraph({graph,differential,emptyMessage}:{graph?:Graph;differential:boolean;emptyMessage:string}){
 if(!graph)return <p className="calculus-no-graph">{emptyMessage}</p>;
 const {curves,points=[],paths=[]}=graph;
 const coordinates=points.some(finite)||paths.some(path=>path.some(finite));
 if(curves?.objects.length){
  const zero=curves.objects.every(object=>!object.expression.includes('='));
  const markers=points.map(point=>({...point,label:`${zero?'零点':'交点'} (${point.x}, ${point.y})`}));
  return <CalculusGraph graph={curves} markers={markers}/>;
 }
 if(coordinates)return <CoordinateGraph graph={graph} differential={differential} points={points} paths={paths}/>;
 return <p className="calculus-no-graph">{emptyMessage}</p>;
}
