import type {Point3} from './plotRuntime';
import {triangleHasArea} from './surfaceStrip';

type Cell={x:number;y:number;size:number;depth:number};
export type HeightPatchOptions={nx:number;ny:number;tolerance:number;maxDepth?:number;maxLeaves?:number;heightRange?:[number,number];jump?:boolean;step?:boolean};
export type HeightPatch={positions:Point3[];limited:number;error:number};
const finite=(p:Point3)=>p.every(Number.isFinite);
// Distance to a chord in 3D, rather than vertical difference. Steep continuous
// graphs must not be mistaken for discontinuities simply because dz is large.
function chordError(p:Point3,a:Point3,b:Point3){
 const v=b.map((z,i)=>z-a[i]),w=p.map((z,i)=>z-a[i]),length=v.reduce((s,z)=>s+z*z,0);
 const t=length?w.reduce((s,z,i)=>s+z*v[i],0)/length:0;
 return Math.hypot(...w.map((z,i)=>z-v[i]*Math.max(0,Math.min(1,t))));
}
export function heightNormal(value:(x:number,y:number)=>number,p:Point3,scale:number):Point3{
 const minimum=Math.max(Math.abs(p[0])*Number.EPSILON*32,Math.abs(p[1])*Number.EPSILON*32,1e-10);
 let h=Math.max(Math.min(scale,Math.max(Math.abs(p[0]),Math.abs(p[1]),1e-5))*1e-5,minimum);
 let a=value(p[0]-h,p[1]),b=value(p[0]+h,p[1]),c=value(p[0],p[1]-h),d=value(p[0],p[1]+h);
 // A global grid step can straddle an entire narrow peak. Reduce it using
 // local curvature before calculating normals; linear steep graphs need no
 // extra work. The world-coordinate ULP remains the lower bound.
 for(let i=0;i<12&&h>minimum*4&&[a,b,c,d].every(Number.isFinite)&&Math.max(Math.abs(a/2+b/2-p[2]),Math.abs(c/2+d/2-p[2]))>Math.max(1,Math.abs(p[2]))*1e-4;i++){
  h/=4;a=value(p[0]-h,p[1]);b=value(p[0]+h,p[1]);c=value(p[0],p[1]-h);d=value(p[0],p[1]+h);
 }
 const slope=(a:number,b:number)=>Number.isFinite(a)&&Number.isFinite(b)?(b-a)/(2*h):Number.isFinite(a)?(p[2]-a)/h:Number.isFinite(b)?(b-p[2])/h:0;
 const dx=slope(a,b),dy=slope(c,d),length=Math.hypot(dx,dy,1);
 return Number.isFinite(length)?[-dx/length,-dy/length,1/length]:[0,0,1];
}
// Independent implementation: dyadic local refinement, followed by conforming
// edge rings. Every tile boundary uses the same finest lattice. Interior T
// junctions are stitched to the neighbour's actual samples, without skirts.
export function adaptiveHeightPatch(value:(x:number,y:number)=>number,xRange:[number,number],yRange:[number,number],options:HeightPatchOptions):HeightPatch{
 const {nx,ny,tolerance,heightRange,jump,step}=options,maxDepth=options.maxDepth??3,unit=2**maxDepth;
 const maxX=nx*unit,maxY=ny*unit,cache=new Map<number,Point3>(),stride=maxX*2+1;
 if(xRange[0]+(xRange[1]-xRange[0])/maxX===xRange[0]||yRange[0]+(yRange[1]-yRange[0])/maxY===yRange[0])return {positions:[],limited:nx*ny,error:Infinity};
 const point=(x:number,y:number):Point3=>{
  const key=y*2*stride+x*2;let p=cache.get(key);if(p)return p;
  const px=x===maxX?xRange[1]:xRange[0]+(xRange[1]-xRange[0])*x/maxX,py=y===maxY?yRange[1]:yRange[0]+(yRange[1]-yRange[0])*y/maxY;
  p=[px,py,value(px,py)];cache.set(key,p);return p;
 };
 const leaves:Cell[]=[],pending:Cell[]=[];let limited=0,error=0;
 const maxLeaves=options.maxLeaves??nx*ny*3;
 for(let y=0;y<maxY;y+=unit)for(let x=0;x<maxX;x+=unit)pending.push({x,y,size:unit,depth:0});
 // Visit the whole base mesh before deeper cells. A difficult last tile must
 // not take the entire refinement budget while the first tiles stay coarse.
 pending.sort((a,b)=>{
  const radius=(c:Cell)=>(c.x+c.size/2-maxX/2)**2+(c.y+c.size/2-maxY/2)**2;
  return radius(b)-radius(a);
 });
 let cursor=0;
 while(cursor<pending.length){
  const cell=pending[cursor++],{x,y,size,depth}=cell,h=size/2;
  const corners=[point(x,y),point(x+size,y),point(x+size,y+size),point(x,y+size)],m=point(x+h,y+h),edges=[point(x+h,y),point(x+size,y+h),point(x+h,y+size),point(x,y+h)],all=[...corners,m,...edges];
  if(heightRange&&all.every(p=>Number.isFinite(p[2])&&p[2]>heightRange[1])||heightRange&&all.every(p=>Number.isFinite(p[2])&&p[2]<heightRange[0]))continue;
  if(all.every(p=>!Number.isFinite(p[2])))continue;
  const valid=all.every(finite);
  let deviation=Infinity;
  if(valid){
   const vertical=Math.max(Math.abs(m[2]-(corners[0][2]+corners[2][2])/2),Math.abs(m[2]-(corners[1][2]+corners[3][2])/2));
   const dx=(edges[1][2]-edges[3][2])/(edges[1][0]-edges[3][0]),dy=(edges[2][2]-edges[0][2])/(edges[2][1]-edges[0][1]);
   deviation=Math.max(vertical/Math.hypot(dx,dy,1),...edges.map((p,i)=>chordError(p,corners[i],corners[(i+1)%4])));
  }
  if((!valid||deviation>tolerance)&&depth<maxDepth&&leaves.length+pending.length-cursor+4<=maxLeaves){
   for(const [dx,dy] of [[0,0],[h,0],[h,h],[0,h]])pending.push({x:x+dx,y:y+dy,size:h,depth:depth+1});continue;
  }
  if(!valid)continue;
  let pole=false;
  if(jump)for(let k=0;k<4;k++){
   const a=corners[k],b=corners[(k+1)%4],mid=edges[k];
   if(step){const v=[a[2],value((3*a[0]+b[0])/4,(3*a[1]+b[1])/4),mid[2],value((a[0]+3*b[0])/4,(a[1]+3*b[1])/4),b[2]],ds=v.slice(1).map((z,i)=>Math.abs(z-v[i])),big=Math.max(...ds);if(big>(ds.reduce((s,z)=>s+z,0)-big)*8+tolerance) pole=true;}
   if(a[2]*b[2]<0){let lo=a,hi=b;const initial=Math.min(Math.abs(a[2]),Math.abs(b[2]));
    for(let i=0;i<10;i++){const px=(lo[0]+hi[0])/2,py=(lo[1]+hi[1])/2,z=value(px,py);if(!Number.isFinite(z)){pole=true;break;}if((z<0)===(lo[2]<0))lo=[px,py,z];else hi=[px,py,z];}
    if(Math.min(Math.abs(lo[2]),Math.abs(hi[2]))>initial*4)pole=true;
   }
   // Even-order poles do not change sign. Check an interior peak for sustained
   // growth under nested intervals; a steep monotone graph or a finite smooth
   // bump settles instead. A large dz alone is never a discontinuity test.
   if(Math.abs(mid[2]-(a[2]/2+b[2]/2))>tolerance*.25){
    // Subtract a fixed local baseline and search both extrema. Absolute world
    // heights or signs would make this test depend on a vertical translation.
    const baseline=a[2]/2+b[2]/2;
    for(const sign of [-1,1]){
    const at=(t:number)=>sign*(value(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)-baseline);
    let lo=0,hi=1;const growth:number[]=[];
    for(let depth=0;depth<18;depth++){
     const ts=Array.from({length:5},(_,i)=>lo+(hi-lo)*i/4),vs=ts.map(at),best=vs.indexOf(Math.max(...vs));
     if(!vs.every(Number.isFinite)){pole=true;break;}
     if(best===0||best===4){
      const t=best===0?lo+(hi-lo)*1e-7:hi-(hi-lo)*1e-7;
      if(!(at(t)>vs[best]*(1+1e-8)))break;
     }
     growth.push(vs[best]);lo=ts[Math.max(0,best-1)];hi=ts[Math.min(4,best+1)];
     if(depth>10&&growth.at(-1)!>growth[0]*1024&&growth.at(-1)!>growth.at(-5)!*16){pole=true;break;}
     if(depth>5&&best>0&&best<4&&growth.at(-1)!<growth.at(-5)!*1.001){
      const t=ts[best],epsilon=(hi-lo)*.001,peak=vs[best];
      if(at(t-epsilon)<=peak*(1+1e-8)&&at(t+epsilon)<=peak*(1+1e-8))break;
     }
    }
    }
   }
  }
  if(pole){limited++;continue;}
  if(deviation>tolerance*2)limited++;
  error=Math.max(error,Number.isFinite(deviation)?deviation:0);leaves.push(cell);
 }
 const rows=new Map<number,Set<number>>(),cols=new Map<number,Set<number>>();
 const insert=(map:Map<number,Set<number>>,a:number,b:number)=>{if(!map.has(a))map.set(a,new Set());map.get(a)!.add(b);};
 for(const {x,y,size} of leaves)for(const [px,py] of [[x,y],[x+size,y],[x+size,y+size],[x,y+size]]){insert(rows,py,px);insert(cols,px,py);}
 for(let x=0;x<=maxX;x++){insert(rows,0,x);insert(rows,maxY,x);}
 for(let y=0;y<=maxY;y++){insert(cols,0,y);insert(cols,maxX,y);}
 const sorted=(map:Map<number,Set<number>>)=>new Map([...map].map(([k,v])=>[k,[...v].sort((a,b)=>a-b)]));
 const horizontal=sorted(rows),vertical=sorted(cols),positions:Point3[]=[];
 const intersections=new Map<string,Point3>();
 const clip=(polygon:Point3[],height:number,sign:number)=>{
  if(polygon.every(p=>(p[2]-height)*sign>=0))return polygon;
  const result:Point3[]=[];
  for(let i=0;i<polygon.length;i++){
   const a=polygon[i],b=polygon[(i+1)%polygon.length],inside=(a[2]-height)*sign>=0,next=(b[2]-height)*sign>=0;
   if(inside)result.push(a);
   if(inside!==next){
    const ordered=[a,b].sort((p,q)=>p[0]-q[0]||p[1]-q[1]||p[2]-q[2]),[p,q]=ordered;
    const key=height+'/'+ordered.map(v=>v.join(',')).join('/');
    const cached=intersections.get(key);
    if(cached){result.push(cached);continue;}
    let lo=0,hi=1;const positive=p[2]>=height;
    // Intersect the mathematical graph, not the linear height of a triangle.
    for(let j=0;j<40;j++){
     const t=(lo+hi)/2,z=value(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t);
     if(!Number.isFinite(z))return [];
     if((z>=height)===positive)lo=t;else hi=t;
    }
    const t=(lo+hi)/2,cut:Point3=[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,height];
    intersections.set(key,cut);result.push(cut);
   }
  }return result;
 };
 for(const {x,y,size} of leaves){
  const ring:Point3[]=[],add=(px:number,py:number)=>ring.push(point(px,py));
  for(const px of horizontal.get(y)??[])if(px>=x&&px<x+size)add(px,y);
  for(const py of vertical.get(x+size)??[])if(py>=y&&py<y+size)add(x+size,py);
  for(const px of [...horizontal.get(y+size)??[]].reverse())if(px>x&&px<=x+size)add(px,y+size);
  for(const py of [...vertical.get(x)??[]].reverse())if(py>y&&py<=y+size)add(x,py);
  const center=point(x+size/2,y+size/2);
  const triangles=ring.length===4?[[ring[0],ring[1],ring[2]],[ring[0],ring[2],ring[3]]]:ring.map((p,i)=>[center,p,ring[(i+1)%ring.length]]);
  for(const triangle of triangles){
   let polygon=triangle;if(!polygon.every(finite))continue;
   if(heightRange)polygon=clip(clip(polygon,heightRange[0],1),heightRange[1],-1);
   for(let k=1;k<polygon.length-1;k++){
    const face=[polygon[0],polygon[k],polygon[k+1]];
    if(polygon===triangle||triangleHasArea(face))positions.push(...face);
   }
  }
 }
 return {positions,limited,error};
}
