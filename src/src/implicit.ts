import { canonicalExpression,expressionTokens,freeVariables,type ParameterValues } from './expression';
import { compileExpression } from './math';
import {curvePixelTolerance} from './curveSampling';
import {quadraticCoefficients2D} from './equationGeometry';

export function relation2D(expression:string){
 const source=expression.trim().replace(/＝/g,'='),sides=source.split('=');
 if(sides.length>2||sides.some(side=>!side.trim()))throw Error('请输入完整等式，例如 x^2+y^2=4');
 sides.forEach(side=>compileExpression(side));
 const implicit=sides.length===2||expressionTokens(source).includes('y');
 const left=sides.length===2?sides[0]:implicit?source:'y',right=sides.length===2?sides[1]:implicit?'0':source;
 return {kind:implicit?'implicit' as const:'explicit' as const,left,right,label:sides.length===2?source:implicit?`${source} = 0`:`y = ${source}`,parameters:freeVariables(`(${left})+(${right})`,['x','y'])};
}
export function isImplicit2D(expression:string){try{return relation2D(expression).kind==='implicit';}catch{return false;}}
function zeroFactors(expression:string):string[]{
 let source=canonicalExpression(expression);
 function outer(s:string){if(!s.startsWith('(')||!s.endsWith(')'))return false;let depth=0;for(let i=0;i<s.length;i++){depth+=s[i]==='('?1:s[i]===')'?-1:0;if(!depth&&i<s.length-1)return false;}return depth===0;}
 while(outer(source))source=source.slice(1,-1);
 if(source.startsWith('abs(')&&outer(source.slice(3)))return zeroFactors(source.slice(4,-1));
 let depth=0;const operators:{index:number;operator:string}[]=[];
 for(let i=0;i<source.length;i++){const c=source[i];if(c==='(')depth++;else if(c===')')depth--;else if(!depth&&'+-*/^'.includes(c)&&!('+-'.includes(c)&&/[\d.]e$/i.test(source.slice(0,i))))operators.push({index:i,operator:c});}
 const sums=operators.filter(({operator,index})=>'+-'.includes(operator)&&index>0&&!'+-*/^'.includes(source[index-1]));
 if(sums.length){
  if(sums.length===1){
   const {index,operator}=sums[0];
   const trig=(part:string)=>{while(outer(part))part=part.slice(1,-1);const name=part.slice(0,3);return (name==='sin'||name==='cos')&&outer(part.slice(3))?{name,argument:part.slice(4,-1)}:null;};
   const a=trig(source.slice(0,index)),b=trig(source.slice(index+1));
   if(a&&b&&a.name===b.name){
    const unwrap=(part:string)=>{while(outer(part))part=part.slice(1,-1);return part;};
    const negativeArgument=(part:string)=>{
     part=unwrap(part);if(!part.startsWith('-'))return null;const inner=part.slice(1);let depth=0;
     for(let i=0;i<inner.length;i++){if(inner[i]==='(')depth++;else if(inner[i]===')')depth--;else if(!depth&&i>0&&'+-'.includes(inner[i])&&!'+-*/^'.includes(inner[i-1])&&!/[\d.]e$/i.test(inner.slice(0,i)))return null;}
     return unwrap(inner);
    };
    const aa=unwrap(a.argument),bb=unwrap(b.argument),opposite=negativeArgument(aa)===bb||negativeArgument(bb)===aa;
    // An identically zero factor represents the whole plane, not an extra
    // curve contributed by the other factor in the product identity.
    if((operator==='-'&&aa===bb)||(opposite&&(a.name==='cos'?operator==='-':operator==='+')))return [source];
    // Exact sum-to-product identities separate intersecting zero branches;
    // the residual itself remains unchanged for comparison/region consumers.
    const sum=`((${a.argument})+(${b.argument}))/2`,difference=`((${a.argument})-(${b.argument}))/2`;
    return a.name==='sin'?operator==='-'?[`sin(${difference})`,`cos(${sum})`]:[`sin(${sum})`,`cos(${difference})`]
     :operator==='-'?[`sin(${sum})`,`sin(${difference})`]:[`cos(${sum})`,`cos(${difference})`];
   }
  }
  return [source];
 }
 if(source[0]==='-'||source[0]==='+')return zeroFactors(source.slice(1));
 const factor=operators.filter(({operator})=>operator==='*'||operator==='/').at(-1);
 if(factor){const left=source.slice(0,factor.index),right=source.slice(factor.index+1);return factor.operator==='*'?[...zeroFactors(left),...zeroFactors(right)]:zeroFactors(left).map(part=>`(${part})/(${right})`);}
 const power=operators.find(({operator})=>operator==='^');
 if(power){const exponent=source.slice(power.index+1);try{if(!expressionTokens(exponent).some(token=>/^\p{L}/u.test(token))){const value=compileExpression(exponent)(0);if(Number.isInteger(value)&&value>0)return zeroFactors(source.slice(0,power.index));}}catch{}}
 return [source];
}
export function compileRelation(expression:string,parameters:ParameterValues={}):Residual{
 const relation=relation2D(expression),coordinates=Object.fromEntries(Object.entries(parameters).filter(([name])=>name!=='x'&&name!=='y'));
 const left=compileExpression(relation.left,coordinates),right=compileExpression(relation.right,coordinates);
 const residual=(x:number,y:number)=>left(x,y)-right(x,y);
 const constantZero=(source:string,fn:(x:number,y?:number)=>number)=>!expressionTokens(source).some(token=>token==='x'||token==='y')&&fn(0,0)===0;
 const zeroSource=constantZero(relation.right,right)?relation.left:constantZero(relation.left,left)?relation.right:`(${relation.left})-(${relation.right})`;
 const factors=[...new Set(zeroFactors(zeroSource))];
 if(factors.some(factor=>constantZero(factor,compileExpression(factor,coordinates))))return residual;
 const families=factors.map(factor=>{
  const match=factor.match(/^(sin|cos)\((.*)\)$/);if(!match)return;
  const c=quadraticCoefficients2D(`${match[2]}=0`,coordinates);
  if(!c||c.slice(0,3).some(v=>v!==0)||!(Math.hypot(c[3],c[4])>0))return;
  return {x:c[3],y:c[4],offset:c[5]-(match[1]==='cos'?Math.PI/2:0)};
 });
 return Object.assign(residual,{lineFamilies:families.every(f=>!!f)?families:undefined,zeroContours:factors.map(factor=>{const equivalent=compileExpression(factor,coordinates);return (x:number,y:number)=>Number.isFinite(residual(x,y))?equivalent(x,y):NaN;})});
}
type Point=[number,number];
export type Residual=((x:number,y:number)=>number)&{zeroContours?:((x:number,y:number)=>number)[];lineFamilies?:{x:number;y:number;offset:number}[]};
export type ContourBounds={left:number;right:number;bottom:number;top:number};
export function contourSegments(source:Residual,bounds:ContourBounds,columns:number,rows:number,anchors?:readonly {x:number;y:number}[],pixelScale?:Point):[Point,Point][]{
 if(source.zeroContours)return source.zeroContours.flatMap(fn=>contourSegments(fn,bounds,columns,rows,anchors,pixelScale));
 const nx=Math.max(2,Math.min(160,Math.floor(columns))),ny=Math.max(2,Math.min(160,Math.floor(rows))),dx=(bounds.right-bounds.left)/nx,dy=(bounds.top-bounds.bottom)/ny;
 const zeros=new Map<number,Set<number>>();
 const verified=(anchors??[]).filter(({x,y})=>{
  if(!(x>=bounds.left&&x<=bounds.right&&y>=bounds.bottom&&y<=bounds.top))return false;
  const value=source(x,y),local=[source(x-dx/64,y),source(x+dx/64,y),source(x,y-dy/64),source(x,y+dy/64)];
  if(!Number.isFinite(value))return false;
  // A compound implicit equation can expose several zero factors. Pin a
  // solution only on factors that actually pass through it.
  const scale=Math.max(0,...local.filter(Number.isFinite).map(v=>Math.abs(v-value)));
  return value===0||Math.abs(value)<=scale*1e-5;
 });
 for(const {x,y} of verified){
  const ordinates=zeros.get(x)??new Set<number>();
  ordinates.add(y);zeros.set(x,ordinates);
 }
 let fn=zeros.size?(x:number,y:number)=>zeros.get(x)?.has(y)?0:source(x,y):source;
 function axis(low:number,high:number,step:number,count:number,key:'x'|'y'){
  const regular=Array.from({length:count+1},(_,i)=>low+i*step);
  if(!verified.length)return regular;
  const detail=verified.flatMap(point=>[point[key]-step/64,point[key],point[key]+step/64]);
  return [...new Set([...regular,...detail.filter(v=>v>low&&v<high)])].sort((a,b)=>a-b);
 }
 let xs=axis(bounds.left,bounds.right,dx,nx,'x'),ys=axis(bounds.bottom,bounds.top,dy,ny,'y');
 let values=ys.map(y=>xs.map(x=>fn(x,y)));
 const segments:[Point,Point][]=[];
 function crossing(a:Point,b:Point,va:number,vb:number):Point|null{
  if(!Number.isFinite(va)||!Number.isFinite(vb))return null;
  if(va===0)return a;if(vb===0)return b;
  let lo=a,hi=b,fl=va,point:Point=a,value=va;
  for(let k=0;k<28;k++){point=[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2];value=fn(...point);if(!Number.isFinite(value))return null;if(value===0)return point;if((fl<0)===(value<0)){lo=point;fl=value;}else hi=point;}
  // A sign change at a pole is not a zero. Require residual reduction.
  return Math.abs(value)<=Math.max(1e-10,Math.min(Math.abs(va),Math.abs(vb))*1e-5)?point:null;
 }
 const edgeHits=new Map<number,Point|null>();
 function singularCrossing(x:number,y:number,right:number,top:number,cornerValues:number[]):Point|null{
  // Four edge crossings can be two disjoint arcs or a genuine zero saddle.
  // A center sign cannot distinguish these. Locate a stationary point in
  // cell coordinates and require both its value and gradient to vanish.
  const width=right-x,height=top-y,h=1e-3,scale=Math.max(...cornerValues.map(Math.abs));
  const at=(u:number,v:number)=>fn(x+u*width,y+v*height);
  let u=.5,v=.5;
  for(let iteration=0;iteration<10;iteration++){
   const f=at(u,v),l=at(u-h,v),r=at(u+h,v),b=at(u,v-h),t=at(u,v+h);
   const lb=at(u-h,v-h),lt=at(u-h,v+h),rb=at(u+h,v-h),rt=at(u+h,v+h);
   if(![f,l,r,b,t,lb,lt,rb,rt].every(Number.isFinite))return null;
   const fx=(r-l)/(2*h),fy=(t-b)/(2*h),fxx=(r-2*f+l)/(h*h),fyy=(t-2*f+b)/(h*h),fxy=(rt-rb-lt+lb)/(4*h*h);
   const determinant=fxx*fyy-fxy*fxy;
   if(!(determinant<0))return null;
   const du=(fyy*fx-fxy*fy)/determinant,dv=(fxx*fy-fxy*fx)/determinant;
   if(Math.abs(f)<=scale*1e-12&&Math.hypot(fx,fy)<=scale*1e-7)return [x+u*width,y+v*height];
   u-=du;v-=dv;
   if(!(u>=0&&u<=1&&v>=0&&v<=1))return null;
  }
  return null;
 }
 function refine(a:Point,b:Point,depth:number){
  if(pixelScale&&depth<5){
   const [sx,sy]=pixelScale,dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*sy,length=Math.hypot(dx,dy);
   const radius=Math.min(2.5,length*.5);
   if(radius>curvePixelTolerance){
    const mid:Point=[(a[0]+b[0])/2,(a[1]+b[1])/2],value=fn(...mid);
    if(Number.isFinite(value)&&value!==0){
     const normal:Point=[-dy/(length*sx),dx/(length*sy)];
     const at=(distance:number):Point=>[mid[0]+distance*normal[0],mid[1]+distance*normal[1]];
     const probes=[at(-curvePixelTolerance),at(curvePixelTolerance)] as const,values=probes.map(p=>fn(...p));
     // Correct the chord only when a nearby crossing can be verified. This
     // leaves junctions and discontinuities to the underlying cell topology.
     if(values.every(v=>Number.isFinite(v)&&v!==0&&(v<0)===(value<0))){
      const candidates=[at(-radius),at(radius)] as const,extremes=candidates.map(p=>fn(...p));
      const opposite=extremes.map(v=>Number.isFinite(v)&&(v===0||(v<0)!==(value<0)));
      if(opposite[0]!==opposite[1]){
       const side=opposite[0]?0:1,point=crossing(probes[side],candidates[side],values[side],extremes[side]);
       if(point&&point[0]>=bounds.left&&point[0]<=bounds.right&&point[1]>=bounds.bottom&&point[1]<=bounds.top){
        refine(a,point,depth+1);refine(point,b,depth+1);return;
       }
      }
     }
    }
   }
  }
  segments.push([a,b]);
 }
 // A saddle close to a cell side can have two roots on that side even
 // though its endpoint signs agree. Split at verified singular coordinates
 // before marching, so those branches are represented by separate cells.
 // Bound additional knots independently of zoom and expression complexity.
 const singularities:Point[]=[];
 for(let j=0;j<ys.length-1&&singularities.length<64;j++)for(let i=0;i<xs.length-1&&singularities.length<64;i++){
  const v=[values[j][i],values[j][i+1],values[j+1][i+1],values[j+1][i]];
  if(v.some(n=>!Number.isFinite(n))||!v.some(n=>n<0)||!v.some(n=>n>=0))continue;
  const point=singularCrossing(xs[i],ys[j],xs[i+1],ys[j+1],v);
  if(point){
   for(const coordinate of [0,1] as const){const step=coordinate===0?dx:dy,knots=coordinate===0?xs:ys;
    point[coordinate]=knots.find(knot=>Math.abs(knot-point[coordinate])<step*1e-7)??singularities.find(p=>Math.abs(p[coordinate]-point[coordinate])<step*1e-7)?.[coordinate]??point[coordinate];
   }
   if(!singularities.some(p=>p[0]===point[0]&&p[1]===point[1]))singularities.push(point);
  }
 }
 if(singularities.length){
  for(const [x,y] of singularities){const ordinates=zeros.get(x)??new Set<number>();ordinates.add(y);zeros.set(x,ordinates);}
  const merge=(axis:number[],coordinate:0|1)=>[...new Set([...axis,...singularities.map(point=>point[coordinate])])].sort((a,b)=>a-b);
  fn=(x:number,y:number)=>zeros.get(x)?.has(y)?0:source(x,y);
  xs=merge(xs,0);ys=merge(ys,1);values=ys.map(y=>xs.map(x=>fn(x,y)));
 }
 for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
  const x=xs[i],y=ys[j],right=xs[i+1],top=ys[j+1],points:Point[]=[[x,y],[right,y],[right,top],[x,top]],v=[values[j][i],values[j][i+1],values[j+1][i+1],values[j+1][i]];
  if(v.some(n=>!Number.isFinite(n))||v.every(n=>n===0))continue;
  const edgeKey=2*(j*xs.length+i);
  const keys=[edgeKey,edgeKey+3,edgeKey+2*xs.length,edgeKey+1];
  const edges=points.map((a,k)=>{
   const n=(k+1)%4;
   if((v[k]<0)===(v[n]<0))return null;
   const key=keys[k];
   if(!edgeHits.has(key))edgeHits.set(key,crossing(a,points[n],v[k],v[n]));
   return edgeHits.get(key)??null;
  }),active=edges.flatMap((point,k)=>point?[k]:[]);
  const vertexJunction=singularities.find(([sx,sy])=>(sx===x||sx===right)&&(sy===y||sy===top));
  if(vertexJunction){
   for(const point of edges)if(point&&(point[0]!==vertexJunction[0]||point[1]!==vertexJunction[1]))refine(point,vertexJunction,0);
   continue;
  }
  const add=(a:number,b:number)=>{
   const pa=edges[a],pb=edges[b];
   if(pa&&pb&&(pa[0]!==pb[0]||pa[1]!==pb[1]))refine(pa,pb,0);
  };
  if(active.length===2)add(active[0],active[1]);
  else if(active.length===4){
   const junction=singularCrossing(x,y,right,top,v);
   if(junction){for(const point of edges)if(point&&(point[0]!==junction[0]||point[1]!==junction[1]))refine(point,junction,0);continue;}
   const center=fn(x/2+right/2,y/2+top/2);if(!Number.isFinite(center))continue;if((center<0)===(v[0]<0)){add(0,1);add(2,3);}else{add(0,3);add(1,2);}
  }
 }
 return segments;
}

