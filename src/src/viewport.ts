export type ViewportCamera={x:number;y:number;s:number;sy?:number};
type Size={w:number;h:number};
type Anchor={x:number;y:number};
type FrameView={camera:ViewportCamera;size:Size};
export function reprojectFrame(base:FrameView,next:FrameView){
 const scale=next.camera.s/base.camera.s,scaleY=(next.camera.sy??next.camera.s)/(base.camera.sy??base.camera.s);
 return {scale,scaleY,x:next.size.w/2-base.size.w/2*scale+(base.camera.x-next.camera.x)*next.camera.s,y:next.size.h/2-base.size.h/2*scaleY+(next.camera.y-base.camera.y)*(next.camera.sy??next.camera.s)};
}
// No product zoom stops. Reject only states that cannot be represented as finite doubles.
export function zoomViewport(camera:ViewportCamera,logDelta:number,size:Size,anchor:Anchor={x:size.w/2,y:size.h/2}):ViewportCamera {
 if(!Number.isFinite(logDelta))return camera;
 const s=Math.exp(Math.log(camera.s)+Math.max(-50,Math.min(50,logDelta)));
 if(!Number.isFinite(s)||s<=0||!Number.isFinite(Math.max(size.w,size.h)/s))return camera;
 const sy=(camera.sy??camera.s)*s/camera.s;
 const x=camera.x+(anchor.x-size.w/2)*(1/camera.s-1/s),y=camera.y+(size.h/2-anchor.y)*(1/(camera.sy??camera.s)-1/sy);
 return Number.isFinite(x)&&Number.isFinite(y)?{x,y,s,...(camera.sy!==undefined?{sy}:{})}:camera;
}
export function gridStep(scale:number,integer=false){
 const raw=50/scale,power=10**Math.floor(Math.log10(raw)),fraction=raw/power;
 const step=power*(fraction<=1?1:fraction<=2?2:fraction<=5?5:10);
 return integer?Math.max(1,step):step;
}
export function gridTicks(lo:number,hi:number,step:number){
 if(![lo,hi,step].every(Number.isFinite)||step<=0||hi<lo)return [];
 const first=Math.ceil(lo/step),last=Math.floor(hi/step),count=Math.min(200,Math.max(0,last-first+1));
 return Array.from({length:count},(_,i)=>(first+i)*step).filter((v,i,a)=>Number.isFinite(v)&&(i===0||v!==a[i-1]));
}
export function formatTick(value:number,step:number){
 if(value===0||Math.abs(value)<step*1e-8)return '0';
 if(Math.abs(value)>=1e6||Math.abs(value)<1e-4)return value.toExponential(5).replace(/\.?0+e/,'e').replace('e+','e');
 return Number(value.toFixed(Math.max(0,Math.min(15,-Math.floor(Math.log10(step))+1)))).toString();
}
export function perspectiveClip(distance:number){return {near:Math.max(Number.MIN_VALUE,distance*.02),far:Math.min(Number.MAX_VALUE,distance*12)};}
