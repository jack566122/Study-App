import {Fragment} from 'react';
import {restoreInverseFunctionNames} from '../expression';
import type {TransformResult} from '../transformModel';
import {EquationMath} from './EquationMath';

/** Distribution notation is deliberately scoped to the transform result UI. */
export function TransformFormula({result,variable,name}:{result:TransformResult;variable:string;name:string}){
 const display=(text:string)=>restoreInverseFunctionNames(text).replace(/\bx\b/g,variable).replace(/\blog\(/g,'ln(').replace(/\bstep\(/g,'u(');
 const distribution=result.distribution!;
 const terms=[];
 if(distribution.regularExpression!=='0')terms.push(<EquationMath text={display(distribution.regularExpression)} named/>);
 for(const atom of distribution.impulses)terms.push(<span className="transform-distribution-term">
  {atom.weight!=='1'&&<><span>(</span><EquationMath text={atom.weight} named/><span>)</span></>}
  <span>δ</span>{atom.order>0&&<sup>{atom.order<3?'′'.repeat(atom.order):`(${atom.order})`}</sup>}<span>(</span>
  <EquationMath text={atom.location==='0'?variable:`${variable}-(${atom.location})`} named/><span>)</span>
 </span>);
 for(const pv of distribution.principalValues)terms.push(<span className="transform-distribution-term">PV[<EquationMath text={display(pv.expression)} named/>]</span>);
 return <><EquationMath text={`${name}(${variable})=`} named/>{terms.length?terms.map((term,index)=><Fragment key={index}>{index?' + ':null}{term}</Fragment>):'0'}</>;
}
