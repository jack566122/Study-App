import {expect,it} from 'vitest';
import {symbolKeyboardKeys,type FormulaKeyboardLayout} from './FormulaEditor';
import {insertEditorText} from '../editorModel';
import {flattenFormula,slot} from '../model';
const layouts:FormulaKeyboardLayout[]=['standard','equation','sequence','transform','complex','definite-integral','scientific','geometry','geometry-information'];
it.each(layouts)('provides every comparison key on the %s symbols page',layout=>{
 const keys=symbolKeyboardKeys(layout);
 for(const symbol of ['<','>','≤','≥','≠'])expect(keys.filter(k=>k===symbol)).toHaveLength(1);
});
it.each(['<','>','≤','≥','≠'])('inserts %s at the active expression cursor',symbol=>{
 const next=insertEditorText({formula:slot('x1'),selection:{path:[],start:1,end:1}},symbol);
 expect(flattenFormula(next.formula)).toBe('x'+symbol+'1');
});
