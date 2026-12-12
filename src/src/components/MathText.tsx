import {Fragment} from 'react';
import {functionNames} from '../expression';
const names=[...functionNames,'pi','Ans','rad'].sort((a,b)=>b.length-a.length);
// Presentation only: known function names stay upright; variable glyphs share
// the same italic face throughout previews, labels and editable templates.
export function MathText({ text }: { text: string }) {
 const parts=[];let at=0;
 while(at<text.length){
  const name=names.find(name=>text.startsWith(name,at));
  if(name){parts.push(<span className="math-upright" key={at}>{name}</span>);at+=name.length;continue;}
  const character=String.fromCodePoint(text.codePointAt(at)!);
  parts.push(/^[A-Za-z\p{Script=Greek}]$/u.test(character)&&!/[eiπ]/.test(character)?<span key={at} className="math-variable">{character}</span>:<Fragment key={at}>{character}</Fragment>);at+=character.length;
 }
 return <>{parts}</>;
}
