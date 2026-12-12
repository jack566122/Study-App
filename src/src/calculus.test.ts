import { describe,it,expect } from 'vitest';
import { evaluate } from './math';
import { symbolicOperation, analyzeFunction, definiteIntegral, computeSeries } from './calculus';
describe('function operations',()=>{
 it('generates a genuine derivative with parameter a',()=>{const s=symbolicOperation('a*sin(x)+x^3','derivative');expect(evaluate(s,0,2)).toBeCloseTo(2,10);expect(evaluate(s,2,3)).toBeCloseTo(12+3*Math.cos(2),10);});
 it('generates an antiderivative, including real log domains',()=>{const s=symbolicOperation('x^2','antiderivative');expect(evaluate(s,3)).toBeCloseTo(9,10);const log=symbolicOperation('1/x','antiderivative');expect(evaluate(log,-2)).toBeCloseTo(Math.log(2),10);const d=symbolicOperation(s,'derivative');expect(evaluate(d,2)).toBeCloseTo(4,10);});
 it('finds crossing and repeated roots but rejects asymptotes',()=>{expect(analyzeFunction('x^2-1','zeros',1,[-2,2]).points.map(p=>Number(p.x.toFixed(5)))).toEqual([-1,1]);expect(analyzeFunction('(x-0.123)^2','zeros',1,[-1,1]).points[0].x).toBeCloseTo(.123,5);expect(analyzeFunction('1/x','zeros',1,[-1,1]).points).toEqual([]);});
 it('finds extrema rather than a stationary inflection',()=>{const result=analyzeFunction('x^2','extrema',1,[-2,2]);expect(result.points).toHaveLength(1);expect(result.points[0].kind).toBe('min');expect(analyzeFunction('x^3','extrema',1,[-2,2]).points).toEqual([]);});
 it('integrates the function entered on the integral page',()=>{expect(definiteIntegral('sin(x)',0,Math.PI,1)).toBeCloseTo(2,9);expect(definiteIntegral('a*x^2',1,0,3)).toBeCloseTo(-1,10);expect(()=>definiteIntegral('1/x',-1,1,1)).toThrow();});
 it('does not confuse periodic sample aliasing with convergence',()=>{expect(definiteIntegral('cos(8*pi*x)',0,1,1)).toBeCloseTo(0,8);expect(definiteIntegral('sqrt(x)',0,1,1)).toBeCloseTo(2/3,8);});
 it('rejects antiderivatives needing parameter branches it cannot represent',()=>{expect(()=>symbolicOperation('a^x','antiderivative')).toThrow(/参数/);expect(()=>symbolicOperation('x^a','antiderivative')).toThrow(/参数/);expect(()=>symbolicOperation('sin(a*x)','antiderivative')).toThrow(/参数/);});
 it('computes Taylor and Fourier data from their own input',()=>{const t=computeSeries('exp(x)','taylor',1,4);expect(t.coefficients).toEqual([1,1,.5,1/6,1/24]);const f=computeSeries('sin(x)','fourier',1,3);expect(f.b?.[0]).toBeCloseTo(1,5);expect(f.a?.[0]).toBeCloseTo(0,5);});
 it('preserves base-10 logarithm semantics in Taylor coefficients',()=>{const t=computeSeries('log(1+x)','taylor',1,3);expect(t.coefficients?.[1]).toBeCloseTo(1/Math.log(10),10);expect(t.coefficients?.[2]).toBeCloseTo(-1/(2*Math.log(10)),10);});
 it('does not accept scripting or pretend unevaluated integrals are results',()=>{expect(()=>symbolicOperation('x=3','derivative')).toThrow();expect(()=>symbolicOperation('alert(1)','derivative')).toThrow();expect(()=>symbolicOperation('sin(x^x)','antiderivative')).toThrow();});
});
