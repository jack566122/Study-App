import {renderToStaticMarkup as renderRaw} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {calculateExpansion} from '../expansionEngine';
import {ExpansionConvergence,ExpansionFormula} from './ExpansionFormula';
// Keep algebra/notation assertions independent of variable-glyph wrappers.
const renderToStaticMarkup=(element:Parameters<typeof renderRaw>[0])=>renderRaw(element).replace(/<span class="math-(?:variable|upright)">([^<>]*)<\/span>/g,'$1');

function expand(source:string,center='0',variable='x'){
 return calculateExpansion({kind:'taylor',source,variable,center,parameters:{},
  lower:'',upper:'',inner:'',outer:'',form:'三角形式'});
}
function sumFormula(source:string,center='0',variable='x'){
 return renderToStaticMarkup(<ExpansionFormula result={expand(source,center,variable)}/>).split('aria-label="逐项展开式"')[0];
}

describe('Taylor summation results',()=>{
 it('shows the calculated coefficients of a shifted polynomial',()=>{
  const html=sumFormula('x^2','2');
  expect(html.replace(/<\/?span[^>]*>/g,'')).toContain('[4, 4, 1]<sub>n</sub>');
  expect(html).toContain('<span>2</span><b>∑</b><span>n = 0</span>');
  expect(html).not.toContain('f<sup>');
  expect(html).not.toContain('截断近似');
 });

 it('shows the exact binomial series for a shifted square root',()=>{
  const html=sumFormula('sqrt(4+x)');
  expect(html).toContain('<span>∞</span><b>∑</b><span>n = 0</span>');
  expect(html).toContain('expansion-binomial');
  expect(html).toContain('<span class="formula-fraction"><span>1</span><span>2</span></span>');
  expect(html).not.toContain('≈');
 });

 it('displays the known infinite sum for ln(1+x)',()=>{
  const html=sumFormula('ln(1+x)');
  expect(html).toContain('<span>∞</span><b>∑</b><span>n = 1</span>');
  expect(html).toContain('(−1)<sup>n − 1</sup>');
  expect(html).not.toContain('f<sup>');
 });

 it('gives the sum index its own symbol when the expansion variable is n',()=>{
  const html=sumFormula('ln(1+n)','0','n');
  expect(html).toContain('<span>k = 1</span>');
  expect(html).toContain('n<sup>k</sup>');
 });

 it('puts the exact centered exponential inside the summand',()=>{
  const html=sumFormula('exp(2*x)','1');
  expect(html).toContain('<span>∞</span><b>∑</b>');
  expect(html).toContain('e<sup>2</sup>');
  expect(html).toContain('(x − 1)');
  expect(html).not.toContain('≈');
 });

 it('prioritizes finite coefficient extraction over recurrence for a rational Taylor series',()=>{
  const html=sumFormula('1/(1-x-x^2)');
  expect(html).toContain('<span>∞</span><b>∑</b>');
  expect(html).toContain('取 t 的 n 次幂系数');
  expect(html).not.toContain('精确递推');
  expect(html).not.toContain('≈');
 });

 it('shifts the exponent of the sum for two monomial factors',()=>{
  expect(sumFormula('x*e^x')).toContain('x<sup>n + 1</sup>');
  expect(sumFormula('x^2*e^x')).toContain('x<sup>n + 2</sup>');
 });

 it('shows finite nested sums for composite exponential coefficients',()=>{
  const html=sumFormula('e^(sin(x))');
  expect(html).toContain('取 t 的 n 次幂系数');
  expect(html).toContain('<span>n</span><b>∑</b><span>j = 1</span>');
  expect(html).not.toContain('收敛半径');
 });

 it('renders the constrained multinomial sum for an exponential of a polynomial',()=>{
  const html=sumFormula('e^(x^3+x^5)');
  expect(html).toContain('指数多项式的有限系数和');
  expect(html).toContain('3j+5k=n');
  expect(html).not.toContain('收敛半径');
 });

 it('supplies a separate convergence label for the results header',()=>{
  expect(renderToStaticMarkup(<ExpansionConvergence result={expand('e^(sin(x))')}/>)).toContain('收敛半径 R = ∞');
  expect(renderToStaticMarkup(<ExpansionConvergence result={expand('ln(1+x)')}/>)).toContain('收敛半径 R = <span class="equation-notation">1</span>');
  expect(renderToStaticMarkup(<ExpansionConvergence result={expand('arcsin(0.25+x)')}/>)).toContain('收敛半径未确定');
 });

 it('shows a labeled finite polynomial when no general rule is verified',()=>{
  const html=sumFormula('arcsin(0.25+x)');
  expect(html).toContain('有限阶泰勒多项式');
  expect(html).not.toContain('<span>∞</span><b>∑</b>');
  expect(html).not.toContain('≈');
 });
});
