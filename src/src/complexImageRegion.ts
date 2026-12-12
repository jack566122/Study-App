import {complex,add,subtract,multiply,divide,polar,magnitude} from './expansionComplex';
import {compileComplex,isFiniteComplex,type ComplexEnvironment} from './complexExpression';
import {meshComplexRegion,shapePaths,traceComplex,screenPoint,type Shape,type PlaneSize,type RegionMask,type CircleRelation} from './complexMapping';
import type {ComplexValue} from './expansionModel';
import type {DisplayNode} from './expressionDisplay';
import type {ViewportCamera} from './viewport';
import {latticeContains,shapeIntervals} from './complexLattice';
import {algebraMask,exponentialAnalysis,regionExpressions,transformRegion,type RegionAnalysis} from './complexRegionAlgebra';

type Program=ReturnType<typeof compileComplex>;
type Fraction=[a:ComplexValue,b:ComplexValue,c:ComplexValue,d:ComplexValue];
type Inverse={solve:(value:ComplexValue)=>ComplexValue[];branches:number;fraction?:Fraction;inverseText?:string;period?:ComplexValue;exponentialFraction?:Fraction;exponentialInverseText?:string;exponentialOutput?:string;legacy?:Inverse;argument?:string;radialSource?:ComplexValue;radialIsCenter?:(value:ComplexValue)=>boolean;radialSolve?:(value:ComplexValue)=>ComplexValue[]};
export type MappingCircle={center:ComplexValue;radius:number;relation:CircleRelation};
const zero=()=>complex(0);
const isZero=(value:ComplexValue)=>value.re===0&&value.im===0;
const dependent=(node:DisplayNode):boolean=>node.kind==='atom'?node.text==='z':
 node.kind==='binary'?dependent(node.left)||dependent(node.right):
 node.kind==='call'?node.args.some(dependent):dependent(node.child);
function source(node:DisplayNode):string{
 switch(node.kind){
  case 'atom':return node.text;
  case 'negative':return `-(${source(node.child)})`;
  case 'factorial':return `(${source(node.child)})!`;
  case 'binary':return `(${source(node.left)})${node.text}(${source(node.right)})`;
  case 'call':return `${node.text}(${node.args.map(source).join(',')})`;
 }
}

