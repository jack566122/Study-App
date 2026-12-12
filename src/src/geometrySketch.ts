import {constructionDraft,coordinateText,distance,tupleText,type DrawingDraft,type PlanePoint} from './geometryDrawing';

export type SketchSample={point:PlanePoint;time:number};
export type SketchMode='quick'|'precise';
type RecognitionOptions={mode:SketchMode;origin?:PlanePoint|null;screenDistance?:(a:PlanePoint,b:PlanePoint)=>number};
const turnCount=96;
const subtract=(a:PlanePoint,b:PlanePoint):PlanePoint=>[a[0]-b[0],a[1]-b[1]];
const interpolate=(a:PlanePoint,b:PlanePoint,t:number):PlanePoint=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const dot=(a:PlanePoint,b:PlanePoint)=>a[0]*b[0]+a[1]*b[1];
const cross=(a:PlanePoint,b:PlanePoint)=>a[0]*b[1]-a[1]*b[0];
const degrees=(radians:number)=>radians*180/Math.PI;

function resample(samples:SketchSample[]){
 const lengths=[0];
 for(let i=1;i<samples.length;i++)lengths.push(lengths[i-1]+distance(samples[i-1].point,samples[i].point));
 const length=lengths.at(-1)!;
 const uniform:SketchSample[]=[samples[0]];
 for(let i=1,j=1;i<turnCount;i++){
  const at=length*i/turnCount;
  while(j<samples.length-1&&lengths[j]<=at)j++;
  const a=samples[j-1],b=samples[j],t=(at-lengths[j-1])/((lengths[j]-lengths[j-1])||1);
  uniform.push({point:interpolate(a.point,b.point,t),time:a.time+t*(b.time-a.time)});
 }
 return [...uniform,samples.at(-1)!];
}

function leastSquares(rows:number[][],values:number[],weights?:number[]){
 const size=rows[0].length,system=Array.from({length:size},()=>Array<number>(size+1).fill(0));
 rows.forEach((row,index)=>{
  const weight=weights?.[index]??1;
  for(let i=0;i<size;i++){
   for(let j=0;j<size;j++)system[i][j]+=weight*row[i]*row[j];
   system[i][size]+=weight*row[i]*values[index];
  }
 });
 const bound=Math.max(...system.map((row,i)=>row[i]));
 for(let i=0;i<size;i++){
  let pivot=i;
  for(let j=i+1;j<size;j++)if(Math.abs(system[j][i])>Math.abs(system[pivot][i]))pivot=j;
  if(Math.abs(system[pivot][i])<=bound*1e-10)return null;
  [system[i],system[pivot]]=[system[pivot],system[i]];
  const divisor=system[i][i];
  for(let j=i;j<=size;j++)system[i][j]/=divisor;
  for(let k=0;k<size;k++)if(k!==i){
   const factor=system[k][i];
   for(let j=i;j<=size;j++)system[k][j]-=factor*system[i][j];
  }
 }
 const result=system.map(row=>row[size]);
 return result.every(Number.isFinite)?result:null;
}

function residuals(errors:number[]){
 const sorted=errors.map(Math.abs).sort((a,b)=>a-b);
 return {rms:Math.sqrt(dotSum(errors)/errors.length),tail:sorted[Math.floor(.9*(sorted.length-1))]};
}
function dotSum(values:number[]){return values.reduce((sum,value)=>sum+value*value,0);}
function angleProgress(angles:number[]){
 let sweep=0,travel=0;
 for(let i=1;i<angles.length;i++){
  const delta=angles[i]-angles[i-1],step=Math.atan2(Math.sin(delta),Math.cos(delta));
  sweep+=step;
  travel+=Math.abs(step);
 }
 return {sweep,span:Math.abs(sweep),consistent:travel>0&&Math.abs(sweep)/travel>=.86};
}

