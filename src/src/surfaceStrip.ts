import type {Point3} from './plotRuntime';

export type SurfaceVertex={point:Point3;normal:Point3};
type Level={u:number;t:number};
type Range=[number,number];
export function triangleHasArea(points:readonly (readonly number[])[]){
 const [a,b,c]=points,ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
 const first=Math.hypot(...ab),second=Math.hypot(...ac);
 if(!(first>0&&second>0))return false;
 const u=ab.map(v=>v/first),v=ac.map(v=>v/second);
 return Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>0;
}

// Each monotone level band is intersected with the original rectangle edges.
// Edge cuts are computed from their fixed coordinate, independently of which
// neighbouring tile owns them. No triangle ever joins distinct branches.
export function surfaceStripBuilder([a,b,c]:Point3,x:Range,y:Range){
 const corners=[[x[0],y[0]],[x[1],y[0]],[x[1],y[1]],[x[0],y[1]]].map(([x,y])=>({x,y,u:a*x+b*y+c}));
 const minimum=Math.min(...corners.map(p=>p.u)),maximum=Math.max(...corners.map(p=>p.u));
 function strip(first:Level,last:Level,parameter:(u:number)=>number,vertex:(x:number,y:number,t:number)=>SurfaceVertex){
  const cuts=first.u<last.u?[first,last]:[last,first],polygon:SurfaceVertex[]=[];
  if(first.u===last.u)return polygon;
  for(let i=0;i<4;i++){
   const p=corners[i],next=corners[(i+1)%4];
   if(p.u>=cuts[0].u&&p.u<=cuts[1].u){
    const cut=cuts.find(cut=>p.u===cut.u);
    polygon.push(vertex(p.x,p.y,cut?.t??parameter(p.u)));
   }
   for(const cut of p.u<=next.u?cuts:[cuts[1],cuts[0]]){
    if(cut.u<=Math.min(p.u,next.u)||cut.u>=Math.max(p.u,next.u))continue;
    const horizontal=i%2===0;
    const px=horizontal?(cut.u-(b*p.y+c))/a:p.x;
    const py=horizontal?p.y:(cut.u-(a*p.x+c))/b;
    polygon.push(vertex(Math.max(x[0],Math.min(x[1],px)),Math.max(y[0],Math.min(y[1],py)),cut.t));
   }
  }
  const triangles:SurfaceVertex[]=[];
  for(let i=1;i+1<polygon.length;i++){
   const triangle=[polygon[0],polygon[i],polygon[i+1]];
   if(triangleHasArea(triangle.map(v=>v.point)))triangles.push(...triangle);
  }
  return triangles;
 }
 return {minimum,maximum,strip};
}
