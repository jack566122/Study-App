import {lazy,Suspense,useMemo} from 'react';
import {Plot2D,type PlotMarker} from './Plot2D';
import type {CalculusGraph as Graph} from '../calculusInput';
const Surface3D=lazy(()=>import('./Surface3D').then(module=>({default:module.Surface3D})));
const region={kind:'rect' as const,cx:0,cy:0,rx:1,ry:1,points:[] as [number,number][]};
const noop=()=>{};
export function CalculusGraph({graph,onBounds,markers}:{graph?:Graph;markers?:readonly PlotMarker[];onBounds?:(bounds:[number,number])=>void}){
 const analyses=useMemo(()=>({}),[]);
 if(!graph)return <p className="calculus-no-graph">完成计算后显示对应图像；高于二元的函数仅显示结果，三重积分显示可支持的积分域。</p>;
 const finiteBounds=graph.bounds?.every(Number.isFinite)?graph.bounds:undefined;
 return <><div className="calculus-real-plot" data-calculus-graph-dimension={graph.dimension}>
 {graph.dimension===3?<Suspense fallback={<p role="status">正在加载三维图像…</p>}><Surface3D objects={graph.objects} grid axes analyses={analyses}/></Suspense>:<Plot2D markers={markers} view={finiteBounds?'integral':'2d'} objects={graph.objects} selected="source" onSelect={noop} bounds={finiteBounds??[0,1]} onBounds={onBounds??noop} region={region} onRegion={noop} mode="observe" tool="rect" order={1} amplitude={1} grid axes/>}
 </div>{graph.note&&<p className="calculus-graph-note">{graph.note}</p>}{graph.bounds&&!finiteBounds&&<p className="calculus-graph-note">反常积分图像仅显示当前有限视口；无穷端点不画作有限边界。</p>}</>;
}
