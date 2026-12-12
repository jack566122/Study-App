import {geometryInformation} from './geometryInformation';
import {isGeometryPoint,type GeometryObject} from './geometryUi';
import type {GeometryShape} from './geometryRuntime';
import type {Point3} from './plotRuntime';
import {slot,type Formula} from './model';
export const informationFunctions=['S','C','L','X','Y','Z','K'] as const;
export const informationReferenceNames=(source:string)=>Array.from(source.matchAll(/[SCLXYZK][(（]([^()（）]*)[)）]/g),match=>match[1].split(/[,，]/).map(name=>name.trim())).flat();
type Metric=typeof informationFunctions[number];
type Reference={kind:'object';id:string}|{kind:'points';ids:string[]};
type Node={kind:'number';value:number;label?:string}|{kind:'metric';name:Metric;ref:Reference;argument:string}|{kind:'unary';sign:number;child:Node}|{kind:'binary';op:string;left:Node;right:Node};
export type InformationExpression={source:string;tree:Node;references:string[]};
export type InformationValue={value:number;approximate:boolean};
const normalize=(source:string)=>source.replace(/[（]/g,'(').replace(/[）]/g,')').replace(/[，]/g,',').replace(/[＋]/g,'+').replace(/[－−–]/g,'-').replace(/[×·]/g,'*').replace(/[÷]/g,'/').replace(/²/g,'^2').replace(/³/g,'^3');
function bindReference(source:string,objects:GeometryObject[]):Reference{
 const token=source.trim();if(!token||/[()+*/^]/.test(token))throw Error('度量函数内请填写点名、端点组合或元素编号。');
 if(/^#?\d+$/.test(token)){
  const matches=objects.filter(o=>o.serial===Number(token.replace('#','')));if(matches.length!==1)throw Error(`找不到唯一的元素编号 ${token}。`);return {kind:'object',id:matches[0].id};
 }
 const exact=objects.filter(o=>o.name===token);if(exact.length>1)throw Error('名称不唯一，请使用元素编号。');if(exact.length===1)return {kind:'object',id:exact[0].id};
 const points=objects.filter(isGeometryPoint),matches:string[][]=[];let attempts=0;
 function split(rest:string,ids:string[]){
  if(++attempts>1024)throw Error('点名组合过于复杂，请用逗号分隔点名或选择图形。');
  if(matches.length>1)return;if(!rest){matches.push(ids);return;}if(ids.length>=30)return;
  for(const point of points)if(rest.startsWith(point.name))split(rest.slice(point.name.length),[...ids,point.id]);
 }
 if(token.includes(',')){
  const ids=token.split(',').map(name=>{const hits=points.filter(p=>p.name===name.trim());if(hits.length!==1)throw Error('请使用唯一的点名。');return hits[0].id;});return {kind:'points',ids};
 }
 split(token,[]);if(matches.length!==1)throw Error(matches.length?'点名组合存在歧义，请用逗号分隔点名或选择图形。':`找不到图形或点名 ${token}。`);
 return {kind:'points',ids:matches[0]};
}
/** Restricted arithmetic grammar: no JS evaluation, mutable name lookup or raw
 * source substitution. Metric operands bind source identities exactly once. */
