import { flattenFormula,slot,template,type Formula } from './model';

export type EditorSelection={path:number[];start:number;end:number};
export type EditorState={formula:Formula;selection:EditorSelection};
export function formulaAt(root:Formula,path:number[]):Formula{let node=root;for(const index of path){if(node.kind==='slot'||!node.children[index])throw Error('公式光标位置无效');node=node.children[index];}return node;}
function replaced(root:Formula,path:number[],value:Formula):Formula{if(!path.length)return value;const clone=structuredClone(root),parent=formulaAt(clone,path.slice(0,-1));if(parent.kind!=='slot')parent.children[path.at(-1)!]=value;return clone;}
export function formulaLeaves(root:Formula,path:number[]=[]):{path:number[];value:string}[]{return root.kind==='slot'?[{path,value:root.value}]:root.children.flatMap((child,i)=>formulaLeaves(child,[...path,i]));}
function equalPath(a:number[],b:number[]){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
function stateAt(formula:Formula,path:number[],position:number):EditorState{return {formula,selection:{path,start:position,end:position}};}
// A row only needs one text slot between templates. Keep the caret at the same
// character boundary when a deletion or insertion makes two slots adjacent.
function compactRows(state:EditorState):EditorState{
 let {formula,selection}=state;
 for(let depth=selection.path.length-1;depth>=0;depth--){
  const path=selection.path.slice(0,depth),row=formulaAt(formula,path);
  if(row.kind!=='row')continue;
  const index=selection.path[depth],children:Formula[]=[];
  let next=selection;
  row.children.forEach((child,i)=>{
   const left=children.at(-1),join=child.kind==='slot'&&left?.kind==='slot';
   if(i===index){
    const offset=join?left.value.length:0;
    next={path:[...path,children.length-Number(join),...selection.path.slice(depth+1)],start:selection.start+offset,end:selection.end+offset};
   }
   if(join)children[children.length-1]=slot(left.value+child.value);
   else children.push(child);
  });
  if(children.length===1&&children[0].kind==='slot'){
   formula=replaced(formula,path,children[0]);selection={...next,path};
  }else if(children.length!==row.children.length){
   formula=replaced(formula,path,{kind:'row',children});selection=next;
  }
 }
 return {formula,selection};
}
export function replaceEditorSlot(state:EditorState,value:string):EditorState{const old=formulaAt(state.formula,state.selection.path),formula=replaced(state.formula,state.selection.path,slot(value)),next={...state,formula};return old.kind==='slot'&&value.length<old.value.length?compactRows(removeEmptyTemplates(next)):next;}
function removeEmptyTemplates(state:EditorState):EditorState{
 for(let length=state.selection.path.length-1;length>=0;length--){
  const path=state.selection.path.slice(0,length),node=formulaAt(state.formula,path);if(node.kind==='slot'||node.kind==='row')continue;
  const empty=formulaLeaves(node).every(leaf=>!leaf.value.trim());
  if(!empty&&!(node.kind==='power'&&!flattenFormula(node.children[1]).trim()))continue;
  const replacement=empty?slot(''):node.children[0],formula=replaced(state.formula,path,replacement),last=formulaLeaves(replacement,path).at(-1)!;
  return removeEmptyTemplates(stateAt(formula,last.path,last.value.length));
 }
 return state;
}
function afterNode(state:EditorState,path:number[]):EditorState{
 const parentPath=path.slice(0,-1),parent=path.length?formulaAt(state.formula,parentPath):null,index=path.at(-1)??0;
 if(parent?.kind==='row'){
  if(parent.children[index+1]?.kind==='slot')return stateAt(state.formula,[...parentPath,index+1],0);
  const formula=structuredClone(state.formula),row=formulaAt(formula,parentPath);if(row.kind!=='slot')row.children.splice(index+1,0,slot(''));return stateAt(formula,[...parentPath,index+1],0);
 }
 const node=formulaAt(state.formula,path),formula=replaced(state.formula,path,{kind:'row',children:[node,slot('')]});return stateAt(formula,[...path,1],0);
}
function exitCompletedTemplate(state:EditorState,text:string):EditorState{
 if(!/^[+\-*/=<>≤≥]/.test(text))return state;const leaf=formulaAt(state.formula,state.selection.path);if(leaf.kind!=='slot'||state.selection.end!==leaf.value.length)return state;
 for(let length=state.selection.path.length-1;length>=0;length--){const path=state.selection.path.slice(0,length),node=formulaAt(state.formula,path);
  if(node.kind==='root')return state;
  if(node.kind!=='power'&&!(node.kind==='abs'&&/^[=<>≤≥]/.test(text)))continue;
  const childIndex=state.selection.path[length];if(node.kind==='power'&&childIndex!==1&&!(childIndex===0&&flattenFormula(node.children[1])==='2'))continue;
  const content=node.kind==='power'?node.children[childIndex]:node.children[0],leaves=formulaLeaves(content,[...path,childIndex]),last=leaves.at(-1);
  if(!last||!equalPath(last.path,state.selection.path))continue;
  const expression=flattenFormula(content),balance=Array.from(expression).reduce((n,c)=>n+(c==='('?1:c===')'?-1:0),0);
  if(expression.trim()&&balance===0&&!/[+\-*/^(]\s*$/.test(expression))return afterNode(state,path);
 }
 return state;
}
export function insertEditorText(original:EditorState,input:string):EditorState{
 const text=input.replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-'),state=exitCompletedTemplate(original,text),{path,start,end}=state.selection,node=formulaAt(state.formula,path);if(node.kind!=='slot')return state;
 if(text===')'&&start===end&&node.value[start]===')')return stateAt(state.formula,path,start+1);
 const value=node.value.slice(0,start)+text+node.value.slice(end),position=start+text.length-(text.endsWith('()')?1:0);return stateAt(replaced(state.formula,path,slot(value)),path,position);
}
function trailingAtom(text:string,scientific:boolean):{prefix:string;atom:string}{
 if(text.endsWith(')')){let balance=0;for(let i=text.length-1;i>=0;i--){if(text[i]===')')balance++;if(text[i]==='(')balance--;if(balance===0){let start=i;while(start>0&&/[a-zA-Z]/.test(text[start-1]))start--;return {prefix:text.slice(0,start),atom:text.slice(start)};}}}
 const match=text.match(scientific?/(?:\d*\.?\d+(?:[eE][+-]?\d+)?|Ans|pi|\p{L})$/iu:/(?:\d*\.?\d+(?:[eE][+-]?\d+)?|\p{L})$/u);if(match)return {prefix:text.slice(0,-match[0].length),atom:match[0]};return {prefix:text,atom:''};
}
export function insertEditorTemplate(state:EditorState,name:string,scientific=false):EditorState{
 const {path,start,end}=state.selection,leaf=formulaAt(state.formula,path);if(leaf.kind!=='slot')return state;
 const exponential=name==='exponential';
 const selected=leaf.value.slice(start,end),before=leaf.value.slice(0,start),after=leaf.value.slice(end),part=name==='xsquare'?{prefix:before,atom:'x'}:selected||exponential?{prefix:before,atom:selected}:name==='derivative'?{prefix:'',atom:before}:trailingAtom(before,scientific);
 const square=['square','boxsquare','xsquare'].includes(name),box=['boxsquare','boxpower'].includes(name),kind=square||name==='boxpower'||exponential?'power':name==='sequence-sum'?'sum':name,node=template(kind);if(node.kind==='slot')return insertEditorText(state,name);
 let child=0;
 if(kind==='power'){node.children=exponential?[slot('e'),slot(part.atom)]:[slot(part.atom||(box?'':'x')),slot(square?'2':'')];child=box&&!part.atom?0:1;}
 else if(kind==='logbase'){node.children=[slot(''),slot(part.atom)];}
 else if(kind==='derivative'){node.children=[slot(part.atom),slot('x')];}
 else if(kind==='fraction'){node.children=[slot(part.atom),slot('')];child=part.atom?1:0;}
 else if(kind==='root'||kind==='abs'){node.children=[slot(part.atom)];}
 else if(name==='sequence-sum'){node.children=[slot('1'),slot('n'),slot(part.atom||'n')];child=2;}
 const nodes:Formula[]=[slot(part.prefix),node,slot(after)],parentPath=path.slice(0,-1),parent=path.length?formulaAt(state.formula,parentPath):null;
 let formula:Formula,nodePath:number[],tailPath:number[];
 if(parent?.kind==='row'){
  formula=structuredClone(state.formula);const row=formulaAt(formula,parentPath),index=path.at(-1)!;if(row.kind!=='slot')row.children.splice(index,1,...nodes);nodePath=[...parentPath,index+1];tailPath=[...parentPath,index+2];
 }else{formula=replaced(state.formula,path,{kind:'row',children:nodes});nodePath=[...path,1];tailPath=[...path,2];}
 if(square&&!(box&&!part.atom))return compactRows(stateAt(formula,tailPath,0));
 const target=[...nodePath,child],targetNode=formulaAt(formula,target);return compactRows({formula,selection:{path:target,start:0,end:targetNode.kind==='slot'?targetNode.value.length:0}});
}
export function moveEditorCursor(state:EditorState,direction:'left'|'right'):EditorState{
 const {path,start,end}=state.selection,node=formulaAt(state.formula,path);if(node.kind!=='slot')return state;
 if(start!==end)return stateAt(state.formula,path,direction==='left'?start:end);
 if(direction==='left'&&start>0)return stateAt(state.formula,path,start-1);
 if(direction==='right'&&end<node.value.length)return stateAt(state.formula,path,end+1);
 const leaves=formulaLeaves(state.formula),index=leaves.findIndex(leaf=>equalPath(leaf.path,path)),next=leaves[index+(direction==='left'?-1:1)];if(!next)return state;return stateAt(state.formula,next.path,direction==='left'?next.value.length:0);
}
function deleteBackward(state:EditorState):EditorState{
 const cleaned=removeEmptyTemplates(state);if(cleaned!==state)return cleaned;
 const {path,start,end}=state.selection,node=formulaAt(state.formula,path);if(node.kind!=='slot')return state;
 if(start!==end||start>0){const from=start===end?start-1:start;return removeEmptyTemplates(stateAt(replaced(state.formula,path,slot(node.value.slice(0,from)+node.value.slice(end))),path,from));}
 const moved=moveEditorCursor(state,'left');if(equalPath(moved.selection.path,path))return state;const normalized=removeEmptyTemplates(moved);if(normalized!==moved)return normalized;return moved.selection.start>0?deleteBackward(moved):moved;
}
export function deleteEditorBackward(state:EditorState):EditorState{return compactRows(deleteBackward(state));}
