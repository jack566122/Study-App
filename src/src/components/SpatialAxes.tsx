import {forwardRef} from 'react';
import * as THREE from 'three';
import {spatialAxisColors,spatialAxisLayout} from '../spatialAxes';
import '../spatial-axes.css';
export const SpatialAxes=forwardRef<SVGSVGElement,{theme:string;visible:boolean}>(function SpatialAxes({theme,visible},ref){
 const colors=spatialAxisColors(theme);
 return <svg ref={ref} className="spatial-axes" aria-label="三维坐标轴与自适应刻度" data-enabled={visible} aria-hidden={!visible}>
  {['X','Y','Z'].map((name,i)=><g key={name} data-world-axis={name} style={{color:colors[i]}}>
   <path className="spatial-axis-halo"/><path className="spatial-axis-line"/><path className="spatial-axis-tip"/>
   <text className="spatial-axis-name">{name}</text>
   {[-2,-1,1,2].map(v=><g key={v} data-axis-tick={v}><path className="spatial-axis-tick"/><text className="spatial-axis-number"/></g>)}
  </g>)}<g className="spatial-axis-origin"><circle r="2.4"/><text>0</text></g>
 </svg>;
});
const point=new THREE.Vector3();
const snapshots=new WeakMap<SVGSVGElement,{matrix:number[];width:number;height:number}>();
const uniform=[1,1,1] as const;
export function updateSpatialAxes(svg:SVGSVGElement,camera:THREE.PerspectiveCamera,distance:number,width:number,height:number,stretch:readonly number[]=uniform){
 if(svg.dataset.enabled!=='true'||width<=0||height<=0)return;
 camera.updateMatrixWorld();
 const matrix=[...camera.matrixWorld.elements,...camera.projectionMatrix.elements,...stretch,distance],previous=snapshots.get(svg);
 if(previous&&previous.width===width&&previous.height===height&&matrix.every((v,i)=>Math.abs(v-previous.matrix[i])<=1e-9*Math.max(1,Math.abs(v))))return;
 snapshots.set(svg,{matrix,width,height});
 const layout=spatialAxisLayout(distance,height,camera.getEffectiveFOV());if(!layout)return;
 if(svg.getAttribute('viewBox')!==`0 0 ${width} ${height}`)svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
 svg.dataset.tickStep=String(layout.step);svg.dataset.axisExtent=String(layout.extent);
 const project=(axis:number,value:number)=>{
  point.set(0,0,0);if(axis>=0)point.setComponent(axis,value*stretch[axis]);point.project(camera);
  return {x:(point.x+1)*width/2,y:(1-point.y)*height/2,visible:point.z>=-1&&point.z<=1&&[point.x,point.y,point.z].every(Number.isFinite)};
 };
 const origin=project(-1,0),originGroup=svg.querySelector<SVGGElement>('.spatial-axis-origin')!;
 originGroup.style.display=origin.visible?'':'none';originGroup.setAttribute('transform',`translate(${origin.x} ${origin.y})`);
 Array.from(svg.querySelectorAll<SVGGElement>('[data-world-axis]')).forEach((g,axis)=>{
  const extent=layout.extent/stretch[axis];
  const a=project(axis,-extent),b=project(axis,extent),length=Math.hypot(b.x-a.x,b.y-a.y),visible=a.visible&&b.visible&&length>30;
  g.style.display=visible?'':'none';if(!visible)return;
  const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length,nx=-dy*(axis===1?-1:1),ny=dx*(axis===1?-1:1);
  const path=`M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  g.querySelector('.spatial-axis-line')!.setAttribute('d',path);g.querySelector('.spatial-axis-halo')!.setAttribute('d',path);
  g.querySelector('.spatial-axis-tip')!.setAttribute('d',`M ${b.x-dx*8+nx*4} ${b.y-dy*8+ny*4} L ${b.x} ${b.y} L ${b.x-dx*8-nx*4} ${b.y-dy*8-ny*4}`);
  const name=g.querySelector('.spatial-axis-name')!;name.setAttribute('x',String(b.x+dx*16));name.setAttribute('y',String(b.y+dy*16));
  Array.from(g.querySelectorAll<SVGGElement>('[data-axis-tick]')).forEach((tick,i)=>{
   const axisLayout=stretch[axis]===1?layout:spatialAxisLayout(distance/stretch[axis],height,camera.getEffectiveFOV())!;
   const {value,label}=axisLayout.ticks[i],p=project(axis,value),text=tick.querySelector('text')!;
   tick.querySelector('path')!.setAttribute('d',`M ${p.x-nx*3.5} ${p.y-ny*3.5} L ${p.x+nx*3.5} ${p.y+ny*3.5}`);
   if(text.textContent!==label)text.textContent=label;text.setAttribute('x',String(p.x+nx*10));text.setAttribute('y',String(p.y+ny*10));text.setAttribute('text-anchor',Math.abs(nx)<.25?'middle':nx>0?'start':'end');
   tick.setAttribute('visibility',!p.visible||Math.abs(value)>extent||length<65?'hidden':'visible');
  });
 });
}
