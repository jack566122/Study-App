import {expressionTokens,freeVariables} from './expression';
import {compileExpression} from './math';
import {ellipseEquation2D,resolveEquationGeometry} from './equationGeometry';
import {arcPoint} from './curveSampling';
import type {GeometryShape} from './geometryRuntime';
import type {Dimension} from './moduleCatalog';
import type {Point3} from './plotRuntime';

type Row={id:string;expression:string};
export type MotionDefinition=
 |{mode:'equation';equations:Row[];conditions:Row[]}
 |{mode:'parametric';coordinates:string[];lower:string;upper:string;conditions:Row[]}
 |{mode:'object';live?:boolean;objectId:string;name:string;snapshot:GeometryShape};
export type MotionPath={ranges:[number,number][];at:(t:number)=>Point3};
const invalid=():Point3=>[NaN,NaN,NaN];
const cache=new Map<string,MotionPath>();
export function defaultMotion(dimension:Dimension):Extract<MotionDefinition,{mode:'equation'}>{
 return {mode:'equation',equations:[{id:'eq0',expression:''},...(dimension==='3d'?[{id:'eq1',expression:''}]:[])],conditions:[]};
}
export function readMotion(text:string):MotionDefinition{
 const value=JSON.parse(text) as MotionDefinition;
 if(!value||!['equation','parametric','object'].includes(value.mode))throw Error('动点轨迹定义无效。');
 return value;
}
const substituteT=(text:string)=>expressionTokens(text).map(t=>t==='t'?'x':t).join(' ');
function compile(text:string,parameters:Record<string,number>,allowed:string[]){
 const unknown=freeVariables(text,allowed).filter(name=>!Object.hasOwn(parameters,name));
 if(unknown.length)throw Error(`请设置轨迹参数 ${unknown.join('、')}。`);
 return compileExpression(text,parameters);
}
function constant(text:string,parameters:Record<string,number>){
 const value=compile(text,parameters,[])(0);if(!Number.isFinite(value))throw Error('参数范围须为有限实数。');return value;
}
function predicate(rows:Row[],parameters:Record<string,number>){
 const checks=rows.flatMap(row=>{
  const parts=row.expression.replace(/（/g,'(').replace(/）/g,')').replace(/≤/g,'<=').replace(/≥/g,'>=').replace(/＝/g,'=').split(/(<=|>=|<|>|=)/);
  if((parts.length!==3&&parts.length!==5)||parts.some(p=>!p.trim()))throw Error('每条约束请填写等式、不等式或范围，例如 0≤x≤2。');
  const result:{left:ReturnType<typeof compileExpression>;right:ReturnType<typeof compileExpression>;op:string}[]=[];
  for(let i=1;i<parts.length;i+=2)result.push({left:compile(parts[i-1],parameters,['x','y','z']),right:compile(parts[i+1],parameters,['x','y','z']),op:parts[i]});
  return result;
 });
 return (point:Point3)=>point.every(Number.isFinite)&&checks.every(({left,right,op})=>{
  const a=left(...point),b=right(...point);if(!Number.isFinite(a)||!Number.isFinite(b))return false;
  return op==='<'?a<b:op==='>'?a>b:op==='<='?a<=b+1e-10:op==='>='?a>=b-1e-10:Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
 });
}
function sourcePath(shape:GeometryShape):MotionPath{
 if(shape.point||shape.paths.length!==1)throw Error('请选择一条线、圆、椭圆或单支曲线。');
 const path=shape.paths[0],points=path.points;
 if(points.length<2)throw Error('轨迹已退化。');
 if(shape.infinite){
  const [a,b]=points;if(Math.hypot(...a.map((v,i)=>v-b[i]))<1e-12)throw Error('轨迹已退化。');
  return {ranges:[[shape.infinite==='ray'?0:-Infinity,Infinity]],at:t=>a.map((v,i)=>v+(b[i]-v)*t) as Point3};
 }
 if(path.curve)return {ranges:[[0,1]],at:t=>arcPoint(path.curve!,t)};
 const vertices=path.closed?[...points,points[0]]:points;
 const lengths=[0];for(let i=1;i<vertices.length;i++)lengths.push(lengths.at(-1)!+Math.hypot(...vertices[i].map((v,k)=>v-vertices[i-1][k])));
 const total=lengths.at(-1)!;if(!total)throw Error('轨迹已退化。');
 return {ranges:[[0,1]],at:t=>{
  const distance=t*total,index=Math.max(1,lengths.findIndex(length=>length>=distance)),a=vertices[index-1],b=vertices[index];
  const u=(distance-lengths[index-1])/(lengths[index]-lengths[index-1]||1);return a.map((v,i)=>v+(b[i]-v)*u) as Point3;
 }};
}

