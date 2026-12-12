import {restoreInverseFunctionNames} from './expression';
import type {TaylorKernel} from './expansionModel';

export const taylorDisplay=(value:string)=>restoreInverseFunctionNames(value).replace(/\blog\(/g,'ln(');

export function taylorKernelCoefficient(kernel:TaylorKernel,k:string,concrete?:number):{coefficient:string;binomial?:string}{
 const a=kernel.at;
 const factorial=concrete===undefined?`${k}!`:Array.from({length:concrete},(_,i)=>BigInt(i+1)).reduce((x,y)=>x*y,1n).toString();
 const power=(base:string)=>`(${base})^${k}`;
 if(kernel.kind==='exp')return {coefficient:`${a==='0'?'1':`exp(${a})`}/${factorial}`};
 if(kernel.kind==='sin'||kernel.kind==='cos'){
  if(concrete===undefined)return {coefficient:`${kernel.kind}(${a==='0'?'':`(${a})+`}${k}*pi/2)/${factorial}`};
  const cycle=kernel.kind==='sin'?['sin','cos','-sin','-cos']:['cos','-sin','-cos','sin'];
  return {coefficient:`${cycle[concrete%4]}(${a})/${factorial}`};
 }
 if(kernel.kind==='sinh'||kernel.kind==='cosh'){
  const other=kernel.kind==='sinh'?'cosh':'sinh';
  return {coefficient:concrete===undefined?
   `(${kernel.kind}(${a})*(1+(-1)^${k})+${other}(${a})*(1-(-1)^${k}))/(2*${factorial})`:
   `${concrete%2?other:kernel.kind}(${a})/${factorial}`};
 }
 if(kernel.kind==='log')return {coefficient:concrete===0?`(${kernel.scale})*log(${a})`:
  `(${kernel.scale})*(-1)^(${k}-1)/(${k}*${power(a)})`};
 if(kernel.kind==='atan')return {coefficient:concrete!==undefined?
  concrete%2?`${concrete%4===1?1:-1}/${k}`:'0':`sin(${k}*pi/2)/${k}`};
 if(kernel.kind==='binomial')return {coefficient:`(${a})^((${kernel.alpha})-${k})`,binomial:kernel.alpha};
 throw Error('未知的泰勒展开规则。');
}
