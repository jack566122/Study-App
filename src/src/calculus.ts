import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import { evaluate } from './math';
import { canonicalExpression,freeVariables,inverseFunctionNames,restoreInverseFunctionNames,type ParameterValues } from './expression';

export type FunctionPoint={x:number;y:number;z?:number;kind:'zero'|'min'|'max'};
export type Analysis={points:FunctionPoint[];range:[number,number];note:string};
export type SeriesData={coefficients?:number[];a0?:number;a?:number[];b?:number[];center?:number;frequency?:number;interval?:[number,number];extension?:'periodic'|'odd'|'even'};
function checked(expression:string){if(expression.length>250)throw Error('当前操作最多支持 250 个字符');evaluate(expression,1);return canonicalExpression(expression);}
function toCAS(s:string){return s.replace(/\b[a-z]+(?=\()/g,name=>inverseFunctionNames[name]??name).replace(/\blog\(/g,'log10(').replace(/\bln\(/g,'log(');}
function casParameters(source:string){const names=freeVariables(source),aliases=new Map(names.map((name,i)=>[name,`msparam${i}`]));return {source:source.replace(/\p{L}+/gu,name=>aliases.get(name)??name),restore:(result:string)=>result.replace(/\bmsparam(\d+)\b/g,(_,index)=>names[Number(index)])};}
function realLogs(source:string):string{let s='';for(let i=0;i<source.length;){if(source.slice(i,i+4)==='log('){let depth=1,j=i+4;for(;j<source.length&&depth;j++){if(source[j]==='(')depth++;if(source[j]===')')depth--;}s+=`ln(abs(${realLogs(source.slice(i+4,j-1))}))`;i=j;}else{s+=source[i++];}}return s;}
function fromCAS(source:string,real=false){return restoreInverseFunctionNames(real?realLogs(source):source.replace(/\blog\(/g,'ln(')).replace(/\blog10\(/g,'log(');}
export function symbolicOperation(expression:string,operation:'derivative'|'antiderivative'):string{
 const context=casParameters(checked(expression)),source=toCAS(context.source);
 let result=(operation==='derivative'?nerdamer.diff(source,'x'):nerdamer.integrate(source,'x')).text('fractions');
 if(/integrate|diff|\bi\b|undefined|Infinity/.test(result))throw Error('当前原型无法可靠完成此计算');
 result=context.restore(fromCAS(result,operation==='antiderivative'));
 try{evaluate(result,1);}catch{throw Error('结果超出当前原型可绘制范围');}
 if(operation==='antiderivative'){
  const names=freeVariables(expression),defaults=Object.fromEntries(names.map(name=>[name,1]));
  for(const name of names)for(const value of [-10,-2,-1,0,1,2,10])for(const x of [-1.23,.37,1.23]){const parameters={...defaults,[name]:value};if(Number.isFinite(evaluate(expression,x,parameters))&&!Number.isFinite(evaluate(result,x,parameters)))throw Error('此不定积分需要参数分支，当前无法表示；请先将参数替换为具体数值后积分');}
 }
 return result;
}
function roots(fn:(x:number)=>number,range:[number,number],samples=1600):number[]{
 const [lo,hi]=range,found:number[]=[];const add=(x:number)=>{if(Number.isFinite(x)&&Math.abs(fn(x))<1e-7&&!found.some(y=>Math.abs(x-y)<1e-5))found.push(x);};
 let x0=lo,y0=fn(x0);for(let i=1;i<=samples;i++){const x1=lo+(hi-lo)*i/samples,y1=fn(x1);if(Number.isFinite(y0)&&Math.abs(y0)<1e-10)add(x0);if(Number.isFinite(y0)&&Number.isFinite(y1)&&y0*y1<0){let a=x0,b=x1,fa=y0;for(let k=0;k<55;k++){const m=(a+b)/2,fm=fn(m);if(!Number.isFinite(fm))break;if(fa*fm<=0)b=m;else{a=m;fa=fm;}}add((a+b)/2);}x0=x1;y0=y1;}add(hi);return found.sort((a,b)=>a-b);
}
export function analyzeFunction(expression:string,operation:'zeros'|'extrema',amplitude:number|ParameterValues,range:[number,number]):Analysis{
 checked(expression);if(!range.every(Number.isFinite)||range[0]>=range[1]||range[1]-range[0]>200)throw Error('请输入递增且长度不超过 200 的搜索区间');
 const f=(x:number)=>evaluate(expression,x,amplitude),derivative=symbolicOperation(expression,'derivative'),d=(x:number)=>evaluate(derivative,x,amplitude);
 if([0,.173,.417,.731,1].every(t=>Math.abs(f(range[0]+t*(range[1]-range[0])))<1e-12))return {points:[],range,note:'函数在采样区间内恒为零或采样退化，无法列出离散零点。'};
 const critical=roots(d,range),positions=operation==='zeros'?[...roots(f,range),...critical.filter(x=>Math.abs(f(x))<1e-7)]:critical;
 const points:FunctionPoint[]=[];
 for(const x of positions.sort((a,b)=>a-b)){const y=f(x);if(!Number.isFinite(y)||points.some(p=>Math.abs(p.x-x)<1e-5))continue;if(operation==='zeros'){points.push({x,y,kind:'zero'});continue;}const h=Math.max(1e-4,(range[1]-range[0])*1e-4);if(x-h<range[0]||x+h>range[1])continue;const left=f(x-h),right=f(x+h);if(!Number.isFinite(left)||!Number.isFinite(right))continue;const min=left>y&&right>y,max=left<y&&right<y;if(min||max)points.push({x,y,kind:min?'min':'max'});}
 return {points:points.slice(0,100),range,note:'数值近似 · 仅搜索指定区间，可能遗漏高频、多重或非光滑特殊点；不代表全部解。'};
}
export function definiteIntegral(expression:string,a:number,b:number,amplitude:number|ParameterValues):number{
 checked(expression);if(![a,b,...(typeof amplitude==='number'?[amplitude]:Object.values(amplitude))].every(Number.isFinite))throw Error('积分参数必须为有限数');if(a===b)return 0;const sign=b>a?1:-1,lo=Math.min(a,b),hi=Math.max(a,b);let calls=0;
 const f=(x:number)=>{if(++calls>20000)throw Error('积分过于复杂');const y=evaluate(expression,x,amplitude);if(!Number.isFinite(y))throw Error('积分区间存在定义域限制或奇点');return y;};
 function adaptive(l:number,r:number,fl:number,fc:number,fr:number,s:number,tol:number,depth:number):number{const m=(l+r)/2,f1=f((l+m)/2),f2=f((m+r)/2),left=(m-l)*(fl+4*f1+fc)/6,right=(r-m)*(fc+4*f2+fr)/6,error=left+right-s;if(Math.abs(error)<=15*Math.max(tol,1e-13))return left+right+error/15;if(depth===0)throw Error('积分未收敛，可能有奇点或高频振荡');return adaptive(l,m,fl,f1,fc,left,tol/2,depth-1)+adaptive(m,r,fc,f2,fr,right,tol/2,depth-1);}
 // Independent coprime initial partitions catch simple periodic aliasing.
 function partition(count:number){let sum=0;for(let i=0;i<count;i++){const l=lo+(hi-lo)*i/count,r=lo+(hi-lo)*(i+1)/count,fl=f(l),fc=f((l+r)/2),fr=f(r);sum+=adaptive(l,r,fl,fc,fr,(r-l)*(fl+4*fc+fr)/6,1e-9/count,30);}return sum;}
 const first=partition(17),second=partition(23);if(Math.abs(first-second)>1e-7*(1+Math.abs(second)))throw Error('不同采样划分结果不一致，无法确认收敛');return sign*second;
}
export function computeSeries(expression:string,view:'taylor'|'fourier',amplitude:number|ParameterValues,order:number):SeriesData{
 const source=checked(expression);
 if(view==='taylor'){const context=casParameters(source);let derivative=toCAS(context.source),factorial=1;const coefficients:number[]=[];for(let k=0;k<=order;k++){if(k){factorial*=k;derivative=nerdamer.diff(derivative,'x').text('fractions');}const n=evaluate(context.restore(fromCAS(derivative)),0,amplitude)/factorial;if(!Number.isFinite(n))throw Error('在 x=0 处不能进行此泰勒展开');coefficients.push(n);}return {coefficients};}
 const count=4096,xs=Array.from({length:count},(_,i)=>-Math.PI+(i+.5)*2*Math.PI/count),ys=xs.map(x=>evaluate(source,x,amplitude));if(ys.some(y=>!Number.isFinite(y)))throw Error('傅里叶展开区间存在非有限值');const a0=2*ys.reduce((a,b)=>a+b,0)/count,a:number[]=[],b:number[]=[];for(let n=1;n<=order;n++){let an=0,bn=0;for(let i=0;i<count;i++){an+=ys[i]*Math.cos(n*xs[i]);bn+=ys[i]*Math.sin(n*xs[i]);}a.push(2*an/count);b.push(2*bn/count);}return {a0,a,b};
}