function fitCircle(points:PlanePoint[]){
 const solution=leastSquares(points.map(([x,y])=>[2*x,2*y,1]),points.map(p=>dot(p,p)));
 if(!solution)return null;
 let center:PlanePoint=[solution[0],solution[1]],radius=Math.sqrt(solution[2]+dot(center,center));
 if(!Number.isFinite(radius)||radius<=0)return null;
 // Refine against radial distances after the algebraic seed. The weights limit the influence of spikes.
 for(let i=0;i<4;i++){
  const offsets=points.map(point=>subtract(point,center)),lengths=offsets.map(offset=>Math.hypot(...offset));
  const errors=lengths.map(length=>radius-length);
  const step=leastSquares(offsets.map(([x,y],j)=>[-x/Math.max(1e-8,lengths[j]),-y/Math.max(1e-8,lengths[j]),-1]),
   errors,errors.map(error=>1/Math.max(1,Math.abs(error)/.035)));
  if(!step)break;
  center=[center[0]+step[0],center[1]+step[1]];
  radius+=step[2];
  if(radius<=0||!Number.isFinite(radius))return null;
 }
 const angles=points.map(point=>{const [x,y]=subtract(point,center);return Math.atan2(y,x);});
 return {center,radius,angles,progress:angleProgress(angles),...residuals(points.map(point=>distance(point,center)-radius))};
}

function fitEllipse(points:PlanePoint[]){
 const rows=points.map(([x,y])=>[x*x,x*y,y*y,x,y]),ones=points.map(()=>1);
 let coeff=leastSquares(rows,ones);
 // Approximate normal distances by scaling algebraic residuals by the local gradient.
 for(let i=0;i<2&&coeff;i++){
  const [a,b,c,d,e]=coeff;
  const weights=points.map(([x,y],j)=>{
   const gradient=Math.max(.7,Math.hypot(2*a*x+b*y+d,b*x+2*c*y+e));
   const error=Math.abs(rows[j].reduce((sum,value,k)=>sum+value*coeff![k],-1))/gradient;
   return 1/(gradient**2*Math.max(1,error/.035));
  });
  coeff=leastSquares(rows,ones,weights)??coeff;
 }
 if(!coeff)return null;
 const [a,b,c,d,e]=coeff,det=4*a*c-b*b;
 if(a<=0||det<=0)return null;
 const center:PlanePoint=[(b*e-2*c*d)/det,(b*d-2*a*e)/det];
 const level=1-(d*center[0]+e*center[1])/2;
 const root=Math.hypot(a-c,b),high=(a+c+root)/2,low=(a+c-root)/2;
 const major=Math.sqrt(level/low),minor=Math.sqrt(level/high);
 if(!Number.isFinite(major)||minor<=0||minor/major<.12)return null;
 const rotation=.5*Math.atan2(b,a-c)+Math.PI/2,cos=Math.cos(rotation),sin=Math.sin(rotation);
 const local=points.map((point):PlanePoint=>{
  const [x,y]=subtract(point,center);
  return [(x*cos+y*sin)/major,(-x*sin+y*cos)/minor];
 });
 const angles=local.map(([x,y])=>Math.atan2(y,x));
 const errors=local.map(([x,y])=>(x*x+y*y-1)/Math.max(1/major,2*Math.hypot(x/major,y/minor)));
 return {center,major,minor,rotation,progress:angleProgress(angles),...residuals(errors)};
}

function chordError(point:PlanePoint,a:PlanePoint,b:PlanePoint){
 const side=subtract(b,a);
 return Math.abs(cross(subtract(point,a),side))/Math.max(1e-8,Math.hypot(...side));
}
function turnAt(points:PlanePoint[],index:number,reach:number){
 const before=subtract(points[index],points[Math.max(0,index-reach)]);
 const after=subtract(points[Math.min(points.length-1,index+reach)],points[index]);
 return Math.atan2(Math.abs(cross(before,after)),dot(before,after));
}
function cornersBetween(points:PlanePoint[],start:number,end:number,tolerance:number):number[]{
 const a=points[start],b=points[end],side=subtract(b,a),length=dot(side,side);
 let max=tolerance,corner=-1;
 for(let i=start+1;i<end;i++){
  const position=length?dot(subtract(points[i],a),side)/length:0;
  const error=distance(points[i],interpolate(a,b,Math.max(0,Math.min(1,position))));
  if(error>max){max=error;corner=i;}
 }
 return corner<0?[start,end]:[
  ...cornersBetween(points,start,corner,tolerance).slice(0,-1),
  ...cornersBetween(points,corner,end,tolerance),
 ];
}

