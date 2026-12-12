import {complex,add,subtract,multiply,divide} from './expansionComplex';
import {diskIntervals,intersectIntervals,latticeContains,linearIntervals,type Intervals} from './complexLattice';
import type {DisplayNode} from './expressionDisplay';
import {compileComplex,isFiniteComplex,type ComplexEnvironment} from './complexExpression';
import {compileMappingObject,defaultShape,meshComplexRegion,shapePaths,traceComplex,type PlaneSize,type Shape} from './complexMapping';
import {contourPaths} from './implicit';
import {comparisonQuadratic,regionNodeSource,type RegionQuadratic} from './complexRegionAlgebra';
import type {ComplexValue} from './expansionModel';
import type {ViewportCamera} from './viewport';

export type MappingDefinitionRow={id:string;expression:string};
export type MappingDefinition={equations:MappingDefinitionRow[];constraints:MappingDefinitionRow[]};
type Comparison={operator:string;left:ReturnType<typeof compileComplex>;right:ReturnType<typeof compileComplex>};
const normalize=(text:string)=>text
 .replace(/(?<![\p{L}_])(Re|Im|re|im)\s*z(?![\p{L}\p{N}_])/gu,(_,name:string)=>`${name.toLowerCase()}(z)`)
 .replace(/\b(Re|Im)\s*\(/g,(_,name:string)=>name.toLowerCase()+'(')
 .replace(/\s/g,'').replace(/＝/g,'=').replace(/<=/g,'≤').replace(/>=/g,'≥').replace(/[−–]/g,'-');
const identity=(value:ComplexValue)=>({value,events:[]});
const interpolate=(a:ComplexValue,b:ComplexValue,t:number)=>complex(a.re+(b.re-a.re)*t,a.im+(b.im-a.im)*t);

function compileRow(row:MappingDefinitionRow){
 const source=normalize(row.expression);
 if(!source)throw Error('请填写这一行，或删除空白输入项。');
 let object:ReturnType<typeof compileMappingObject>|undefined;
 try{object=compileMappingObject(source,true);}catch{/* Real coordinate relations use the same complex evaluator below. */}
 if(object&&!object.relation)return {names:object.names,object,comparisons:[] as Comparison[]};
 const parts=source.split(/([=<>≤≥])/);
 if(parts.length<3||parts.length%2!==1||parts.some(part=>!part))throw Error('请输入完整方程或条件，例如 |z|≤1、Re(z)≥0。');
 const programs=parts.filter((_,i)=>i%2===0).map(part=>compileComplex(part.replace(/Re\(/g,'re(').replace(/Im\(/g,'im(')));
 const comparisons=parts.filter((_,i)=>i%2===1).map((operator,i)=>({operator,left:programs[i],right:programs[i+1]}));
 return {object,comparisons,names:[...new Set(programs.flatMap(program=>program.names).filter(name=>!['z','x','y'].includes(name)))]};
}

function clippedPaths(paths:ComplexValue[][],contains:(point:ComplexValue)=>boolean,scale:number){
 const result:ComplexValue[][]=[];
 for(const path of paths){
  let output:ComplexValue[]=[];
  const flush=()=>{if(output.length>1)result.push(output);output=[];};
  for(let i=1;i<path.length;i++){
   const a=path[i-1],b=path[i],steps=Math.max(1,Math.min(64,Math.ceil(Math.hypot(b.re-a.re,b.im-a.im)*scale/3)));
   let previous=a,accepted=contains(a);
   for(let j=1;j<=steps;j++){
    const next=interpolate(a,b,j/steps),inside=contains(next);
    if(inside!==accepted){
     let lo=previous,hi=next;
     for(let k=0;k<35;k++){const middle=interpolate(lo,hi,.5);if(contains(middle)===accepted)lo=middle;else hi=middle;}
     if(accepted){if(!output.length)output.push(previous);output.push(lo);flush();}
     else output.push(hi);
    }else if(inside&&!output.length)output.push(previous);
    if(inside)output.push(next);
    previous=next;accepted=inside;
   }
  }
  flush();
 }
 return result;
}

function circleIntersections(a:Shape,b:Shape){
 const dx=b.center.re-a.center.re,dy=b.center.im-a.center.im,d=Math.hypot(dx,dy),r=a.width/2,s=b.width/2;
 if(!d||d>r+s||d<Math.abs(r-s))return [];
 const along=(r*r-s*s+d*d)/(2*d),height=Math.sqrt(Math.max(0,r*r-along*along));
 const center=complex(a.center.re+along*dx/d,a.center.im+along*dy/d);
 const first=complex(center.re-height*dy/d,center.im+height*dx/d);
 return height?[first,complex(center.re+height*dy/d,center.im-height*dx/d)]:[first];
}

export function compileMappingDefinition(definition:MappingDefinition){
 const errors:Record<string,string>={};
 const rows=[...definition.equations,...definition.constraints].map(row=>{
  try{return {row,program:compileRow(row)};}
  catch(error){errors[row.id]=(error as Error).message;return {row,program:undefined};}
 });
 const names=[...new Set(rows.flatMap(row=>row.program?.names??[]))].sort();
 return {names,errors,geometry(values:ComplexEnvironment,camera:ViewportCamera,size:PlaneSize){
  if(Object.keys(errors).length)throw Error('请修正原像定义中的输入。');
  if(!definition.equations.length)throw Error('请至少填写一个原像方程。');
  const context={...values};
  const scalar=(program:ReturnType<typeof compileComplex>,point:ComplexValue)=>{
   context.z=point;context.x=complex(point.re);context.y=complex(point.im);
   const result=program.evaluate(context).value;
   return isFiniteComplex(result)&&Math.abs(result.im)<1e-10?result.re:NaN;
  };
  const comparisons=rows.flatMap(({program,row})=>(program?.comparisons??[]).map(comparison=>{
   const residual=(point:ComplexValue)=>scalar(comparison.left,point)-scalar(comparison.right,point);
   const test=(point:ComplexValue)=>{
    const a=scalar(comparison.left,point),b=scalar(comparison.right,point);
    if(!Number.isFinite(a)||!Number.isFinite(b))return false;
    switch(comparison.operator){
     case '=':return Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b));
     case '<':return a<b;
     case '>':return a>b;
     case '≤':return a<=b+1e-12;
     default:return a>=b-1e-12;
    }
   };
   return {residual,test,equality:comparison.operator==='=',rowId:row.id};
  }));
  const objects=rows.flatMap(({program,row})=>program?.object?[{rowId:row.id,program:program.object,shape:program.object.evaluate(values)}]:[]);
  const fixed=objects.filter(object=>object.shape.kind==='point');
  const inequalities=comparisons.filter(comparison=>!comparison.equality);
  const equalities=comparisons.filter(comparison=>comparison.equality);
  const contains:import('./complexMapping').RegionMask=Object.assign((point:ComplexValue)=>isFiniteComplex(point)&&comparisons.every(comparison=>comparison.test(point))&&
   fixed.every(({shape})=>Math.hypot(shape.center.re-point.re,shape.center.im-point.im)<1e-7),{
    mayContain:(points:ComplexValue[])=>comparisons.every(comparison=>points.some(comparison.test)),
   });
  const quadratics=rows.flatMap(({program})=>(program?.comparisons??[]).map(q=>comparisonQuadratic(q.left.tree,q.right.tree,q.operator,values)));
  if(!fixed.length&&quadratics.length&&quadratics.every((q):q is RegionQuadratic=>!!q))contains.algebra={
   conditions:quadratics,excluded:[],variable:'z',
   expressions:rows.flatMap(({program})=>(program?.comparisons??[]).map(q=>regionNodeSource(q.left.tree)+q.operator+regionNodeSource(q.right.tree))),
  };
  // Prove affine coordinate constraints structurally. Never infer linearity
  // from a few samples: this is used to test all logarithmic preimages of exp.
  type Form={x:ComplexValue;y:ComplexValue;c:ComplexValue};
  const constant=(c:ComplexValue):Form=>({x:complex(0),y:complex(0),c});
  const fixedForm=(f:Form)=>f.x.re===0&&f.x.im===0&&f.y.re===0&&f.y.im===0;
  const combine=(a:Form,b:Form,fn:typeof add):Form=>({x:fn(a.x,b.x),y:fn(a.y,b.y),c:fn(a.c,b.c)});
  const scaleForm=(a:Form,b:ComplexValue,fn:typeof multiply):Form=>({x:fn(a.x,b),y:fn(a.y,b),c:fn(a.c,b)});
  function affine(node:DisplayNode):Form|undefined{
   if(node.kind==='atom'){
    if(node.text==='z')return {x:complex(1),y:complex(0,1),c:complex(0)};
    if(node.text==='x')return {...constant(complex(0)),x:complex(1)};
    if(node.text==='y')return {...constant(complex(0)),y:complex(1)};
    return constant(compileComplex(node.text).evaluate(values).value);
   }
   if(node.kind==='negative'){const f=affine(node.child);return f?scaleForm(f,complex(-1),multiply):undefined;}
   if(node.kind==='call'&&['re','im','conj'].includes(node.text)){
    const f=affine(node.args[0]);if(!f)return;
    const transform=(v:ComplexValue)=>node.text==='re'?complex(v.re):node.text==='im'?complex(v.im):complex(v.re,-v.im);
    return {x:transform(f.x),y:transform(f.y),c:transform(f.c)};
   }
   if(node.kind!=='binary')return;
   const a=affine(node.left),b=affine(node.right);if(!a||!b)return;
   if(node.text==='+'||node.text==='-')return combine(a,b,node.text==='+'?add:subtract);
   if(node.text==='*')return fixedForm(a)?scaleForm(b,a.c,multiply):fixedForm(b)?scaleForm(a,b.c,multiply):undefined;
   if(node.text==='/'&&fixedForm(b)&&(b.c.re!==0||b.c.im!==0))return scaleForm(a,b.c,divide);
  }
  type Rule=(base:ComplexValue,step:ComplexValue)=>Intervals;
  const rules:Rule[]=[];let certified=!fixed.length&&!equalities.length;
  for(const {program,row} of rows){
   const circle=objects.find(object=>object.rowId===row.id);
   if(circle){const {shape,program}=circle;rules.push((base,step)=>diskIntervals(base,step,shape.center,shape.width/2,program.relation==='>'||program.relation==='≥'));continue;}
   for(const comparison of program?.comparisons??[]){
    const a=affine(comparison.left.tree),b=affine(comparison.right.tree);
    const f=a&&b?combine(a,b,subtract):undefined;
    if(!f||[f.x,f.y,f.c].some(v=>!isFiniteComplex(v)||v.im!==0)){certified=false;continue;}
    rules.push((base,step)=>linearIntervals(f.x.re*step.re+f.y.re*step.im,f.x.re*base.re+f.y.re*base.im+f.c.re,comparison.operator));
   }
  }
  if(certified){contains.latticeContains=(base,step)=>{
   let ranges:Intervals=[[-Infinity,Infinity]];for(const rule of rules)ranges=intersectIntervals(ranges,rule(base,step));
   return latticeContains(base,step,ranges,contains);
  };
  contains.latticeMayContain=(bases,step)=>{
   let lo=-Infinity,hi=Infinity;
   for(const rule of rules){const ranges=bases.flatMap(base=>rule(base,step));if(!ranges.length)return false;lo=Math.max(lo,Math.min(...ranges.map(r=>r[0])));hi=Math.min(hi,Math.max(...ranges.map(r=>r[1])));}
   return Math.ceil(lo)<=Math.floor(hi);
  };}
  if(!fixed.length&&!equalities.length&&objects.length===rows.length&&objects.every(o=>o.shape.center.re===objects[0].shape.center.re&&o.shape.center.im===objects[0].shape.center.im))contains.radialCenter=objects[0].shape.center;
  let points:ComplexValue[]=[],paths:ComplexValue[][]=[],area:ComplexValue[][]=[];
  const radiusX=size.w/(2*camera.s),radiusY=size.h/(2*camera.s);
  const bounds={left:camera.x-radiusX,right:camera.x+radiusX,bottom:camera.y-radiusY,top:camera.y+radiusY};
  const seed=objects.filter(({program,shape})=>shape.kind==='disk'&&(program.relation==='<'||program.relation==='≤'))
   .map(object=>object.shape).sort((a,b)=>a.width-b.width)[0]??
   {...defaultShape('rectangle'),center:complex(camera.x,camera.y),width:2*radiusX,height:2*radiusY};
  const rawPaths=(comparison:typeof comparisons[number])=>{
   const circle=objects.find(object=>object.rowId===comparison.rowId&&(object.shape.kind==='circle'||object.shape.kind==='disk'));
   if(circle){
    return traceComplex(shapePaths({...circle.shape,kind:'circle'},camera,size),identity,camera,size);
   }
   return contourPaths((x,y)=>comparison.residual(complex(x,y)),bounds,[camera.s,camera.s]).map(path=>path.map(([x,y])=>complex(x,y)));
  };
  if(fixed.length)points=contains(fixed[0].shape.center)?[fixed[0].shape.center]:[];
  else if(equalities.length>1){
   const circles=objects.filter(({shape})=>shape.kind==='circle');
   if(circles.length===equalities.length&&circles.length===2){
    const [a,b]=circles.map(object=>object.shape);
    if(a.center.re===b.center.re&&a.center.im===b.center.im&&a.width===b.width){
     paths=clippedPaths(rawPaths(equalities[0]),point=>inequalities.every(condition=>condition.test(point)),camera.s);
    }else points=circleIntersections(a,b).filter(contains);
   }else{
    const [first,second]=equalities;
    const add=(seed:ComplexValue)=>{
     let point=seed;
     const h=.001/camera.s;
     for(let i=0;i<18;i++){
      const f=first.residual(point),g=second.residual(point);
      if(!Number.isFinite(f+g))return;
      if(Math.abs(f)+Math.abs(g)<1e-9){
       if(contains(point)&&!points.some(other=>Math.hypot(other.re-point.re,other.im-point.im)<1e-6))points.push(point);
       return;
      }
      const dx=complex(point.re+h,point.im),dy=complex(point.re,point.im+h);
      const fx=(first.residual(dx)-f)/h,fy=(first.residual(dy)-f)/h,gx=(second.residual(dx)-g)/h,gy=(second.residual(dy)-g)/h;
      const determinant=fx*gy-fy*gx;
      if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-14)return;
      point=complex(point.re-(f*gy-g*fy)/determinant,point.im-(g*fx-f*gx)/determinant);
      if(point.re<bounds.left||point.re>bounds.right||point.im<bounds.bottom||point.im>bounds.top)return;
     }
    };
    for(const path of rawPaths(first))for(let i=1;i<path.length;i++){
     const a=path[i-1],b=path[i],f=second.residual(a),g=second.residual(b);
     if(f*g<=0||Math.min(Math.abs(f),Math.abs(g))<1e-4)add(interpolate(a,b,.5));
    }
   }
  }else if(equalities.length){
   paths=clippedPaths(rawPaths(equalities[0]),point=>inequalities.every(condition=>condition.test(point)),camera.s);
  }else{
   paths=inequalities.flatMap(boundary=>clippedPaths(rawPaths(boundary),
    point=>inequalities.every(other=>other===boundary||other.test(point)),camera.s));
   area=meshComplexRegion(seed,identity,camera,size,contains);
  }
  return {points,paths,area,contains,seed,region:!fixed.length&&!equalities.length};
 }};
}
