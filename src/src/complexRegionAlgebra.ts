import {add,complex,divide,multiply,subtract} from './expansionComplex';
import {isFiniteComplex,type ComplexEnvironment} from './complexExpression';
import type {DisplayNode} from './expressionDisplay';
import type {ComplexValue} from './expansionModel';
import {intersectIntervals,latticeContains,type Intervals} from './complexLattice';
import type {RegionMask} from './complexMapping';

// A|z|² + B Re(z) + C Im(z) + D > 0 (or ≥ 0).
export type RegionQuadratic={a:number;b:number;c:number;d:number;strict:boolean};
export type RegionAlgebra={conditions:RegionQuadratic[];excluded:ComplexValue[];expressions?:string[];variable?:string};
export type MobiusFraction=[a:ComplexValue,b:ComplexValue,c:ComplexValue,d:ComplexValue];
export function regionNodeSource(node:DisplayNode):string{
 if(node.kind==='atom')return node.text;
 if(node.kind==='negative')return '-('+regionNodeSource(node.child)+')';
 if(node.kind==='binary')return '('+regionNodeSource(node.left)+')'+node.text+'('+regionNodeSource(node.right)+')';
 if(node.kind==='call')return node.text+'('+node.args.map(regionNodeSource).join(',')+')';
 return '('+regionNodeSource(node.child)+')!';
}
type Polynomial=ComplexValue[];
const powers=[[0,0],[1,0],[0,1],[2,0],[1,1],[0,2]];
const conjugate=(v:ComplexValue)=>complex(v.re,-v.im);
const constant=(v:ComplexValue):Polynomial=>[v,...Array.from({length:5},()=>complex(0))];
const sum=(values:number[])=>{
 const value=values.reduce((a,b)=>a+b,0),scale=values.reduce((a,b)=>a+Math.abs(b),0);
 return Math.abs(value)<=scale*Number.EPSILON*8?0:value;
};
const combine=(a:Polynomial,b:Polynomial,fn:typeof add)=>a.map((v,i)=>fn(v,b[i]));
function product(a:Polynomial,b:Polynomial):Polynomial{
 const terms:ComplexValue[][]=powers.map(()=>[]);
 for(let i=0;i<6;i++)for(let j=0;j<6;j++){
  if(a[i].re===0&&a[i].im===0||b[j].re===0&&b[j].im===0)continue;
  const x=powers[i][0]+powers[j][0],y=powers[i][1]+powers[j][1],index=powers.findIndex(p=>p[0]===x&&p[1]===y);
  if(index<0)throw Error('degree');
  terms[index].push(multiply(a[i],b[j]));
 }
 return terms.map(values=>complex(sum(values.map(v=>v.re)),sum(values.map(v=>v.im))));
}
function squared(a:Polynomial){return product(a,a.map(conjugate));}
function fixed(a:Polynomial){return a.slice(1).every(v=>v.re===0&&v.im===0);}

export function comparisonQuadratic(left:DisplayNode,right:DisplayNode,operator:string,env:ComplexEnvironment):RegionQuadratic|undefined{
 if(!['<','>','≤','≥'].includes(operator))return;
 function polynomial(node:DisplayNode):Polynomial{
  if(node.kind==='atom'){
   if(node.text==='z')return [complex(0),complex(1),complex(0,1),complex(0),complex(0),complex(0)];
   if(node.text==='x'||node.text==='y'){const p=constant(complex(0));p[node.text==='x'?1:2]=complex(1);return p;}
   const value=node.text==='i'?complex(0,1):node.text==='pi'?complex(Math.PI):node.text==='e'?complex(Math.E):
    /^[\d.]/.test(node.text)?complex(Number(node.text)):env[node.text];
   if(value&&isFiniteComplex(value))return constant(value);
  }
  if(node.kind==='negative')return polynomial(node.child).map(v=>complex(-v.re,-v.im));
  if(node.kind==='call'&&['re','im','conj'].includes(node.text)){
   const a=polynomial(node.args[0]);
   return a.map(v=>node.text==='re'?complex(v.re):node.text==='im'?complex(v.im):conjugate(v));
  }
  if(node.kind==='binary'){
   if(node.text==='^'&&node.right.kind==='atom'&&node.right.text==='2'){
    const base=node.left;
    if(base.kind==='call'&&base.text==='abs')return squared(polynomial(base.args[0]));
    return product(polynomial(base),polynomial(base));
   }
   const a=polynomial(node.left),b=polynomial(node.right);
   if(node.text==='+'||node.text==='-')return combine(a,b,node.text==='+'?add:subtract);
   if(node.text==='*')return product(a,b);
   if(node.text==='/'&&fixed(b)&&(b[0].re!==0||b[0].im!==0))return a.map(v=>divide(v,b[0]));
  }
  throw Error('unsupported');
 }
 try{
  let l:Polynomial,r:Polynomial;
  const absLeft=left.kind==='call'&&left.text==='abs',absRight=right.kind==='call'&&right.text==='abs';
  if(absLeft||absRight){
   const norm=absLeft?left:right,other=polynomial(absLeft?right:left);
   if(!fixed(other)||other[0].im!==0||other[0].re<0)return;
   const normSquared=squared(polynomial((norm as Extract<DisplayNode,{kind:'call'}>).args[0])),rhs=product(other,other);
   [l,r]=absLeft?[normSquared,rhs]:[rhs,normSquared];
  }else{l=polynomial(left);r=polynomial(right);}
  const p=combine(l,r,subtract);
  if(p.some(v=>v.im!==0||!isFiniteComplex(v))||p[4].re!==0||Math.abs(p[3].re-p[5].re)>Number.EPSILON*8*Math.max(Math.abs(p[3].re),Math.abs(p[5].re)))return;
  const sign=operator==='<'||operator==='≤'?-1:1;
  return {a:sign*p[3].re,b:sign*p[1].re,c:sign*p[2].re,d:sign*p[0].re,strict:operator==='<'||operator==='>'};
 }catch{return;}
}

