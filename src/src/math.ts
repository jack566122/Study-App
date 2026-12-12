import type { Region } from './model';
import { expressionTokens,isLetter,functionNames,type ParameterValues } from './expression';
export function realPower(base:number,exponent:number):number {
 if(base>=0||Number.isInteger(exponent))return base**exponent;
 // Preserve real odd rational powers (floating-point exponents have finite precision).
 for(let q=3;q<=99;q+=2){const n=Math.round(exponent*q);if(Math.abs(exponent-n/q)<1e-13)return (Math.abs(n)%2?-1:1)*((-base)**exponent);}
 return NaN;
}
export function factorial(n:number){if(n<0||n>170||!Number.isInteger(n))return NaN;let result=1;for(let k=2;k<=n;k++)result*=k;return result;}
export function compileExpression(source:string,amplitude:number|ParameterValues=1,extraUnary:Readonly<Record<string,(value:number)=>number>>={}):(x:number,y?:number,z?:number)=>number {
 const extraNames=Object.keys(extraUnary),isFunction=(name:string)=>functionNames.includes(name)||Object.hasOwn(extraUnary,name);
 const tokens=expressionTokens(source,extraNames),parameters=typeof amplitude==='number'?{a:amplitude}:amplitude;
 type Value=(x:number,y:number,z:number)=>number;
 let at=0,depth=0;const peek=()=>tokens[at],take=()=>tokens[at++];
 const unaryFunctions:Record<string,(v:number)=>number>={sin:Math.sin,cos:Math.cos,tan:Math.tan,sec:v=>1/Math.cos(v),csc:v=>1/Math.sin(v),cot:v=>1/Math.tan(v),arcsin:Math.asin,arccos:Math.acos,arctan:Math.atan,arcsec:v=>Math.acos(1/v),arccsc:v=>Math.asin(1/v),arccot:v=>Math.atan2(1,v),sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,arcsinh:Math.asinh,arccosh:Math.acosh,arctanh:Math.atanh,sech:v=>1/Math.cosh(v),csch:v=>1/Math.sinh(v),coth:v=>1/Math.tanh(v),sqrt:Math.sqrt,cbrt:Math.cbrt,ln:Math.log,log10:Math.log10,log2:Math.log2,exp:Math.exp,abs:Math.abs,sign:Math.sign,floor:Math.floor,ceil:Math.ceil,round:Math.round,trunc:Math.trunc,factorial};
 function atom():Value {
  if(++depth>60)throw Error('表达式嵌套过深');
  const t=take();let value:Value;
  if(t==='('){value=add();if(take()!==')')throw Error('缺少右括号');}
  else if(t==='x')value=x=>x;
  else if(t==='y')value=(_,y)=>parameters.y??y;
  else if(t==='z')value=(_,__,z)=>parameters.z??z;
  else if(t==='pi')value=()=>Math.PI;
  else if(t==='e')value=()=>Math.E;
  else if(t&&isLetter(t))value=()=>parameters[t]??1;
  else if(t&&/^\d|^\./.test(t))value=()=>Number(t);
  else if(isFunction(t)){
   if(take()!=='(')throw Error('函数需要括号');
   const args:Value[]=[add()];while(peek()===','){take();args.push(add());}if(take()!==')')throw Error('缺少右括号');
   const n=args.length,multi=['min','max','hypot'].includes(t),two=['root','pow','atan2'].includes(t);
   if((multi&&n<2)||(two&&n!==2)||(t==='log'&&n!==1&&n!==2)||(!multi&&!two&&t!=='log'&&n!==1))throw Error(t+' 的参数数量不正确');
   value=(x,y,z)=>{const v=args.map(a=>a(x,y,z));if(v.some(Number.isNaN))return NaN;
    if(t==='log')return n===1?Math.log10(v[0]):v[0]>0&&v[1]>0&&v[1]!==1?Math.log(v[0])/Math.log(v[1]):NaN;
    if(t==='root')return v[1]===0?NaN:realPower(v[0],1/v[1]);if(t==='pow')return realPower(v[0],v[1]);
    if(t==='atan2')return Math.atan2(v[0],v[1]);if(t==='min')return Math.min(...v);if(t==='max')return Math.max(...v);if(t==='hypot')return Math.hypot(...v);
    return (Object.hasOwn(extraUnary,t)?extraUnary[t]:unaryFunctions[t])(v[0]);};
  }else throw Error('未知符号或缺少表达式');
  depth--;while(peek()==='!'){take();const n=value;value=(x,y,z)=>factorial(n(x,y,z));}return value;
 }
 function power():Value{const n=atom();if(peek()!=='^')return n;take();const exponent=unary();return (x,y,z)=>realPower(n(x,y,z),exponent(x,y,z));}
 function unary():Value{if(peek()==='+'){take();return unary();}if(peek()==='-'){take();const value=unary();return (x,y,z)=>-value(x,y,z);}return power();}
 function mul():Value{let n=unary();while(peek()==='*'||peek()==='/'||(peek()&&(isLetter(peek())||isFunction(peek())||peek()==='pi'||peek()==='('||/^\d|^\./.test(peek())))){const t=peek();if(t==='*'||t==='/')take();const left=n,right=unary();n=t==='/'?(x,y,z)=>left(x,y,z)/right(x,y,z):(x,y,z)=>left(x,y,z)*right(x,y,z);}return n;}
 function add():Value{let n=mul();while(peek()==='+'||peek()==='-'){const t=take(),left=n,right=mul();n=t==='+'?(x,y,z)=>left(x,y,z)+right(x,y,z):(x,y,z)=>left(x,y,z)-right(x,y,z);}return n;}
 const value=add();if(at!==tokens.length)throw Error('表达式不完整');return (x,y=0,z=0)=>value(x,y,z);
}
export function evaluate(source:string,x:number,amplitude:number|ParameterValues=1,y=0):number{return compileExpression(source,amplitude)(x,y);}
export function squareIntegral(a:number,b:number){return (b**3-a**3)/3;}
export function translateBounds(bounds:[number,number],delta:number):[number,number]{const d=Math.max(-10-Math.min(...bounds),Math.min(10-Math.max(...bounds),delta));return [bounds[0]+d,bounds[1]+d];}
export function taylorSin(x:number,n:number){let sum=0,term=x;for(let k=1;k<=n;k+=2){if(k>1)term*=-x*x/((k-1)*k);sum+=term;}return sum;}
export function fourierSquare(x:number,n:number){let y=0;for(let k=0;k<n;k++){const h=2*k+1;y+=Math.sin(h*x)/h;}return 4*y/Math.PI;}
export function regionResult(r:Region):number|null{if(r.kind==='free')return null;if(r.kind==='circle')return Math.PI*r.rx**2*(r.cx**2+r.cy**2+r.rx**2/2);return 4*r.rx*r.ry*(r.cx**2+r.cy**2+(r.rx**2+r.ry**2)/3);}
export const format=(n:number)=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{maximumFractionDigits:5}).format(n):'未定义';