/** Invert the parsed algebraic operations, retaining all roots and enforcing principal branches. */
function inverseProgram(program:Program,environment:ComplexEnvironment):Inverse|undefined{
 const constants=new Map<DisplayNode,ComplexValue>();
 const constant=(node:DisplayNode)=>{
  let result=constants.get(node);
  if(!result){result=compileComplex(source(node)).evaluate(environment).value;constants.set(node,result);}
  return result;
 };
 type Linear={a:ComplexValue;b:ComplexValue};
 function linear(node:DisplayNode):Linear|undefined{
  if(!dependent(node))return {a:zero(),b:constant(node)};
  if(node.kind==='atom')return {a:complex(1),b:zero()};
  if(node.kind==='negative'){
   const child=linear(node.child);
   return child?{a:multiply(complex(-1),child.a),b:multiply(complex(-1),child.b)}:undefined;
  }
  if(node.kind!=='binary')return;
  const left=linear(node.left),right=linear(node.right);
  if(!left||!right)return;
  if(node.text==='+'||node.text==='-'){
   const combine=node.text==='+'?add:subtract;
   return {a:combine(left.a,right.a),b:combine(left.b,right.b)};
  }
  if(node.text==='*'){
   if(!isZero(left.a)&&!isZero(right.a))return;
   return {a:add(multiply(left.a,right.b),multiply(left.b,right.a)),b:multiply(left.b,right.b)};
  }
  if(node.text==='/'&&isZero(right.a)&&!isZero(right.b))return {a:divide(left.a,right.b),b:divide(left.b,right.b)};
 }
 function roots(value:ComplexValue,count:number){
  if(isZero(value))return [zero()];
  const radius=Math.pow(magnitude(value),1/count),angle=Math.atan2(value.im,value.re);
  return Array.from({length:count},(_,k)=>polar(radius,(angle+2*Math.PI*k)/count));
 }
 const one=complex(1),minusOne=complex(-1),negative=(z:ComplexValue)=>complex(-z.re,-z.im);
 function build(node:DisplayNode):Inverse|undefined{
  const compose=(inner:Inverse,transform:(value:ComplexValue)=>ComplexValue,outer:Fraction,text:string):Inverse=>{
   let fraction:Fraction|undefined;
   if(inner.fraction){
    const [a,b,c,d]=inner.fraction,[e,f,g,h]=outer;
    const dot=(a:ComplexValue,b:ComplexValue,c:ComplexValue,d:ComplexValue)=>add(multiply(a,b),multiply(c,d));
    fraction=[dot(a,e,b,g),dot(a,f,b,h),dot(c,e,d,g),dot(c,f,d,h)];
   }
   const exponentialOutput=inner.exponentialFraction?(inner.exponentialOutput??'w').replace(/\bw\b/g,'('+text+')'):undefined;
   return {...inner,fraction,exponentialOutput,inverseText:inner.inverseText?.replace(/\bw\b/g,'('+text+')'),legacy:inner.legacy?compose(inner.legacy,transform,outer,text):undefined,
    solve:value=>inner.solve(transform(value)),radialSolve:inner.radialSolve?value=>inner.radialSolve!(transform(value)):undefined};
  };
  function exponential(argument:DisplayNode,scale=1):Inverse|undefined{
   const affine=linear(argument);
   const inner=build(argument);
   if(!inner?.fraction)return;
   const [a,b,c,d]=inner.fraction;
   let legacy:Inverse|undefined;
   if(affine&&!isZero(affine.a)){
    const a=multiply(complex(scale),affine.a),b=multiply(complex(scale),affine.b);
    legacy={branches:1,period:divide(complex(0,2*Math.PI),a),solve:value=>isZero(value)?[]:[divide(subtract(complex(Math.log(magnitude(value)),Math.atan2(value.im,value.re)),b),a)]};
   }
   return {branches:1,exponentialFraction:[a,multiply(b,complex(scale)),c,multiply(d,complex(scale))],legacy,
    exponentialInverseText:inner.inverseText?.replace(/\bw\b/g,scale===1?'ζ':`(ζ/(${scale}))`),
    argument:scale===1?source(argument):`(${scale})*(${source(argument)})`,period:complex(0,2*Math.PI),
    solve:value=>isZero(value)?[]:[complex(Math.log(magnitude(value)),Math.atan2(value.im,value.re))]};
  }
  if(node.kind==='call'&&node.text==='exp')return exponential(node.args[0]);
  if(node.kind==='binary'&&node.text==='^'&&!dependent(node.left)&&dependent(node.right)){
   const base=constant(node.left);if(base.im===0&&base.re>0&&base.re!==1)return exponential(node.right,Math.log(base.re));
  }
  const affine=linear(node);
  const at=(node:DisplayNode,value:number)=>source(node).replace(/\bz\b/g,String(value));
  if(affine&&!isZero(affine.a)){
   const f0=at(node,0),f1=at(node,1);
   return {branches:1,fraction:[one,negative(affine.b),zero(),affine.a],inverseText:`(w-(${f0}))/((${f1})-(${f0}))`,solve:value=>[divide(subtract(value,affine.b),affine.a)]};
  }
  if(node.kind==='negative'){
   const inner=build(node.child);
   return inner?compose(inner,negative,[minusOne,zero(),zero(),one],'-w'):undefined;
  }
  if(node.kind==='binary'){
   const leftVariable=dependent(node.left),rightVariable=dependent(node.right);
   if(leftVariable&&rightVariable&&node.text==='/'){
    const numerator=linear(node.left),denominator=linear(node.right);
    if(numerator&&denominator&&!isZero(subtract(multiply(numerator.a,denominator.b),multiply(numerator.b,denominator.a))))return {branches:1,fraction:[
     negative(denominator.b),numerator.b,denominator.a,negative(numerator.a),
    ],inverseText:`((${at(node.left,0)})-w*(${at(node.right,0)}))/(w*((${at(node.right,1)})-(${at(node.right,0)}))-((${at(node.left,1)})-(${at(node.left,0)})))`,solve:value=>[
     divide(subtract(numerator.b,multiply(value,denominator.b)),subtract(multiply(value,denominator.a),numerator.a)),
    ]};
   }
   if(leftVariable===rightVariable)return;
   const inner=build(leftVariable?node.left:node.right);
   const fixed=constant(leftVariable?node.right:node.left);
   const fixedText=source(leftVariable?node.right:node.left);
   if(!inner||!isFiniteComplex(fixed))return;
   if(node.text==='+')return compose(inner,value=>subtract(value,fixed),[one,negative(fixed),zero(),one],`w-(${fixedText})`);
   if(node.text==='-')return compose(inner,value=>leftVariable?add(value,fixed):subtract(fixed,value),[leftVariable?one:minusOne,fixed,zero(),one],leftVariable?`w+(${fixedText})`:`(${fixedText})-w`);
   if(node.text==='*'&&!isZero(fixed))return compose(inner,value=>divide(value,fixed),[one,zero(),zero(),fixed],`w/(${fixedText})`);
   if(node.text==='/'&&!isZero(fixed))return compose(inner,value=>leftVariable?multiply(value,fixed):divide(fixed,value),leftVariable?[fixed,zero(),zero(),one]:[zero(),fixed,one,zero()],leftVariable?`w*(${fixedText})`:`(${fixedText})/w`);
   if(node.text==='^'&&leftVariable&&fixed.im===0&&Number.isSafeInteger(fixed.re)&&fixed.re!==0&&Math.abs(fixed.re)<=32){
    const count=Math.abs(fixed.re);
    if(count===1)return fixed.re>0?inner:compose(inner,value=>divide(one,value),[zero(),one,one,zero()],'1/w');
    const affine=linear(node.left);
    const radialSource=affine?divide(multiply(complex(-1),affine.b),affine.a):undefined;
    const radialSolve=affine?(value:ComplexValue)=>{
     const w=fixed.re<0?divide(complex(1),value):value;
     return [divide(subtract(polar(Math.pow(magnitude(w),1/count),Math.atan2(w.im,w.re)/count),affine.b),affine.a)];
    }:undefined;
    const radialIsCenter=affine?(center:ComplexValue)=>isZero(add(multiply(affine.a,center),affine.b)):undefined;
    // A nonlinear outer map no longer has one logarithmic preimage lattice.
    // Leave that composition to the conservative adaptive renderer.
    if(inner.exponentialFraction)return;
    return {...inner,fraction:undefined,radialSource,radialIsCenter,radialSolve,branches:inner.branches*count,solve:value=>roots(fixed.re<0?divide(complex(1),value):value,count).flatMap(inner.solve)};
   }
  }
  if(node.kind==='call'&&node.args.length>=1){
   const inner=build(node.args[0]);
   if(!inner)return;
   if(node.text==='ln'&&!inner.period){
    return {branches:inner.branches,solve:value=>value.im<=-Math.PI||value.im>Math.PI?[]:
     inner.solve(polar(Math.exp(value.re),value.im))};
   }
   let degree=0;
   if(node.text==='sqrt')degree=2;
   else if(node.text==='root'&&node.args[1]&&!dependent(node.args[1])){
    const n=constant(node.args[1]);
    if(n.im===0&&Number.isSafeInteger(n.re)&&n.re>0&&n.re<=32)degree=n.re;
   }
   if(degree){
    if(inner.exponentialFraction)return;
    const count=degree;
    return {...inner,fraction:undefined,radialSource:undefined,radialIsCenter:undefined,radialSolve:undefined,solve:value=>{
     const argument=Math.atan2(value.im||0,value.re);
     if(!isZero(value)&&(argument<=-Math.PI/count||argument>Math.PI/count))return [];
     let power=complex(1);
     for(let i=0;i<count;i++)power=multiply(power,value);
     return inner.solve(power);
    }};
   }
  }
 }
 return build(program.tree);
}