export function resolveMotion(def:MotionDefinition,dimension:Dimension,parameters:Record<string,number>,getSource?:(id:string)=>GeometryShape|undefined):MotionPath{
 const source=def.mode==='object'?getSource?.(def.objectId):undefined;
 if(def.mode==='object'&&def.live&&!source)throw Error('动点的源对象不存在或已删除。');
 const shape=def.mode==='object'?(source??def.snapshot):undefined;
 const key=JSON.stringify([def,dimension,parameters,shape]);const hit=cache.get(key);if(hit)return hit;
 let base:MotionPath,rows:Row[]=[];
 if(def.mode==='object')base=sourcePath(shape!);
 else if(def.mode==='parametric'){
  const lo=constant(def.lower,parameters),hi=constant(def.upper,parameters);
  if(!(hi>lo))throw Error('参数上限必须大于下限。');
  if(def.coordinates.length!==(dimension==='3d'?3:2))throw Error('请填写全部参数坐标。');
  const coordinates=def.coordinates.map(text=>{compile(text,parameters,['t']);return compile(substituteT(text),parameters,['x']);});
  base={ranges:[[lo,hi]],at:t=>[coordinates[0](t),coordinates[1](t),coordinates[2]?.(t)??0]};rows=def.conditions;
 }else{
  rows=def.conditions;
  try{
   const geometry={mode:'equation' as const,dimension,equations:def.equations,conditions:def.conditions,direction:''};
   let resolved:ReturnType<typeof resolveEquationGeometry>;
   try{resolved=resolveEquationGeometry(geometry,'curve',false,parameters);}
   catch{resolved=resolveEquationGeometry({...geometry,conditions:[]},'curve',false,parameters);}
   const pieces=resolved.pieces.map(piece=>({...piece,functions:piece.coordinates.map(text=>compile(substituteT(text),parameters,['x']))}));
   base={ranges:[[0,pieces.length]],at:t=>{
    const i=Math.min(pieces.length-1,Math.max(0,Math.floor(t))),piece=pieces[i],[lo,hi]=piece.ranges[0],u=lo+(hi-lo)*(t-i);
    return [piece.functions[0](u),piece.functions[1](u),piece.functions[2]?.(u)??0];
   }};
  }catch(original){
   if(dimension!=='2d'||def.equations.length!==1)throw original;
   const equation=def.equations[0].expression.replace(/＝/g,'='),parts=equation.split('=');
   if(parts.length!==2)throw original;
   const axis=parts[0].trim(),rhs=parts[1];
   if((axis==='y'||axis==='x')&&!freeVariables(rhs,['x','y',...Object.keys(parameters)]).length&&!expressionTokens(rhs).includes(axis)){
    const variable=axis==='y'?'x':'y',fn=compile(expressionTokens(rhs).map(t=>t===variable?'x':t).join(' '),parameters,['x']);
    let lo=-Infinity,hi=Infinity;
    // A direct coordinate interval bounds the graph without restricting an unbounded function by default.
    for(const row of rows){const pieces=row.expression.replace(/≤/g,'<=').replace(/≥/g,'>=').split(/(<=|>=|<|>)/);
     for(let i=1;i<pieces.length;i+=2){
      const a=pieces[i-1].trim(),b=pieces[i+1].trim(),op=pieces[i];
      if(a===variable&&!freeVariables(b,[]).some(n=>!Object.hasOwn(parameters,n))){const bound=constant(b,parameters);if(op.startsWith('<'))hi=Math.min(hi,bound);else lo=Math.max(lo,bound);}
      if(b===variable&&!freeVariables(a,[]).some(n=>!Object.hasOwn(parameters,n))){const bound=constant(a,parameters);if(op.startsWith('<'))lo=Math.max(lo,bound);else hi=Math.min(hi,bound);}
     }
    }
    if(!(hi>lo))throw Error('轨迹范围矛盾或只剩孤立点。');
    base={ranges:[[lo,hi]],at:t=>axis==='y'?[t,fn(t),0]:[fn(t),t,0]};
   }else{
    const oval=ellipseEquation2D(`(${parts[0]})-(${parts[1]})`,parameters);if(!oval)throw original;
    base={ranges:[[0,1]],at:t=>[oval.center[0]+oval.u[0]*Math.cos(t*2*Math.PI)+oval.v[0]*Math.sin(t*2*Math.PI),oval.center[1]+oval.u[1]*Math.cos(t*2*Math.PI)+oval.v[1]*Math.sin(t*2*Math.PI),0]};
   }
  }
 }
 const valid=predicate(rows,parameters);
 const motion:MotionPath={ranges:base.ranges,at:t=>base.ranges.some(([lo,hi])=>t>=lo&&t<=hi)?((p)=>valid(p)?p:invalid())(base.at(t)):invalid()};
 // Validate finite paths conservatively; unsupported/empty paths never become unconstrained points.
 if(motion.ranges.every(([lo,hi])=>Number.isFinite(lo)&&Number.isFinite(hi))&&!motion.ranges.some(([lo,hi])=>Array.from({length:257},(_,i)=>lo+(hi-lo)*i/256).some(t=>motion.at(t).every(Number.isFinite))))throw Error('约束后没有找到可用轨迹，请检查条件或改用参数方程。');
 cache.set(key,motion);if(cache.size>64)cache.delete(cache.keys().next().value!);return motion;
}

