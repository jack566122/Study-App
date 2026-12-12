import nerdamer from 'nerdamer';
import 'nerdamer/Calculus';
import {casSource} from './plotAnalysis';
import {exactScalar,exactText} from './complexExact';
// Preserve decimal/scientific literals before the CAS approximate rationalizer.
export function exactCasSource(source:string){
 return casSource(source).replace(/(?<![\p{L}\p{N}_])(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/giu,literal=>{
  const rational=exactScalar(literal);if(!rational)throw Error('Exact literal budget exceeded');
  return '('+exactText(rational)+')';
 });
}
export function polynomialPrimitive(source:string,variable:string){
 const f=nerdamer(exactCasSource(source));if(!(f as any).symbol.isPoly(true))return;
 const primitive=nerdamer.integrate(f,variable).text('fractions');
 if(nerdamer(`(${nerdamer.diff(primitive,variable).text('fractions')})-(${f.text('fractions')})`).expand().text('fractions')!=='0')return;
 return primitive;
}
export function polynomialPotential(field:string[]){
 // A global polynomial potential avoids the holes/branch cuts of a merely
 // locally curl-free field (whose closed integral need not vanish).
 if(!field.every(s=>(nerdamer(exactCasSource(s)) as any).symbol.isPoly(true)))return;
 let potential='0';const variables=['x','y','z'];
 for(let i=0;i<3;i++){
  const residual=nerdamer(`(${exactCasSource(field[i])})-(${nerdamer.diff(potential,variables[i]).text('fractions')})`).expand().text('fractions');
  const primitive=polynomialPrimitive(residual,variables[i]);if(primitive===undefined)return;
  potential=nerdamer(`(${potential})+(${primitive})`).expand().text('fractions');
 }
 if(variables.every((v,i)=>nerdamer(`(${nerdamer.diff(potential,v).text('fractions')})-(${exactCasSource(field[i])})`).expand().text('fractions')==='0'))return potential;
}
export function endpointDifference(primitive:string,variable:string,lower:string,upper:string){
 return nerdamer(`(${nerdamer(primitive).sub(variable,exactCasSource(upper)).text('fractions')})-(${nerdamer(primitive).sub(variable,exactCasSource(lower)).text('fractions')})`).expand().text('fractions');
}