type FittedEdge={center:PlanePoint;direction:PlanePoint;length:number;rms:number;tail:number;points:PlanePoint[]};
function fitEdge(points:PlanePoint[]):FittedEdge|null{
 const start=points[0],end=points.at(-1)!,length=distance(start,end);
 if(points.length<4||length<.045)return null;
 const trim=Math.min(3,Math.floor(points.length*.08)),interior=trim?points.slice(trim,-trim):points;
 const center:PlanePoint=[0,0];
 for(const point of interior){center[0]+=point[0]/interior.length;center[1]+=point[1]/interior.length;}
 let xx=0,xy=0,yy=0;
 for(const [x,y] of interior.map(point=>subtract(point,center))){xx+=x*x;xy+=x*y;yy+=y*y;}
 const angle=Math.atan2(2*xy,xx-yy)/2;
 const unit:PlanePoint=[Math.cos(angle),Math.sin(angle)];
 const direction:PlanePoint=dot(unit,subtract(end,start))<0?[-unit[0],-unit[1]]:unit;
 // Keep a bowed side's fitted line near its observed endpoints to limit corner drift.
 const fittedCenter=interpolate(center,interpolate(start,end,.5),.35);
 const errors=points.map(point=>cross(subtract(point,fittedCenter),direction)/length);
 return {center:fittedCenter,direction,length,points,...residuals(errors)};
}
function intersectEdges(a:FittedEdge,b:FittedEdge):PlanePoint|null{
 const determinant=cross(a.direction,b.direction);
 if(Math.abs(determinant)<.19)return null;
 const offset=cross(subtract(b.center,a.center),b.direction)/determinant;
 return [a.center[0]+offset*a.direction[0],a.center[1]+offset*a.direction[1]];
}
function isStraightEdge(edge:FittedEdge,allowance:number){
 const noise=Math.min(.026,allowance/edge.length*.26);
 return edge.rms<=.065+noise&&edge.tail<=.107+noise;
}

function polygonFit(samples:SketchSample[],allowance:number){
 const points=samples.map(sample=>sample.point),last=points.length-1,start=points[0],end=points[last];
 const proposed=cornersBetween(points,0,last,.028+allowance*.9);
 const elapsed=samples[last].time-samples[0].time;
 // Simplification only proposes corners. A bend must also concentrate a real turn.
 const candidates=proposed.slice(1,-1).filter(index=>{
  const fine=turnAt(points,index,4),wide=turnAt(points,index,8);
  const dt=samples[Math.min(last,index+4)].time-samples[Math.max(0,index-4)].time;
  const slowing=elapsed>0&&dt>elapsed*8/last*1.45;
  return wide>.45&&fine>.28&&fine>wide*(slowing?.39:.47);
 });
 const corners:number[]=[];
 for(const index of candidates){
  const previous=corners.at(-1);
  if(previous!==undefined&&index-previous<=6){
   const shortEdge=fitEdge(points.slice(previous,index+1));
   // Two peaks can describe one shaky corner. Keep both when the stroke between
   // them still supports a real, straight side.
   if(!shortEdge||!isStraightEdge(shortEdge,allowance)){
    if(turnAt(points,index,4)>turnAt(points,previous,4))corners[corners.length-1]=index;
    continue;
   }
  }
  corners.push(index);
 }
 const stops=[0,...corners,last],edges:FittedEdge[]=[];
 for(let i=1;i<stops.length;i++){
  const edge=fitEdge(points.slice(stops[i-1],stops[i]+1));
  if(!edge)return null;
  edges.push(edge);
 }
 if(edges.length<3||edges.length>11)return null;

 const first=edges[0],tail=edges.at(-1)!,observed=edges.reduce((sum,edge)=>sum+edge.length,0);
 const gapDirection=subtract(start,end);
 let missing=0;
 let closingVertex:PlanePoint|null=null;
 if(dot(tail.direction,first.direction)>.9){
  // The pen was lifted along a side. The two fragments must continue the same edge.
  const sameSide=Math.abs(cross(subtract(first.center,tail.center),first.direction))<.035+allowance;
  const continues=dot(gapDirection,tail.direction)>-.035&&Math.abs(cross(gapDirection,tail.direction))<.045+allowance;
  const joined=sameSide&&continues?fitEdge([...tail.points,...first.points]):null;
  if(!joined)return null;
  missing=Math.max(0,dot(gapDirection,joined.direction));
  if(missing>1.65*(first.length+tail.length)+allowance)return null;
  edges.splice(0,1,joined);edges.pop();
 }else{
  closingVertex=intersectEdges(tail,first);
  if(!closingVertex)return null;
  const fromEnd=subtract(closingVertex,end),toStart=subtract(start,closingVertex);
  const extensions=[dot(fromEnd,tail.direction),dot(toStart,first.direction)];
  const edgesAtSeam=[tail,first];
  const intersectionSine=Math.abs(cross(tail.direction,first.direction));
  for(let i=0;i<extensions.length;i++){
   const length=extensions[i],edge=edgesAtSeam[i],adjacent=edgesAtSeam[1-i];
   const adjacentExtension=Math.max(0,extensions[1-i]);
   const propagatedError=(edge.tail*edge.length+adjacent.tail*(adjacent.length+adjacentExtension*2))/intersectionSine;
   const uncertainty=.034+allowance+Math.min(.12,propagatedError*2);
   // A little fitting error is expected at the seam, but the observed stroke must
   // point towards the reconstructed corner and support the extrapolated length.
   if(length<-uncertainty||length>2.65*edge.length+uncertainty)return null;
   missing+=Math.max(0,length);
  }
 }
 // Measure how much of the reconstructed perimeter would be invented, not how
 // far apart the two endpoints happen to be.
 if(missing>.42*observed)return null;
 if(edges.length<3||edges.length>10||edges.some(edge=>!isStraightEdge(edge,allowance)))return null;

 const vertices:PlanePoint[]=[];
 for(let i=0;i<edges.length;i++){
  const previous=edges[(i+edges.length-1)%edges.length],next=edges[i];
  const corner=i===0&&closingVertex?closingVertex:intersectEdges(previous,next);
  if(!corner)return null;
  if(i!==0||!closingVertex){
   const limit=Math.min(.13,.28*Math.min(previous.length,next.length)+allowance);
   if(distance(corner,previous.points.at(-1)!)>limit||distance(corner,next.points[0])>limit)return null;
  }
  vertices.push(corner);
 }
 const straightness=edges.reduce((sum,edge)=>sum+edge.rms/edges.length,0);
 const definiteCorners=corners.filter(index=>turnAt(points,index,4)>.52).length;
 return {vertices,strong:straightness<.043+allowance&&definiteCorners>=edges.length-1};
}

