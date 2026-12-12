import {expressionTokens,isLetter,type ParameterValues} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {realPower} from './math';
import type {Point3} from './plotRuntime';
import type {CurveClip} from './tangentCurve';

type Affine={slope:number;offset:number};
export type LogarithmForm={argument:Affine;output:Affine};
const logarithms=new Set(['ln','log','log2','log10']);

// Recognize only a constant-scaled logarithm of an affine argument.
export function logarithmForm(source:string,values:ParameterValues={}):LogarithmForm|undefined{
 if(!/ln|log/i.test(source))return;
 let argument:Affine|undefined;
 const constant=(offset:number)=>({slope:0,offset});
 function affine(node:DisplayNode,inner:boolean):Affine{
  if(node.kind==='atom'){
   const t=node.text;
   if(t==='x'&&inner)return {slope:1,offset:0};
   if(t==='pi'||t==='e')return constant(t==='pi'?Math.PI:Math.E);
   if(t!=='x'&&isLetter(t))return constant(values[t]??(t==='y'||t==='z'?0:1));
   if(/^\d|^\./.test(t))return constant(Number(t));
  }
  if(node.kind==='negative'){
   const a=affine(node.child,inner);return {slope:-a.slope,offset:-a.offset};
  }
  if(node.kind==='binary'){
   const a=affine(node.left,inner),b=affine(node.right,inner);
   if(node.text==='+'||node.text==='-'){
    const sign=node.text==='+'?1:-1;
    return {slope:a.slope+sign*b.slope,offset:a.offset+sign*b.offset};
   }
   if(node.text==='*'&&(!a.slope||!b.slope))return {slope:a.slope*b.offset+b.slope*a.offset,offset:a.offset*b.offset};
   if(node.text==='/'&&!b.slope&&b.offset!==0)return {slope:a.slope/b.offset,offset:a.offset/b.offset};
   if(node.text==='^'&&!a.slope&&!b.slope)return constant(realPower(a.offset,b.offset));
  }
  if(node.kind==='call'&&!inner&&!argument&&logarithms.has(node.text)){
   argument=affine(node.args[0],true);
   const specifiedBase=node.args[1]?affine(node.args[1],true):undefined;
   if(specifiedBase?.slope)throw Error();
   const base=node.text==='ln'?Math.E:node.text==='log2'?2:specifiedBase?.offset??10;
   if(base>0&&base!==1)return {slope:1/Math.log(base),offset:0};
  }
  throw Error();
 }
 try{
  const output=affine(parseDisplayExpression(expressionTokens(source)),false);
  if(argument?.slope&&output.slope&&[argument.slope,argument.offset,output.slope,output.offset].every(Number.isFinite))return {argument,output};
 }catch{/* Other expressions use the general sampler. */}
}

export function sampleLogarithm(form:LogarithmForm,range:[number,number],project:(p:Point3)=>Point3,clip:CurveClip,tolerance:number):Point3[][]|undefined{
 const originY=clip.origin?.[1]??project([0,0,0])[1],sy=clip.scale?.[1]??project([0,1,0])[1]-originY;
 if(!Number.isFinite(sy)||!sy)return;
 const bounds=[(clip.top-originY)/sy,(clip.bottom-originY)/sy];
 let lo=Math.min(...bounds),hi=Math.max(...bounds);
 if(![lo,hi].every(Number.isFinite)||!(lo<hi))return;
 const {argument:{slope:a,offset:b},output:{slope:c,offset:d}}=form;
 const left=a*range[0]+b,right=a*range[1]+b;
 const first=Math.min(left,right),last=Math.max(left,right);
 if(Number.isNaN(first)||Number.isNaN(last))return;
 if(last<=0)return [];
 const start=first>0?Math.log(first):-Infinity,end=Math.log(last);
 const y1=c*start+d,y2=c*end+d;
 lo=Math.max(lo,Math.min(y1,y2));hi=Math.min(hi,Math.max(y1,y2));
 if(!(lo<hi))return [];
 const boundary=-b/a,logScale=Math.log(Math.abs(a)),sign=Math.sign(a);
 // Keep visible heights even when the distance from the asymptote rounds to
 // zero. Re-evaluating the forward logarithm there would drop the curve.
 const point=(y:number):Point3=>[boundary+sign*Math.exp((y-d)/c-logScale),y,0];
 const p=point(lo),q=point(hi);
 if(![p,q].every(v=>v.every(Number.isFinite)))return;
 const line:Point3[]=[p];
 let work=0;
 function refine(p:Point3,q:Point3,depth:number){
  const middle=p[1]/2+q[1]/2,m=point(middle);
  const [x1,y1]=project(p),[x2,y2]=project(q),[x,y]=project(m);
  const dx=x2-x1,dy=y2-y1,length=Math.hypot(dx,dy);
  const error=length?Math.abs(dx/length*(y-y1)-dy/length*(x-x1)):0;
  if(++work<256&&depth<22&&middle>p[1]&&middle<q[1]&&error>tolerance){
   refine(p,m,depth+1);refine(m,q,depth+1);
  }else line.push(q);
 }
 refine(p,q,0);
 if(a*c<0)line.reverse();
 return [line];
}
