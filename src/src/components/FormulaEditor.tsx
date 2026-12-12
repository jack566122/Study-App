import {Radical} from './Radical';
import { MathText } from './MathText';
import { EquationMath } from './EquationMath';
import {FormulaLayout} from './FormulaLayout';
import {createPortal} from 'react-dom';
import {structuredFormula} from '../structuredFormula';
import {createKeyRepeater} from '../keyRepeater';
import { useEffect,useLayoutEffect,useRef,useState,type ReactNode } from 'react';
import { ArrowLeft,ArrowRight,CornerDownLeft,Delete,ChevronDown,ChevronUp,MoveRight,Palette,X } from 'lucide-react';
import { flattenFormula,slot,viewNames,type Formula,type MathObject,type View } from '../model';
import { evaluate } from '../math';
import { functionNames,freeVariables } from '../expression';
import { relation2D } from '../implicit';
import { deleteEditorBackward,formulaAt,formulaLeaves,insertEditorTemplate,insertEditorText,moveEditorCursor,replaceEditorSlot,type EditorSelection,type EditorState } from '../editorModel';

function DotSlot({small=false}:{small?:boolean}){return <svg className={`key-slot${small?' key-slot-small':''}`} viewBox="0 0 16 16" aria-hidden="true">{[0,4,8,12].flatMap(x=>[0,12].map(y=><rect key={`${x}-${y}`} x={x} y={y} width="2.5" height="2.5" fill="currentColor"/>))}{[4,8].flatMap(y=>[0,12].map(x=><rect key={`${x}-${y}`} x={x} y={y} width="2.5" height="2.5" fill="currentColor"/>))}</svg>;}
type KeyboardTab='numbers'|'functions'|'letters'|'symbols'|'templates'|'differential';
const numericKeys=['x','y','π','e','7','8','9','×','÷','xsquare','boxsquare','boxpower','root','4','5','6','+','−','(',')','!','abs()','1','2','3','=','backspace','a','b','c','t','0','.','left','right','enter'];
const numeric3DKeys=['x','y','z','π',...numericKeys.slice(4)];
const geometryReplacements:Record<string,string>={x:'a',y:'b',xsquare:'fraction',a:'AC',b:'c',c:'t',t:','};
const geometryNumericKeys=numericKeys.map(key=>geometryReplacements[key]??key);
const informationReplacements:Record<string,string>={x:'L()',y:'S()',π:'C()',e:'K()',xsquare:'AC',root:'Z()',a:'X()',b:'Y()',c:'#',t:',', '!':'π','abs()':'#'};
const informationNumericKeys=numericKeys.map(key=>informationReplacements[key]??key);
const informationFunctionKeys=['S()','C()','L()','X()','Y()','Z()','K()','(',')','+','−','×','÷','#','left','right','backspace','enter'];
const definiteIntegralKeys=numericKeys.map(key=>key==='y'?'+∞':key==='π'?'−∞':key==='t'?'π':key);
const functionKeys=['sin()','cos()','tan()','ln()','logbase','exp()','arcsin()','arccos()','arctan()','sinh()','cosh()','tanh()','sec()','csc()','cot()','root','cbrt()','abs()','indefinite','derivative','floor()','ceil()','min()','max()','sign()','(',')','left','right','backspace','enter'];
const comparisonKeys=['<','>','≤','≥','≠'];
const symbolKeys=[...comparisonKeys,'x','y','z','a','b','c','t','n','m','θ','φ','λ','α','β','γ','π','e','+','−','×','÷','^','(',')','.','=','left','right','backspace','enter'];
const templateKeys=['fraction','boxsquare','boxpower','root','integral','sum','matrix','(',')','x','y','a','+','−','left','right','backspace','enter'];
const templateLabels:Record<string,string>={xsquare:'x²',boxsquare:'□²',boxpower:'□ⁿ',square:'□²',power:'xⁿ',root:'√□',fraction:'□/□',integral:'∫ₐᵇ',indefinite:'∫',derivative:'d/dx',logbase:'log',sum:'∑',matrix:'[▦]'};
const tabs: [KeyboardTab,string,string][]=[['numbers','123','数字键盘'],['functions','f(x)','函数键盘'],['letters','ABC','字母键盘'],['symbols','#&¬','符号键盘'],['templates','•••','更多数学模板']];
const equationTabs:[KeyboardTab,string,string][]=[['numbers','123','方程数字键盘'],['functions','f(x)','方程函数键盘'],['letters','ABC','方程字母键盘'],['symbols','= ≠','方程关系键盘'],['differential','d / ∂','方程微分键盘']];
const equationNumericKeys=['x','y','z','π','7','8','9','÷','backspace','a','b','c','boxpower','4','5','6','×','=','(',')','root','fraction','1','2','3','−','+','t','n','e','boxsquare','0','.','left','right','enter'];
const equationPhoneKeys=['x','y','z','=','boxpower','xsquare','7','8','9','×','÷','backspace','4','5','6','+','−','fraction','1','2','3','(',')','root','0','.','a','b','c','enter','t','n','e','left','right','boxsquare'];
const derivativeKeys=['ode-prime','ode-double-prime','ode-order'];
// Share the standard four-row grid so digits, operators and editing controls
// stay in the same positions. Derivatives replace the three parameter keys.
const differentialNumericKeys=numericKeys.map(key=>key==='a'?derivativeKeys[0]:key==='b'?derivativeKeys[1]:key==='c'?derivativeKeys[2]:key);
const equationRelationKeys=['=','≠','<','>','≤','≥','(',')','{','}','[',']',':',',',';','x','y','z','a','b','c','t','n',"'",'left','right','backspace','enter'];
const sequenceTabs:typeof tabs=[['numbers','123','数列数字键盘'],['functions','f(n)','数列函数键盘'],['letters','ABC','数列字母键盘'],['symbols','n ±','数列符号键盘'],['templates','∑','数列模板键盘']];
const sequenceNumericKeys=['n','sum','π','e','7','8','9','×','÷','boxsquare','boxpower','root','fraction','4','5','6','+','−','(',')','!','abs()','1','2','3','=','backspace','a','b','c',',','0','.','left','right','enter'];
const sequenceFunctionKeys=functionKeys.map(key=>key==='indefinite'?'sum':key==='derivative'?'n':key);
const sequenceSymbolKeys=[...comparisonKeys,'n','sum','a','b','c','k','π','e','+','−','×','÷','^','(',')','!','=',',',';','left','right','backspace','enter'];
const transformSymbolKeys=[...comparisonKeys,'t','ω','s','z','n','i','x','π','e','+','−','×','÷','^','(',')','[',']',',','left','right','backspace','enter'];
const signalKeys:Record<string,{name:string;symbol:string}>={
 'δ()':{name:'单位冲激 δ',symbol:'δ'},
 'δ′()':{name:'一阶冲激导数',symbol:'δ′'},'δ″()':{name:'二阶冲激导数',symbol:'δ″'},
 'u()':{name:'单位阶跃',symbol:'u'},'rect()':{name:'矩形脉冲',symbol:'rect'},
 'ramp()':{name:'单位斜坡',symbol:'ramp'},'sinc()':{name:'sinc 函数',symbol:'sinc'},
};
const transformFunctionKeys=[...Object.keys(signalKeys),...functionKeys];
const complexNumericKeys=['z','i',...numericKeys.slice(2).map(key=>key==='xsquare'?'fraction':key)];
const complexFunctionKeys=['conj()','re()','im()','arg()','cis()','exp()','ln()','sin()','cos()','tan()','sinh()','cosh()','root','abs()','(',')','left','right','backspace','enter'];
const complexSymbolKeys=['z','i','π','e','=','abs()',...transformSymbolKeys.filter(key=>!['z','i','π','e'].includes(key))];
const scientificNumericKeys=['Ans','i','π','e','7','8','9','×','÷','fraction','boxsquare','boxpower','root','4','5','6','+','−','(',')','!','abs()','1','2','3','%','backspace','1/()','EE','log()',',','0','.','left','right','enter'];
const scientificFunctionKeys=['sin()','cos()','tan()','arcsin()','arccos()','arctan()','sinh()','cosh()','tanh()','arcsinh()','arccosh()','arctanh()','ln()','log()','logbase','exp()','root()','cbrt()','npr()','ncr()','conj()','arg()','re()','im()','sec()','csc()','cot()',',','left','right','backspace','enter'];
const scientificTabs=tabs.filter(([tab])=>tab==='numbers'||tab==='functions');
export type FormulaKeyboardLayout='standard'|'equation'|'sequence'|'transform'|'complex'|'definite-integral'|'scientific'|'geometry'|'geometry-information';
export function symbolKeyboardKeys(layout:FormulaKeyboardLayout):readonly string[]{
 return layout==='sequence'?sequenceSymbolKeys:layout==='equation'?equationRelationKeys:layout==='complex'?complexSymbolKeys:layout==='transform'?transformSymbolKeys:symbolKeys;
}