export function compileInformationExpression(source:string,objects:GeometryObject[],previous?:InformationExpression):InformationExpression{
 if(source.length>2048)throw Error('信息算式过长。');const text=normalize(source);let pos=0,nodes=0,depth=0;const references=new Set<string>();
 const savedReferences=new Map<string,Reference>();
 function remember(n:Node){if(n.kind==='metric')savedReferences.set(n.argument,n.ref);else if(n.kind==='binary'){remember(n.left);remember(n.right);}else if(n.kind==='unary')remember(n.child);}
 if(previous)remember(previous.tree);
 const skip=()=>{while(/\s/.test(text[pos]??'')&&pos<text.length)pos++;};
 const node=<T extends Node>(value:T):Node=>{if(++nodes>256)throw Error('信息算式过于复杂。');return value;};
 function atom():Node{
  skip();if(++depth>40)throw Error('括号嵌套过深。');let result:Node;
  if(text[pos]==='('){pos++;result=sum();skip();if(text[pos++]!==')')throw Error('请补全右括号。');}
  else{
   const number=text.slice(pos).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/);
   if(number){pos+=number[0].length;result=node({kind:'number',value:Number(number[0])});}
   else if(text.slice(pos,pos+2)==='pi'||text[pos]==='π'){pos+=text[pos]==='π'?1:2;result=node({kind:'number',value:Math.PI,label:'π'});}
   else{
    const name=text[pos++] as Metric;skip();if(!(informationFunctions as readonly string[]).includes(name)||text[pos++]!=='(')throw Error('请使用 S、C、L、X、Y、Z 或 K 度量函数。');
    const start=pos;while(pos<text.length&&text[pos]!==')'){if(text[pos]==='(')throw Error('度量函数的括号内只能填写图形引用。');pos++;}if(pos===text.length)throw Error('请补全度量函数的右括号。');
    const argument=text.slice(start,pos++).trim(),ref=savedReferences.get(argument)??bindReference(argument,objects);(ref.kind==='object'?[ref.id]:ref.ids).forEach(id=>references.add(id));result=node({kind:'metric',name,ref,argument});
   }
  }
  depth--;return result;
 }
 function power():Node{let left=atom();skip();if(text[pos]==='^'){pos++;left=node({kind:'binary',op:'^',left,right:unary()});}return left;}
 function unary():Node{skip();if(text[pos]==='+'||text[pos]==='-'){const sign=text[pos++]==='-'?-1:1;return node({kind:'unary',sign,child:unary()});}return power();}
 function product():Node{let left=unary();for(;;){skip();const char=text[pos];if(char==='*'||char==='/'){pos++;left=node({kind:'binary',op:char,left,right:unary()});}else if(char==='('||char==='π'||/[A-Za-z]/.test(char??''))left=node({kind:'binary',op:'*',left,right:unary()});else return left;}}
 function sum():Node{let left=product();for(;;){skip();const char=text[pos];if(char!=='+'&&char!=='-')return left;pos++;left=node({kind:'binary',op:char,left,right:product()});}}
 if(!text.trim())throw Error('请输入信息算式。');const tree=sum();skip();if(pos!==text.length)throw Error('算式中有无法识别的内容。');return {source,tree,references:[...references]};
}
/** Reuse the shared fraction/power layout without treating X(A) as X × A. */
export function informationExpressionFormula(expression:InformationExpression):Formula{
 const precedence=(n:Node):number=>n.kind==='binary'?(n.op==='^'?4:['*','/'].includes(n.op)?2:1):n.kind==='unary'?3:5;
 function write(n:Node,minimum=0):Formula{
  let formula:Formula;
  if(n.kind==='number')formula=slot(n.label??String(n.value));
  else if(n.kind==='metric')formula=slot(`${n.name}(${n.argument})`);
  else if(n.kind==='unary')formula={kind:'row',children:[slot(n.sign<0?'−':'+'),write(n.child,3)]};
  else if(n.op==='/')formula={kind:'fraction',children:[write(n.left),write(n.right)]};
  else if(n.op==='^')formula={kind:'power',children:[write(n.left,5),write(n.right)]};
  else formula={kind:'row',children:[write(n.left,precedence(n)),slot(n.op==='*'?'×':n.op==='-'?'−':'+'),write(n.right,precedence(n)+Number(n.op==='-'))]};
  return precedence(n)<minimum?{kind:'row',children:[slot('('),formula,slot(')')]}:formula;
 }
 return write(expression.tree);
}
const distance=(a:Point3,b:Point3)=>Math.hypot(...a.map((v,i)=>v-b[i]));
function metricValue(name:Metric,ref:Reference,shapes:ReadonlyMap<string,GeometryShape>,objects:GeometryObject[]):InformationValue{
 const get=(id:string)=>{const object=objects.find(o=>o.id===id);if(!object)throw Error('引用的元素已删除或不存在。');const shape=shapes.get(id);if(!shape)throw Error('引用的几何对象当前不可用。');return {object,shape};};
 let shape:GeometryShape,object:GeometryObject;
 if(ref.kind==='object')({object,shape}=get(ref.id));
 else{
  if(new Set(ref.ids).size!==ref.ids.length)throw Error('点名组合不能重复。');const points=ref.ids.map(id=>{const p=get(id).shape.point;if(!p)throw Error('此处需要点。');return p;});
  if(!points.length)throw Error('缺少点。');
  if(points.length===1){const p=get(ref.ids[0]);object=p.object;shape=p.shape;}
  else{object={...get(ref.ids[0]).object,type:points.length===2?'线段':'多边形'};shape={center:points.reduce((s,p)=>s.map((v,i)=>v+p[i]/points.length) as Point3,[0,0,0] as Point3),paths:[{points,closed:points.length>2}]};}
 }
 if(['X','Y','Z'].includes(name)){if(!shape.point)throw Error(`${name} 只能引用一个点。`);return {value:shape.point['XYZ'.indexOf(name)],approximate:false};}
 if(name==='K'){
  const path=shape.paths[0];if(shape.paths.length!==1||!path||path.curve||path.points.length!==2)throw Error('斜率需要直线、射线、线段或两个端点。');
  const [a,b]=path.points,length=distance(a,b);if(Math.abs(b[2]-a[2])>Number.EPSILON*8*length)throw Error('空间直线没有唯一的二维斜率。');const dx=b[0]-a[0];if(dx===0||Math.abs(dx)<Number.EPSILON*8*length)throw Error('竖直线的斜率未定义。');return {value:(b[1]-a[1])/dx,approximate:false};
 }
 const path=shape.paths[0],closed=shape.paths.length===1&&!!path?.closed;
 if(name==='L'&&(shape.infinite||!path||closed||shape.point||object.type==='函数 / 方程'&&!path.curve))throw Error('L 只能引用有限线段或曲线段；闭合图形请用 S 求周长。');
 if((name==='S'||name==='C')&&!closed)throw Error(name==='C'?'面积需要闭合图形或至少三个点。':'周长需要闭合图形。');
 const key=name==='L'?'length':name==='S'?'perimeter':'area',row=geometryInformation(object,shape).find(row=>row.key===key);
 if(row?.numeric===undefined)throw Error(name==='C'?'当前边界无法可靠确定面积。':'当前对象无法可靠确定长度。');
 return {value:row.numeric,approximate:row.value.startsWith('≈')};
}
export function evaluateInformationExpression(expression:InformationExpression,shapes:ReadonlyMap<string,GeometryShape>,objects:GeometryObject[]):InformationValue{
 const finite=(result:InformationValue)=>{if(!Number.isFinite(result.value))throw Error('计算结果溢出或无定义。');return result;};
 function evaluate(node:Node):InformationValue{
  if(node.kind==='number')return finite({value:node.value,approximate:false});
  if(node.kind==='metric')return finite(metricValue(node.name,node.ref,shapes,objects));
  if(node.kind==='unary'){const v=evaluate(node.child);return finite({...v,value:v.value*node.sign});}
  const a=evaluate(node.left),b=evaluate(node.right);if(node.op==='/'&&b.value===0)throw Error('除数为零，暂无法计算。');
  const value=node.op==='+'?a.value+b.value:node.op==='-'?a.value-b.value:node.op==='*'?a.value*b.value:node.op==='/'?a.value/b.value:a.value**b.value;
  return finite({value,approximate:a.approximate||b.approximate});
 }
 return evaluate(expression.tree);
}
export function insertInformationReference(source:string,serial:number,defaultMetric:string){
 const reference='#'+serial,empty=/([SCLXYZK])\(\s*\)/.exec(source);
 if(empty)return source.slice(0,empty.index)+`${empty[1]}(${reference})`+source.slice(empty.index+empty[0].length);
 return source+(source.trim()&&!/[+\-*/^(]\s*$/.test(source)?'+':'')+`${defaultMetric}(${reference})`;
}