// Substitute z=(aζ+b)/(cζ+d) and clear the positive |cζ+d|².
export function transformRegion(region:RegionAlgebra,fraction:MobiusFraction):RegionAlgebra{
 const scale=Math.max(...fraction.flatMap(v=>[Math.abs(v.re),Math.abs(v.im)]));
 const [a,b,c,d]=fraction.map(v=>complex(v.re/scale,v.im/scale));
 const numerator=[b,a,multiply(a,complex(0,1)),complex(0),complex(0),complex(0)];
 const denominator=[d,c,multiply(c,complex(0,1)),complex(0),complex(0),complex(0)];
 const n=squared(numerator),m=product(numerator,denominator.map(conjugate)),q=squared(denominator);
 const conditions=region.conditions.map(rule=>{
  const coeff=n.map((v,i)=>sum([rule.a*v.re,rule.b*m[i].re,rule.c*m[i].im,rule.d*q[i].re]));
  return {a:coeff[3],b:coeff[1],c:coeff[2],d:coeff[0],strict:rule.strict};
 });
 const excluded=region.excluded.map(value=>divide(subtract(multiply(value,d),b),subtract(a,multiply(value,c)))).filter(isFiniteComplex);
 if(c.re!==0||c.im!==0)excluded.push(divide(complex(-d.re,-d.im),c));
 return {conditions,excluded:excluded.filter(z=>conditions.every(q=>q.strict?evaluate(q,z)>0:evaluate(q,z)>=0))};
}

function evaluate(rule:RegionQuadratic,z:ComplexValue){
 const scale=Math.max(1,Math.abs(z.re),Math.abs(z.im)),x=z.re/scale,y=z.im/scale;
 return rule.a*(x*x+y*y)+(rule.b*x+rule.c*y)/scale+rule.d/scale/scale;
}
function intervals(a:number,b:number,c:number):Intervals{
 const scale=Math.max(Math.abs(a),Math.abs(b),Math.abs(c));
 if(!scale)return [[-Infinity,Infinity]];
 a/=scale;b/=scale;c/=scale;
 if(!a)return !b?(c>=0?[[-Infinity,Infinity]]:[]):b>0?[[-c/b,Infinity]]:[[-Infinity,-c/b]];
 const determinant=b*b-4*a*c;
 if(determinant<0)return a>0?[[-Infinity,Infinity]]:[];
 const root=Math.sqrt(determinant),q=-(b+(b>=0?root:-root))/2;
 const ends=q===0?[0,0]:[q/a,c/q],lo=Math.min(...ends),hi=Math.max(...ends);
 return a>0?[[-Infinity,lo],[hi,Infinity]]:[[lo,hi]];
}
export function algebraMask(region:RegionAlgebra):RegionMask{
 const test=(z:ComplexValue)=>isFiniteComplex(z)&&region.conditions.every(rule=>{
  const value=evaluate(rule,z);return rule.strict?value>0:value>=0;
 })&&!region.excluded.some(p=>p.re===z.re&&p.im===z.im);
 const ranges=(base:ComplexValue,step:ComplexValue)=>{
  let result:Intervals=[[-Infinity,Infinity]];
  for(const q of region.conditions){
   const a=q.a*(step.re**2+step.im**2),b=2*q.a*(base.re*step.re+base.im*step.im)+q.b*step.re+q.c*step.im;
   const c=q.a*(base.re**2+base.im**2)+q.b*base.re+q.c*base.im+q.d;
   result=intersectIntervals(result,intervals(a,b,c));
  }
  return result;
 };
 return Object.assign(test,{algebra:region,
  // Conservative refinement hints cannot exclude a narrow component.
  mayContain:()=>true,
  latticeContains:(base:ComplexValue,step:ComplexValue)=>latticeContains(base,step,ranges(base,step),test),
  latticeMayContain:()=>true,
 });
}

