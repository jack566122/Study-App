export type PlaneAxis=0|1|2;
export type PlanePoint=[number,number,number];
export type PlaneMask=[boolean,boolean,boolean];
export const planeDefinitions=[{id:'x',axis:0,sx:0,sy:0},{id:'yn',axis:1,sx:-1,sy:0},{id:'yp',axis:1,sx:1,sy:0},{id:'znn',axis:2,sx:-1,sy:-1},{id:'znp',axis:2,sx:-1,sy:1},{id:'zpn',axis:2,sx:1,sy:-1},{id:'zpp',axis:2,sx:1,sy:1}] as const;
export function planePaintOrder(position:PlanePoint){
 const farX=position[0]>=0?'n':'p',nearX=farX==='n'?'p':'n',farY=position[1]>=0?'n':'p',nearY=farY==='n'?'p':'n';
 return [`z${farX}${farY}`,`y${farX}`,`z${farX}${nearY}`,'x',`z${nearX}${farY}`,`y${nearX}`,`z${nearX}${nearY}`];
}
export type PlanePatch={id:string;axis:PlaneAxis;center:PlanePoint;size:[number,number];lower:[number,number]};
export function coordinatePlanePatches(position:PlanePoint,far:number,aspect:number):PlanePatch[]{
 if(![...position,far,aspect].every(Number.isFinite)||far<=0||aspect<=0)return [];
 const radius=2**Math.ceil(Math.log2(far*2*Math.max(1,aspect))),snap=radius/8;
 if(!Number.isFinite(radius)||!Number.isFinite(radius*4)||snap<=0)return [];
 const center=position.map(v=>Math.round(v/snap)*snap),bounds=center.map(v=>[v-radius,v+radius]);
 const result:PlanePatch[]=[];
 for(const definition of planeDefinitions){
  const {axis,sx,sy,id}=definition;if(bounds[axis][0]>0||bounds[axis][1]<0)continue;
  const ranges=bounds.map(r=>[...r]);ranges[axis]=[0,0];
  for(const [a,sign] of [[0,sx],[1,sy]])if(sign<0)ranges[a][1]=Math.min(0,ranges[a][1]);else if(sign>0)ranges[a][0]=Math.max(0,ranges[a][0]);
  const tangent=[0,1,2].filter(i=>i!==axis),lo=tangent.map(i=>ranges[i][0]),hi=tangent.map(i=>ranges[i][1]),size=hi.map((v,i)=>v-lo[i]) as [number,number];
  if(size.some(v=>v<=0||!Number.isFinite(Math.fround(v))))continue;
  const origin=ranges.map(([a,b])=>a/2+b/2) as PlanePoint;origin[axis]=0;
  result.push({id,axis,center:origin,size,lower:lo as [number,number]});
 }
 return result;
}
export function gridPhase(value:number,step:number){return ((value%step)+step)%step/step;}
