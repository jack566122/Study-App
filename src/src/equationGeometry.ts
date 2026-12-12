import {expressionTokens} from './expression';

export type GeometryDefinition={mode:'equation';dimension:'auto'|'2d'|'3d';equations:{id:string;expression:string}[];conditions:{id:string;expression:string}[];direction:string;start?:string;end?:string};
export type EquationGeometry={dimension:2|3;pieces:{coordinates:string[];variables:string[];ranges:[number,number][];exactRanges?:[string,string][]}[];orientation:1|-1;label:string};
type Poly=Map<string,number>;
type Half={a:number[];c:number};
const EPS=1e-10,TAU=2*Math.PI;
function fail(message:string):never{throw Error(`${message}；请改用参数法`);}
const key=(a:number[])=>a.join(',');
const zero='0,0,0';
const scalar=(v:number):Poly=>new Map(v===0?[]:[[zero,v]]);
function add(a:Poly,b:Poly,scale=1):Poly{const p=new Map(a);for(const [k,v]of b){const n=(p.get(k)??0)+v*scale;if(!Number.isFinite(n))fail('代数运算数值溢出');if(n===0)p.delete(k);else p.set(k,n);}return p;}
function times(a:Poly,b:Poly):Poly{const p:Poly=new Map();for(const [ka,va]of a)for(const [kb,vb]of b){const k=ka.split(',').map((v,i)=>+v + +kb.split(',')[i]);if(k.reduce((s,v)=>s+v,0)>8)fail('仅支持八次以内的多项式几何');const name=key(k),n=(p.get(name)??0)+va*vb;if(!Number.isFinite(n))fail('代数运算数值溢出');p.set(name,n);}return new Map([...p].filter(([,v])=>v!==0));}
function constant(p:Poly){return [...p.keys()].every(k=>k===zero);}
function value(p:Poly){return p.get(zero)??0;}
/** A deliberately small algebra parser: unsupported functions and variable denominators fail closed. */
function polynomial(source:string,constants:Record<string,number>):Poly{
 const tokens=expressionTokens(`(${source})`);let at=0;
 const peek=()=>tokens[at];
 function atom():Poly{const t=tokens[at++];if(t==='('){const p=sum();if(tokens[at++]!==')')fail('括号不完整');return p;}if(/^\d|^\./.test(t??''))return scalar(+t);if(['x','y','z'].includes(t))return new Map([[key(['x','y','z'].map(v=>v===t?1:0)),1]]);if(t==='pi')return scalar(Math.PI);if(t==='e')return scalar(Math.E);if(t&&Object.hasOwn(constants,t)&&Number.isFinite(constants[t]))return scalar(constants[t]);fail(`未知常量或不支持的函数 ${t??''}`);}
 function power():Poly{let p=atom();if(peek()==='^'){at++;const exponent=unary();if(!constant(exponent)||!Number.isInteger(value(exponent))||value(exponent)<0||value(exponent)>8)fail('仅支持非负整数幂');const base=p;p=scalar(1);for(let i=0;i<value(exponent);i++)p=times(p,base);}return p;}
 function unary():Poly{if(peek()==='+'){at++;return unary();}if(peek()==='-'){at++;return times(scalar(-1),unary());}return power();}
 function product():Poly{let p=unary();while(peek()&&peek()!==')'&&peek()!=='+'&&peek()!=='-'){const op=peek();if(op==='*'||op==='/')at++;const q=unary();if(op==='/'){if(!constant(q)||!Number.isFinite(value(q))||value(q)===0)fail('变量分母或零分母不能可靠参数化');p=times(p,scalar(1/value(q)));}else p=times(p,q);}return p;}
 function sum():Poly{let p=product();while(peek()==='+'||peek()==='-'){const sign=tokens[at++]==='+'?1:-1;p=add(p,product(),sign);}return p;}
 const p=sum();if(at!==tokens.length||[...p.values()].some(v=>!Number.isFinite(v)))fail('表达式不完整或数值溢出');return p;
}
function relation(source:string,constants:Record<string,number>):Poly{const parts=source.replace(/＝/g,'=').split('=');if(parts.length!==2||parts.some(s=>!s.trim())||/[<>≤≥]/.test(source))fail('每个方程行应只包含一个等号');return add(polynomial(parts[0],constants),polynomial(parts[1],constants),-1);}
function linear(p:Poly):Half{const a=[0,0,0];for(const [k,v]of p){if(k===zero)continue;const ex=k.split(',').map(Number);if(ex.reduce((s,n)=>s+n,0)!==1)fail('当前裁剪条件必须为支持的线性半空间');a[ex.indexOf(1)]=v;}return {a,c:value(p)};}
function conditions(rows:GeometryDefinition['conditions'],constants:Record<string,number>):Half[]{const result:Half[]=[];for(const row of rows){const s=row.expression.replace(/≤/g,'<=').replace(/≥/g,'>=').trim();if(!s)fail('条件行不能为空');const parts=s.split(/(<=|>=|<|>)/);if(parts.length!==3&&parts.length!==5)fail('每行条件须为单个不等式或复合区间');if(parts.length===5&&!((parts[1].startsWith('<')&&parts[3].startsWith('<'))||(parts[1].startsWith('>')&&parts[3].startsWith('>'))))fail('复合区间方向不一致');for(let i=1;i<parts.length;i+=2){const p=add(polynomial(parts[i-1],constants),polynomial(parts[i+1],constants),-1);const h=linear(parts[i].startsWith('>')?times(scalar(-1),p):p);if(h.a.every(v=>v===0)){if(h.c>0||(h.c===0&&!parts[i].includes('=')))fail('条件矛盾或空域');}else result.push(h);}}return result;}
function signature(p:Poly){const entries=[...p].sort(([a],[b])=>a.localeCompare(b)),scale=entries[0]?.[1];if(!scale)fail('恒等式不是独立方程');return entries.map(([k,v])=>`${k}:${(v/scale).toPrecision(13)}`).join(';');}
function coeff(p:Poly,ex:number[]){return p.get(key(ex))??0;}
export function quadraticVerticalAxis(source:string,constants:Record<string,number>={}){
 try{
  const p=polynomial(source,constants);
  if([...p.keys()].some(k=>{const [x,y,z]=k.split(',').map(Number);return z!==0||x+y>2;}))return null;
  const a=coeff(p,[2,0,0]),b=coeff(p,[1,1,0]),c=coeff(p,[0,2,0]),d=coeff(p,[1,0,0]),e=coeff(p,[0,1,0]);
  const determinant=4*a*c-b*b;
  if(!(determinant>0)||!Number.isFinite(determinant))return null;
  const x=(b*e-2*c*d)/determinant,y=(b*d-2*a*e)/determinant,z=value(p)+(d*x+e*y)/2;
  if([x,y,z].every(Number.isFinite))return {vertex:[x||0,y||0,z||0] as [number,number,number],direction:a>0?1 as const:-1 as const};
 }catch{/* Only definite quadratic heightfields supply an analytic axis. */}
 return null;
}
/** Strict finite polynomial coefficients for geometric line/conic intersections. */
export function quadraticCoefficients2D(expression:string,constants:Record<string,number>={}){
 try{const p=relation(expression,constants);if([...p.keys()].some(k=>{const [x,y,z]=k.split(',').map(Number);return z!==0||x+y>2;}))return null;
  return [coeff(p,[2,0,0]),coeff(p,[1,1,0]),coeff(p,[0,2,0]),coeff(p,[1,0,0]),coeff(p,[0,1,0]),value(p)];
 }catch{return null;}
}
function roundObject(p:Poly,dimension:2|3):{center:number[];radius:number}|null{
 const q=coeff(p,[2,0,0]);if(q===0)return null;
 const allowed=new Set([zero]);const center:number[]=[];let c=value(p)/q;
 for(let i=0;i<dimension;i++){const sq=[0,0,0],one=[0,0,0];sq[i]=2;one[i]=1;if(Math.abs(coeff(p,sq)/q-1)>1e-12)return null;allowed.add(key(sq));allowed.add(key(one));const v=-coeff(p,one)/(2*q);center.push(v);c-=v*v;}
 if([...p.keys()].some(k=>!allowed.has(k)))return null;if(!Number.isFinite(c)||center.some(v=>!Number.isFinite(v)))fail('圆或球参数超出可靠数值范围');if(!(c<0))fail('圆或球退化为空集或孤立点');return {center,radius:Math.sqrt(-c)};
}
/** Recognize a sphere or a circular cylinder along z from an implicit residual. */
export function roundSurfaceEquation(source:string,constants:Record<string,number>={}){
 try{
  const p=polynomial(source,constants),sphere=roundObject(p,3);
  if(sphere){const [x,y,z]=sphere.center;return {kind:'sphere' as const,center:[x||0,y||0,z||0] as [number,number,number],radius:sphere.radius};}
  const circle=roundObject(p,2);
  if(circle){const [x,y]=circle.center;return {kind:'cylinder' as const,center:[x||0,y||0,0] as [number,number,number],radius:circle.radius};}
 }catch{/* The generic extractor handles unsupported or degenerate equations. */}
 return null;
}
export function ellipseEquation2D(source:string,constants:Record<string,number>={}){
 try{
  const p=polynomial(source,constants),ellipse=ellipseXY(p);
  if(!ellipse)return null;
  const [x,y]=ellipse.center,[ux,uy]=ellipse.cosine,[vx,vy]=ellipse.sine;
  return {center:[x,y] as [number,number],u:[ux,uy] as [number,number],v:[vx,vy] as [number,number],sign:Math.sign(coeff(p,[2,0,0]))};
 }catch{return null;}
}
function explicit(p:Poly,axis:1|2):Poly|null{const e=[0,0,0];e[axis]=1;const q=coeff(p,e);if(q===0)return null;const rest=new Map(p);rest.delete(key(e));if([...rest.keys()].some(k=>+k.split(',')[axis]>0))return null;return times(rest,scalar(-1/q));}
function source(p:Poly,replace:string[]=['x','y','z']):string{return [...p].map(([k,v])=>`(${v})`+k.split(',').map((n,i)=>+n?`*(${replace[i]})${+n===1?'':`^${n}`}`:'').join('')).join('+')||'0';}
function substituteHalf(h:Half,graph:Poly,axis:1|2):Half{const p:Poly=scalar(h.c);for(let i=0;i<3;i++)if(i!==axis&&h.a[i])p.set(key([0,1,2].map(n=>n===i?1:0)),h.a[i]);return linear(add(p,graph,h.a[axis]));}
/** Each interval is separated by every analytic root; signs cannot change inside it. */
function angular(halfplanes:{a:number;b:number;c:number}[]):[number,number][]{const roots=[0,TAU];for(const h of halfplanes){const r=Math.hypot(h.a,h.b);if(r===0){if(h.c>EPS)fail('裁剪后为空域');continue;}const s=-h.c/r;if(s < -1-EPS)fail('裁剪后为空域');if(s<=-1)fail('裁剪后只剩孤立点');if(s>=1)continue;const base=Math.atan2(h.b,h.a),d=Math.acos(s);for(const t of [base-d,base+d])roots.push(((t%TAU)+TAU)%TAU);}
 const sorted=roots.sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>EPS),ranges:[number,number][]=[];
 for(let i=0;i<sorted.length-1;i++){const lo=sorted[i],hi=sorted[i+1],m=(lo+hi)/2;if(hi-lo>EPS&&halfplanes.every(h=>h.a*Math.cos(m)+h.b*Math.sin(m)+h.c<=EPS)){const last=ranges.at(-1);if(last&&Math.abs(last[1]-lo)<EPS)last[1]=hi;else ranges.push([lo,hi]);}}
 if(!ranges.length)fail('裁剪后为空域或孤立点');
 // Two intervals that meet at the periodic seam are still one connected arc.
 if(ranges.length>1&&!(ranges.length===2&&Math.abs(ranges[0][0])<EPS&&Math.abs(ranges[1][1]-TAU)<EPS))fail('裁剪后出现多个不连通分支，请补充条件明确单个分支');
 return ranges;
}
function bound1(halves:Half[],axis:number,initial:[number,number]=[-Infinity,Infinity]):[number,number]{let [lo,hi]=initial;for(const h of halves){if(h.a.some((v,i)=>i!==axis&&v!==0))fail('此对象仅支持沿参数轴的区间条件');const a=h.a[axis];if(a===0){if(h.c>EPS)fail('裁剪后为空域');}else if(a>0)hi=Math.min(hi,-h.c/a);else lo=Math.max(lo,-h.c/a);}if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi-lo<=EPS)fail('需要非空、有界且非退化的参数区间');return [lo,hi];}
function polygon(halves:Half[]):number[][]{
 if(halves.some(h=>h.a[2]!==0))fail('曲面条件须能化为 xy 线性半空间');
 const hs=halves.filter(h=>h.a[0]!==0||h.a[1]!==0);if(halves.some(h=>h.a.every(v=>v===0)&&h.c>EPS))fail('裁剪后为空域');
 const angles=hs.map(h=>((Math.atan2(h.a[1],h.a[0])%TAU)+TAU)%TAU).sort((a,b)=>a-b);if(angles.length<3||angles.some((a,i)=>(i===angles.length-1?angles[0]+TAU:angles[i+1])-a>=Math.PI-EPS))fail('xy 条件不能证明是有界凸多边形');
 const points:number[][]=[];for(let i=0;i<hs.length;i++)for(let j=i+1;j<hs.length;j++){const a=hs[i],b=hs[j],det=a.a[0]*b.a[1]-a.a[1]*b.a[0];if(Math.abs(det)<EPS)continue;const x=(-a.c*b.a[1]+a.a[1]*b.c)/det,y=(-a.a[0]*b.c+a.c*b.a[0])/det;if(hs.every(h=>h.a[0]*x+h.a[1]*y+h.c<=EPS)&&!points.some(p=>Math.hypot(x-p[0],y-p[1])<EPS))points.push([x,y]);}
 if(points.length<3)fail('裁剪后为空域或退化为线段/点');const center=points.reduce((s,p)=>[s[0]+p[0]/points.length,s[1]+p[1]/points.length],[0,0]);points.sort((a,b)=>Math.atan2(a[1]-center[1],a[0]-center[0])-Math.atan2(b[1]-center[1],b[0]-center[0]));return points;
}
function direction(d:string,oriented:boolean,positive:string,negative:string):1|-1{if(!oriented)return 1;if(d===positive)return 1;if(d===negative)return -1;fail(`请明确选择方向“${positive}”或“${negative}”`);}
const planarDirections=['逆时针','顺时针'];
export const spatialCurveDirections=planarDirections.map(d=>`从 +Z 方向看${d}`);
export function curveDirectionLabel(text:string,dimension:2|3){
 const match=/^(?:从\s*\+z\s*(?:方向)?看\s*)?(逆时针|顺时针)$/i.exec(text.trim());
 return match?(dimension===3?spatialCurveDirections:planarDirections)[planarDirections.indexOf(match[1])]:text;
}
class CurveDirectionError extends Error{}
const degree=(p:Poly)=>Math.max(0,...[...p.keys()].map(k=>k.split(',').reduce((n,v)=>n+Number(v),0)));
const dot=(a:number[],b:number[])=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function lineSection(def:GeometryDefinition,planes:Half[],halves:Half[],oriented:boolean,constants:Record<string,number>):EquationGeometry{
 const [p,q]=planes.map(({a,c})=>{const n=Math.hypot(...a);return {a:a.map(v=>v/n),c:c/n};});
 const tangent=cross(p.a,q.a),length=Math.hypot(...tangent);
 if(!(length>EPS))fail('两平面平行或重合，未定义唯一交线');
 const unit=tangent.map(v=>v/length),base=cross(p.a.map((v,i)=>q.c*v-p.c*q.a[i]),unit).map(v=>v/length);
 if(base.some(v=>!Number.isFinite(v)))fail('直线坐标超出可靠数值范围');
 function parameter(text:string|undefined){
  if(!text?.trim())return;
  const parts=text.trim().replace(/^[（(]|[）)]$/g,'').split(/[,，]/).map(s=>polynomial(s,constants));
  if(parts.length!==3||parts.some(p=>!constant(p)))fail('空间直线端点须为常数坐标 (x,y,z)');
  const delta=parts.map((p,i)=>value(p)-base[i]),t=dot(delta,unit);
  if(!Number.isFinite(t)||Math.hypot(...delta.map((v,i)=>v-t*unit[i]))>EPS*Math.max(1,Math.hypot(...delta)))fail('端点不在空间直线上');
  return t;
 }
 const start=parameter(def.start),end=parameter(def.end);
 if((start===undefined)!==(end===undefined))throw new CurveDirectionError('请同时填写起点和终点');
 if(oriented&&(def.direction!=='起点到终点'||start===undefined))throw new CurveDirectionError('请选择“起点到终点”并填写两个空间端点');
 const initial:[number,number]|undefined=start===undefined?undefined:[Math.min(start,end!),Math.max(start,end!)];
 const range=bound1(halves.map(h=>({a:[dot(h.a,unit),0,0],c:h.c+dot(h.a,base)})),0,initial);
 if(oriented&&initial&&(range[0]-initial[0]>EPS||initial[1]-range[1]>EPS))fail('起终点与裁剪后的曲线不一致');
 return {dimension:3,pieces:[{coordinates:base.map((v,i)=>`(${v})+(${unit[i]})*t`),variables:['t'],ranges:[range]}],orientation:oriented&&end!<start!?-1:1,label:'两平面交线'};
}
type Oval={center:number[];cosine:number[];sine:number[]};
function ellipseXY(p:Poly):Oval|null{
 if(degree(p)!==2||[...p.keys()].some(k=>!k.endsWith(',0')))return null;
 const sign=Math.sign(coeff(p,[2,0,0])),scale=Math.max(Math.abs(coeff(p,[2,0,0])),Math.abs(coeff(p,[1,1,0])),Math.abs(coeff(p,[0,2,0])));
 const a=sign*coeff(p,[2,0,0])/scale,b=sign*coeff(p,[1,1,0])/scale/2,c=sign*coeff(p,[0,2,0])/scale;
 if(!(a>0))return null;
 const tail=c-b*(b/a);if(!(tail>EPS*Math.max(a,c)))return null;
 const d=sign*coeff(p,[1,0,0])/scale,e=sign*coeff(p,[0,1,0])/scale;
 const y=(b/a*d-e)/(2*tail),x=(-d/2-b*y)/a,r2=-(sign*value(p)/scale+(d*x+e*y)/2);
 if(![x,y,r2].every(Number.isFinite)||r2<=0)fail('椭圆截线为空、退化或超出可靠数值范围');
 const cosX=Math.sqrt(r2/a),sinY=Math.sqrt(r2/tail),sinX=-b/a*sinY;
 if(![cosX,sinX,sinY].every(Number.isFinite)||!(cosX>0&&sinY>0))fail('椭圆坐标超出可靠数值范围');
 return {center:[x,y],cosine:[cosX,0],sine:[sinX,sinY]};
}
function planeSection(p:Poly,graph:Poly){
 if(degree(p)>2||degree(graph)>1)return null;
 let projected=scalar(0);
 for(const [k,v] of p){const [x,y,z]=k.split(',').map(Number);let term:Poly=new Map([[key([x,y,0]),v]]);for(let i=0;i<z;i++)term=times(term,graph);projected=add(projected,term);}
 return ellipseXY(projected);
}
function ovalCurve(def:GeometryDefinition,oval:Oval,graph:Poly|null,halves:Half[],oriented:boolean):EquationGeometry{
 if(def.start?.trim()||def.end?.trim())fail('圆弧或椭圆弧请使用线性条件裁剪，端点不能唯一确定弧段');
 const dimension=graph?3:2,options=dimension===3?spatialCurveDirections:planarDirections;
 const chosen=options.indexOf(curveDirectionLabel(def.direction,dimension));
 if(oriented&&chosen<0)throw new CurveDirectionError(`请选择“${options[0]}”或“${options[1]}”以确定积分方向`);
 const hs=graph?halves.map(h=>substituteHalf(h,graph,2)):halves;
 if(hs.some(h=>h.a[2]!==0))fail('曲线条件包含未确定的 z');
 const {center,cosine,sine}=oval,ranges=angular(hs.map(h=>({a:dot(cosine,h.a),b:dot(sine,h.a),c:h.c+dot(center,h.a)})));
 const [x,y]=center.map((v,i)=>`(${v})+(${cosine[i]})*cos(t)+(${sine[i]})*sin(t)`);
 const coordinates=[x,y,graph?source(graph,[x,y,'0']):'0'];
 return {dimension,pieces:ranges.map(range=>({coordinates,variables:['t'],ranges:[range],...(!hs.length?{exactRanges:[['0','2*pi']] as [string,string][]}:{})})),orientation:oriented&&chosen===1?-1:1,label:graph?'空间圆或椭圆截线':'平面圆/圆弧'};
}
function endpoint(s:string|undefined,g:Poly,constants:Record<string,number>):number|undefined{if(!s?.trim())return;const text=s.trim().replace(/^\(/,'').replace(/\)$/,''),parts=text.split(/[,，]/);if(parts.length>2)fail('显式曲线端点须为 x 值或 (x,y)');const ps=parts.map(t=>polynomial(t,constants));if(ps.some(p=>!constant(p)))fail('端点必须为有限常数');const x=value(ps[0]);if(parts.length===2){const expected=[...g].reduce((sum,[k,v])=>sum+v*x**(+k.split(',')[0]),0);if(Math.abs(value(ps[1])-expected)>EPS*(1+Math.abs(expected)))fail('端点不在显式曲线上');}return x;}

