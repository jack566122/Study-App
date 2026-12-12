import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,Pencil,Plus,X} from 'lucide-react';
import {compileInformationExpression,evaluateInformationExpression,informationExpressionFormula,informationFunctions,informationReferenceNames,type InformationExpression,type InformationValue} from '../geometryInformationExpression';
import type {GeometryObject} from '../geometryUi';
import type {GeometryShape} from '../geometryRuntime';
import type {Dimension} from '../moduleCatalog';
import {FloatingGlassToolbar} from './LiquidGlass';
import {AnalysisField} from './AnalysisControls';
import {useInlineFormulaKeyboard} from './useInlineFormulaKeyboard';
import {FormulaNotation} from './FormulaLayout';
import {slot} from '../model';
import '../geometry-information.css';

type Props={objects:GeometryObject[];shapes:Map<string,GeometryShape>;dimension:Dimension;active:boolean;target:string;selecting:boolean;onPick:()=>void;onTarget:(id:string)=>void;onCancel:()=>void};
type Card={id:number;dimension:Dimension;expression:InformationExpression};
type Draft={id?:number;source:string;original?:InformationExpression};
const format=(value:number)=>String(Number(value.toPrecision(10)));
export function GeometryInformationOverlay({objects,shapes,dimension,active,selecting,onTarget,onCancel}:Props){
 const [cards,setCards]=useState<Card[]>([]),[draft,setDraft]=useState<Draft>();
 const stack=useRef<HTMLDivElement>(null),[keyboardContainer,setKeyboardContainer]=useState<Element|null>(null);
 useLayoutEffect(()=>setKeyboardContainer(stack.current?.closest('.geometry-workbench')??null),[]);
 const nextId=useRef(1),keyboard=useInlineFormulaKeyboard(active,informationFunctions);
 useLayoutEffect(()=>{
  const panel=stack.current,dock=keyboardContainer?.querySelector<HTMLElement>('.geometry-information-keyboard');
  if(!panel||!dock||!keyboard.field)return;
  const resize=()=>{const p=panel.getBoundingClientRect(),k=dock.getBoundingClientRect(),overlaps=p.left<k.right&&p.right>k.left;panel.style.setProperty('--geometry-information-available-height',overlaps?`${Math.max(80,k.top-p.top-8)}px`:'100dvh');};
  resize();const observer=new ResizeObserver(resize);observer.observe(dock);window.addEventListener('resize',resize);
  return()=>{observer.disconnect();window.removeEventListener('resize',resize);panel.style.removeProperty('--geometry-information-available-height');};
 },[keyboard.field,keyboardContainer]);
 useEffect(()=>{if(!active){setDraft(undefined);keyboard.close();}},[active]);
 useEffect(()=>{setDraft(undefined);keyboard.close();},[dimension]);
 const preview=useMemo(()=>{
  if(!draft?.source.trim())return {};
  try{const expression=compileInformationExpression(draft.source,objects,draft.original),result=evaluateInformationExpression(expression,shapes,objects);return {expression,result};}catch(error){return {error:(error as Error).message};}
 },[draft,objects,shapes]);
 const values=useMemo(()=>new Map<number,{result?:InformationValue;error?:string}>(cards.map(card=>{
  try{return [card.id,{result:evaluateInformationExpression(card.expression,shapes,objects)}] as const;}catch(error){return [card.id,{error:(error as Error).message}] as const;}
 })),[cards,objects,shapes]);
 const displayed=cards.filter(c=>c.dimension===dimension);
 function start(){keyboard.close();onTarget('');setDraft({source:''});}
 function edit(card:Card){keyboard.close();onTarget('');setDraft({id:card.id,source:card.expression.source,original:card.expression});}
 function cancelDraft(){keyboard.close();setDraft(undefined);onTarget('');}
 function save(){
  if(!draft||!preview.expression||preview.error)return;
  const card:Card={id:draft.id??nextId.current++,dimension,expression:preview.expression};
  setCards(old=>draft.id?old.map(c=>c.id===card.id?card:c):[...old,card]);cancelDraft();
 }
 return <>
  <div ref={stack} className="geometry-information-stack" data-open={active} data-picking={selecting} role="region" aria-label="几何信息显示">
   {active&&<FloatingGlassToolbar className="geometry-information-card geometry-information-manager" role="region" aria-label="信息管理">
    <div className="geometry-information-heading"><strong>信息</strong>{active&&<><button type="button" aria-label="添加信息" onClick={start}><Plus size={16}/></button><button type="button" aria-label="关闭信息界面" onClick={onCancel}><X size={15}/></button></>}</div>
    <div className="geometry-information-results">{displayed.map(card=>{
     const data=values.get(card.id);
     return <div key={card.id} className="geometry-information-result" role="group" aria-label={`算式信息 ${card.id}`}>
      <span className="geometry-information-formula math"><FormulaNotation formula={informationExpressionFormula(card.expression)}/></span>
      <output className="geometry-information-value" data-info-expression={card.expression.source} data-info-number={data?.result?.value}>{data?.result?(data.result.approximate?'≈ ':'= ')+format(data.result.value):'暂不可用'}</output>
      {active&&<div className="geometry-information-row-actions"><button type="button" aria-label={`修改信息 ${card.id}`} onClick={()=>edit(card)}><Pencil size={12}/></button><button type="button" aria-label={`移除信息 ${card.id}`} onClick={()=>setCards(old=>old.filter(c=>c.id!==card.id))}><X size={13}/></button></div>}
      {data?.error&&<small role="status">{data.error}</small>}
     </div>;
    })}</div>
    {active&&!draft&&!displayed.length&&<p>点击＋添加要显示的信息</p>}
    {active&&draft&&<div className="geometry-information-draft" role="group" aria-label="添加信息设置">
     <AnalysisField label="信息算式" value={draft.source} notation={preview.expression?informationExpressionFormula(preview.expression):slot(draft.source)} math onChange={source=>setDraft(old=>old?{...old,source}:old)} onEdit={input=>keyboard.open(input,informationReferenceNames(input.value))}/>
     {preview.result&&<output aria-label="信息算式预览">{preview.result.approximate?'≈ ':''}{format(preview.result.value)}</output>}
     {preview.error&&<p className="geometry-error" role="status">{preview.error}</p>}
     <div className="geometry-information-draft-actions"><button type="button" onClick={cancelDraft}>取消</button><button type="button" className="geometry-information-done" aria-label="确认显示信息" disabled={!preview.expression||!!preview.error} onClick={save}><Check size={13}/>显示信息</button></div>
    </div>}
   </FloatingGlassToolbar>}
  </div>
  {keyboardContainer&&createPortal(keyboard.render({keyboardLayout:'geometry-information',className:'geometry-information-keyboard'}),keyboardContainer)}
 </>;
}