const quarterTurn=Math.PI/2;
const nearestAxis=(angle:number)=>Math.round(angle/quarterTurn)*quarterTurn;
function alignToAxis(angle:number,tolerance:number){
 const aligned=nearestAxis(angle);
 return Math.abs(angle-aligned)<=tolerance?aligned:angle;
}

function alignTriangleBase(points:PlanePoint[],axisTolerance:number):PlanePoint[]{
 const edges=points.map((point,i)=>subtract(points[(i+1)%3],point));
 const lengths=edges.map(edge=>Math.hypot(...edge)),longest=Math.max(...lengths);
 let rotation=0,best=Infinity;
 for(let i=0;i<edges.length;i++){
  if(lengths[i]<longest*.6)continue;
  const [x,y]=edges[i],angle=Math.atan2(y,x),delta=nearestAxis(angle)-angle;
  if(Math.abs(delta)>axisTolerance)continue;
  const score=Math.abs(delta)+.35*(1-lengths[i]/longest);
  if(score<best){rotation=delta;best=score;}
 }
 if(rotation===0)return points;
 // Rotate about the centroid so alignment preserves side lengths and angles.
 const center=interpolate(interpolate(points[0],points[1],.5),points[2],1/3);
 const cos=Math.cos(rotation),sin=Math.sin(rotation);
 return points.map(point=>{
  const [x,y]=subtract(point,center);
  return [center[0]+x*cos-y*sin,center[1]+x*sin+y*cos];
 });
}

