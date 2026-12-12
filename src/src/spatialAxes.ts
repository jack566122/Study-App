import {formatTick} from './viewport';
export function spatialAxisLayout(distance:number,height:number,fov=38){
 const raw=distance*2*Math.tan(fov*Math.PI/360)*100/Math.max(1,height)/2;
 if(!Number.isFinite(raw)||raw<=0)return null;
 const power=10**Math.floor(Math.log10(raw));
 const step=[1,2,5,10].map(v=>v*power).reduce((a,b)=>Math.abs(Math.log(b/raw))<Math.abs(Math.log(a/raw))?b:a);
 const pixels=Math.min(185,height*.27);
 const extent=pixels*distance*2*Math.tan(fov*Math.PI/360)/Math.max(1,height);
 return {step,extent,ticks:[-2,-1,1,2].map(i=>({value:i*step,label:formatTick(i*step,step)}))};
}
export function spatialAxisColors(theme:string){return theme==='cyber'?['#ff879a','#67e0ad','#82b5ff']:theme==='jelly'?['#c74c81','#188b70','#6c5bc4']:['#c93f53','#217d53','#3466cf'];}