export function mappedCircle(circle:MappingCircle,program:Program,environment:ComplexEnvironment):MappingCircle|undefined{
 const fraction=inverseProgram(program,environment)?.fraction;
 if(!fraction?.every(isFiniteComplex))return;
 const scale=Math.max(...fraction.map(magnitude));
 const [a,b,c,d]=fraction.map(value=>complex(value.re/scale,value.im/scale));
 const u=subtract(a,multiply(circle.center,c)),v=subtract(b,multiply(circle.center,d));
 const t=multiply(complex(circle.radius),c),w=multiply(complex(circle.radius),d);
 const left=magnitude(u),right=magnitude(t),alpha=(left-right)*(left+right);
 // A circle through the pole maps to a line. Leave this and
 // ill-conditioned circles to the inverse-domain sampler.
 if(!Number.isFinite(alpha)||Math.abs(left-right)<=Math.max(left,right)*Number.EPSILON*16)return;
 const conjugate=(z:ComplexValue)=>complex(z.re,-z.im);
 const beta=subtract(multiply(conjugate(u),v),multiply(conjugate(t),w));
 const center=complex(-beta.re/alpha,-beta.im/alpha);
 const radius=circle.radius*(magnitude(subtract(multiply(a,d),multiply(b,c)))/Math.abs(alpha));
 const opposite={'<':'>','>':'<','≤':'≥','≥':'≤','=':'='} as const;
 if(radius>0&&Number.isFinite(radius)&&isFiniteComplex(center))return {center,radius,relation:alpha<0?opposite[circle.relation]:circle.relation};
}

