import type { ParameterValues } from './expression';
import type {ScientificRequest} from './scientificCalculator';
export type MathRequest={operation:'derivative'|'antiderivative'|'zeros'|'extrema'|'integral'|'taylor'|'fourier'|'plotAnalysis'|'plotTransform'|'calculus'|'equations'|'expansion'|'transforms';expression:string;amplitude:number|ParameterValues;range?:[number,number];order?:number;object?:import('./model').MathObject;view?:import('./model').View;variable?:string;action?:'zeros'|'extrema'|'derivative'|'antiderivative';calculus?:import('./calculusInput').CalculusRequest;equations?:import('./equationSolveTypes').EquationRequest;expansion?:import('./expansionModel').ExpansionRequest;transform?:import('./transformModel').TransformRequest};
export function requestMath<T>(input:MathRequest|ScientificRequest,signal?:AbortSignal):Promise<T>{return new Promise((resolve,reject)=>{
 const worker=input.operation==='scientific'?new Worker(new URL('./scientific.worker.ts',import.meta.url),{type:'module'}):
  input.operation==='equations'?new Worker(new URL('./equation.worker.ts',import.meta.url),{type:'module'}):
  input.operation==='expansion'?new Worker(new URL('./expansion.worker.ts',import.meta.url),{type:'module'}):
  input.operation==='transforms'?new Worker(new URL('./transform.worker.ts',import.meta.url),{type:'module'}):
  new Worker(new URL('./math.worker.ts',import.meta.url),{type:'module'});
 let timer:ReturnType<typeof setTimeout>;const done=()=>{clearTimeout(timer);worker.terminate();signal?.removeEventListener('abort',abort);};const abort=()=>{done();reject(Error('计算已取消'));};if(signal?.aborted){abort();return;}signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>{done();reject(Error('计算超时，已终止；请简化函数或缩小范围'));},input.operation==='calculus'||input.operation==='equations'||input.operation==='expansion'||input.operation==='transforms'?12000:4000);worker.onmessage=e=>{done();if(e.data.error)reject(Error(e.data.error));else resolve(e.data.result);};worker.onerror=()=>{done();reject(Error('计算模块未能加载，请刷新重试'));};worker.postMessage(input);
});}

