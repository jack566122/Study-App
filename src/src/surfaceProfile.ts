import {expressionTokens,isLetter,type ParameterValues} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {realPower} from './math';
import type {Point3} from './plotRuntime';
import {surfaceStripBuilder,type SurfaceVertex} from './surfaceStrip';
import {samplePeriodicSurface} from './periodicSurface';

type Range=[number,number];
type Affine=[x:number,y:number,offset:number];
type ProfileCore={axis:Affine;kind:'log'|'exp'|'pole'|'tangent'|'secant';order:number};
export type SurfaceProfile=ProfileCore&{scale:number;offset:number};
type Vertex=SurfaceVertex;

const constant=(v:number):Affine=>[0,0,v];
const isConstant=([x,y]:Affine)=>x===0&&y===0;
const scaleBy=(a:Affine,s:number):Affine=>[a[0]*s,a[1]*s,a[2]*s];
const ordered=(a:number,b:number):Range=>[Math.min(a,b),Math.max(a,b)];

// A height profile has one varying affine argument and only constant output
// scaling and translation. All other graphs keep the generic height sampler.
export function compileSurfaceProfile(source:string,parameters:ParameterValues={}):SurfaceProfile|undefined{
 if(!/ln|log|exp|tan|cot|sec|csc|\^|\//i.test(source))return;
 let core:ProfileCore|undefined;
 function read(node:DisplayNode,inside:boolean):Affine{
  if(node.kind==='atom'){
   if(node.text==='x'&&inside)return [1,0,0];
   if(node.text==='y'&&parameters.y===undefined&&inside)return [0,1,0];
   if(node.text==='pi'||node.text==='e')return constant(node.text==='pi'?Math.PI:Math.E);
   if(/^\d|^\./.test(node.text))return constant(Number(node.text));
   if(isLetter(node.text)&&node.text!=='x'&&(node.text!=='y'||parameters.y!==undefined))return constant(parameters[node.text]??1);
  }
  if(node.kind==='negative')return scaleBy(read(node.child,inside),-1);
  if(!inside&&!core){
   const periodic=periodicCore(node);
   if(periodic)return register(periodic);
  }
  if(!inside&&node.kind==='call'&&['ln','log','log2','log10','exp'].includes(node.text)){
   const axis=read(node.args[0],true);
   if(node.text==='exp')return register({axis,kind:'exp',order:1});
   const base=node.args[1]?scalar(node.args[1]):node.text==='ln'?Math.E:node.text==='log2'?2:10;
   if(base>0&&base!==1)return scaleBy(register({axis,kind:'log',order:1}),1/Math.log(base));
  }
  if(node.kind==='binary'){
   const {left,right,text}=node;
   if(!inside&&!core&&text==='/'){
    const power=right.kind==='binary'&&right.text==='^'?scalar(right.right):1;
    const call=right.kind==='binary'&&right.text==='^'?right.left:right;
    if(call.kind==='call'&&['cos','sin'].includes(call.text)&&Number.isInteger(power)&&power>0&&power<=8){
     const axis=read(call.args[0],true);
     if(call.text==='sin')axis[2]-=Math.PI/2;
     return scaleBy(register({axis,kind:'secant',order:power}),scalar(left));
    }
   }
   if(!inside&&!core&&text==='/'&&right.kind==='binary'&&right.text==='^'){
    // a / u^k has the same profile as a u^(-k), but its two sides
    // must stay disjoint even when k is even and the values have equal signs.
    const power=scalar(right.right);
    if(Number.isInteger(power)&&power>0){
     const axis=read(right.left,true);
     if(!isConstant(axis))return scaleBy(register({axis,kind:'pole',order:power}),scalar(left));
    }
   }
   const direct=!inside&&!core&&(text==='^'||text==='/');
   let a:Affine,b:Affine;
   if(direct){
    // '/' can also divide an already recognized profile by a constant.
    // Read that numerator as an output expression, while the divisor must
    // be independent of it.
    a=read(left,text==='^');b=read(right,text==='^'||!core);
    if(!core&&text==='^'&&isConstant(a)&&!isConstant(b)&&a[2]>0&&a[2]!==1)return register({axis:scaleBy(b,Math.log(a[2])),kind:'exp',order:1});
    if(!core&&text==='^'&&!isConstant(a)&&isConstant(b)&&Number.isInteger(b[2])&&b[2]<0)return register({axis:a,kind:'pole',order:-b[2]});
    if(!core&&text==='/'&&isConstant(a)&&!isConstant(b))return scaleBy(register({axis:b,kind:'pole',order:1}),a[2]);
   }else{a=read(left,inside);b=read(right,inside);}
   if(text==='+'||text==='-'){
    const sign=text==='+'?1:-1;
    return [a[0]+sign*b[0],a[1]+sign*b[1],a[2]+sign*b[2]];
   }
   if(text==='*'&&(isConstant(a)||isConstant(b)))return isConstant(a)?scaleBy(b,a[2]):scaleBy(a,b[2]);
   if(text==='/'&&isConstant(b)&&b[2]!==0)return scaleBy(a,1/b[2]);
   if(text==='^'&&isConstant(a)&&isConstant(b))return constant(realPower(a[2],b[2]));
  }
  throw Error();
 }
 function register(profile:ProfileCore):Affine{
  if(core||isConstant(profile.axis)||profile.order>32)throw Error();
  core=profile;
  return [1,0,0];
 }
 function periodicCore(node:DisplayNode):ProfileCore|undefined{
  const power=node.kind==='binary'&&node.text==='^'?node:undefined;
  const call=power?power.left:node;
  if(call.kind!=='call'||call.args.length!==1)return;
  const name=call.text;
  if(!['tan','cot','sec','csc'].includes(name))return;
  const order=power?scalar(power.right):1;
  if(!Number.isInteger(order)||order<1||order>8)return;
  const axis=read(call.args[0],true);
  if(name==='cot'){const reversed=scaleBy(axis,-1);reversed[2]+=Math.PI/2;return {axis:reversed,kind:'tangent',order};}
  if(name==='csc')axis[2]-=Math.PI/2;
  return {axis,kind:name==='tan'?'tangent':'secant',order};
 }
 function scalar(node:DisplayNode){
  const v=read(node,true);
  if(!isConstant(v))throw Error();
  return v[2];
 }
 try{
  const [scale,,offset]=read(parseDisplayExpression(expressionTokens(source)),false);
  const profile=core as ProfileCore|undefined;
  if(profile&&scale&&[...profile.axis,Math.hypot(profile.axis[0],profile.axis[1]),scale,offset].every(Number.isFinite))return {...profile,scale,offset};
 }catch{/* Unsupported profiles use the general heightfield sampler. */}
}

// Intersect ranges of one-dimensional samples with the tile's edges. Each
// interval produces a convex polygon when viewed from above. Heights and
// normals come from the profile, even when XY rounds to the domain boundary.
export function sampleSurfaceProfile(profile:SurfaceProfile,x:Range,y:Range,height:Range,tolerance?:number,poleSeparation=0):{triangles:Vertex[];error:number}|undefined{
 const {axis:[a,b,c],scale,offset,kind,order}=profile;
 if(kind==='tangent'||kind==='secant')return samplePeriodicSurface({...profile,kind},x,y,height,tolerance,poleSeparation);
 const axisLength=Math.hypot(a,b),logSlope=Math.log(Math.abs(scale))+Math.log(axisLength);
 const builder=surfaceStripBuilder(profile.axis,x,y),uMin=builder.minimum,uMax=builder.maximum;
 if(![uMin,uMax].every(Number.isFinite)||x[0]>=x[1]||y[0]>=y[1]||uMin===uMax)return;
 const triangles:Vertex[]=[];
 let error=0,refinements=0;
 for(const sign of kind==='pole'?[1,-1]:[1]){
  const signedScale=kind==='pole'&&order%2===1?scale*sign:scale;
  const rate=kind==='pole'?-order:1;
  const parameter=(u:number)=>kind==='exp'?u:Math.log(Math.abs(u));
  const zAt=(q:number)=>offset+(kind==='log'?scale*q:Math.sign(signedScale)*Math.exp(Math.log(Math.abs(signedScale))+rate*q));
  const [first,last]=ordered(sign*uMin,sign*uMax);
  if(kind!=='exp'&&last<=0)continue;
  // Orbit has a finite view-height range and can continue a logarithmic
  // cliff past the smallest double, where XY is indistinguishable from u=0.
  // Cached spectator chunks use the finite representable argument range.
  const firstMagnitude=Math.max(first,kind==='log'&&tolerance!==undefined?0:Number.MIN_VALUE);
  const domainStart=kind==='exp'?first:Math.log(firstMagnitude),domainEnd=kind==='exp'?last:Math.log(last);
  const arg=(q:number)=>kind==='exp'?q:sign*(q===domainEnd?last:q===domainStart?firstMagnitude:Math.exp(q));
  const [low,high]=ordered((height[0]-offset)/signedScale,(height[1]-offset)/signedScale);
  let bounds:Range=[low,high];
  if(kind!=='log'){
   // Subtract logs before dividing, so a small output coefficient does not
   // overflow the conversion from clip height to argument.
   const deltas=ordered((height[0]-offset)*Math.sign(signedScale),(height[1]-offset)*Math.sign(signedScale));
   if(deltas[1]<=0)continue;
   bounds=ordered((Math.log(Math.max(0,deltas[0]))-Math.log(Math.abs(signedScale)))/rate,(Math.log(deltas[1])-Math.log(Math.abs(signedScale)))/rate);
  }
  // Opposite branches must remain separate after conversion to Float32.
  const poleStart=kind==='pole'?Math.log(poleSeparation)+Math.log(axisLength):-Infinity;
  const start=Math.max(domainStart,bounds[0],poleStart),end=Math.min(domainEnd,bounds[1]);
  if(!(start<end))continue;
  if(!Number.isFinite(start)||!Number.isFinite(end))return;
  const slopeAt=(q:number)=>kind==='log'?logSlope-q:kind==='exp'?logSlope+q:logSlope+Math.log(order)-(order+1)*q;
  const gradientSign=Math.sign(scale)*(kind==='pole'?-(order%2?1:sign):1);
  function vertex(px:number,py:number,q:number):Vertex{
   const ratio=slopeAt(q),inv=Math.exp(-Math.abs(ratio)),length=Math.hypot(1,inv);
   const planar=-(ratio>=0?1:inv)/length*gradientSign;
   return {point:[px,py,Math.max(height[0],Math.min(height[1],zAt(q)))],normal:[a/axisLength*planar,b/axisLength*planar,(ratio>=0?inv:1)/length]};
  }
  function strip(q0:number,q1:number){
   triangles.push(...builder.strip({u:arg(q0),t:q0},{u:arg(q1),t:q1},parameter,vertex));
  }
  function refine(q0:number,q1:number,depth=0){
   const dx=(arg(q1)-arg(q0))/axisLength,dz=zAt(q1)-zAt(q0),length=Math.hypot(dx,dz);
   const middle=q0/2+q1/2;
   const sag=length?Math.max(...[.25,.5,.75].map(t=>{
    const q=q0*(1-t)+q1*t;
    return Math.abs(dx/length*(zAt(q)-zAt(q0))-dz/length*((arg(q)-arg(q0))/axisLength));
   })):0;
   if(tolerance!==undefined&&sag>tolerance&&depth<14&&refinements<192&&middle>q0&&middle<q1){
    refinements++;refine(q0,middle,depth+1);refine(middle,q1,depth+1);
   }else{error=Math.max(error,sag);strip(q0,q1);}
  }
  // Concentrate samples where the normal changes, with identical knots for
  // every spectator chunk. The tails are close to horizontal or vertical.
  const slopeRate=kind==='exp'?1:kind==='log'?-1:-(order+1);
  const center=-slopeAt(0)/slopeRate,knots=[start];
  for(let i=-64;i<=64;i++){
   const q=center+i/(4*Math.abs(slopeRate));
   if(q>start&&q<end)knots.push(q);
  }
  knots.push(end);
  for(let i=1;i<knots.length;i++)refine(knots[i-1],knots[i]);
 }
 return {triangles,error};
}