export function nearestMotionParameter(motion:MotionPath,cursor:[number,number],project:(point:Point3)=>readonly number[],hint:[number,number],previous=0){
 let best=NaN,score=Infinity;
 const measure=(t:number)=>{const p=project(motion.at(t));return p.slice(0,2).every(Number.isFinite)?(p[0]-cursor[0])**2+(p[1]-cursor[1])**2:Infinity;};
 for(const [lower,upper] of motion.ranges){
  let estimate=previous;
  if(!Number.isFinite(lower)||!Number.isFinite(upper)){
   const a=project(motion.at(Math.max(lower,Math.min(upper,0)))) ,b=project(motion.at(Math.max(lower,Math.min(upper,1))));
   const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
   if(length>1e-16&&Number.isFinite(length))estimate=((cursor[0]-a[0])*dx+(cursor[1]-a[1])*dy)/length;
   estimate=Math.max(lower,Math.min(upper,estimate));
   const value=measure(estimate);if(value<score){best=estimate;score=value;}
  }
  const lo=Number.isFinite(lower)?lower:Math.min(hint[0],previous-1,estimate-1),hi=Number.isFinite(upper)?upper:Math.max(hint[1],previous+1,estimate+1);
  if(!(hi>lo))continue;
  const step=(hi-lo)/192;
  for(let i=0;i<=192;i++){
   const t=lo+step*i,value=measure(t);
   if(value<score){best=t;score=value;}
  }
  if(!Number.isFinite(best))continue;
  let a=Math.max(lo,best-step),b=Math.min(hi,best+step);
  for(let k=0;k<30;k++){
   const u=a+(b-a)/3,v=b-(b-a)/3,fu=measure(u),fv=measure(v);
   if(fu<score){best=u;score=fu;}if(fv<score){best=v;score=fv;}
   if(fu<=fv)b=v;else a=u;
  }
 }
 if(!Number.isFinite(best))throw Error('当前范围内未找到满足约束的轨迹位置。');return best;
}

export function motionParameter(motion:MotionPath,requested:number){
 if(Number.isFinite(requested)&&motion.at(requested).every(Number.isFinite))return requested;
 return nearestMotionParameter(motion,[0,0],p=>p,[-10,10],Number.isFinite(requested)?requested:0);
}
