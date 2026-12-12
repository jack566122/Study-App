import nerdamer from 'nerdamer';

/** Evaluate rational radicals as integer radicals. Nerdamer's fractional
 * sqrt path otherwise rounds sufficiently small rational radicands to zero. */
export function rationalRadical(source:string){
 const reduced=nerdamer(source).text('fractions');
 const rational=/^(-?\d+)\/(\d+)$/.exec(reduced);
 return rational?`(sqrt(${rational[1]})/sqrt(${rational[2]}))`:`sqrt(${source})`;
}
export function rationalPower(source:string,exponent:string){
 const reduced=nerdamer(source).text('fractions'),rational=/^(-?\d+)\/(\d+)$/.exec(reduced);
 if(rational&&Math.max(rational[1].length,rational[2].length)>18){
  const power=nerdamer(exponent).text('fractions');
  // Large integer factorization for arbitrary fractional powers can stall the
  // CAS. Keep the independently evaluated numerical result in that case.
  if(!/^-?\d+$/.test(power)&&power!=='1/2')throw Error('Exact power budget exceeded');
 }
 return rational?`((${rational[1]})^(${exponent})/(${rational[2]})^(${exponent}))`:`(${source})^(${exponent})`;
}
