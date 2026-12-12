import type {ComplexValue} from './expansionModel';

export const complex=(re:number,im=0):ComplexValue=>({re,im});
export const magnitude=({re,im}:ComplexValue)=>Math.hypot(re,im);
export const polar=(r:number,angle:number)=>complex(r*Math.cos(angle),r*Math.sin(angle));
export const add=(a:ComplexValue,b:ComplexValue)=>complex(a.re+b.re,a.im+b.im);
export const subtract=(a:ComplexValue,b:ComplexValue)=>complex(a.re-b.re,a.im-b.im);
export const multiply=(a:ComplexValue,b:ComplexValue)=>complex(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
export function divide(a:ComplexValue,b:ComplexValue){
 const norm=magnitude(b),re=b.re/norm,im=b.im/norm;
 return complex((a.re*re+a.im*im)/norm,(a.im*re-a.re*im)/norm);
}
export const polynomialValue=(terms:ComplexValue[],z:ComplexValue)=>terms.reduceRight((value,coefficient)=>add(multiply(value,z),coefficient),complex(0));
