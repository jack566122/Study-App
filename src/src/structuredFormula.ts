import {expressionTokens} from './expression';
import {displayPrecedence,parseDisplayExpression,type DisplayNode} from './expressionDisplay';
import {slot,type Formula} from './model';

// Preserve differential symbols as editable text while formatting the surrounding powers.
function tokensForPart(part:string,protectedNames:readonly string[],extraFunctions:readonly string[]){
 const derivativePattern=String.raw`\p{L}+(?:['′″]+|\^\(\d+\)\(\))`;
 const names=protectedNames.filter(name=>/^\p{L}[\p{L}\p{N}_]+$/u.test(name)).sort((a,b)=>b.length-a.length);
 const namedPattern=names.length?`|(?<![\\p{L}_])(?:${names.join('|')})(?![\\p{L}\\p{N}_])`:'';
 const pattern=new RegExp(`(${derivativePattern}${namedPattern})`,'gu');
 const pieces=part.split(pattern),protectedAtoms=pieces.filter((_,i)=>i%2===1);
 if(!protectedAtoms.length)return {tokens:expressionTokens(part,extraFunctions),protectedAtoms};
 let index=0;
 const tokens=pieces.flatMap((text,i)=>i%2?[`protected_${index++}`]:text.trim()?expressionTokens(text,extraFunctions):[]);
 return {tokens,protectedAtoms};
}

/** Reopens an existing expression using the same editable templates as the keyboard. */
export function structuredFormula(source:string,protectedNames:readonly string[]=[],extraFunctions:readonly string[]=[]):Formula{
 if(!/[\^/²³|]|(?:sqrt|abs|sum|exp|pow)\s*\(/.test(source))return slot(source);
 try{
  const parts=source.split(/(<=|>=|!=|[=＝<>≤≥≠])/u);
  const nodes=parts.map((part,i)=>{
   if(i%2||!part.trim())return part;
   if(!/\bsum\(/.test(part)){
    const {tokens,protectedAtoms}=tokensForPart(part,protectedNames,extraFunctions);
    const node=parseDisplayExpression(tokens,protectedAtoms.length>0,extraFunctions);
    function restore(value:DisplayNode):void{
     if(value.kind==='atom'&&value.text.startsWith('protected_'))value.text=protectedAtoms[Number(value.text.slice(10))]??value.text;
     else if(value.kind==='binary'){restore(value.left);restore(value.right);}
     else if(value.kind==='call')value.args.forEach(restore);
     else if(value.kind==='negative'||value.kind==='factorial')restore(value.child);
    }
    if(protectedAtoms.length)restore(node);
    return node;
   }
   const terms=part.split(/(\bsum(?=\())/g);
   return parseDisplayExpression(terms.flatMap(term=>term==='sum'?['sum']:term.trim()?expressionTokens(term,extraFunctions):[]),false,extraFunctions);
  });
  const children:Formula[]=[];
  function add(target:Formula[],item:Formula){
   const last=target.at(-1);
   if(item.kind==='slot'&&last?.kind==='slot')last.value+=item.value;
   else target.push(item);
  }
  function group(items:Formula[]):Formula{
   if(items.length===1&&items[0].kind==='slot')return items[0];
   return {kind:'row',children:items[0]?.kind==='slot'?[...items,...(items.at(-1)?.kind==='slot'?[]:[slot('')])]:[slot(''),...items,...(items.at(-1)?.kind==='slot'?[]:[slot('')])]};
  }
  function write(value:DisplayNode,target:Formula[],minimum=0){
   const parens=displayPrecedence(value)<minimum;
   if(parens)add(target,slot('('));
   if(value.kind==='atom')add(target,slot(value.text));
   else if(value.kind==='negative'){add(target,slot('-'));write(value.child,target,3);}
   else if(value.kind==='factorial'){write(value.child,target,5);add(target,slot('!'));}
   else if(value.kind==='call'){
    if(value.args.length===1&&(value.text==='sqrt'||value.text==='abs'))add(target,{kind:value.text==='sqrt'?'root':'abs',children:[convert(value.args[0])]});
    else if(value.text==='exp'&&value.args.length===1)add(target,{kind:'power',children:[slot('e'),convert(value.args[0])]});
    else if(value.text==='pow'&&value.args.length===2)add(target,{kind:'power',children:value.args.map(convert)});
    else if(value.text==='sum'&&value.args.length===3)add(target,{kind:'sum',children:value.args.map(convert)});
    else{
     add(target,slot(value.text+'('));
     value.args.forEach((arg,i)=>{if(i)add(target,slot(','));write(arg,target);});
     add(target,slot(')'));
    }
   }else if(value.text==='^'||value.text==='/')add(target,{kind:value.text==='^'?'power':'fraction',children:[convert(value.left),convert(value.right)]});
   else{
    const level=displayPrecedence(value);
    write(value.left,target,level);
    add(target,slot(value.text));
    write(value.right,target,level+Number(value.text==='-'));
   }
   if(parens)add(target,slot(')'));
  }
  function convert(value:DisplayNode){const items:Formula[]=[];write(value,items);return group(items);}
  for(const node of nodes)if(typeof node==='string')add(children,slot(node));else write(node,children);
  return group(children);
 }catch{return slot(source);}
}