export type PolarRegion={inner:number;outer:number;start:number;end:number;innerStrict:boolean;outerStrict:boolean;startStrict:boolean;endStrict:boolean};
export type RegionAnalysis={kind:'exact'|'numerical';inequalities:string[];steps:string[];polar?:PolarRegion};
function numberText(n:number){
 if(n===0)return '0';
 if(n===Math.PI)return 'pi';
 if(n===-Math.PI)return '-pi';
 if(n===2*Math.PI)return '2*pi';
 if(n===Infinity)return '∞';
 if(n===-Infinity)return '-∞';
 return Number(n.toPrecision(13)).toString();
}
export function regionExpressions(region:RegionAlgebra,variable:string){
 return region.conditions.map(({a,b,c,d,strict})=>{
  if(a===0&&(b===0||c===0)&&(b||c)){
   const coefficient=b||c,bound=-d/coefficient;
   return `${b?'re':'im'}(${variable})${coefficient>0?(strict?'>':'≥'):(strict?'<':'≤')}${numberText(bound)}`;
  }
  const terms=[[a,`abs(${variable})^2`],[b,`re(${variable})`],[c,`im(${variable})`],[d,'']] as const;
  return terms.filter(([n])=>n!==0).map(([n,v],i)=>`${n<0?'-':i?'+':''}${Math.abs(n)===1&&v?'':numberText(Math.abs(n))+(v?'*':'')}${v}`).join('')+(strict?'>0':'≥0');
 });
}
export function exponentialAnalysis(region:RegionAlgebra,argument:string):RegionAnalysis{
 const steps=[`ζ=${argument}`,...regionExpressions(region,'ζ'),'w=exp(ζ)'];
 if(region.conditions.some(q=>{
  const maximum=q.a<0?q.d-(q.b*q.b+q.c*q.c)/(4*q.a):q.a===0&&q.b===0&&q.c===0?q.d:Infinity;
  return q.strict?maximum<=0:maximum<0;
 }))return {kind:'exact',steps,inequalities:['∅']};
 let loX=-Infinity,hiX=Infinity,loY=-Infinity,hiY=Infinity,strictLoX=false,strictHiX=false,strictLoY=false,strictHiY=false;
 const rectangular=region.conditions.every(q=>q.a===0&&(q.b===0||q.c===0));
 if(rectangular)for(const q of region.conditions){
  if(q.b){const bound=-q.d/q.b;if(q.b>0&&bound>=loX){strictLoX=bound===loX?strictLoX||q.strict:q.strict;loX=bound;}if(q.b<0&&bound<=hiX){strictHiX=bound===hiX?strictHiX||q.strict:q.strict;hiX=bound;}}
  if(q.c){const bound=-q.d/q.c;if(q.c>0&&bound>=loY){strictLoY=bound===loY?strictLoY||q.strict:q.strict;loY=bound;}if(q.c<0&&bound<=hiY){strictHiY=bound===hiY?strictHiY||q.strict:q.strict;hiY=bound;}}
 }
 if(rectangular&&loX<hiX&&loY<hiY&&!region.excluded.length){
  const radiusText=(value:number)=>value===0?'1':`exp(${numberText(value)})`;
  const inequalities=[`${loX===-Infinity?'0':radiusText(loX)}${strictLoX||loX===-Infinity?'<':'≤'}abs(w)${strictHiX?'<':'≤'}${hiX===Infinity?'∞':radiusText(hiX)}`];
  if(hiY-loY<2*Math.PI||hiY-loY===2*Math.PI&&strictLoY&&strictHiY)inequalities.push(`${numberText(loY)}${strictLoY?'<':'≤'}arg(w)+2*k*pi${strictHiY?'<':'≤'}${numberText(hiY)}`);
  if(loY===0&&hiY===Math.PI)inequalities[1]=`0${strictLoY?'<':'≤'}arg(w)${strictHiY?'<':'≤'}pi`;
  // More than a turn covers every argument. A single open turn excludes
  // its common ray, so keep it as a sector in that case.
  const full=hiY-loY>2*Math.PI||hiY-loY===2*Math.PI&&(!strictLoY||!strictHiY);
  const start=full?0:loY,end=full?2*Math.PI:hiY;
  const polar=Number.isFinite(start)&&Number.isFinite(end)?{inner:Math.exp(loX),outer:Math.exp(hiX),start,end,innerStrict:strictLoX||loX===-Infinity,outerStrict:strictHiX,startStrict:strictLoY,endStrict:strictHiY}:undefined;
  return {kind:'exact',steps,inequalities,polar};
 }
 return {kind:'exact',steps,inequalities:['w≠0','ζ=ln(abs(w))+i*(arg(w)+2*k*pi), k∈ℤ',...regionExpressions(region,'ζ'),...region.excluded.map(z=>`ζ≠${numberText(z.re)}+(${numberText(z.im)})i`)]};
}
