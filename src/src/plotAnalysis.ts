import nerdamer from 'nerdamer';
import 'nerdamer/Algebra';
import 'nerdamer/Calculus';
import {canonicalExpression,expressionTokens,freeVariables,functionNames,inverseFunctionNames,restoreInverseFunctionNames} from './expression';
import {compileExpression,evaluate} from './math';
import {compilePlot,relationSource} from './plotRuntime';
import type {MathObject,View} from './model';
import type {Analysis,FunctionPoint} from './calculus';

export function casSource(source:string,extraFunctions:readonly string[]=[]){
 const tokens=expressionTokens(canonicalExpression(source,extraFunctions),extraFunctions);let at=0;
 function sequence(stop:string[]=[]):string{let result='';while(at<tokens.length&&!stop.includes(tokens[at])){const t=tokens[at++];if((functionNames.includes(t)||extraFunctions.includes(t))&&tokens[at]==='('){at++;const args=[sequence([',',')'])];while(tokens[at]===','){at++;args.push(sequence([',',')']));}at++;
   const a=`(${args[0]})`;
   result+=['min','max'].includes(t)?args.reduce((a,b)=>`((${a})+(${b})${t==='min'?'-':'+'}abs((${a})-(${b})))/2`):t==='hypot'?`sqrt(${args.map(a=>`(${a})^2`).join('+')})`:t==='arcsinh'?`log(${a}+sqrt(${a}^2+1))`:t==='arccosh'?`log(${a}+sqrt(${a}^2-1))`:t==='arctanh'?`(log((1+${a})/(1-${a}))/2)`:t==='ln'?`log(${args[0]})`:t==='log'?args.length===1?`(log(${args[0]})/log(10))`:`(log(${args[0]})/log(${args[1]}))`:t==='log2'?`(log(${args[0]})/log(2))`:t==='log10'?`(log(${args[0]})/log(10))`:t==='root'?`((${args[0]})^(1/(${args[1]})))`:t==='cbrt'?`((${args[0]})^(1/3))`:t==='pow'?`((${args[0]})^(${args[1]}))`:`${inverseFunctionNames[t]??t}(${args.join(',')})`;
  }else if(t==='(')result+='('+sequence([')'])+(tokens[at++]==')'?')':'');else result+=t;}return result;}return sequence();
}
function realLog(source:string):string{let s='';for(let i=0;i<source.length;){if(source.slice(i,i+4)==='log('){let depth=1,j=i+4;for(;j<source.length&&depth;j++){if(source[j]==='(')depth++;if(source[j]===')')depth--;}s+=`ln(abs(${realLog(source.slice(i+4,j-1))}))`;i=j;}else s+=source[i++];}return s;}
export function symbolicTransform(source:string,operation:'derivative'|'antiderivative',variable='x',order=1):string{
 compileExpression(source);if(!Number.isInteger(order)||order<1||order>99)throw Error('求导阶数应为 1～99');
 const names=freeVariables(source,[]).filter(n=>n!=='e'),aliases=new Map(names.map((n,i)=>[n,`msvar${i}`]));
 const encoded=casSource(source).replace(/\p{L}+/gu,n=>aliases.get(n)??n),v=aliases.get(variable)??variable;
 let output=encoded;
 const steps:string[]=[];
 function maskSteps(s:string):string{let result='';for(let i=0;i<s.length;){const match=s.slice(i).match(/^(floor|ceil|round|trunc)\(/);if(!match){result+=s[i++];continue;}let depth=1,j=i+match[0].length;for(;j<s.length&&depth;j++){if(s[j]==='(')depth++;if(s[j]===')')depth--;}const index=steps.length;steps.push(s.slice(i,j));result+=`msstep${index}`;i=j;}return result;}
 const input=operation==='derivative'?maskSteps(encoded):encoded;output=input;
 const restore=(s:string)=>restoreInverseFunctionNames(s).replace(/\bmsstep(\d+)\b/g,(_,n)=>steps[+n]).replace(/\blog\(/g,'ln(').replace(/\bmsvar(\d+)\b/g,(_,n)=>names[+n]);
 function verifyStep(before:string,after:string){
  const params=Object.fromEntries(names.filter(n=>n!==variable).map(n=>[n,1.37]));
  const f=(s:string,t:number)=>compileExpression(s,{...params,[variable]:t})(variable==='x'?t:.71,variable==='y'?t:.83,variable==='z'?t:.97);
  let checks=0;for(const x of [-2.13,-.73,.29,1.31,2.71]){const h=1e-5,expected=(f(restore(before),x+h)-f(restore(before),x-h))/(2*h),actual=f(restore(after),x);if(Number.isFinite(expected)&&Number.isFinite(actual)){checks++;if(Math.abs(actual-expected)>2e-4*(1+Math.abs(expected)))throw Error('逐阶求导结果未通过数值校验，暂不生成函数');}}
  if(!checks)throw Error('当前定义域无法验证高阶导数');
 }

 try{if(operation==='antiderivative')output=nerdamer.integrate(input,v).text('fractions');else {let current=nerdamer(output);for(let i=0;i<order;i++){const before=output;current=nerdamer.diff(current,v);output=current.text('fractions');if(output.length>1500)throw Error('结果过长，请降低阶数');verifyStep(before,output);}}}
 catch(e){if((e as Error).message.includes('校验'))throw e;throw Error('此表达式暂无法求出可靠的符号结果，请简化后重试');}
 if(/integrate|diff\(|undefined|Infinity|\bi\b/.test(output))throw Error('未求得可表示的实函数结果');
 output=output.replace(/\bmsstep(\d+)\b/g,(_,n)=>steps[+n]);
 output=(operation==='antiderivative'?realLog(output):output.replace(/\blog\(/g,'ln(')).replace(/\bmsvar(\d+)\b/g,(_,n)=>names[+n]);
 output=restoreInverseFunctionNames(output);
 try{compileExpression(output);}catch{throw Error('符号结果包含暂不支持的特殊函数');}
 // Verify the returned expression against independent numerical derivatives at regular points.
 const params=Object.fromEntries(names.filter(n=>n!==variable).map(n=>[n,1.37]));let checked=0;
 if(operation==='antiderivative'||order===1)for(const x of [-2.13,-.73,.29,1.31,2.71]){
  const f=(s:string,t:number)=>compileExpression(s,{...params,[variable]:t})(variable==='x'?t:.71,variable==='y'?t:.83,variable==='z'?t:.97),h=1e-5;
  const expected=operation==='antiderivative'?f(source,x):(f(source,x+h)-f(source,x-h))/(2*h),actual=operation==='antiderivative'?(f(output,x+h)-f(output,x-h))/(2*h):f(output,x);
  if(Number.isFinite(expected)&&Number.isFinite(actual)){checked++;if(Math.abs(actual-expected)>2e-4*(1+Math.abs(expected)))throw Error('符号结果未通过数值校验，暂不生成函数');}
 }
 if(!checked&&operation==='antiderivative')throw Error('当前定义域内无法验证原函数');return output;
}
export function transformPlot(object:MathObject,view:View,operation:'derivative'|'antiderivative',variable='x',order=1):MathObject{
 const p=object.plot,compiled=compilePlot(object,view),apply=(s:string)=>symbolicTransform(s,operation,variable,order);
 let expression:string,plot:MathObject['plot'];
 if(p?.kind==='parametric'){plot={...p,expressions:p.expressions.map(apply)};expression=plot.expressions.join('; ');}
 else if(p?.kind==='piecewise'){plot={...p,branches:p.branches.map(b=>({...b,expression:apply(b.expression)}))};expression='分段函数';}
 else if(compiled.kind==='implicit'||compiled.kind==='region'){
  if(operation==='antiderivative')throw Error('隐式关系没有唯一的原函数，请先输入一个显式分支');
  if(compiled.kind==='region')throw Error('请对不等式的边界方程求导');
  const dependent=view==='3d'?'z':'y',source=relationSource(object.expression,view).source;
  let derivative=`-(${symbolicTransform(source,'derivative',variable)})/(${symbolicTransform(source,'derivative',dependent)})`;
  const first=derivative;
  for(let n=1;n<order;n++)derivative=`(${symbolicTransform(derivative,'derivative',variable)})+(${symbolicTransform(derivative,'derivative',dependent)})*(${first})`;
  expression=derivative;
 }else{expression=apply(compiled.source);plot=p?.kind==='polar'?p:undefined;}
 // Parameter-dependent integral branches are evaluated at the user's current values, never guessed.
 if(operation==='antiderivative'){
  const source=compiled.kind==='explicit'?compiled.source:object.expression;
  for(const x of [-1.23,.37,1.23]){try{const before=evaluate(source,x,object.parameters??{}),after=evaluate(expression,x,object.parameters??{});if(Number.isFinite(before)&&!Number.isFinite(after))throw Error('当前参数需要单独的积分分支，请将参数代入表达式后重试');}catch(e){if((e as Error).message.includes('参数'))throw e;}}
 }
 const restrictions=[...(object.restrictions??[]),{expression:object.expression,plot:object.plot,...(operation==='derivative'&&(object.plot?.kind==='piecewise'||/abs|sign|floor|ceil|round|trunc|min|max/.test(object.expression))?{differentiable:variable}:{})}];
 if(restrictions.length>30)throw Error('连续派生次数过多，请直接调整原函数的求导阶数');
 return {...object,expression,plot,restrictions,formula:undefined,features:undefined,operation,sourceName:object.name};
}
function optimize(f:(x:number)=>number,a:number,b:number):number{let l=a,r=b;const ratio=(Math.sqrt(5)-1)/2;let c=r-ratio*(r-l),d=l+ratio*(r-l);for(let i=0;i<65;i++){if(f(c)<f(d)){r=d;d=c;c=r-ratio*(r-l);}else{l=c;c=d;d=l+ratio*(r-l);}}return (l+r)/2;}
function roots(f:(x:number)=>number,range:[number,number],samples=2000):number[]{
 let tolerance=0;const result:number[]=[],scale=Math.max(1,Math.abs(range[1]-range[0])),add=(x:number)=>{if(Number.isFinite(f(x))&&(f(x)===0||Math.abs(f(x))<tolerance)&&!result.some(y=>Math.abs(x-y)<1e-5*scale))result.push(x);};
 const xs=Array.from({length:samples+1},(_,i)=>range[0]+(range[1]-range[0])*i/samples),ys=xs.map(f);
 const finite=ys.filter(Number.isFinite);if(finite.length&&finite.every(v=>v===finite[0]))return [];const magnitude=finite.map(Math.abs).filter(v=>v>0).sort((a,b)=>a-b);tolerance=1e-13*(magnitude[Math.floor(magnitude.length/2)]??0);
 for(let i=0;i<samples;i++){
  if(ys[i]===0)add(xs[i]);
  if(Number.isFinite(ys[i])&&Number.isFinite(ys[i+1])&&ys[i]*ys[i+1]<0){let a=xs[i],b=xs[i+1],fa=ys[i];for(let k=0;k<55;k++){const m=(a+b)/2,fm=f(m);if(!Number.isFinite(fm))break;if((fm<0)===(fa<0)){a=m;fa=fm;}else b=m;}add((a+b)/2);}
  if(i>0&&Number.isFinite(ys[i-1])&&Number.isFinite(ys[i])&&Number.isFinite(ys[i+1])&&Math.abs(ys[i])<=Math.abs(ys[i-1])&&Math.abs(ys[i])<=Math.abs(ys[i+1])&&(Math.abs(ys[i])<Math.abs(ys[i-1])||Math.abs(ys[i])<Math.abs(ys[i+1])))add(optimize(x=>Math.abs(f(x)),xs[i-1],xs[i+1]));
 }add(range[1]);return result.sort((a,b)=>a-b);
}
function solve2(f:(x:number,y:number)=>number,g:(x:number,y:number)=>number,x:number,y:number,range:[number,number]):[number,number]|null{
 const h=1e-4;for(let i=0;i<35;i++){
  const a=f(x,y),b=g(x,y),fx=(f(x+h,y)-f(x-h,y))/(2*h),fy=(f(x,y+h)-f(x,y-h))/(2*h),gx=(g(x+h,y)-g(x-h,y))/(2*h),gy=(g(x,y+h)-g(x,y-h))/(2*h),det=fx*gy-fy*gx;
  if(![a,b,fx,fy,gx,gy].every(Number.isFinite)||Math.abs(det)<1e-14)return null;
  if(Math.abs(a)+Math.abs(b)<1e-9)return x>=range[0]&&x<=range[1]&&y>=range[0]&&y<=range[1]?[x,y]:null;
  const dx=(a*gy-b*fy)/det,dy=(b*fx-a*gx)/det,step=Math.min(1,(range[1]-range[0])/Math.max(Math.abs(dx),Math.abs(dy),1e-12));x-=step*dx;y-=step*dy;
 }return null;
}
function solve3(functions:((...p:[number,number,number])=>number)[],seed:[number,number,number],range:[number,number]):[number,number,number]|null{
 let p=[...seed] as [number,number,number];const h=1e-4;
 for(let i=0;i<30;i++){
  const values=functions.map(f=>f(...p));if(!values.every(Number.isFinite))return null;
  if(values.every(v=>Math.abs(v)<1e-8))return p.every(v=>v>=range[0]&&v<=range[1])?p:null;
  const matrix=functions.map((f,row)=>[...p.map((_,column)=>{const a=[...p] as typeof p,b=[...p] as typeof p;a[column]+=h;b[column]-=h;return (f(...a)-f(...b))/(2*h);}),values[row]]);
  for(let k=0;k<3;k++){let pivot=k;for(let j=k+1;j<3;j++)if(Math.abs(matrix[j][k])>Math.abs(matrix[pivot][k]))pivot=j;[matrix[k],matrix[pivot]]=[matrix[pivot],matrix[k]];if(!Number.isFinite(matrix[k][k])||Math.abs(matrix[k][k])<1e-13)return null;const d=matrix[k][k];for(let j=k;j<4;j++)matrix[k][j]/=d;for(let r=0;r<3;r++)if(r!==k){const f=matrix[r][k];for(let j=k;j<4;j++)matrix[r][j]-=f*matrix[k][j];}}
  const delta=matrix.map(r=>r[3]),scale=Math.min(1,(range[1]-range[0])/Math.max(...delta.map(Math.abs)));p=p.map((v,j)=>v-scale*delta[j]) as typeof p;
 }return null;
}
export function analyzePlot(object:MathObject,view:View,operation:'zeros'|'extrema',range:[number,number]):Analysis{
 if(!range.every(Number.isFinite)||range[0]>=range[1]||range[1]-range[0]>200)throw Error('搜索区间应递增，长度不超过 200');
 const plot=compilePlot(object,view),points:FunctionPoint[]=[],h=1e-4;
 const note='数值近似 · 仅搜索指定范围，采样可能遗漏高频、小尺度或退化解。';
 if(plot.kind==='region')return {points,range,note:'不等式表示区域；请使用边界方程分析离散特殊点。'};
 const add=(p:FunctionPoint)=>{if([p.x,p.y,p.z??0].every(Number.isFinite)&&!points.some(q=>Math.hypot(p.x-q.x,p.y-q.y,(p.z??0)-(q.z??0))<1e-4))points.push(p);};
 if(view==='3d'&&plot.kind==='implicit'){
  const f=(x:number,y:number,z:number)=>plot.residual(x,y,z),fx=(x:number,y:number,z:number)=>(f(x+h,y,z)-f(x-h,y,z))/(2*h),fy=(x:number,y:number,z:number)=>(f(x,y+h,z)-f(x,y-h,z))/(2*h);
  if(operation==='zeros')for(let j=0;j<=30;j++){const y=range[0]+(range[1]-range[0])*j/30;for(const x of roots(x=>f(x,y,0),range,500))add({x,y,z:0,kind:'zero'});}
  else for(let i=0;i<=5;i++)for(let j=0;j<=5;j++)for(let k=0;k<=5;k++){
   const p=solve3([f,fx,fy],[i,j,k].map(n=>range[0]+(range[1]-range[0])*n/5) as [number,number,number],range);if(!p)continue;
   const [x,y,z]=p,v=f(x,y,z),fz=(f(x,y,z+h)-f(x,y,z-h))/(2*h),xx=-(f(x+h,y,z)-2*v+f(x-h,y,z))/(h*h)/fz,yy=-(f(x,y+h,z)-2*v+f(x,y-h,z))/(h*h)/fz,xy=-(f(x+h,y+h,z)-f(x+h,y-h,z)-f(x-h,y+h,z)+f(x-h,y-h,z))/(4*h*h)/fz;
   if(Number.isFinite(xx*yy-xy*xy)&&xx*yy-xy*xy>1e-8)add({x,y,z,kind:xx>0?'min':'max'});
  }
 }else if(view==='3d'&&plot.kind==='parametric'&&object.plot?.kind==='parametric'&&object.plot.variables.length===2){
  const [[a,b],[c,d]]=plot.ranges,step=(b-a)/35,stepV=(d-c)/35,f=(u:number,v:number)=>plot.point(u,v)[2];
  if(operation==='zeros')for(let j=0;j<=30;j++){const v=c+(d-c)*j/30;for(const u of roots(u=>f(u,v),[a,b],500)){const p=plot.point(u,v);add({x:p[0],y:p[1],z:p[2],kind:'zero'});}}
  else for(let i=0;i<=35;i++)for(let j=0;j<=35;j++){
   const u=a+step*i,v=c+stepV*j,z=f(u,v),adjacent=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1]].map(([du,dv])=>f(Math.max(a,Math.min(b,u+du*step)),Math.max(c,Math.min(d,v+dv*stepV))));
   if(!Number.isFinite(z)||!adjacent.every(Number.isFinite))continue;const min=adjacent.every(q=>q>=z-1e-10)&&adjacent.some(q=>q-z>1e-6),max=adjacent.every(q=>q<=z+1e-10)&&adjacent.some(q=>z-q>1e-6);if(min||max){const p=plot.point(u,v);add({x:p[0],y:p[1],z:p[2],kind:min?'min':'max'});}
  }
 }else if(plot.kind==='implicit'){
  const f=(x:number,y:number)=>plot.residual(x,y),fx=(x:number,y:number)=>(f(x+h,y)-f(x-h,y))/(2*h);
  if(operation==='zeros')for(const x of roots(x=>f(x,0),range))add({x,y:0,kind:'zero'});
  else for(let i=0;i<=12;i++)for(let j=0;j<=12;j++){const p=solve2(f,fx,range[0]+(range[1]-range[0])*i/12,range[0]+(range[1]-range[0])*j/12,range);if(!p)continue;const [x,y]=p,fy=(f(x,y+h)-f(x,y-h))/(2*h),fxx=(f(x+h,y)-2*f(x,y)+f(x-h,y))/(h*h),second=-fxx/fy;if(Number.isFinite(second)&&Math.abs(second)>1e-7)add({x,y,kind:second>0?'min':'max'});}
 }else if(view==='3d'&&plot.kind==='explicit'){
  const f=(x:number,y:number)=>plot.value(x,y),dx=(x:number,y:number)=>(f(x+h,y)-f(x-h,y))/(2*h),dy=(x:number,y:number)=>(f(x,y+h)-f(x,y-h))/(2*h);
  if(operation==='zeros'){for(let j=0;j<=30;j++){const y=range[0]+(range[1]-range[0])*j/30;for(const x of roots(x=>f(x,y),range,500))add({x,y,z:0,kind:'zero'});}}
  else for(let i=0;i<=10;i++)for(let j=0;j<=10;j++){const p=solve2(dx,dy,range[0]+(range[1]-range[0])*i/10,range[0]+(range[1]-range[0])*j/10,range);if(!p)continue;const [x,y]=p,z=f(x,y),xx=(f(x+h,y)-2*z+f(x-h,y))/(h*h),yy=(f(x,y+h)-2*z+f(x,y-h))/(h*h),xy=(f(x+h,y+h)-f(x+h,y-h)-f(x-h,y+h)+f(x-h,y-h))/(4*h*h);if(xx*yy-xy*xy>1e-8)add({x,y,z,kind:xx>0?'min':'max'});}
 }else{
  const parametric=plot.kind==='parametric'||plot.kind==='polar',interval=parametric?plot.range:range,f=(t:number)=>parametric?plot.point(t)[1]:plot.value(t);
  if(operation==='zeros')for(const t of roots(f,interval)){const p=plot.point(t);add({x:p[0],y:p[1],...(view==='3d'?{z:p[2]}:{}),kind:'zero'});}
  else{
   const eps=Math.max(1e-4,(interval[1]-interval[0])*1e-5),d=(t:number)=>(f(t+eps)-f(t-eps))/(2*eps);
   for(const pos of roots(d,interval)){if(pos<=interval[0]+eps||pos>=interval[1]-eps)continue;const v=f(pos),l=f(pos-eps*2),r=f(pos+eps*2),minimum=v<l&&v<r,maximum=v>l&&v>r;
    if(![v,l,r].every(Number.isFinite)||(!minimum&&!maximum)||Math.abs(l-r)>Math.max(1e-7,.2*Math.abs(l+r-2*v)))continue;
    const p=plot.point(pos);add({x:p[0],y:p[1],...(view==='3d'?{z:p[2]}:{}),kind:minimum?'min':'max'});
   }
  }

 }
 return {points:points.slice(0,200),range,note:points.length?note:`此范围内未检出离散${operation==='zeros'?'零点':'极值点'}；${note}`};
}
