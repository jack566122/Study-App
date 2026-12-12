/** Display precision never changes the stored mathematical value. */
export function formatNumeric(value:number,digits=11):string{
 if(!Number.isFinite(value))return String(value);
 return String(Number(value.toPrecision(Math.max(1,Math.min(17,digits)))));
}
export function compensatedSum(values:Iterable<number>){
 const accumulator=new CompensatedSum();for(const value of values)accumulator.add(value);return accumulator.value;
}
/** Neumaier accumulation without allocating an array of individual samples. */
export class CompensatedSum{
 private sum=0;private correction=0;
 add(value:number){const next=this.sum+value;this.correction+=Math.abs(this.sum)>=Math.abs(value)?(this.sum-next)+value:(value-next)+this.sum;this.sum=next;}
 get value(){return this.sum+this.correction;}
}
export type NumericalEvidence={kind:'approximate';value:number;absoluteError?:number;zeroWithinError:boolean};
export function numericalEvidence(value:number,absoluteError?:number):NumericalEvidence{
 const error=absoluteError!==undefined&&Number.isFinite(absoluteError)&&absoluteError>=0?absoluteError:undefined;
 return {kind:'approximate',value,absoluteError:error,zeroWithinError:error!==undefined&&error>0&&Math.abs(value)<=error};
}
export function formatNumericalResult(evidence:NumericalEvidence,digits=11){
 return evidence.zeroWithinError?'≈0':formatNumeric(evidence.value,digits);
}
