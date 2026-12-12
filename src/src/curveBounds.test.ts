import {describe,it,expect} from 'vitest';
import {compileCurveBounds} from './curveBounds';
import {compileExpression} from './math';
describe('conservative curve interval guards',()=>{
 it.each(['1/x^2','1/(x-.137)^4','exp(1/x^2)','e^(1/x^2)','1/(sin(x)^2+x^2)','x^2+x','x^(1/3)','x^(2/3)','x^(-2/3)','sqrt(x)','ln(x)','sin(x)+cos(x)','tan(x)+x','abs(x)','cosh(x)','2^(-x)'])('encloses finite samples of %s without substituting their values',source=>{
  const bounds=compileCurveBounds(source)!,fn=compileExpression(source);expect(bounds).toBeTypeOf('function');
  for(const [lo,hi] of [[-5,5],[-.2,.3],[.1,3],[10,20]]){
   const b=bounds(lo,hi);
   for(let i=0;i<=250;i++){const y=fn(lo+(hi-lo)*i/250);if(Number.isFinite(y)){expect(y).toBeGreaterThanOrEqual(b.lo);expect(y).toBeLessThanOrEqual(b.hi);}}
  }
 });
 it('marks poles and domain boundaries as discontinuous even when endpoints agree',()=>{
  for(const source of ['1/x^2','1/(x-.137)^4','ln(x)','sqrt(x)','1/sin(x)'])expect(compileCurveBounds(source)!(-1,1).continuous).toBe(false);
  expect(compileCurveBounds('1/x^2')!(.1,.5).continuous).toBe(true);
 });
 it('falls back for unsupported operations instead of asserting continuity',()=>{
  for(const source of ['floor(x)','round(x)','factorial(x)','x^x'])expect(compileCurveBounds(source)).toBeUndefined();
 });
});
