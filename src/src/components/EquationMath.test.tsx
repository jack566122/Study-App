import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {EquationMath} from './EquationMath';

// These assertions cover mathematical structure independently of glyph styling.
const notation=(html:string)=>html.replace(/<span class="math-(?:variable|upright)">([^<>]*)<\/span>/g,'$1');
const markup=(text:string,named=false)=>notation(renderToStaticMarkup(<EquationMath text={text} named={named}/>));
const differential=(text:string)=>notation(renderToStaticMarkup(<EquationMath text={text} differential/>));

describe('equation result typography',()=>{
 it('marks variables separately from upright numerals and function names',()=>{
  const html=renderToStaticMarkup(<EquationMath text="x^2+sin(y)"/>);
  expect(html).toContain('class="math-variable">x');
  expect(html).toContain('class="math-variable">y');
  expect(html).toContain('class="math-upright">sin');
 });
 it('keeps scientific percentages distinct from factorials and typesets exponent notation',()=>{
  expect(markup('50%',true)).toContain('50%');
  expect(markup('5!',true)).toContain('5!');
  expect(markup('3e-4')).toContain('<sup>−4</sup>');
 });
 it('sets radical numerators over a fraction bar and removes machine multiplication',()=>{
  const html=markup('x = (1/2)*sqrt(3)*i');
  expect(html).toContain('class="formula-fraction"');
  expect(html).toContain('class="formula-root"');
  expect(html).toContain('<span class="radicand">3</span>');
  expect(html).toContain('<span>1</span><span>2</span></span>i<span class="formula-root">');
  expect(html).not.toMatch(/sqrt|\*/);
  expect(markup('x = (-1/2)*i*sqrt(3)')).toContain('−<span class="formula-fraction"><span>1</span><span>2</span></span>i');
 });
 it('sets a symbolic denominator, retaining grouping inside the radical',()=>{
  const html=markup('x = (1/2)*(-b+sqrt(b^2-4*a*c))*a^(-1)',true);
  expect(html).toContain('<span>2a</span>');
  expect(html).toContain('<sup>2</sup>');
  expect(html).not.toMatch(/sqrt|\*/);
 });
 it('keeps scientific notation, named variables, prose and comparisons readable',()=>{
  expect(markup('speed2 ≈ 1.25e-7')).toContain('1.25 × 10<sup>−7</sup>');
  expect(markup('arg(x) = 未定义，y ∈ ℝ')).toContain('未定义');
  expect(markup('y(x) = C1*e^(-x)')).toContain('C1e<sup>−x</sup>');
  expect(markup('y(x) = x^2')).toContain('y(x) = x<sup>2</sup>');
  expect(markup('x = 2*3')).toContain('2 × 3');
 });
 it('orders factors without folding variables into a numeric fraction',()=>{
  expect(markup('cos(x)*x^2+1/2x')).toContain('x<sup>2</sup>cos(x) + <span class="formula-fraction"><span>1</span><span>2</span></span>x');
  expect(markup('1/(2x)')).toContain('<span>1</span><span>2x</span>');
  expect(markup('asin(x)+b·sin(x)')).toContain('asin(x) + bsin(x)');
 });
 it('typesets indexed roots, compound powers and factorials',()=>{
  expect(markup('root(x,3)+n!+x^(n+1)')).toContain('<sup class="radical-index">3</sup>');
  expect(markup('n!+x^(n+1)')).toContain('n! + x<sup>n + 1</sup>');
 });
 it('sets a fractional exponent above e and puts integration constants first with subscripts',()=>{
  const html=differential('y(x) = exp(-x/2)*C2+e^(-x)*C1');
  expect(html).toContain('C<sub>2</sub><span class="equation-power">');
  expect(html).toContain('<sup class="equation-power-exponent">−<span class="formula-fraction"><span>x</span><span>2</span></span></sup>');
  expect(html).toContain('C<sub>1</sub>');
  expect(html).not.toContain('exp(');
 });
 it('keeps the rational coefficient separate from the variable and the minus outside the fraction',()=>{
  for(const input of ['(-3/2)*x','x*(-3/2)','-3*x/2']){
   expect(differential(`y(x) = ${input}`)).toContain('−<span class="formula-fraction"><span>3</span><span>2</span></span>x');
  }
 });
 it('collects reciprocal factors in a single denominator in a differential solution',()=>{
  const html=differential('y(x) = -4*x*(1+2*ln(x)+4*C1*x^2)^(-1)*(1+x)^(-2)');
  expect(html.match(/class="formula-fraction"/g)).toHaveLength(1);
  expect(html).toContain('−<span class="formula-fraction"><span>4x</span>');
  expect(html).toContain('C<sub>1</sub>');
  expect(html).toContain('(1 + x)');
  expect(html).not.toMatch(/>−[12]<\/sup>/);
 });
 it('combines existing fractions with reciprocals and preserves variable exponential decay',()=>{
  const html=differential('y(x) = (C1/(2*x))*e^(-x)*(1+x)^(-1)/sqrt(x)');
  expect(html.match(/class="formula-fraction"/g)).toHaveLength(1);
  expect(html).toContain('<span>C<sub>1</sub>');
  expect(html).toContain('<sup class="equation-power-exponent">−x</sup>');
  expect(html).toContain('<span>2x(1 + x)');
  expect(html).toContain('class="formula-root"');
 });
 it('writes negative fractional powers as reciprocals and protects nested divisors',()=>{
  expect(markup('x^(-1/2)',true)).toContain('<span class="formula-fraction"><span>1</span><span><span class="formula-root">');
  expect(markup('y/(x/z)',true).match(/class="formula-fraction"/g)).toHaveLength(2);
  expect(markup('x*x^(-1)',true)).toContain('<span>x</span><span>x</span>');
  const inverse=differential('y(x) = 4*((1+4*C1*x^2)/x)^(-1)');
  expect(inverse.match(/class="formula-fraction"/g)).toHaveLength(1);
  expect(inverse).toContain('<span>4x</span><span>1 + 4C<sub>1</sub>');
 });
});
