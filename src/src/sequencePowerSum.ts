import {CompensatedSum,compensatedSum} from './numericResult';

type Estimate={value:number;absoluteError:number};
const epsilon=Number.EPSILON;
const coefficients=[1/12,-1/720,1/30240,-1/1209600,1/47900160,-691/1307674368000];
const cache=new Map<string,Estimate|undefined>();

// DLMF 25.11(iii): Euler–Maclaurin for the positive Hurwitz series.
// Bounding the periodic Bernoulli function bounds the remainder by the last
// included correction for p>1, a>0. Floating evaluation adds estimated error.
function positive(p:number,a:number):Estimate|undefined{
 for(const count of [16,32,64,128,256,512]){
  const values=Array.from({length:count},(_,k)=>(a+k)**-p);
  const q=a+count,logQ=Math.log(q),parts=[compensatedSum(values),Math.exp((1-p)*logQ)/(p-1),.5*q**-p];
  let rising=Math.log(p),last=0;
  coefficients.forEach((coefficient,index)=>{
   if(index)rising+=Math.log(p+2*index-1)+Math.log(p+2*index);
   last=coefficient*Math.exp(rising-(p+2*index+1)*logQ);parts.push(last);
  });
  const value=compensatedSum(parts),scale=compensatedSum(parts.map(Math.abs));
  const absoluteError=Math.abs(last)+64*epsilon*scale;
  if(Number.isFinite(value)&&value>0&&Number.isFinite(absoluteError)&&absoluteError<=2e-12*value)return {value,absoluteError};
 }
}

// DLMF 3.9(ii). For f(k)=(a+k)^(-p), p,a>0, the signed forward
// differences are nonnegative and at most f(0) (its Laplace representation).
// Thus the omitted Euler tail is <= f(0)*2^-count. No sample-based inference.
function alternating(p:number,a:number):Estimate|undefined{
 const count=56,values=Array.from({length:count},(_,k)=>(a+k)**-p),first=values[0];
 const errors=values.map(v=>8*epsilon*Math.abs(v)),sum=new CompensatedSum(),roundoff=new CompensatedSum();
 let weight=.5;
 for(let k=0;k<count;k++,weight/=2){
  sum.add(values[0]*weight);roundoff.add(errors[0]*weight);
  for(let j=0;j<count-k-1;j++){
   errors[j]+=errors[j+1]+epsilon*(Math.abs(values[j])+Math.abs(values[j+1]));
   values[j]-=values[j+1];
  }
 }
 const value=sum.value,absoluteError=first*2**-count+roundoff.value+8*epsilon*Math.abs(value);
 if(value>0&&Number.isFinite(value)&&Number.isFinite(absoluteError)&&absoluteError<=2e-12*value)return {value,absoluteError};
}

/** Only called after the corresponding p-series convergence theorem applies. */
export function approximatePowerSum(coefficient:number,start:number,p:number,alternate=false):Estimate|undefined{
 if(![coefficient,start,p].every(Number.isFinite)||coefficient===0||!(start>0)||!(p>(alternate?0:1)))return;
 const key=JSON.stringify([start,p,alternate]);
 if(!cache.has(key)){
  if(cache.size>=128)cache.delete(cache.keys().next().value!);
  cache.set(key,alternate?alternating(p,start):positive(p,start));
 }
 const base=cache.get(key);if(!base)return;
 const value=coefficient*base.value,absoluteError=Math.max(Number.MIN_VALUE,Math.abs(coefficient)*base.absoluteError+8*epsilon*Math.abs(value));
 if(Number.isFinite(value)&&value!==0&&Number.isFinite(absoluteError))return {value,absoluteError};
}
