import {useMemo} from 'react';
import {replaceVariables,substituteParameters} from '../calculusInput';
import {expansionPartial,graphTerms,type ExpansionResult} from '../expansionModel';
import {add,complex,divide,magnitude,multiply,polar,polynomialValue} from '../expansionComplex';
import {traceComplex} from '../complexMapping';
import {Plot2D} from './Plot2D';
import {useTheme} from '../ThemeContext';

const noop=()=>{};
const region={kind:'rect' as const,cx:0,cy:0,rx:1,ry:1,points:[]};
const realBounds:[number,number]=[0,1];

function LaurentPlot({result,order}:{result:ExpansionResult;order:number}){
 const {tokens:ui}=useTheme(),[inner,outer]=result.annulus!,{center,poles=[]}=result;
 const visibleOuter=Number.isFinite(outer)?outer:Math.max(2,inner*2.2);
 const scale=84/visibleOuter,x=(re:number)=>180+(re-center.re)*scale,y=(im:number)=>112-(im-center.im)*scale;
 const radial=inner>0?Math.sqrt(inner*visibleOuter):visibleOuter*.66;
 // Render the Laurent partial sum on a circle inside the selected annulus.
 // The right inset compares its image and the exact rational map in C.
 const paths=useMemo(()=>{
  const {numerator,denominator}=result.rational!;
  const terms=graphTerms(result,order);
  const functions=[
   (angle:number)=>{
    const z=add(center,polar(radial,angle));
    return divide(polynomialValue(numerator,z),polynomialValue(denominator,z));
   },
   (angle:number)=>terms.reduce((sum,t)=>add(sum,multiply(t,polar(radial**t.order,angle*t.order))),complex(0)),
  ];
  const probes=functions.flatMap(fn=>Array.from({length:129},(_,i)=>magnitude(fn(i*Math.PI/64))));
  const amplitude=Math.max(1e-12,...probes.filter(Number.isFinite));
  return functions.map(fn=>{
   const lines=traceComplex([t=>fn(t*2*Math.PI)],value=>({value,events:[]}),{x:0,y:0,s:70/amplitude},{w:180,h:196});
   return lines.map(line=>line.map(({re,im},index)=>`${index?'L':'M'}${(90+re/amplitude*70).toFixed(2)},${(98-im/amplitude*70).toFixed(2)}`).join(' ')).join(' ');
  });
 },[result,order,radial,center]);
 return <div className="expansion-laurent-plots">
  <svg viewBox="0 0 360 220" role="img" aria-label="洛朗收敛环域">
   <circle cx="180" cy="112" r={visibleOuter*scale} fill={ui.accentPrimary} fillOpacity=".11" stroke={Number.isFinite(outer)?ui.accentPrimary:'none'}/>
   {inner>0&&<circle cx="180" cy="112" r={inner*scale} fill={ui.graphBackground} stroke={ui.graphAxis}/>}
   <path d={`M12 ${y(0)}H348 M${x(0)} 12V208`} stroke={ui.graphAxis} fill="none"/>
   <circle cx="180" cy="112" r={radial*scale} fill="none" stroke={ui.graphCurve} strokeDasharray="4 3"/>
   <circle cx="180" cy="112" r="3" fill={ui.graphAxis}/>
   {poles.map((pole,i)=><circle key={i} cx={x(pole.re)} cy={y(pole.im)} r="4" fill="#e7778d" aria-label="极点"/>)}
   <text x="310" y="206" fill={ui.graphAxis}>Re</text><text x="19" y="23" fill={ui.graphAxis}>Im</text>
  </svg>
  <svg viewBox="0 0 180 200" role="img" aria-label="圆周上原函数与洛朗部分和的复平面像">
   <path d="M9 98H171 M90 14V182" stroke={ui.graphAxis} fill="none"/>
   <path d={paths[0]} stroke={ui.graphCurve} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/>
   <path data-series-partial="true" d={paths[1]} stroke={ui.accentSecondary} fill="none" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray="4 3"/>
  </svg>
 </div>;
}

export function ExpansionGraph({result,order}:{result:ExpansionResult;order:number}){
 const objects=useMemo(()=>result.kind==='laurent'?[]:[{
  id:'source',name:'原函数',expression:replaceVariables(substituteParameters(result.source,result.parameters),{[result.variable]:'x'}),
  color:'#587bea',visible:true,
 }],[result]);
 const partial=useMemo(()=>result.kind==='laurent'?undefined:expansionPartial(result,order),[result,order]);
 if(result.kind==='laurent')return <LaurentPlot result={result} order={order}/>;
 return <div className="expansion-real-graph">
  <Plot2D view={result.kind} objects={objects} selected="source" onSelect={noop} bounds={realBounds} onBounds={noop}
   region={region} onRegion={noop} mode="observe" tool="rect" order={order} amplitude={1} grid axes series={partial}/>
 </div>;
}
