import { describe,it,expect } from 'vitest';
import { slot,flattenFormula,parseProject,initialWorkspace } from './model';
import { insertEditorText,insertEditorTemplate,moveEditorCursor,formulaAt,deleteEditorBackward,replaceEditorSlot,type EditorState } from './editorModel';
const empty=():EditorState=>({formula:slot(''),selection:{path:[],start:0,end:0}});
describe('structured formula caret',()=>{
 it('keeps scientific Ans intact when applying power and fraction templates',()=>{
  const ans=insertEditorText(empty(),'Ans');
  expect(flattenFormula(insertEditorTemplate(ans,'boxsquare',true).formula)).toBe('(Ans)^(2)');
  expect(flattenFormula(insertEditorTemplate(ans,'fraction',true).formula)).toBe('(Ans)/()');
 });
 it('edits logarithm base and argument independently',()=>{let s=insertEditorTemplate(empty(),'logbase');s=insertEditorText(s,'2');s=moveEditorCursor(s,'right');s=insertEditorText(s,'8');expect(flattenFormula(s.formula)).toBe('log(8,2)');});
 it('preserves the expression when inserting derivative notation',()=>{let s=insertEditorText(empty(),'x^2');s=insertEditorTemplate(s,'derivative');expect(flattenFormula(s.formula)).toBe('diff(x^2,x)');});
 it('wraps the selected sequence term in a bounded sum and preserves surrounding terms',()=>{
  const state:EditorState={formula:slot('2+3*n+1'),selection:{path:[],start:2,end:5}};
  const sum=insertEditorTemplate(state,'sequence-sum');
  expect(flattenFormula(sum.formula)).toBe('2+sum(1,n,3*n)+1');
  expect(formulaAt(sum.formula,sum.selection.path)).toEqual(slot('3*n'));
 });
 it('starts a new sequence sum at one and lets typing replace the summand',()=>{
  const sum=insertEditorTemplate(empty(),'sequence-sum');
  expect(flattenFormula(sum.formula)).toBe('sum(1,n,n)');
  expect(flattenFormula(insertEditorText(sum,'1/n').formula)).toBe('sum(1,n,1/n)');
  expect(flattenFormula(insertEditorTemplate(empty(),'sum').formula)).toBe('sum(1,5,n)');
 });
 it('edits a structured absolute value while retaining parser-compatible source',()=>{
  let s=insertEditorTemplate(empty(),'abs');s=insertEditorText(s,'x');s=insertEditorText(s,'+1');expect(flattenFormula(s.formula)).toBe('abs(x+1)');
  s=moveEditorCursor(s,'right');s=insertEditorText(s,'+2');expect(flattenFormula(s.formula)).toBe('abs(x+1)+2');
  const w={...initialWorkspace,objects:[{...initialWorkspace.objects[0],expression:flattenFormula(s.formula),formula:s.formula}]};expect(parseProject(JSON.stringify(w)).objects[0].formula).toEqual(s.formula);
 });
 it('adds + after a completed exponent instead of inside the base',()=>{let s=insertEditorTemplate(empty(),'power');s=insertEditorText(s,'3');s=insertEditorText(s,'+');s=insertEditorText(s,'1');expect(flattenFormula(s.formula)).toBe('(x)^(3)+1');});
 it('keeps addition inside an explicitly parenthesized exponent',()=>{let s=insertEditorTemplate(empty(),'power');for(const t of ['(','n','+','1',')'])s=insertEditorText(s,t);s=insertEditorText(s,'+2');expect(flattenFormula(s.formula)).toBe('(x)^((n+1))+2');});
 it('keeps a full expression beneath the radical until the right arrow exits',()=>{
  let state=insertEditorTemplate(empty(),'root');
  for(const key of ['2','+','x','×','3','−','1'])state=insertEditorText(state,key);
  expect(flattenFormula(state.formula)).toBe('sqrt(2+x*3-1)');
  state=moveEditorCursor(state,'right');
  expect(flattenFormula(insertEditorText(state,'+4').formula)).toBe('sqrt(2+x*3-1)+4');
 });
 it('keeps operators in a radical nested inside a power',()=>{
  let state=insertEditorTemplate(empty(),'power');
  state=insertEditorTemplate(state,'root');
  state=insertEditorText(insertEditorText(state,'2'),'+x');
  expect(flattenFormula(state.formula)).toBe('(x)^(sqrt(2+x))');
 });
 it('moves right out of a template and left back into it',()=>{let s=insertEditorTemplate(empty(),'power');s=insertEditorText(s,'2');s=moveEditorCursor(s,'right');s=insertEditorText(s,'+');expect(flattenFormula(s.formula)).toBe('(x)^(2)+');s=deleteEditorBackward(s);s=moveEditorCursor(s,'left');s=insertEditorText(s,'3');expect(flattenFormula(s.formula)).toBe('(x)^(23)');});
 it('inserts a power for the last atom and preserves its surrounding sum',()=>{let s:EditorState={formula:slot('x+2'),selection:{path:[],start:3,end:3}};s=insertEditorTemplate(s,'square');s=insertEditorText(s,'+y');expect(flattenFormula(s.formula)).toBe('x+(2)^(2)+y');});
 it('supports fractions followed by another term',()=>{let s=insertEditorTemplate(empty(),'fraction');s=insertEditorText(s,'x');s=moveEditorCursor(s,'right');s=insertEditorText(s,'2');s=moveEditorCursor(s,'right');s=insertEditorText(s,'+1');expect(flattenFormula(s.formula)).toBe('(x)/(2)+1');});
 it('adds function parentheses and leaves the caret inside',()=>{let s=insertEditorText(empty(),'sin()');s=insertEditorText(s,'x');s=moveEditorCursor(s,'right');s=insertEditorText(s,'+cos()');s=insertEditorText(s,'y');expect(flattenFormula(s.formula)).toBe('sin(x)+cos(y)');});
 it('inserts a power of e with the caret in the exponent',()=>{
  const input=insertEditorText(empty(),'2+');
  const exponential=insertEditorTemplate(input,'exponential');
  expect(formulaAt(exponential.formula,exponential.selection.path)).toEqual(slot(''));
  expect(flattenFormula(insertEditorText(exponential,'-t').formula)).toBe('2+(e)^(-t)');
 });
 it('unwraps a square when its exponent is deleted and can clear the remainder',()=>{let s=insertEditorTemplate(empty(),'square');s=deleteEditorBackward(s);expect(flattenFormula(s.formula)).toBe('x');for(let i=0;i<8;i++)s=deleteEditorBackward(s);expect(flattenFormula(s.formula)).toBe('');expect(JSON.stringify(s.formula)).not.toContain('power');});
 it('unwraps a power after native selection deletion without losing its base',()=>{let s=insertEditorText(empty(),'x+sin(x)');s=insertEditorTemplate(s,'power');s=insertEditorText(s,'3');s=replaceEditorSlot(s,'');expect(flattenFormula(s.formula)).toBe('x+sin(x)');s=insertEditorText(s,'+y');expect(flattenFormula(s.formula)).toBe('x+sin(x)+y');});
 it('can remove an entirely empty power and continue typing',()=>{let s:EditorState={formula:{kind:'power',children:[slot(''),slot('')]},selection:{path:[1],start:0,end:0}};s=deleteEditorBackward(s);expect(s.formula).toEqual(slot(''));s=insertEditorText(s,'cos(x)');expect(flattenFormula(s.formula)).toBe('cos(x)');});
 it('separates fixed x² from empty-base templates',()=>{
 let fixed=insertEditorText(empty(),'2');fixed=insertEditorTemplate(fixed,'xsquare');expect(flattenFormula(fixed.formula)).toBe('2(x)^(2)');
 let box=insertEditorTemplate(empty(),'boxsquare');box=insertEditorText(box,'3');box=insertEditorText(box,'+4');expect(flattenFormula(box.formula)).toBe('(3)^(2)+4');
 const power=insertEditorTemplate(empty(),'boxpower');expect(formulaAt(power.formula,power.selection.path)).toEqual(slot(''));
 });
 it.each(['boxsquare','boxpower'])('reuses the remaining x after deleting the fixed square, then inserting %s',template=>{
  let state=insertEditorTemplate(insertEditorText(empty(),'x'),'xsquare');
  expect(flattenFormula(state.formula)).toBe('x(x)^(2)');
  state=deleteEditorBackward(deleteEditorBackward(state));
  expect(state).toEqual({formula:slot('x'),selection:{path:[],start:1,end:1}});
  state=insertEditorTemplate(state,template);
  if(template==='boxpower')state=insertEditorText(state,'2');
  expect(flattenFormula(state.formula)).toBe('(x)^(2)');
  expect(flattenFormula(insertEditorText(state,'+1').formula)).toBe('(x)^(2)+1');
 });
});
