import type {Residual} from './implicit';
import type {ViewportCamera} from './viewport';

/** Only proven affine sine/cosine zero sets qualify. Coverage represents
 * overlapping screen-space strokes, not a filled mathematical solution set. */
export function implicitLineRendering(source:Residual,camera:ViewportCamera,size:{w:number;h:number},padding:number,stroke:number){
 const families=source.lineFamilies;if(!families?.length)return;
 const sy=camera.sy??camera.s,cx=size.w/2,cy=size.h/2,left=-padding,right=size.w+padding,top=-padding,bottom=size.h+padding;
 const projected=families.map(f=>{
  const x=f.x/camera.s,y=-f.y/sy,n=Math.hypot(x,y);
  return {x:x/n,y:y/n,spacing:Math.PI/n,phase:(f.x*camera.x+f.y*camera.y+f.offset)%Math.PI/n};
 });
 // Once neighboring parallel strokes overlap, every pixel is covered at
 // every phase; no argument reduction or contour sampling is needed.
 if(projected.some(f=>f.spacing<=stroke))return {covered:true,path:''};
 if(projected.every(f=>f.spacing>14))return;
 const paths:string[]=[];
 for(const f of projected){
  if(![f.x,f.y,f.spacing,f.phase].every(Number.isFinite)||f.spacing<=0)return;
  const corners=[[left,top],[right,top],[right,bottom],[left,bottom]].map(([x,y])=>f.x*(x-cx)+f.y*(y-cy));
  const first=Math.ceil((Math.min(...corners)+f.phase)/f.spacing),last=Math.floor((Math.max(...corners)+f.phase)/f.spacing);
  if(last-first>4096)return;
  for(let k=first;k<=last;k++){
   const d=k*f.spacing-f.phase,points:number[][]=[];
   if(f.y!==0)for(const x of [left,right]){const y=cy+(d-f.x*(x-cx))/f.y;if(y>=top&&y<=bottom)points.push([x,y]);}
   if(f.x!==0)for(const y of [top,bottom]){const x=cx+(d-f.y*(y-cy))/f.x;if(x>=left&&x<=right)points.push([x,y]);}
   if(points.length>=2){const a=points[0],b=points.reduce((best,p)=>Math.hypot(p[0]-a[0],p[1]-a[1])>Math.hypot(best[0]-a[0],best[1]-a[1])?p:best,a);paths.push(`M${a[0].toFixed(2)},${a[1].toFixed(2)}L${b[0].toFixed(2)},${b[1].toFixed(2)}`);}
  }
 }
 return {covered:false,path:paths.join(' ')};
}
