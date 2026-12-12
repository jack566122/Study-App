import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FormulaFieldDisplay} from './FormulaFieldDisplay';
import {slot} from '../model';

describe('shared formula field notation',()=>{
 it('keeps existing power, root and fraction notation without an override',()=>{
  for(const [value,markup] of [['x^2','formula-power'],['sqrt(1-x^2)','radical'],['1/(1+x^2)','formula-fraction']]){
   const html=renderToStaticMarkup(<FormulaFieldDisplay value={value} keepNotation><input/></FormulaFieldDisplay>);
   expect(html).toContain(markup);
  }
 });
 it('accepts scoped geometry notation without interpreting point labels as multiplication',()=>{
  const notation={kind:'fraction' as const,children:[slot('L(AB)'),slot('L(AC)')]};
  const html=renderToStaticMarkup(<FormulaFieldDisplay value="L(AB)/L(AC)" keepNotation notation={notation}><input/></FormulaFieldDisplay>);
  expect(html).toContain('formula-fraction');expect(html.replace(/<[^>]*>/g,'')).toBe('L(AB)L(AC)');
 });
});