function rectangular(points:PlanePoint[],axisTolerance:number,snapCenter:(point:PlanePoint)=>PlanePoint):DrawingDraft[]{
 if(points.length!==4)return [];
 const edges=points.map((p,i)=>subtract(points[(i+1)%4],p)),lengths=edges.map(p=>Math.hypot(...p));
 const horizontal=subtract(edges[0],edges[2]),vertical=subtract(edges[1],edges[3]);
 const winding=Math.sign(cross(horizontal,vertical));
 const angle=Math.atan2(horizontal[1]-vertical[0]*winding,horizontal[0]+vertical[1]*winding);
 const nearAxis=Math.abs(angle-nearestAxis(angle))<=axisTolerance;
 const rightAngleTolerance=nearAxis?.41:.34;
 if(edges.some((edge,i)=>Math.abs(dot(edge,edges[(i+1)%4]))>lengths[i]*lengths[(i+1)%4]*rightAngleTolerance))return [];
 if([0,1].some(i=>dot(edges[i],edges[i+2])>-.91*lengths[i]*lengths[i+2]
  ||Math.abs(lengths[i]-lengths[i+2])>.29*Math.max(lengths[i],lengths[i+2])))return [];
 const u:PlanePoint=[Math.cos(angle),Math.sin(angle)],v:PlanePoint=[-u[1]*winding,u[0]*winding];
 const x=points.map(point=>dot(point,u)),y=points.map(point=>dot(point,v));
 const left=(x[0]+x[3])/2,right=(x[1]+x[2])/2,bottom=(y[0]+y[1])/2,top=(y[2]+y[3])/2;
 const width=right-left,height=top-bottom;
 if(width<=0||height<=0)return [];
 const residual=points.map((_,i)=>Math.hypot(x[i]-([0,3].includes(i)?left:right),y[i]-(i<2?bottom:top)));
 if(Math.max(...residual)>(nearAxis?.20:.13)*Math.min(width,height))return [];
 const centerX=(left+right)/2,centerY=(bottom+top)/2;
 const position=tupleText(snapCenter([u[0]*centerX+v[0]*centerY,u[1]*centerX+v[1]*centerY]));
 const rotation=coordinateText(degrees(alignToAxis(angle,axisTolerance)));
 const rectangle={type:'矩形',values:{position,rotation,size:coordinateText(width),height:coordinateText(height)}};
 const nearSquare=Math.abs(width-height)<.25*Math.max(width,height)&&Math.min(...lengths)>.70*Math.max(...lengths);
 return nearSquare?[{type:'正方形',values:{position,rotation,size:coordinateText((width+height)/2)}},rectangle]:[rectangle];
}

