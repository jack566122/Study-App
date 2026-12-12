import {solveOrdinary} from './ordinaryEquation';
import {solveDifferential} from './differentialEquation';
import type {EquationRequest} from './equationSolveTypes';

export function solveEquation(request:EquationRequest){
 return request.differential?solveDifferential(request):solveOrdinary(request);
}
