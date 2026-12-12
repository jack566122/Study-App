import type {DisplayNode} from './expressionDisplay';

type Rational = {n:bigint;d:bigint};
export type ExactComplex = {re:Rational;im:Rational};
const zero = {n:0n,d:1n};
const one = {n:1n,d:1n};
const absolute = (n:bigint) => n<0n?-n:n;
function fraction(n:bigint,d=1n):Rational{
 if(!d||n.toString().length>360||d.toString().length>360)throw Error();
 let a=absolute(n),b=absolute(d);
 while(b){const remainder=a%b;a=b;b=remainder;}
 return d<0n?{n:-n/a,d:-d/a}:{n:n/a,d:d/a};
}
const plus=(a:Rational,b:Rational)=>fraction(a.n*b.d+b.n*a.d,a.d*b.d);
const times=(a:Rational,b:Rational)=>fraction(a.n*b.n,a.d*b.d);
const negative=(a:Rational)=>({n:-a.n,d:a.d});
const minus=(a:Rational,b:Rational)=>plus(a,negative(b));
const ratio=(a:Rational,b:Rational)=>fraction(a.n*b.d,a.d*b.n);
const real=(re:Rational):ExactComplex=>({re,im:zero});
const multiply=(a:ExactComplex,b:ExactComplex):ExactComplex=>({
 re:minus(times(a.re,b.re),times(a.im,b.im)),im:plus(times(a.re,b.im),times(a.im,b.re)),
});
const norm=(z:ExactComplex)=>plus(times(z.re,z.re),times(z.im,z.im));
const conjugate=(z:ExactComplex):ExactComplex=>({re:z.re,im:negative(z.im)});
export class ExactDivisionByZero extends Error {}
function divide(a:ExactComplex,b:ExactComplex):ExactComplex{
 if(!b.re.n&&!b.im.n)throw new ExactDivisionByZero('不能除以零。');
 const numerator=multiply(a,conjugate(b)),divisor=norm(b);
 return {re:ratio(numerator.re,divisor),im:ratio(numerator.im,divisor)};
}
export function selections(n:number,k:number,permutation=false){
 if(!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(k)||k<0||k>n)throw Error('排列和组合要求 0 ≤ r ≤ n，且均为整数。');
 if(!permutation)k=Math.min(k,n-k);
 if(k>1024)throw Error('排列或组合超出计算范围。');
 let value=1n;
 for(let j=1;j<=k;j++)value=value*BigInt(n-j+1)/(permutation?1n:BigInt(j));
 return value;
}
export function integerFactorial(n:number){
 if(!Number.isInteger(n)||n<0)throw Error('阶乘只接受非负整数。');
 if(n>170)throw Error('阶乘结果超出数值范围。');
 return selections(n,n,true);
}
const integer=(a:ExactComplex)=>!a.im.n&&a.re.d===1n?Number(a.re.n):NaN;
function number(text:string):Rational{
 const [mantissa,exponent='0']=text.toLowerCase().split('e');
 const [integer,decimals='']=mantissa.split('.');
 const power=Number(exponent)-decimals.length;
 if(!Number.isInteger(power)||Math.abs(power)>150)throw Error();
 const n=BigInt(integer+decimals);
 return power>=0?fraction(n*10n**BigInt(power)):fraction(n,10n**BigInt(-power));
}
function integerRoot(value:bigint){
 if(value<0n)throw Error();
 if(value<2n)return value;
 let x=1n<<BigInt(Math.ceil(value.toString(2).length/2));
 while(true){
  const next=(x+value/x)/2n;
  if(next>=x){if(x*x!==value)throw Error();return x;}
  x=next;
 }
}
const squareRoot=(r:Rational)=>fraction(integerRoot(r.n),integerRoot(r.d));
function root(z:ExactComplex):ExactComplex{
 if(!z.im.n)return z.re.n<0n?{re:zero,im:squareRoot(negative(z.re))}:real(squareRoot(z.re));
 const r=squareRoot(norm(z)),half=fraction(1n,2n);
 const re=squareRoot(times(plus(r,z.re),half)),im=squareRoot(times(minus(r,z.re),half));
 return {re,im:z.im.n<0n?negative(im):im};
}
function power(a:ExactComplex,b:ExactComplex){
 if(b.im.n)throw Error();
 if(b.re.n===1n&&b.re.d===2n)return root(a);
 if(b.re.d!==1n||absolute(b.re.n)>64n)throw Error();
 if(b.re.n===0n&&!a.re.n&&!a.im.n)throw Error();
 let count=absolute(b.re.n),base=a,result=real(one);
 while(count){
  if(count%2n)result=multiply(result,base);
  count/=2n;
  if(count)base=multiply(base,base);
 }
 return b.re.n<0n?divide(real(one),result):result;
}
export function exactComplex(node:DisplayNode,resolve:(name:string)=>ExactComplex|undefined):ExactComplex{
 if(node.kind==='atom'){
  if(/^[\d.]/.test(node.text))return real(number(node.text));
  if(node.text==='i')return {re:zero,im:one};
  const value=resolve(node.text);
  if(value)return value;
 }else if(node.kind==='negative'){
  const a=exactComplex(node.child,resolve);
  return {re:negative(a.re),im:negative(a.im)};
 }else if(node.kind==='factorial'){
  const a=exactComplex(node.child,resolve);
  return node.text==='%'?divide(a,real(fraction(100n))):real(fraction(integerFactorial(integer(a))));
 }else if(node.kind==='binary'){
  const a=exactComplex(node.left,resolve),b=exactComplex(node.right,resolve);
  switch(node.text){
   case '+':return {re:plus(a.re,b.re),im:plus(a.im,b.im)};
   case '-':return {re:minus(a.re,b.re),im:minus(a.im,b.im)};
   case '*':return multiply(a,b);
   case '/':return divide(a,b);
   case '^':return power(a,b);
  }
 }else if(node.kind==='call'){
  const a=exactComplex(node.args[0],resolve);
  switch(node.text){
   case 'factorial':return real(fraction(integerFactorial(integer(a))));
   case 'npr':case 'ncr':return real(fraction(selections(integer(a),integer(exactComplex(node.args[1],resolve)),node.text==='npr')));
   case 'conj':return conjugate(a);
   case 're':return real(a.re);
   case 'im':return real(a.im);
   case 'abs':return real(squareRoot(norm(a)));
   case 'sqrt':return root(a);
   case 'pow':return power(a,exactComplex(node.args[1],resolve));
   case 'root':{
    const degree=exactComplex(node.args[1],resolve);
    if(degree.im.n||degree.re.d!==1n||degree.re.n<1n)throw Error();
    return power(a,real(ratio(one,degree.re)));
   }
  }
 }
 throw Error();
}
export function exactScalar(text:string):ExactComplex|undefined{
 try{return real(number(text));}catch{return undefined;}
}
export function exactText({re,im}:ExactComplex){
 const display=(r:Rational)=>r.d===1n?String(r.n):r.n+'/'+r.d;
 if(!im.n)return display(re);
 const absoluteIm={n:absolute(im.n),d:im.d};
 const coefficient=absoluteIm.n===absoluteIm.d?'':display(absoluteIm)+'*';
 return (re.n?display(re)+(im.n<0n?'-':'+'):im.n<0n?'-':'')+coefficient+'i';
}
export function exactPolarText(value:ExactComplex){
 let radius:string|undefined;
 try{
  const normValue=norm(value);
  try{radius=exactText(real(squareRoot(normValue)));}catch{radius='sqrt('+exactText(real(normValue))+')';}
 }catch{/* Fall back to a numerical modulus when the exact expression exceeds the budget. */}
 const {re,im}=value;
 let angle:string|undefined;
 if(!re.n)angle=im.n?(im.n<0n?'-pi/2':'pi/2'):undefined;
 else if(!im.n)angle=re.n<0n?'pi':'0';
 else if(absolute(re.n)*im.d===absolute(im.n)*re.d)angle=(im.n<0n?'-':'')+(re.n<0n?'3*pi/4':'pi/4');
 return {radius,angle};
}
