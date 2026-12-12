import {solveEquation} from './equationSolve';
import type {EquationRequest} from './equationSolveTypes';

self.onmessage=(event:MessageEvent<{equations:EquationRequest}>)=>{
 try{self.postMessage({result:solveEquation(event.data.equations)});}
 catch(error){self.postMessage({error:error instanceof Error?error.message:'方程求解失败，请检查输入。'});}
};