function shapeContains(shape:Shape):RegionMask{
 const cosine=Math.cos(shape.angle),sine=Math.sin(shape.angle);
 return point=>{
  const dx=point.re-shape.center.re,dy=point.im-shape.center.im;
  return shape.kind==='disk'?Math.hypot(dx,dy)<=shape.width/2:
   Math.abs(dx*cosine+dy*sine)<=shape.width/2&&Math.abs(-dx*sine+dy*cosine)<=shape.height/2;
 };
}

export function mappedComplexRegionGeometry(shape:Shape,program:Program,environment:ComplexEnvironment,camera:ViewportCamera,size:PlaneSize,mask?:RegionMask,boundary?:ComplexValue[][]|(()=>ComplexValue[][])):{area:ComplexValue[][];paths?:ComplexValue[][];analysis?:RegionAnalysis}{
 if(shape.kind!=='disk'&&shape.kind!=='rectangle')return {area:[]};
 const context={...environment};
 let contains=mask??shapeContains(shape),analysis:RegionAnalysis|undefined;
 let inverse=inverseProgram(program,environment);
 if(inverse?.exponentialFraction){
  const region=mask?.algebra??(!mask&&shape.kind==='disk'?{conditions:[{a:-1,b:2*shape.center.re,c:2*shape.center.im,d:(shape.width/2)**2-shape.center.re**2-shape.center.im**2,strict:false}],excluded:[]}:undefined);
  if(region){
   const transformed=transformRegion(region,inverse.exponentialFraction);
   contains=algebraMask(transformed);mask=contains;
   analysis=exponentialAnalysis(transformed,inverse.argument!);
   if(!analysis.polar&&region.expressions&&inverse.exponentialInverseText&&analysis.inequalities[0]!=='∅'){
    const conditions=region.expressions.map(e=>e.replace(/\bz\b/g,'('+inverse!.exponentialInverseText!+')'));
    analysis={...analysis,steps:[`ζ=${inverse.argument}`,...conditions,'w=exp(ζ)'],
     inequalities:['w≠0','ζ=ln(abs(w))+i*(arg(w)+2*k*pi), k∈ℤ',...conditions]};
   }
   if(inverse.exponentialOutput){
    analysis={...analysis,polar:undefined,
     inequalities:[`v=${inverse.exponentialOutput}`,...analysis.inequalities.map(s=>s.replace(/\bw\b/g,'v'))],
     steps:[...analysis.steps,`v=${inverse.exponentialOutput}`]};
   }
  }else inverse=inverse.legacy;
 }else if(inverse?.fraction&&mask?.algebra){
  analysis={kind:'exact',steps:['代入线性分式逆映射，乘以非零分母模长的平方'],inequalities:mask.algebra.expressions&&inverse.inverseText?
   mask.algebra.expressions.map(e=>e.replace(/\bz\b/g,'('+inverse!.inverseText!+')')):
   regionExpressions(transformRegion(mask.algebra,inverse.fraction),'w')};
 }
 if(analysis?.polar){
  const {inner,outer,start,end}=analysis.polar,far=Math.hypot(camera.x,camera.y)+Math.hypot(size.w,size.h)/camera.s;
  const radius=Math.min(outer,far*2),span=end-start;
  if(inner>=radius)return {area:[],paths:[],analysis};
  const count=Math.max(24,Math.min(1024,Math.ceil(span*Math.sqrt(Math.max(1,radius*camera.s)/.6))));
  const area:ComplexValue[][]=[],paths:ComplexValue[][]=[];
  const edge=Array.from({length:count+1},(_,i)=>polar(radius,start+span*i/count));
  if(Number.isFinite(outer)&&outer<=radius)paths.push(edge);
  if(inner>0)paths.push(Array.from({length:count+1},(_,i)=>polar(inner,start+span*i/count)));
  for(let i=0;i<count;i++)area.push([polar(inner,start+span*i/count),edge[i],edge[i+1],polar(inner,start+span*(i+1)/count)]);
  if(span<2*Math.PI)for(const angle of [start,end])paths.push([polar(inner,angle),polar(radius,angle)]);
  return {area,paths,analysis};
 }
 // For a centred disk/annulus, all roots of an affine integer power have
 // identical membership. Prove that symmetry before collapsing branches;
 // arbitrary angular constraints must still test every distinct root.
 const radial=mask?.radialCenter??(!mask&&shape.kind==='disk'?shape.center:undefined);
 if(radial&&inverse?.radialIsCenter?.(radial)&&inverse.radialSolve)inverse={...inverse,branches:1,solve:inverse.radialSolve};
 if(!inverse||inverse.branches>32||inverse.period&&mask&&!mask.latticeContains)return {analysis:{kind:'numerical',inequalities:[],steps:['自适应原像网格映射，奇点及分支处断开']},area:meshComplexRegion(shape,z=>{
  context.z=z;return program.evaluate(context,true);
 },camera,size,mask)};
 const cache=new Map<number|string,boolean>(),preimages=new Map<number|string,ComplexValue[]>(),polygons:ComplexValue[][]=[],paths:ComplexValue[][]=[];
 const budget=Math.max(128,Math.floor(14000/inverse.branches));
 // Coarse corners/centres use about two queries per cell. Leave room for
 // refinement and a separate crossing reserve instead of spending it all here.
 const step=Math.max(8,Math.ceil(Math.sqrt(size.w*size.h/(budget/5))));
 // Four subdivisions and their midpoint probes must all have integer cache coordinates.
 const columns=Math.ceil(size.w/step),rows=Math.ceil(size.h/step),resolution=32;
 const stride=columns*resolution+1;
 const mappedBoundary=inverse.period?[]:(typeof boundary==='function'?boundary():boundary)??traceComplex(shapePaths(shape,camera,size,undefined,true),z=>{
  context.z=z;return program.evaluate(context,true);
 },camera,size);
 type BoundaryBox={left:number;right:number;top:number;bottom:number};
 const boundaryCells=new Map<number,BoundaryBox[]>();
 for(const path of mappedBoundary)for(let i=1;i<path.length;i++){
  const a=screenPoint(path[i-1],camera,size),b=screenPoint(path[i],camera,size);
  if(!isFiniteComplex(a)||!isFiniteComplex(b))continue;
  const box={left:Math.min(a.re,b.re),right:Math.max(a.re,b.re),top:Math.min(a.im,b.im),bottom:Math.max(a.im,b.im)};
  const x1=Math.max(0,Math.floor(box.left/step)),x2=Math.min(columns-1,Math.floor(box.right/step));
  const y1=Math.max(0,Math.floor(box.top/step)),y2=Math.min(rows-1,Math.floor(box.bottom/step));
  for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
   const key=y*columns+x,list=boundaryCells.get(key);
   if(list)list.push(box);else boundaryCells.set(key,[box]);
  }
 }
 const world=(x:number,y:number)=>complex(camera.x+(x*step/resolution-size.w/2)/camera.s,camera.y+(size.h/2-y*step/resolution)/camera.s);
 function included(x:number,y:number){
  const key=Number.isInteger(x)&&Number.isInteger(y)?y*stride+x:`${x}/${y}`;
  if(cache.has(key))return cache.get(key)!;
  const w=world(x,y);
  const candidates=inverse!.solve(w).filter(isFiniteComplex);preimages.set(key,candidates);
  const result=candidates.some(z=>{
   // A forward round-trip near a pole loses the tiny offset from its center.
   // The inverse identities establish the branch; test the actual source domain here.
   return isFiniteComplex(z)&&(inverse!.period?(mask?.latticeContains?.(z,inverse!.period)??latticeContains(z,inverse!.period,shapeIntervals(z,inverse!.period,shape),contains)):contains(z));
  });
  cache.set(key,result);
  return result;
 }
 type Cell={x:number;y:number;width:number;depth:number;edges:BoundaryBox[];values:boolean[];possible:boolean};
 const leaves=new Set<Cell>(),queue:Cell[]=[];
 function makeCell(x:number,y:number,width:number,depth:number,edges:BoundaryBox[]):Cell{
  const half=width/2;
  const values=[included(x,y),included(x+width,y),included(x+width,y+width),included(x,y+width),included(x+half,y+half)];
  const left=x*step/resolution,right=(x+width)*step/resolution,top=y*step/resolution,bottom=(y+width)*step/resolution;
  const bases=[[x,y],[x+width,y],[x+width,y+width],[x,y+width],[x+half,y+half]].flatMap(([px,py])=>preimages.get(py*stride+px)??[]);
  const possible=!values.some(Boolean)&&!!mask&&(inverse!.period?mask.latticeMayContain?.(bases,inverse!.period):mask.mayContain?.(bases));
  return {x,y,width,depth,values,possible:!!possible,edges:edges.filter(edge=>edge.left<=right&&edge.right>=left&&edge.top<=bottom&&edge.bottom>=top)};
 }
 function add(cell:Cell){leaves.add(cell);queue.push(cell);}
 // Establish whole-viewport coverage before spending the budget on boundaries.
 // A difficult first boundary must not starve the remaining rows.
 for(let y=0;y<rows;y++)for(let x=0;x<columns;x++)add(makeCell(x*resolution,y*resolution,resolution,4,boundaryCells.get(y*columns+x)??[]));
 for(let i=0;i<queue.length;i++){
  const cell=queue[i],{x,y,width,depth,edges,values,possible}=cell;
  // The remaining 40% is available to locate actual boundary crossings.
  if(!depth||values.every(Boolean)&&!edges.length||!values.some(Boolean)&&!edges.length&&!possible||cache.size+16>=budget*.6)continue;
  const h=width/2;leaves.delete(cell);
  add(makeCell(x,y,h,depth-1,edges));add(makeCell(x+h,y,h,depth-1,edges));add(makeCell(x,y+h,h,depth-1,edges));add(makeCell(x+h,y+h,h,depth-1,edges));
 }
 type Vertex={x:number;y:number;inside:boolean};
 const crossings=new Map<string,ComplexValue>();
 function crossing(a:Vertex,b:Vertex){
  const key=[`${a.x}/${a.y}`,`${b.x}/${b.y}`].sort().join(':');let p=crossings.get(key);if(p)return p;
  let lo=a,hi=b;const count=Math.max(1,Math.min(10,Math.ceil(Math.log2(Math.hypot(b.x-a.x,b.y-a.y)*step/resolution/.15))));
  for(let i=0;i<count&&cache.size<budget;i++){const x=(lo.x+hi.x)/2,y=(lo.y+hi.y)/2,m={x,y,inside:included(x,y)};if(m.inside===a.inside)lo=m;else hi=m;}
  p=world((lo.x+hi.x)/2,(lo.y+hi.y)/2);crossings.set(key,p);return p;
 }
 const atViewportEdge=(p:ComplexValue,q:ComplexValue)=>{
  const a=screenPoint(p,camera,size),b=screenPoint(q,camera,size);
  return a.re<=.01&&b.re<=.01||a.im<=.01&&b.im<=.01||a.re>=size.w-.01&&b.re>=size.w-.01||a.im>=size.h-.01&&b.im>=size.h-.01;
 };
 const fullRows=new Map<string,{y:number;height:number;spans:[number,number][]}>();
 for(const {x,y,width,values} of leaves){
  const ring=[{x,y,inside:values[0]},{x:x+width,y,inside:values[1]},{x:x+width,y:y+width,inside:values[2]},{x,y:y+width,inside:values[3]}],center={x:x+width/2,y:y+width/2,inside:values[4]};
  if(values.every(Boolean)){
   const key=`${y}/${width}`;if(!fullRows.has(key))fullRows.set(key,{y,height:width,spans:[]});fullRows.get(key)!.spans.push([x,x+width]);continue;
  }
  for(let k=0;k<4;k++){
   const tri=[ring[k],ring[(k+1)%4],center],polygon:ComplexValue[]=[],ends:ComplexValue[]=[];
   for(let j=0;j<3;j++){const a=tri[j],b=tri[(j+1)%3];if(a.inside)polygon.push(world(a.x,a.y));if(a.inside!==b.inside){const p=crossing(a,b);polygon.push(p);ends.push(p);}}
   if(polygon.length>=3)polygons.push(polygon);
   if(ends.length===2&&!atViewportEdge(ends[0],ends[1]))paths.push(ends);
  }
 }
 // Coalesce fully covered cells; a large filled image should not create
 // thousands of redundant SVG subpaths on every navigation frame.
 const strips=new Map<string,{left:number;right:number;ranges:[number,number][]}>();
 for(const row of fullRows.values()){
  row.spans.sort((a,b)=>a[0]-b[0]);const runs:[number,number][]=[];
  for(const span of row.spans){const last=runs.at(-1);if(last&&last[1]===span[0])last[1]=span[1];else runs.push([...span]);}
  for(const [left,right] of runs){const key=`${left}/${right}`;if(!strips.has(key))strips.set(key,{left,right,ranges:[]});strips.get(key)!.ranges.push([row.y,row.y+row.height]);}
 }
 for(const {left,right,ranges} of strips.values()){
  ranges.sort((a,b)=>a[0]-b[0]);const merged:[number,number][]=[];
  for(const range of ranges){const last=merged.at(-1);if(last&&last[1]===range[0])last[1]=range[1];else merged.push([...range]);}
  for(const [top,bottom] of merged)polygons.push([world(left,top),world(right,top),world(right,bottom),world(left,bottom)]);
 }
 return {area:polygons,paths:joinBoundary(paths),analysis:analysis??{
  kind:'numerical',inequalities:[],steps:['按解析逆像检查原像条件，自适应近似像域边界'],
 }};
}
export function mappedComplexRegion(...args:Parameters<typeof mappedComplexRegionGeometry>){return mappedComplexRegionGeometry(...args).area;}

function joinBoundary(segments:ComplexValue[][]){
 const nodes=new Map<string,{point:ComplexValue;edges:number[]}>(),key=(p:ComplexValue)=>`${p.re}/${p.im}`;
 const edges=segments.map((pair,i)=>pair.map(p=>{const k=key(p);if(!nodes.has(k))nodes.set(k,{point:p,edges:[]});nodes.get(k)!.edges.push(i);return k;}));
 const used=new Set<number>(),paths:ComplexValue[][]=[];
 function walk(start:string,first:number){
  const line=[nodes.get(start)!.point];let current=start,edge=first;
  while(!used.has(edge)){used.add(edge);const ends=edges[edge],next=ends[0]===current?ends[1]:ends[0],node=nodes.get(next)!;line.push(node.point);current=next;if(node.edges.length!==2)break;edge=node.edges.find(i=>!used.has(i))??edge;}
  paths.push(line);
 }
 for(const [k,node] of nodes)if(node.edges.length!==2)for(const i of node.edges)if(!used.has(i))walk(k,i);
 for(let i=0;i<edges.length;i++)if(!used.has(i))walk(edges[i][0],i);
 return paths;
}
