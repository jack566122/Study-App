import {expressionTokens} from './expression';
import {parseDisplayExpression,type DisplayNode} from './expressionDisplay';
type Affine={n:[number,number,number];d:number;pole:boolean};
/** Homogeneous line coefficients avoid Infinity. At a scalar monomial pole,
 * the nonzero homogeneous numerator defines the displayed limiting relation. */
export function geometryAffine(expression:string,parameters:Record<string,number>){
 try{
  const parts=expression.replace(/^\s*[a-z]\(x\)\s*=/i,'').replace(/＝/g,'=').split('=');if(parts.length===1)parts.unshift('y');if(parts.length!==2)return null;let parametricDenominator=false;
  const atom=(n:Affine['n'],d=1,pole=false):Affine=>({n,d,pole});
  function hasParameter(n:DisplayNode):boolean{return n.kind==='atom'?Object.hasOwn(parameters,n.text):n.kind==='binary'?hasParameter(n.left)||hasParameter(n.right):n.kind==='negative'?hasParameter(n.child):false;}
  function monomial(n:DisplayNode):boolean{
   return n.kind==='atom'&&(Object.hasOwn(parameters,n.text)||Number.isFinite(Number(n.text))&&Number(n.text)!==0)||n.kind==='negative'&&monomial(n.child)||n.kind==='binary'&&n.text==='*'&&monomial(n.left)&&monomial(n.right)||n.kind==='binary'&&n.text==='^'&&monomial(n.left)&&n.right.kind==='atom'&&/^\d+$/.test(n.right.text)&&Number(n.right.text)>0;
  }
  function read(n:DisplayNode):Affine{
   if(n.kind==='atom'){if(n.text==='x')return atom([1,0,0]);if(n.text==='y')return atom([0,1,0]);const v=n.text==='pi'?Math.PI:n.text==='e'?Math.E:Object.hasOwn(parameters,n.text)?parameters[n.text]:Number(n.text);if(!Number.isFinite(v))throw Error();return atom([0,0,v]);}
   if(n.kind==='negative'){const q=read(n.child);return {...q,n:q.n.map(v=>-v) as Affine['n']};}
   if(n.kind!=='binary')throw Error();const a=read(n.left),b=read(n.right),constant=(q:Affine)=>q.n[0]===0&&q.n[1]===0;
   if(n.text==='+'||n.text==='-')return atom(a.n.map((v,i)=>v*b.d+(n.text==='+'?1:-1)*b.n[i]*a.d) as Affine['n'],a.d*b.d,a.pole||b.pole);
   if(n.text==='*'){if(!constant(a)&&!constant(b))throw Error();const [c,q]=constant(a)?[a,b]:[b,a];return atom(q.n.map(v=>v*c.n[2]) as Affine['n'],a.d*b.d,a.pole||b.pole);}
   if(n.text==='/'){if(!constant(b)||b.d===0||b.n[2]===0&&(!hasParameter(n.right)||!monomial(n.right)))throw Error();parametricDenominator ||= hasParameter(n.right);return atom(a.n.map(v=>v*b.d) as Affine['n'],a.d*b.n[2],a.pole||b.n[2]===0);}
   if(n.text==='^'&&constant(a)&&constant(b)&&b.d!==0&&Number.isInteger(b.n[2]/b.d)&&b.n[2]/b.d>=0){const k=b.n[2]/b.d;return atom([0,0,a.n[2]**k],a.d**k,a.pole);}
   throw Error();
  }
  const a=read(parseDisplayExpression(expressionTokens(parts[0]))),b=read(parseDisplayExpression(expressionTokens(parts[1]))),n=a.n.map((v,i)=>v*b.d-b.n[i]*a.d),scale=Math.hypot(n[0],n[1]);
  if(!n.every(Number.isFinite)||!Number.isFinite(scale)||scale===0)return null;
  return {coefficients:n.map(v=>v/scale) as [number,number,number],limit:a.pole||b.pole,parametricDenominator};
 }catch{return null;}
}