export function contourPaths(source:Residual,bounds:ContourBounds,pixelScale:Point,anchors?:readonly {x:number;y:number}[]):Point[][]{
 if(source.zeroContours)return source.zeroContours.flatMap(fn=>contourPaths(fn,bounds,pixelScale,anchors));
 const segments=contourSegments(source,bounds,Math.ceil((bounds.right-bounds.left)*pixelScale[0]/7),
  Math.ceil((bounds.top-bounds.bottom)*pixelScale[1]/7),anchors,pixelScale);
 type Node={point:Point;edges:number[]};
 const nodes=new Map<string,Node>();
 const edges=segments.map((segment,index)=>segment.map(point=>{
  const key=point.join(',');
  let node=nodes.get(key);
  if(!node){node={point,edges:[]};nodes.set(key,node);}
  node.edges.push(index);return node;
 }));
 const visited=new Uint8Array(edges.length),paths:Point[][]=[];
 function walk(from:Node,edge:number){
  const path=[from.point];let node=from;
  while(!visited[edge]){
   visited[edge]=1;
   node=edges[edge][0]===node?edges[edge][1]:edges[edge][0];
   path.push(node.point);
   if(node.edges.length!==2)break;
   edge=node.edges.find(index=>index!==edge)!;
  }
  paths.push(path);
 }
 for(const node of nodes.values())if(node.edges.length!==2)for(const edge of node.edges)if(!visited[edge])walk(node,edge);
 for(let i=0;i<edges.length;i++)if(!visited[i])walk(edges[i][0],i);
 return paths;
}
