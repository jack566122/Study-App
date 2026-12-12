import {GEOMETRY_EXPRESSION,type GeometryObject} from './geometryUi';
import type {GeometryShape} from './geometryRuntime';
import type {Point3} from './plotRuntime';

export type GeometryInformation={key:string;label:string;value:string;numeric?:number};
const subtract=(a:Point3,b:Point3):Point3=>a.map((v,i)=>v-b[i]) as Point3;
const cross=(a:Point3,b:Point3):Point3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Point3,b:Point3)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const norm=(p:Point3)=>Math.hypot(...p);
const number=(n:number)=>Number.isFinite(n)?String(Number(n.toPrecision(8))):'—';
const measured=(key:string,label:string,n:number,approximate=false):GeometryInformation=>({key,label,numeric:n,value:(approximate?'≈ ':'')+number(n)});

function polygonArea(points:Point3[]):number|undefined{
 const base=points[0],edges=points.map(point=>subtract(point,base));
 const scale=Math.max(1,...edges.map(norm));
 const normal=edges.slice(1).map((edge,i)=>cross(edge,edges[i+2]??edges[1])).find(v=>norm(v)>1e-10*scale*scale);
 if(!normal)return 0;
 const unit=normal.map(v=>v/norm(normal)) as Point3;
 if(edges.some(edge=>Math.abs(dot(edge,unit))>1e-8*scale))return;
 // Reject self-intersecting boundaries instead of calling signed area an area.
 const axis=edges.find(edge=>norm(edge)>1e-10)!;
 const u=axis.map(v=>v/norm(axis)) as Point3,v=cross(unit,u);
 const xy=edges.map(edge=>[dot(edge,u),dot(edge,v)]);
 const turn=(a:number[],b:number[],c:number[])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 for(let i=0;i<points.length;i++)for(let j=i+2;j<points.length;j++){
  if(i===0&&j===points.length-1)continue;
  const [a,b,c,d]=[xy[i],xy[(i+1)%points.length],xy[j],xy[(j+1)%points.length]];
  if(turn(a,b,c)*turn(a,b,d)<0&&turn(c,d,a)*turn(c,d,b)<0)return;
 }
 const sum=edges.reduce((sum,edge,i)=>{const c=cross(edge,edges[(i+1)%edges.length]);return sum.map((n,j)=>n+c[j]) as Point3;},[0,0,0] as Point3);
 return norm(sum)/2;
}

/** Measures the rendered world geometry, including resolved moving vertices. */
export function geometryInformation(object:GeometryObject,shape:GeometryShape):GeometryInformation[]{
 const coordinate=(point:Point3,label='中心',key='position'):GeometryInformation=>({key,label,value:`(${point.slice(0,object.dimension==='3d'?3:2).map(number).join(', ')})`});
 if(shape.point)return [coordinate(shape.point,'坐标'),measured('x','横坐标',shape.point[0]),measured('y','纵坐标',shape.point[1]),...(object.dimension==='3d'?[measured('z','纵深坐标',shape.point[2])]:[])];
 if(shape.paths.length!==1)return [];
 const path=shape.paths[0],points=path.points;
 if(!points.length||!points.every(point=>point.every(Number.isFinite)))return [];
 if(path.curve){
  const {u,v,sweep}=path.curve,a=norm(u),b=norm(v),circle=Math.abs(a-b)<=1e-9*Math.max(a,b);
  const speed=(t:number)=>norm(u.map((value,i)=>-value*Math.sin(t)+v[i]*Math.cos(t)) as Point3);
  const start=path.curve.start,step=Math.abs(sweep)/256;
  let integral=0;
  if(!circle)for(let i=0;i<=256;i++)integral+=(i===0||i===256?1:i%2?4:2)*speed(start+Math.sign(sweep)*step*i);
  const length=circle?a*Math.abs(sweep):integral*step/3;
  if(!path.closed)return [measured('length','弧长',length,!circle),coordinate(shape.center),measured('radius','半径',a)];
  return [measured('area','面积',Math.PI*norm(cross(u,v))),measured('perimeter','周长',length,!circle),coordinate(shape.center),
   ...(circle?[measured('radius','半径',a),measured('diameter','直径',2*a)]:[measured('majorAxis','长轴',2*Math.max(a,b)),measured('minorAxis','短轴',2*Math.min(a,b))])];
 }
 if(object.type===GEOMETRY_EXPRESSION)return [];
 if(points.length===2){
  const delta=subtract(points[1],points[0]);
  return [...(!shape.infinite?[measured('length',shape.arrow?'模长':'长度',norm(delta))]:[]),coordinate(points[0],'起点','start'),coordinate(points[1],'参考点','end'),
   ...(object.dimension==='2d'?[measured('inclination','倾斜角（°）',Math.atan2(delta[1],delta[0])*180/Math.PI),...(Math.abs(delta[0])>1e-14? [measured('slope','斜率',delta[1]/delta[0])]:[{key:'slope',label:'斜率',value:'竖直线斜率未定义'}])]:[])];
 }
 if(!path.closed)return [];
 const area=polygonArea(points),perimeter=points.reduce((sum,point,i)=>sum+norm(subtract(point,points[(i+1)%points.length])),0);
 return [area===undefined?{key:'area',label:'面积',value:'当前边界无法确定面积'}:measured('area','面积',area),measured('perimeter','周长',perimeter),coordinate(shape.center),
  ...points.map((point,i)=>measured(`side:${i}`,`边 ${i+1} 长度`,norm(subtract(point,points[(i+1)%points.length]))))];
}
