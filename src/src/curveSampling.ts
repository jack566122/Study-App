export type CurvePoint=[number,number];
type SpatialPoint=[number,number,number];
export type EllipticArc={center:SpatialPoint;u:SpatialPoint;v:SpatialPoint;start:number;sweep:number};
export const curvePixelTolerance=.2;

export function arcPoint({center,u,v,start,sweep}:EllipticArc,t:number):SpatialPoint{
 const angle=start+sweep*t,cos=Math.cos(angle),sin=Math.sin(angle);
 return center.map((value,i)=>value+u[i]*cos+v[i]*sin) as SpatialPoint;
}
export function projectedEllipsePath({center,u,v}:EllipticArc,project:(point:SpatialPoint)=>CurvePoint){
 const origin=project(center);
 const axis=(vector:SpatialPoint):CurvePoint=>{
  const [x,y]=project(center.map((value,i)=>value+vector[i]) as SpatialPoint);
  return [x-origin[0],y-origin[1]];
 };
 return ellipsePath(origin,axis(u),axis(v));
}

export function chordError(p:readonly number[],a:readonly number[],b:readonly number[]){
 const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
 if(!length)return Math.hypot(p[0]-a[0],p[1]-a[1]);
 const ux=dx/length,uy=dy/length,x=p[0]-a[0],y=p[1]-a[1];
 const along=x*ux+y*uy;
 if(along<0)return Math.hypot(x,y);
 if(along>length)return Math.hypot(p[0]-b[0],p[1]-b[1]);
 return Math.abs(x*uy-y*ux);
}

// SVG cannot express a general affine transform in its arc radii. Recover the
// principal axes from the two projected ellipse basis vectors.
export function ellipsePath(center:CurvePoint,u:CurvePoint,v:CurvePoint){
 const scale=Math.max(...u.map(Math.abs),...v.map(Math.abs));
 if(!(scale>0)||!Number.isFinite(scale)||!center.every(Number.isFinite))return '';
 const [ux,uy]=u.map(n=>n/scale),[vx,vy]=v.map(n=>n/scale);
 const xx=ux*ux+vx*vx,yy=uy*uy+vy*vy,xy=ux*uy+vx*vy;
 const angle=Math.atan2(2*xy,xx-yy)/2;
 const major=Math.sqrt((xx+yy+Math.hypot(xx-yy,2*xy))/2);
 const rx=major*scale,ry=Math.abs(ux*vy-uy*vx)/major*scale;
 if(!(ry>0)||!Number.isFinite(rx)||!Number.isFinite(ry))return '';
 const dx=rx*Math.cos(angle),dy=rx*Math.sin(angle),ex=-ry*Math.sin(angle),ey=ry*Math.cos(angle);
 const at=(a:number,b:number)=>`${center[0]+a},${center[1]+b}`;
 const start=at(dx,dy);
 const arc=`A${rx},${ry} ${angle*180/Math.PI} 0 1 `;
 return `M${start} ${arc}${at(ex,ey)} ${arc}${at(-dx,-dy)} ${arc}${at(-ex,-ey)} ${arc}${start} Z`;
}

/** Bounded, view-dependent samples for a known continuous analytic arc. */
export function sampleProjectedArc<T>(point:(t:number)=>T,project:(point:T)=>CurvePoint,segments=8){
 const points:T[]=[point(0)];
 function refine(lo:number,hi:number,b:T,p:CurvePoint,q:CurvePoint,depth:number){
  const mid=(lo+hi)/2,m=point(mid),r=project(m);
  const visible=[p,q,r].filter(v=>v.every(Number.isFinite)).length;
  if(visible===3?depth<7&&chordError(r,p,q)>curvePixelTolerance:visible>0&&depth<4){
   refine(lo,mid,m,p,r,depth+1);
   refine(mid,hi,b,r,q,depth+1);
  }else points.push(b);
 }
 for(let i=0;i<segments;i++){
  const a=points[points.length-1],b=point((i+1)/segments);
  refine(i/segments,(i+1)/segments,b,project(a),project(b),0);
 }
 return points;
}
