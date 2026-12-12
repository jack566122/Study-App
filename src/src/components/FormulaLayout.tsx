import {Fragment,type ReactNode} from 'react';
import type {Formula} from '../model';
import {Radical} from './Radical';
import {MathText} from './MathText';

export function FormulaLayout({formula:f,renderChild,sequence=false}:{formula:Exclude<Formula,{kind:'slot'}>;renderChild:(node:Formula,index:number)=>ReactNode;sequence?:boolean}){
  const child=(i:number)=>renderChild(f.children[i],i);
  if(f.kind==='fraction')return <span className="formula-fraction"><span>{child(0)}</span><span>{child(1)}</span></span>;
  if(f.kind==='root')return <Radical>{child(0)}</Radical>;
  if(f.kind==='indefinite')return <span className="formula-integral"><b className="key-integral">∫</b>{child(0)}<span>d{child(1)}</span></span>;
  if(f.kind==='logbase')return <span className="formula-logbase"><span>log<sub>{child(0)}</sub></span><span>({child(1)})</span></span>;
  if(f.kind==='derivative')return <span className="formula-derivative"><span className="derivative-symbol"><span>d</span><span>d{child(1)}</span></span>{child(0)}</span>;
  if(f.kind==='abs')return <span className="formula-absolute"><span className="absolute-bar" aria-hidden="true"/>{child(0)}<span className="absolute-bar" aria-hidden="true"/></span>;
  if(f.kind==='power')return <span className="formula-power">{child(0)}<sup>{child(1)}</sup></span>;
  if(f.kind==='integral'||f.kind==='sum')return <span className="formula-integral"><span className="limit-symbol"><small>{child(1)}</small><b>{f.kind==='integral'?'∫':'∑'}</b><small>{sequence&&f.kind==='sum'&&'n='}{child(0)}</small></span>{child(2)}<em>{f.kind==='integral'?'dx':''}</em></span>;
  if(f.kind==='matrix')return <span className="formula-matrix"><span>{child(0)}{child(1)}</span><span>{child(2)}{child(3)}</span></span>;
  return <span className="formula-row">{f.children.map((_,i)=><Fragment key={i}>{child(i)}</Fragment>)}</span>;
}

export function FormulaNotation({formula,sequence=false}:{formula:Formula;sequence?:boolean}){
 return formula.kind==='slot'?<span className="formula-glyphs"><MathText text={formula.value}/></span>:
  <FormulaLayout formula={formula} renderChild={child=><FormulaNotation formula={child} sequence={sequence}/>} sequence={sequence}/>;
}