export function FormulaEditor({object,onSave,onClose,onSettings,inline=false,view='2d',validation='plot',onToggleWorkspace,workspaceHidden=false,keyboardOnly=false,onKeyInput,confirmLabel,keyboardLayout='standard',sequenceSymbol='a',differentialTools,differentialShortcuts,fieldHost,onFormulaChange}:{object?:MathObject;onSave:(expression:string,formula:Formula)=>void;onClose:()=>void;onSettings?:()=>void;inline?:boolean;view?:View;validation?:'plot'|'draft';onToggleWorkspace?:()=>void;workspaceHidden?:boolean;keyboardOnly?:boolean;onKeyInput?:(key:string)=>void;confirmLabel?:string;keyboardLayout?:FormulaKeyboardLayout;sequenceSymbol?:string;differentialTools?:ReactNode|((insert:(text:string)=>void)=>ReactNode);differentialShortcuts?:readonly {label:string;text:string}[];fieldHost?:HTMLElement;onFormulaChange?:(formula:Formula)=>void}){
 const sequence=keyboardLayout==='sequence';
 const scientific=keyboardLayout==='scientific';
 const [formula,setFormula]=useState<Formula>(()=>object?.formula??structuredFormula(object?.expression??''));
 const [tab,setTab]=useState<KeyboardTab>('numbers'),[uppercase,setUppercase]=useState(keyboardLayout==='geometry-information'),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const initial=useRef(formula).current;
 function initialSelection():EditorSelection{const last=formulaLeaves(initial).at(-1)!;return {path:last.path,start:last.value.length,end:last.value.length};}
 const selection=useRef<EditorSelection>(initialSelection()),inputs=useRef(new Map<string,HTMLInputElement>()),pendingFocus=useRef<EditorSelection|null>(initialSelection());
 const current=():EditorState=>({formula,selection:selection.current});
 const latestPress=useRef<(key:string)=>void>(()=>{});latestPress.current=press;
 const repeat=useRef<ReturnType<typeof createKeyRepeater>|null>(null);repeat.current??=createKeyRepeater(()=>latestPress.current('backspace'));
 useEffect(()=>{const stop=()=>repeat.current?.stop();window.addEventListener('blur',stop);document.addEventListener('visibilitychange',stop);return()=>{stop();window.removeEventListener('blur',stop);document.removeEventListener('visibilitychange',stop);};},[]);
 function apply(next:EditorState){selection.current=next.selection;pendingFocus.current=next.selection;if(formula!==next.formula)onFormulaChange?.(next.formula);setFormula(next.formula);setVersion(n=>n+1);setError('');}
 const measureCanvas=useRef<HTMLCanvasElement|null>(null);
 function textMetrics(input:HTMLInputElement,text:string){
  measureCanvas.current??=document.createElement('canvas');const context=measureCanvas.current.getContext('2d'),style=getComputedStyle(input);
  if(context)context.font=style.font;
  return {style,width:(context?.measureText(text).width??text.length*parseFloat(style.fontSize))+(parseFloat(style.letterSpacing)||0)*Math.max(0,text.length-1)};
 }
 function fitInputs(){for(const input of inputs.current.values()){
  const {style,width}=textMetrics(input,input.value||input.placeholder),font=parseFloat(style.fontSize);
  const padding=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight)+parseFloat(style.borderLeftWidth)+parseFloat(style.borderRightWidth);
  // Empty row slots are caret stops. Only empty template fields need a wider target.
  const emptyWidth=input.classList.contains('formula-gap')?2:font*.4;
  input.style.width=`${Math.ceil((input.value?width:Math.max(emptyWidth,width))+padding+2)}px`;input.scrollLeft=0;
 }}
 function revealCaret(input:HTMLInputElement){
  const parent=input.closest<HTMLElement>('.structured-formula');if(!parent)return;
  const {style,width}=textMetrics(input,input.value.slice(0,input.selectionStart??input.value.length)),box=parent.getBoundingClientRect(),field=input.getBoundingClientRect(),outer=getComputedStyle(parent);
  const caret=field.left+parseFloat(style.paddingLeft)+width,left=box.left+parseFloat(outer.paddingLeft),right=box.right-parseFloat(outer.paddingRight);
  if(caret>right-3)parent.scrollLeft+=caret-right+10;else if(caret<left+3)parent.scrollLeft+=caret-left-10;
 }
 useLayoutEffect(()=>{fitInputs();const target=pendingFocus.current;if(!target)return;const input=inputs.current.get(target.path.join('.'));if(input){input.focus({preventScroll:true});input.setSelectionRange(target.start,target.end);selection.current=target;revealCaret(input);pendingFocus.current=null;}},[formula,version]);
 useEffect(()=>{let active=true;function refit(){if(active){fitInputs();const input=document.activeElement;if(input instanceof HTMLInputElement&&[...inputs.current.values()].includes(input))revealCaret(input);}}document.fonts.ready.then(refit);document.fonts.addEventListener('loadingdone',refit);window.addEventListener('resize',refit);return()=>{active=false;document.fonts.removeEventListener('loadingdone',refit);window.removeEventListener('resize',refit);};},[]);

 function save(){const expression=flattenFormula(formula);if(!expression.trim()&&!fieldHost){setError(scientific?'请输入算式':sequence?'请输入数列表达式':'请输入函数，例如 x^2+sin(x)');return;}if(validation!=='draft'&&!['integral','sum','matrix'].some(k=>expression.includes(k==='matrix'?'[':k+'('))){try{if(view==='2d')relation2D(expression);else evaluate(expression,1,{},1);}catch(e){setError((e as Error).message);return;}}onSave(expression,formula);}
 function press(key:string){
  if(key==='AC'){apply({formula:slot(''),selection:{path:[],start:0,end:0}});return;}
  if(onKeyInput){onKeyInput(key==='indefinite'?'integral()':key==='xsquare'?'x^2':key==='boxsquare'?'square':key==='boxpower'?'power':key);return;}
  if(key==='enter'){save();return;}if(key==='backspace'){apply(deleteEditorBackward(current()));return;}
  if(key==='left'||key==='right'){apply(moveEditorCursor(current(),key));return;}
  if(key==='abs()'){apply(insertEditorTemplate(current(),'abs',scientific));return;}
  if(key==='exp()'&&keyboardLayout==='transform'){apply(insertEditorTemplate(current(),'exponential'));return;}
  if(key in templateLabels){apply(insertEditorTemplate(current(),sequence&&key==='sum'?'sequence-sum':key,scientific));return;}
  apply(insertEditorText(current(),key==='('? '()':key==='EE'?'E':key));
 }
 function inputKeys(e:React.KeyboardEvent<HTMLInputElement>,path:number[]){
  const input=e.currentTarget,s={path,start:input.selectionStart??0,end:input.selectionEnd??0};selection.current=s;
  if(fieldHost&&e.key==='Escape'){e.preventDefault();onClose();return;}
  if(e.key==='Enter'||scientific&&e.key==='='){e.preventDefault();save();return;}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.key==='Backspace'){e.preventDefault();apply(deleteEditorBackward({formula,selection:s}));return;}
  if(e.key==='ArrowRight'&&s.start===s.end&&s.end===input.value.length||e.key==='ArrowLeft'&&s.start===s.end&&s.start===0){e.preventDefault();apply(moveEditorCursor({formula,selection:s},e.key==='ArrowLeft'?'left':'right'));return;}
  if(['+','-','*','/','='].includes(e.key)){e.preventDefault();apply(insertEditorText({formula,selection:s},e.key));}
 }
 function render(f:Formula,path:number[]=[],parentKind?:Formula['kind']):React.ReactNode{
  if(f.kind==='slot'){
   const gap=parentKind==='row'&&!f.value;
   return <input key={path.join('.')} ref={input=>{if(input)inputs.current.set(path.join('.'),input);else inputs.current.delete(path.join('.'));}} aria-label={`公式槽 ${path.join('.')||'主表达式'}`} className={gap?'formula-gap':undefined} placeholder={gap||!parentKind||parentKind==='power'?'':'□'} value={f.value} inputMode="none" autoComplete="off" autoCapitalize="off" spellCheck={false} style={{width:`${gap ? 0.7 : Math.max(1.4,Math.min(38,f.value.length+.6))}ch`}} onFocus={e=>{selection.current={path,start:e.target.selectionStart??0,end:e.target.selectionEnd??0};}} onSelect={e=>{selection.current={path,start:e.currentTarget.selectionStart??0,end:e.currentTarget.selectionEnd??0};revealCaret(e.currentTarget);}} onKeyDown={e=>inputKeys(e,path)} onChange={e=>{const target=e.currentTarget,s={path,start:target.selectionStart??0,end:target.selectionEnd??0};apply(replaceEditorSlot({formula,selection:s},target.value));}}/>;
  }
  return <FormulaLayout formula={f} renderChild={(child,i)=>render(child,[...path,i],f.kind)} sequence={sequence}/>;
 }
 let activeValue='';try{const active=formulaAt(formula,selection.current.path);if(active.kind==='slot')activeValue=active.value.slice(0,selection.current.start);}catch{}
 const word=activeValue.match(/([A-Za-z]+)$/)?.[1]??'',suggestions=word?functionNames.filter(name=>name.startsWith(word.toLowerCase())).slice(0,6):[];
 function complete(name:string){apply(insertEditorText({formula,selection:{...selection.current,start:selection.current.start-word.length}},name+'()'));}
 function keyButton(key:string,index:number){
  if(key==='+∞'||key==='−∞')return <button type="button" key={index} aria-label={key} disabled={!fieldHost?.closest('.integral-bound-field,.transform-bound-field')}
   onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} onClick={()=>apply({formula:slot(key),selection:{path:[],start:key.length,end:key.length}})}><span className="key-face"><MathText text={key}/></span></button>;
  const shortcut=differentialShortcuts?.[derivativeKeys.indexOf(key)];
  if(shortcut)return <button type="button" key={index} aria-label={'插入 '+shortcut.label} title={shortcut.text}
   onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} onClick={()=>press(shortcut.text)}><span className="key-face key-variable">{shortcut.label}</span></button>;
  const signal=signalKeys[key];if(signal)return <button type="button" key={index} aria-label={signal.name} title={signal.name} onPointerDown={e=>e.preventDefault()} onMouseDown={e=>e.preventDefault()} onClick={()=>press(key)}><span className="key-face"><MathText text={signal.symbol}/></span></button>;
  const label=key==='AC'?'全部清空':sequence&&key==='sum'?'∑':key==='left'?'光标左移':key==='right'?'光标右移':key==='backspace'?'删除字符':key==='enter'?(confirmLabel??(keyboardOnly?'确认当前方框':'确认函数')):key==='xsquare'?'x 平方':key==='boxsquare'?'数的平方':key==='boxpower'?'数的 n 次方':key==='power'?'x 的 n 次方':key==='square'?'平方':key==='root'?'平方根':key==='fraction'?'分数':key==='indefinite'?'不定积分模板':key==='integral'?'积分模板':key==='derivative'?'求导模板':key==='logbase'?'自定义底数对数':key==='EE'?'科学计数法指数':key==='1/()'?'倒数':key==='root()'?'任意次根 root(被开方数,次数)':key==='!'?'阶乘':key==='abs()'?'绝对值':key.endsWith('()')?key.slice(0,-2):key;return <button type="button" key={index} aria-label={label} title={label} className={`${key in templateLabels?'template-key':''} ${scientific&&['Ans','EE','log()'].includes(key)?'scientific-wide-key':''} ${['left','right','backspace','enter'].includes(key)?'control-key':''}`} onPointerDown={e=>{e.preventDefault();if(key==='backspace'){e.currentTarget.setPointerCapture(e.pointerId);repeat.current?.start();}}} onPointerUp={()=>repeat.current?.stop()} onPointerCancel={()=>repeat.current?.stop()} onLostPointerCapture={()=>repeat.current?.stop()} onPointerMove={e=>{if(key==='backspace'){const box=e.currentTarget.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)repeat.current?.stop();}}} onContextMenu={key==='backspace'?e=>e.preventDefault():undefined} onMouseDown={e=>e.preventDefault()} onClick={e=>{if(key==='backspace'&&e.detail>0&&repeat.current?.repeated)return;press(key);}}><span className={`key-face ${/^\p{L}$/u.test(key)||key==='xsquare'?'key-variable':''}`}>{key==='AC'?<span className="key-clear-label">AC</span>:key==='left'?<ArrowLeft size={22}/>:key==='right'?<ArrowRight size={22}/>:key==='backspace'?<Delete size={23}/>:key==='enter'?(scientific?'=':<CornerDownLeft size={23}/>):key==='root'?<Radical className="key-root"><DotSlot/></Radical>:key==='abs()'?<span className="key-template">|<DotSlot/>|</span>:['boxsquare','boxpower'].includes(key)?<span className="key-template key-power"><DotSlot/><sup>{key==='boxsquare'?'2':<DotSlot small/>}</sup></span>:(key==='integral'||key==='indefinite')?<span className="key-integral">∫</span>:key==='derivative'?<span className="key-derivative"><span>d</span><span>dx</span></span>:key==='logbase'?<span className="key-logbase">log<sub><DotSlot small/></sub></span>:key==='fraction'?<span className="key-fraction" aria-hidden="true"><DotSlot/><DotSlot/></span>:key==='EE'?<span>×10<sup>n</sup></span>:key==='1/()'?<span className="key-fraction" aria-hidden="true"><span>1</span><DotSlot/></span>:key==='npr()'?'nPr':key==='ncr()'?'nCr':sequence&&termKeys.includes(key)?<span>{sequenceSymbol}<sub>{key.slice(2,-1)}</sub></span>:<MathText text={templateLabels[key]??(key.endsWith('()')?key.slice(0,-2):key)}/>}</span></button>;}
 const letters=Array.from(uppercase?'ABCDEFGHIJKLMNOPQRSTUVWXYZ':'abcdefghijklmnopqrstuvwxyz').filter(letter=>!sequence||!/[yz]/i.test(letter));
 const termKeys=/^(?![yz])[a-z]$/i.test(sequenceSymbol)?['n','n+1','n-1','0','1'].map(index=>`${sequenceSymbol}(${index})`):[];
 const sequenceTemplateKeys=['sum',...termKeys,'fraction','boxsquare','boxpower','root','(',')','=',';',',','left','right','backspace','enter'];
 const activeTabs=scientific?scientificTabs:sequence?sequenceTabs:keyboardLayout==='equation'?equationTabs:tabs;
 const numberKeys=differentialShortcuts?differentialNumericKeys:scientific?scientificNumericKeys:sequence?sequenceNumericKeys:keyboardLayout==='complex'?complexNumericKeys:keyboardLayout==='definite-integral'?definiteIntegralKeys:keyboardLayout==='geometry-information'?informationNumericKeys:keyboardLayout==='geometry'?geometryNumericKeys:view==='3d'?numeric3DKeys:numericKeys;
 const activeKeys=tab==='functions'?(keyboardLayout==='geometry-information'?informationFunctionKeys:scientific?scientificFunctionKeys:sequence?sequenceFunctionKeys:keyboardLayout==='complex'?complexFunctionKeys:keyboardLayout==='transform'?transformFunctionKeys:functionKeys):tab==='symbols'?symbolKeyboardKeys(keyboardLayout):tab==='templates'?(sequence?sequenceTemplateKeys:templateKeys):letters;
 const expression=flattenFormula(formula);
 const plainNotation=formula.kind==='slot'&&/[\^*/·]|(?:sqrt|cbrt|root|exp|pow)\s*\(/.test(expression);
 let calculation='';try{if(!scientific&&expression&&freeVariables(expression,[]).length===0&&!expression.includes('=')){const value=evaluate(expression,0,{});if(Number.isFinite(value))calculation='= '+Number(value.toPrecision(10));}}catch{}
 const field=<div className="structured-formula" onClick={event=>{
  if(event.target instanceof HTMLInputElement)return;
  const last=formulaLeaves(formula).at(-1);
  if(!last)return;
  const input=inputs.current.get(last.path.join('.'));
  if(!input)return;
  input.focus({preventScroll:true});
  input.setSelectionRange(last.value.length,last.value.length);
  selection.current={path:last.path,start:last.value.length,end:last.value.length};
  revealCaret(input);
 }}>{render(formula)}</div>;
 return <div className={inline?'inline-editor':'editor-backdrop'} onClick={inline?undefined:onClose}><section className={`formula-editor reference-keyboard-editor ${keyboardOnly?'keyboard-only-editor':''} ${keyboardLayout==='equation'?'equation-keyboard-layout':''}`} role={inline?'region':'dialog'} aria-modal={inline?undefined:true} aria-label={keyboardLayout==='equation'?'方程输入键盘':sequence?'数列输入键盘':scientific?'科学计算键盘':'数学公式编辑器'} onClick={e=>e.stopPropagation()}>
  <div className="dialog-heading"><div><span className="eyebrow">{sequence?'数列与级数':`${viewNames[view]} · 独立输入`}</span><h2>{sequence?(object?.name??'数列表达式'):object?'编辑本页函数':'添加本页函数'}</h2></div><div className="editor-heading-actions">{onToggleWorkspace&&<button className="keyboard-workspace-toggle" aria-label={workspaceHidden?'展开工作区':'收起工作区'} aria-expanded={!workspaceHidden} onClick={onToggleWorkspace}>{workspaceHidden?<ChevronUp size={21}/>:<ChevronDown size={21}/>}</button>}{onSettings&&<button aria-label="主题外观" title="切换主题" onClick={onSettings}><Palette size={18}/></button>}<button className="icon-button" aria-label="关闭公式编辑器" title="收起数学键盘" onClick={onClose}><X size={20}/></button></div></div>
  {fieldHost?createPortal(<div className="reference-keyboard-editor inline-formula-field" role="group" aria-label={object?.name}>{field}</div>,fieldHost):!keyboardOnly&&field}
  {!keyboardOnly&&plainNotation&&<div className="formula-editor-notation math" aria-label="排版预览"><EquationMath text={expression}/></div>}
  {!keyboardOnly&&calculation&&<output className="calculation-preview" aria-label="计算结果">{calculation}</output>}
  {!keyboardOnly&&<div className="input-assistance"><button className="clear-formula" onClick={()=>apply({formula:slot(''),selection:{path:[],start:0,end:0}})}>清空</button>{suggestions.length?<div className="function-suggestions">{suggestions.map(name=><button key={name} onPointerDown={e=>e.preventDefault()} onClick={()=>complete(name)}>{name}(□)</button>)}</div>:null}<button className="exit-template" onPointerDown={e=>e.preventDefault()} onClick={()=>{let next=current();for(let i=0;i<60;i++){const moved=moveEditorCursor(next,'right');if(moved.selection.path.join('.')!==next.selection.path.join('.')){next=moved;break;}if(moved.selection.start===next.selection.start)break;next=moved;}apply(next);}}><MoveRight size={15}/>下一输入位置</button></div>}
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="reference-keyboard"><div className="keyboard-tabs reference-tabs" role="tablist" aria-label="数学键盘分类">{activeTabs.map(([value,label,description])=><button role="tab" aria-selected={tab===value} aria-label={description} key={value} className={tab===value?'active':''} onPointerDown={e=>e.preventDefault()} onClick={()=>setTab(value)}>{label}</button>)}</div>
   {tab==='differential'?<div className="equation-differential-panel">{typeof differentialTools==='function'?differentialTools(text=>apply(insertEditorText(current(),text))):differentialTools}<div className="reference-keys equation-differential-actions">{['left','right','backspace','enter'].map(keyButton)}</div></div>:tab==='numbers'?(keyboardLayout==='equation'&&!differentialShortcuts?<><div className="reference-keys numeric-desktop">{equationNumericKeys.map(keyButton)}</div><div className="reference-keys numeric-phone">{equationPhoneKeys.map(keyButton)}</div></>:<div className="reference-keys numeric-standard">{numberKeys.map(keyButton)}</div>):<div className={`reference-keys ${tab==='letters'?'letter-keys':'other-keys'}`}>{activeKeys.map(keyButton)}{tab==='letters'&&<><button className={`control-key ${uppercase?'active':''}`} aria-label="切换字母大小写" onPointerDown={e=>e.preventDefault()} onClick={()=>setUppercase(!uppercase)}><span className="key-face">⇧</span></button>{['(',')','+','left','right','backspace','enter'].map(keyButton)}</>}</div>}
  </div>
  {!keyboardOnly&&<div className="editor-footer"><button className="primary" onClick={save}><CornerDownLeft size={17}/>{confirmLabel??(object?'保存本页函数':'添加到本页')}</button></div>}
 </section></div>;
}


