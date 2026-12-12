import {TransformWorkbench} from './TransformWorkbench';
import {CalculusWorkbench} from './CalculusWorkbench';
import {EquationWorkbench} from './EquationWorkbench';
import {SequenceWorkbench} from './SequenceWorkbench';
import {ExpansionWorkbench} from './ExpansionWorkbench';
import {ScientificCalculator} from './ScientificCalculator';
import {modules,type CalculatorModuleId} from '../moduleCatalog';

export function CalculatorWorkbench({active,page}:{active:boolean;page:CalculatorModuleId}){
 const label=modules.find(module=>module.value===page)!.label;
 return <section className={`calculator-workbench calc-page-${page==='scientific'?'ordinary':page==='sequences'?'sequence':'advanced'}`} aria-label={page==='scientific'||page==='transforms'?`${label}工作区`:undefined}>
  {page==='scientific'&&<ScientificCalculator/>}
  {page==='calculus'&&<CalculusWorkbench active={active}/>}
  {page==='equations'&&<EquationWorkbench active={active}/>}
  {page==='sequences'&&<SequenceWorkbench active={active}/>}
  {page==='expansion'&&<ExpansionWorkbench active={active}/>}
  {page==='transforms'&&<TransformWorkbench active={active}/>}
 </section>;
}
