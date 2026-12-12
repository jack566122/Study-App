import {distance,sketchCenter,sketchControls,sketchPoints,type PlanePoint} from './geometryDrawing';
import type {SketchMeasurement} from './geometryMeasurements';
import type {GeometryShape} from './geometryRuntime';

export type LabelBox={left:number;top:number;width:number;height:number};
const midpoint=([x,y]:PlanePoint,[u,v]:PlanePoint):PlanePoint=>[(x+u)/2,(y+v)/2];
const unit=(x:number,y:number):PlanePoint=>{const length=Math.hypot(x,y)||1;return [x/length,y/length];};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const overlap=(a:LabelBox,b:LabelBox)=>Math.max(0,Math.min(a.left+a.width,b.left+b.width)-Math.max(a.left,b.left))
 *Math.max(0,Math.min(a.top+a.height,b.top+b.height)-Math.max(a.top,b.top));
const format=new Intl.NumberFormat('en-US',{useGrouping:false,maximumFractionDigits:3});

function displayValue(row:SketchMeasurement){
 const value=row.value.replace(/-?\d+\.\d+/g,text=>{
  const number=Number(text);
  return number!==0&&Math.abs(number)<.001?number.toPrecision(3):format.format(number);
 });
 const [kind]=row.key.split(':');
 if(kind==='length')return value;
 if(kind==='angle')return `${value}°`;
 if(row.key==='symmetry')return '对称轴过圆心';
 return `${row.label.replace('（°）','')} ${value}${row.label.includes('（°）')?'°':''}`;
}

export function placeGeometryLabelEditor(label:LabelBox,toolbar:LabelBox,size:{w:number;h:number},top:number,height:number){
 const width=Math.min(210,size.w-16),{left:x,top:y}=label;
 const options=[[x,y+label.height+5],[x,y-height-5],[x-width-5,y],[x+label.width+5,y]].map(([left,topEdge])=>({
  left:clamp(left,8,size.w-width-8),top:clamp(topEdge,top,size.h-height-8),width,height,
 }));
 const distanceToLabel=(box:LabelBox)=>Math.hypot(box.left-x,box.top-y);
 const rank=(box:LabelBox)=>overlap(box,toolbar)*4+overlap(box,label)*2+distanceToLabel(box);
 const best=options.reduce((current,box)=>rank(box)<rank(current)?box:current);
 return {left:best.left,top:best.top,width};
}

