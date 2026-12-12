import {canonicalExpression,expressionTokens,functionNames,isLetter,type ParameterValues} from './expression';
import {compileExpression,realPower} from './math';
type RawKind='sin'|'cos'|'tan'|'cot'|'sec'|'csc'|'sin2'|'cos2'|'tan2'|'cot2'|'sec2'|'csc2';
export type PeriodicForm={kind:'sin'|'sin2'|'tan'|'csc'|'csc2';a:number;b:number;c:number;d:number;vertical?:{forward:(value:number)=>number;inverse:(value:number)=>number}};
const reciprocal:Partial<Record<RawKind,RawKind>>={sin:'csc',cos:'sec',tan:'cot',cot:'tan',sec:'cos',csc:'sin',sin2:'csc2',cos2:'sec2',sec2:'cos2',csc2:'sin2',tan2:'cot2',cot2:'tan2'};
type Form={u:number;v:number;basis?:{kind:RawKind;a:number;b:number}};
// Conservative structural proof of a single affine trigonometric family.
export function periodicForm(source:string,parameters:ParameterValues={}):PeriodicForm|undefined{
 try{
  const tokens=expressionTokens(canonicalExpression(source));let at=0;
  const same=(a:Form,b:Form)=>!a.u||!b.u||JSON.stringify(a.basis)===JSON.stringify(b.basis);
  function add():Form{let a=mul();while(['+','-'].includes(tokens[at])){const sign=tokens[at++]==='+'?1:-1,b=mul();if(!same(a,b))throw Error();a={u:a.u+sign*b.u,v:a.v+sign*b.v,basis:a.u?a.basis:b.basis};}return a;}
  function mul():Form{let a=unary();while(['*','/'].includes(tokens[at])){const op=tokens[at++],b=unary();if(op==='/'){if(b.u){if(a.u||b.v!==0||!b.basis||!reciprocal[b.basis.kind])throw Error();a={u:a.v/b.u,v:0,basis:{...b.basis,kind:reciprocal[b.basis.kind]!}};}else{if(b.v===0)throw Error();a={...a,u:a.u/b.v,v:a.v/b.v};}}else{if(a.u&&b.u)throw Error();a=a.u?{...a,u:a.u*b.v,v:a.v*b.v}:{...b,u:b.u*a.v,v:b.v*a.v};}}return a;}
  function unary():Form{if(tokens[at]==='+'){at++;return unary();}if(tokens[at]==='-'){at++;const a=unary();return {...a,u:-a.u,v:-a.v};}let a=atom();if(tokens[at]==='^'){
   at++;const n=unary();if(n.u)throw Error();if(!a.u)return {u:0,v:realPower(a.v,n.v)};
   if(n.v===0)return {u:0,v:1};if(n.v===1)return a;
   if(!a.basis||a.v!==0||a.basis.kind.endsWith('2')||![2,-1,-2].includes(n.v))throw Error();
   const kind=n.v<0?reciprocal[a.basis.kind]!:a.basis.kind;
   a={u:realPower(a.u,n.v),v:0,basis:{...a.basis,kind:(Math.abs(n.v)===2?kind+'2':kind) as RawKind}};
  }return a;}
  function atom():Form{
   const start=at,t=tokens[at++];
   if(t==='('){const a=add();if(tokens[at++]!==')')throw Error();return a;}
   if(functionNames.includes(t)){
    if(tokens[at++]!=='(')throw Error();const a=add();if(tokens[at++]!==')')throw Error();
    if(['sin','cos','tan','cot','sec','csc'].includes(t)&&a.u&&!a.basis)return {u:1,v:0,basis:{kind:t as RawKind,a:a.u,b:a.v}};
    if(a.u)throw Error();return {u:0,v:compileExpression(tokens.slice(start,at).join(''),parameters)(0)};
   }
   if(t==='x')return {u:1,v:0};
   if(t==='pi')return {u:0,v:Math.PI};if(t==='e')return {u:0,v:Math.E};
   if(isLetter(t))return {u:0,v:parameters[t]??1};
   if(/^\d|^\./.test(t))return {u:0,v:Number(t)};throw Error();
  }
  const f=add();if(at!==tokens.length||!f.basis||!f.u)return;
  let {kind,a,b}=f.basis;const c=f.u;let d=f.v;
  if(kind==='cos'||kind==='sec'||kind==='cos2'||kind==='sec2')b+=Math.PI/2;
  if(kind==='cot'){a=-a;b=Math.PI/2-b;kind='tan';}
  if(kind==='tan2'){b+=Math.PI/2;kind='csc2';d-=c;}else if(kind==='cot2'){kind='csc2';d-=c;}
  const normalized=kind==='cos'?'sin':kind==='cos2'?'sin2':kind==='sec'?'csc':kind==='sec2'?'csc2':kind;
  const result={kind:normalized as PeriodicForm['kind'],a,b,c,d};if([a,b,c,d].every(Number.isFinite)&&a!==0&&c!==0)return result;
 }catch{/* Unrecognized expressions keep the general sampler. */}
}


export function phasePeriod(kind:PeriodicForm['kind']){return (kind==='sin'||kind==='csc'?2:1)*Math.PI;}
export function periodicPeriod(f:PeriodicForm){return phasePeriod(f.kind)/Math.abs(f.a);}
export const periodicOrdinate=(f:PeriodicForm,unit:number)=>f.vertical?f.vertical.forward(unit*f.c+f.d):unit*f.c+f.d;
export const periodicUnit=(f:PeriodicForm,y:number)=>((f.vertical?f.vertical.inverse(y):y)-f.d)/f.c;
export function periodicRanges(f:PeriodicForm):[number,number][]{
 const base:[number,number][]=f.kind==='sin'?[[-1,1]]:f.kind==='sin2'?[[0,1]]:f.kind==='tan'?[[-Infinity,Infinity]]:f.kind==='csc'?[[-Infinity,-1],[1,Infinity]]:[[1,Infinity]];
 return base.map(r=>r.map(v=>periodicOrdinate(f,v)).sort((a,b)=>a-b) as [number,number]).sort((a,b)=>a[0]-b[0]);
}
export function compatiblePeriodicDomain(f:PeriodicForm,g:PeriodicForm){
 if(g.kind==='sin'||g.kind==='sin2')return true;if(f.kind==='sin'||f.kind==='sin2')return false;
 const period=Math.PI/Math.abs(f.a),other=Math.PI/Math.abs(g.a);if(Math.abs(period-other)>period*1e-12)return false;
 const first=((f.kind==='tan'?Math.PI/2:0)-f.b)/f.a,second=((g.kind==='tan'?Math.PI/2:0)-g.b)/g.a;
 const delta=(first-second)/period;return Number.isFinite(delta)&&Math.abs(delta-Math.round(delta))<1e-12;
}