export function recognizeSketch(raw:readonly PlanePoint[],times?:readonly number[],screenSpan?:number,options?:RecognitionOptions):DrawingDraft[]{
 if(raw.length<2)return [];
 const min:PlanePoint=[Infinity,Infinity],max:PlanePoint=[-Infinity,-Infinity];
 for(const point of raw)for(const i of [0,1]){min[i]=Math.min(min[i],point[i]);max[i]=Math.max(max[i],point[i]);}
 const span=distance(min,max);
 if(!Number.isFinite(span)||span<.1)return [];
 const origin=interpolate(min,max,.5),world=([x,y]:PlanePoint):PlanePoint=>[x*span+origin[0],y*span+origin[1]];
 const quick=options?.mode==='quick',axisTolerance=(quick?31:22)*Math.PI/180;
 const snapOrigin=options?.origin===undefined?[0,0] as PlanePoint:options.origin;
 function snapCenter(center:PlanePoint):PlanePoint{
  if(!quick||!snapOrigin||distance(center,snapOrigin)>.18*span)return center;
  if(options?.screenDistance&&screenSpan&&!(options.screenDistance(center,snapOrigin)<=Math.min(26,.18*screenSpan)))return center;
  return snapOrigin;
 }
 function snapVertices(vertices:PlanePoint[]):PlanePoint[]{
  if(!quick)return vertices;
  const n=vertices.length,center=vertices.reduce<PlanePoint>(([x,y],point)=>[x+point[0]/n,y+point[1]/n],[0,0]);
  const snapped=snapCenter(center);
  return snapped===center?vertices:vertices.map(([x,y])=>[x+(snapped[0]-center[0]),y+(snapped[1]-center[1])]);
 }
 const normalized=raw.map((point,i):SketchSample=>({point:[(point[0]-origin[0])/span,(point[1]-origin[1])/span],time:times?.[i]??0}));
 const sampled=resample(normalized);
 const deviations=sampled.slice(1,-1).map((sample,i)=>chordError(sample.point,sampled[i].point,sampled[i+2].point)).sort((a,b)=>a-b);
 const jitter=deviations[Math.floor(deviations.length*.65)];
 // Normalize the touch uncertainty by the displayed size. High-frequency jitter is a separate signal.
 const pixelAllowance=screenSpan&&Number.isFinite(screenSpan)?Math.min(.018,1.1/screenSpan):.005;
 const allowance=Math.min(.026,.004+pixelAllowance+jitter*1.5);
 const points=sampled.map(({point},i):PlanePoint=>i>0&&i<turnCount
  ?interpolate(point,interpolate(sampled[i-1].point,sampled[i+1].point,.5),.3):point);
 const start=points[0],end=points.at(-1)!,gap=distance(start,end);
 const circle=fitCircle(points);
 const closed=(fit:{progress:ReturnType<typeof angleProgress>}|null)=>!!fit&&gap<.26&&fit.progress.consistent&&fit.progress.span>=5.3&&fit.progress.span<7.05;
 const goodCircle=circle&&closed(circle)&&circle.rms<=(quick?.044:.035)+allowance*.45&&circle.tail<=(quick?.074:.058)+allowance*.55;
 const ellipse=gap<.26?fitEllipse(points):null;
 const goodEllipse=ellipse&&closed(ellipse)&&ellipse.rms<=.032+allowance*.3&&ellipse.tail<=.052+allowance*.5;
 const curves:DrawingDraft[]=[];
 if(goodCircle&&circle)curves.push({type:'圆形',values:{position:tupleText(snapCenter(world(circle.center))),radius:coordinateText(circle.radius*span)}});
 if(goodEllipse&&ellipse){
  const ellipseAngle=(ellipse.rotation+quarterTurn+Math.PI)%Math.PI-quarterTurn;
  const rotation=degrees(alignToAxis(ellipseAngle,axisTolerance));
  const draft={type:'椭圆',values:{position:tupleText(snapCenter(world(ellipse.center))),radius:coordinateText(ellipse.major*span),height:coordinateText(ellipse.minor*span),rotation:coordinateText(rotation)}};
  const roundEnough=ellipse.minor/ellipse.major>=(quick?.76:.835)-Math.min(.025,allowance)&&circle&&circle.rms<=(quick?.04:.029)+allowance*.5;
  if(!goodCircle||!roundEnough&&ellipse.rms<circle!.rms*.76)curves.unshift(draft);
  else curves.push(draft);
 }

 const polygons:DrawingDraft[]=[];
 let strongPolygon=false;
 if(raw.length>=4){
  const fit=polygonFit(sampled,allowance);
  if(fit)try{
   const vertices=fit.vertices.map(world);
   const polygon=vertices.length===3?constructionDraft('三角形',snapVertices(alignTriangleBase(vertices,axisTolerance))):constructionDraft('多边形',snapVertices(vertices));
   const regular=rectangular(vertices,axisTolerance,snapCenter);
   polygons.push(...regular,polygon);
   strongPolygon=fit.strong||regular.length>0;
  }catch{/* Crossing sides do not make a polygon candidate. */}
 }
 if(!curves.length&&gap>.12&&circle&&circle.progress.consistent&&circle.progress.span>=.85&&circle.progress.span<5.95
  &&circle.rms<=.029&&circle.tail<=.044&&points.slice(4,-4).every((_,i)=>turnAt(points,i+4,4)<.7)){
  const angle=(radians:number)=>coordinateText((degrees(radians)+360)%360);
  curves.push({type:'圆弧',values:{
   position:tupleText(snapCenter(world(circle.center))),radius:coordinateText(circle.radius*span),
   startAngle:angle(circle.angles[0]),endAngle:angle(circle.angles.at(-1)!),
   direction:circle.progress.sweep<0?'顺时针':'逆时针',
  }});
 }
 if(curves.length||polygons.length)return strongPolygon?[...polygons,...curves]:[...curves,...polygons];
 if(gap>.78&&residuals(points.map(point=>chordError(point,start,end))).tail<.04
  &&points.every(point=>dot(subtract(point,start),subtract(end,start))>=-.035&&dot(subtract(point,end),subtract(start,end))>=-.035)){
  const a=world(start),b=world(end);
  let endpoints=[a,b];
  if(quick){
   // Standalone strokes need a narrower axis preference than closed shapes:
   // preserve deliberate slants while still correcting near-axis hand jitter.
   const lineAxisTolerance=15*Math.PI/180;
   const center=snapCenter(interpolate(a,b,.5)),angle=alignToAxis(Math.atan2(b[1]-a[1],b[0]-a[0]),lineAxisTolerance),half=distance(a,b)/2;
   const dx=half*Math.cos(angle),dy=half*Math.sin(angle);
   endpoints=[[center[0]-dx,center[1]-dy],[center[0]+dx,center[1]+dy]];
  }
  return (['线段','直线'] as const).map(type=>constructionDraft(type,endpoints));
 }
 return [];
}