export function resolveEquationGeometry(def:GeometryDefinition,kind:'curve'|'surface',oriented:boolean,constants:Record<string,number>):EquationGeometry{
 try{return resolve(def,kind,oriented,constants);}catch(error){if(error instanceof CurveDirectionError||error instanceof Error&&error.message.includes('参数法'))throw error;fail(`方程或条件无法可靠解析：${error instanceof Error?error.message:'未知错误'}`);}
}
function resolve(def:GeometryDefinition,kind:'curve'|'surface',oriented:boolean,constants:Record<string,number>):EquationGeometry{
 if(def.mode!=='equation'||!def.equations.length||def.equations.length>2)fail('请提供对象所需的独立方程');if(def.conditions.length>32)fail('裁剪条件过多');
 const equations=def.equations.map(r=>relation(r.expression,constants)),signatures=equations.map(signature);if(new Set(signatures).size!==equations.length)fail('方程重复或不独立');const halves=conditions(def.conditions,constants);
 const dimension:2|3=kind==='surface'||equations.length===2||equations.some(p=>[...p.keys()].some(k=>+k.split(',')[2]>0))?3:2;
 if(def.dimension!=='auto'&&def.dimension!==`${dimension}d`)fail('所选维度与方程不符或缺少独立方程');
 if(kind==='curve'){
  if(equations.length===2){
   if(equations.every(p=>degree(p)===1))return lineSection(def,equations.map(linear),halves,oriented,constants);
   for(const [i,p] of equations.entries()){
    const graph=explicit(p,2);if(!graph)continue;
    const other=equations[1-i],oval=ellipseXY(other)??planeSection(other,graph);
    if(oval)return ovalCurve(def,oval,graph,halves,oriented);
   }
   fail('当前空间交线无法可靠构造参数化');
  }
  const circle=roundObject(equations[0],2);
  if(circle)return ovalCurve(def,{center:circle.center,cosine:[circle.radius,0],sine:[0,circle.radius]},null,halves,oriented);
  if(equations.length!==1||dimension!==2)fail('当前方程不能可靠识别为单支曲线');const g=explicit(equations[0],1);if(!g)fail('当前曲线不是可证明单值的 y=f(x)');const start=endpoint(def.start,g,constants),end=endpoint(def.end,g,constants);if((start===undefined)!==(end===undefined))fail('请同时填写起点和终点');if(oriented&&(def.direction!=='起点到终点'||start===undefined||end===undefined))fail('开放曲线需要选择起点到终点方向并填写起终点');const range=bound1(halves.map(h=>substituteHalf(h,g,1)),0,start===undefined?undefined:[Math.min(start,end!),Math.max(start,end!)]);if(oriented&&(Math.abs(range[0]-Math.min(start!,end!))>EPS||Math.abs(range[1]-Math.max(start!,end!))>EPS))fail('起终点与裁剪后的曲线不一致');return {dimension:2,pieces:[{coordinates:['t',source(g,['t','0','0']),'0'],variables:['t'],ranges:[range]}],orientation:oriented&&end!<start! ? -1:1,label:'显式平面曲线'};
 }
 if(equations.length!==1)fail('曲面需要一个独立方程');if(def.start?.trim()||def.end?.trim())fail('曲面不使用曲线起终点');const sphere=roundObject(equations[0],3);
 if(sphere){const [cx,cy,cz]=sphere.center,r=sphere.radius;const longitudes:{a:number;b:number;c:number}[]=[],latitudes:Half[]=[];for(const h of halves){const axes=h.a.map((v,i)=>v===0?-1:i).filter(i=>i>=0);if(axes.length!==1)fail('球面仅支持坐标方向半空间');const axis=axes[0],c=h.c+h.a[axis]*sphere.center[axis];if(axis===2)latitudes.push({a:[0,0,h.a[2]],c:h.c});else{if(Math.abs(c)>EPS)fail('球面 x/y 裁剪平面必须经过球心');longitudes.push({a:axis===0?h.a[0]:0,b:axis===1?h.a[1]:0,c:0});}}
  const z=bound1(latitudes,2,[cz-r,cz+r]),ranges=angular(longitudes),coordinates=[`(${cx})+(${r})*cos(v)*cos(u)`,`(${cy})+(${r})*cos(v)*sin(u)`,`(${cz})+(${r})*sin(v)`];return {dimension:3,pieces:ranges.map(range=>({coordinates,variables:['u','v'],ranges:[range,[Math.asin(Math.max(-1,Math.min(1,(z[0]-cz)/r))),Math.asin(Math.max(-1,Math.min(1,(z[1]-cz)/r)))]]})),orientation:direction(def.direction,oriented,'向外','向内'),label:'球面/球面片'};
 }
 const g=explicit(equations[0],2);if(!g)fail('当前曲面不是支持的球面或单值 z=f(x,y)');const vertices=polygon(halves.map(h=>substituteHalf(h,g,2))),pieces:EquationGeometry['pieces']=[];
 for(let i=1;i<vertices.length-1;i++){const [a,b,c]=[vertices[0],vertices[i],vertices[i+1]],area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(!Number.isFinite(area))fail('曲面区域超出可靠数值范围');if(area<=EPS)continue;const x=`(${a[0]})+u*(${b[0]-a[0]})+(1-u)*v*(${c[0]-a[0]})`,y=`(${a[1]})+u*(${b[1]-a[1]})+(1-u)*v*(${c[1]-a[1]})`;pieces.push({coordinates:[x,y,source(g,[x,y,'0'])],variables:['u','v'],ranges:[[0,1],[0,1]]});}
 if(!pieces.length)fail('曲面裁剪区域退化');return {dimension:3,pieces,orientation:direction(def.direction,oriented,'向上','向下'),label:'显式曲面上的凸多边形区域'};
}
