import { describe,it,expect } from 'vitest';
import { evaluate } from './math';
import { parameterNames,parameterValues,parseProject,initialWorkspace } from './model';
import { symbolicOperation,definiteIntegral,computeSeries } from './calculus';
describe('manually entered letters and functions',()=>{
 it('evaluates multiple letter parameters in 2D and 3D',()=>{expect(evaluate('b*sin(x)+c',Math.PI/2,{b:2,c:3})).toBeCloseTo(5);expect(evaluate('b*x+c*y',2,{b:3,c:4},5)).toBe(26);expect(evaluate('xy+b',2,{b:1},3)).toBe(7);});
 it('extracts parameters without mistaking function names for letters',()=>{expect(parameterNames('sin(x)+cos(x)+b*x+c','2d')).toEqual(['b','c']);expect(parameterNames('a*x+b*y+t','3d')).toEqual(['a','b','t']);expect(parameterNames('x+y','2d')).toEqual([]);});
 it('keeps explicit output assignments and ordinary typed functions usable',()=>{expect(evaluate('y=sin(x)+b',0,{b:2})).toBe(2);expect(evaluate('z=sin(x)*cos(y)+h',Math.PI/2,{h:2},0)).toBe(3);expect(()=>evaluate('alert(1)',0)).toThrow();});
 it('preserves multiple parameter values across project imports',()=>{const p={...structuredClone(initialWorkspace),objects:[{...initialWorkspace.objects[0],expression:'b*x+c',parameters:{b:2,c:-1}}]};expect(parseProject(JSON.stringify(p)).objects[0].parameters).toEqual({b:2,c:-1});expect(parameterValues('b*x+c','2d',{b:4})).toEqual({b:4,c:1});});
 it('passes all parameters into derivative and integral evaluation',()=>{const d=symbolicOperation('b*sin(x)+c*x','derivative');expect(evaluate(d,0,{b:2,c:3})).toBeCloseTo(5);expect(definiteIntegral('b*x+c',0,1,{b:2,c:3})).toBeCloseTo(4,9);});
 it('keeps CAS reserved names and Greek letters as real parameters',()=>{for(const name of ['i','E','θ']){const parameters={[name]:2};expect(evaluate(symbolicOperation(`${name}^2*x`,'derivative'),3,parameters)).toBeCloseTo(4);expect(evaluate(symbolicOperation(`${name}^2*x`,'antiderivative'),3,parameters)).toBeCloseTo(18);expect(computeSeries(`${name}^2*x`,'taylor',parameters,2).coefficients).toEqual([0,4,0]);}});
});
