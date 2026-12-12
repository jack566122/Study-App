/** Adapt distribution notation only at mathematical-transform boundaries. */
export const diracNames=['dirac','diracprime','diracsecond','diracthird','diracfourth','diracfifth','diracsixth','diracseventh','diraceighth'];
export function normalizeContinuousSignals(source:string){
 return source.replace(/(?:δ|dirac|delta|impulse)\s*([′'’]{1,8}|″)\s*(?=\()/gu,(_,primes:string)=>diracNames[primes==='″'?2:primes.length])
  .replace(/\bdirac([1-8])(?=\()/g,(_,order:string)=>diracNames[Number(order)])
  .replace(/(?:δ|delta|impulse)\s*(?=\()/gu,'dirac').replace(/\bPV\s*(?=\()/g,'pv');
}