export function placeGeometryLabels(type:string,shape:GeometryShape,rows:SketchMeasurement[],project:(point:PlanePoint)=>PlanePoint,
 size:{w:number;h:number},top:number,toolbar:LabelBox,active?:string){
 const local=sketchPoints(shape),points=local.map(project),centerLocal=sketchCenter(type,shape),center=project(centerLocal);
 const controls=sketchControls(type,shape,project),control=Object.fromEntries(controls.map(({key,point})=>[key,project(point)]));
 const conic=['圆形','椭圆','圆弧'].includes(type),closed=shape.paths[0]?.closed;
 const winding=Math.sign(points.reduce((sum,[x,y],i)=>{
  const [u,v]=points[(i+1)%points.length];return sum+(x-center[0])*(v-center[1])-(y-center[1])*(u-center[0]);
 },0))||1;
 const obstacles=[toolbar,...Object.values(control).map(([x,y])=>({left:x-12,top:y-12,width:24,height:24}))];
 const candidates=rows.filter(row=>row.key!=='size'&&(row.key!=='position'||conic)&&!row.key.startsWith('vertex:')&&!(type==='矩形'&&row.key==='height'));
 const order=(row:SketchMeasurement)=>row.key.startsWith('length:')?0:row.key.startsWith('angle:')?1:2;
 candidates.sort((a,b)=>order(a)-order(b));
 return candidates.flatMap(row=>{
  const [key,index]=row.key.split(':'),i=Number(index),text=displayValue(row);
  const width=Math.min(size.w-12,Math.max(39,Math.ceil([...text].reduce((sum,c)=>sum+(/[^\x00-\x7F]/.test(c)?11:6),16)))),height=24;
  let anchor=center,normal:PlanePoint=[0,-1];
  const point=points[i];
  if(key==='length'&&point){
   const end=points[(i+1)%points.length];
   anchor=midpoint(point,end);normal=unit(winding*(end[1]-point[1]),winding*(point[0]-end[0]));
  }else if(key==='angle'&&point){
   anchor=point;
   const before=points[(i+points.length-1)%points.length],after=points[(i+1)%points.length];
   const incoming=unit(point[0]-before[0],point[1]-before[1]),outgoing=unit(after[0]-point[0],after[1]-point[1]);
   const outward=closed?unit(winding*(incoming[1]+outgoing[1]),-winding*(incoming[0]+outgoing[0])):unit(point[0]-center[0],point[1]-center[1]);
   normal=[-outward[0],-outward[1]];
  }else if(conic&&key==='position'){
   anchor=center;normal=[-1,-1];
  }else if(conic&&['radius','height','diameter','majorAxis','minorAxis','startAngle','endAngle','arcLength'].includes(key)){
   const quarter=Math.floor(points.length/4),flipped=type==='椭圆'&&distance(centerLocal,local[0])<distance(centerLocal,local[quarter]);
   const end=key==='height'||key==='minorAxis'?points[flipped?0:quarter]:key==='majorAxis'?points[flipped?quarter:0]:key==='startAngle'?points[0]:key==='endAngle'?points.at(-1)!
    :key==='diameter'?points[Math.floor(points.length/2)]:key==='arcLength'?points[Math.floor(points.length/2)]:control.radius??points[flipped?quarter:0];
   anchor=end;normal=unit(end[0]-center[0],end[1]-center[1]);
  }else if(key==='rotation'&&control.rotate){
   anchor=control.rotate;normal=unit(anchor[0]-center[0],anchor[1]-center[1]);
  }else{
   const bottom=points.reduce((best,p)=>p[1]>best[1]?p:best,center);
   anchor=bottom;normal=key==='area'||key==='axisDirection'?[.6,.8]:[-.6,.8];
  }
  const [x,y]=anchor;
  if((x<0||x>size.w||y<0||y>size.h)&&active!==row.key)return [];
  const [nx,ny]=normal,offset=key==='length'?8:13;
  const px=x+nx*(Math.abs(nx)*width/2+offset),py=y+ny*(Math.abs(ny)*height/2+offset);
  // First try the shortest offset from the geometry, then slide tangentially or farther out.
  const box=(along:number,away:number):LabelBox=>({left:clamp(px-ny*along+nx*away-width/2,6,size.w-width-6),
   top:clamp(py+nx*along+ny*away-height/2,top,size.h-height-5),width,height});
  const score=(value:LabelBox)=>obstacles.reduce((sum,item)=>sum+overlap(value,item),0);
  let best=box(0,0),cost=score(best);
  for(const away of [0,18,-28,36,-46,54,-64]){
   if(cost===0)break;
   for(const along of [0,-23,23,-46,46,-69,69]){
    const next=box(along,away),penalty=score(next);
    if(penalty<cost){best=next;cost=penalty;}
    if(cost===0)break;
   }
  }
  if(cost>0){
   const alternatives=[{...best,top:toolbar.top-height-4},{...best,top:toolbar.top+toolbar.height+4},
    {...best,left:toolbar.left-width-4},{...best,left:toolbar.left+toolbar.width+4}];
   for(const next of alternatives){
    if(next.left<6||next.left+width>size.w-6||next.top<top||next.top+height>size.h-5)continue;
    const penalty=score(next);
    if(penalty<cost){best=next;cost=penalty;}
   }
  }
  obstacles.push(best);
  return [{row,text,box:best}];
 });
}
