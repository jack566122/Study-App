import {useLayoutEffect, useRef, useState, type InputHTMLAttributes} from 'react';
import {createPortal} from 'react-dom';
import {FormulaEditor} from '../components/FormulaEditor';
import {structuredFormula} from '../structuredFormula';
import {parameterNames, parameterValue, type ParameterDrafts} from './parameterValue';
import './parameterKeyboard.css';

type ParameterInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label:string; value:string; unit?:string; disabled?:boolean; numeric?:boolean;
  onApply:(expression:string, parameters:ParameterDrafts)=>string|void;
};

export function PhysicsParameterInput({label, value, unit, disabled, numeric, onApply, ...inputProps}: ParameterInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const pressedPointer = useRef<number | null>(null);
  const [initial, setInitial] = useState<string|null>(null);
  const host = initial !== null && !disabled && input.current?.closest('.mechanics-workbench,.el-lab');
  return <>
    <input {...inputProps} ref={input} value={value} disabled={disabled} inputMode="none"
      autoComplete="off" spellCheck={false} aria-haspopup="dialog"
      onPointerDown={event => {pressedPointer.current = event.pointerId;}}
      onPointerCancel={() => {pressedPointer.current = null;}}
      onClick={event => {
        // On mobile a panel can appear under the finger between canvas pointerup and click.
        const click = event.nativeEvent;
        const pointer = pressedPointer.current;
        pressedPointer.current = null;
        if (click instanceof PointerEvent && click.pointerType === 'touch' && click.pointerId !== pointer) return;
        setInitial(value);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter' && inputProps.readOnly) {event.preventDefault();setInitial(value);}
        else inputProps.onKeyDown?.(event);
      }}/>
    {host && createPortal(<KeyboardDialog label={label} value={initial!} unit={unit} numeric={numeric} onApply={onApply}
      onClose={() => setInitial(null)}/>,host)}
  </>;
}

function KeyboardDialog({label,value,unit,numeric,onApply,onClose}: {
  label:string; value:string; unit?:string; numeric?:boolean;
  onApply:(expression:string, parameters:ParameterDrafts)=>string|void; onClose:()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [drafts, setDrafts] = useState<ParameterDrafts>({});
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} className="physics-parameter-dialog" aria-label={`${label}数学键盘`}
    onKeyDown={event => {if (event.key === 'Escape') event.stopPropagation();}}
    onCancel={event => {event.preventDefault();onClose();}}>
    <div className="physics-parameter-heading"><strong>{label}</strong>{unit && <span>{unit}</span>}</div>
    {numeric && <details className="physics-letter-parameters">
      <summary>字母参数 a、b、c</summary>
      <div>{parameterNames.map(name => <label key={name}>{name}
        <PhysicsParameterInput readOnly label={`字母参数 ${name}`} aria-label={`字母参数 ${name}`} value={drafts[name]??''}
          onApply={expression => {
            try {
              const result = parameterValue(expression);
              setDrafts({...drafts,[name]:String(result)});
              setError('');
            } catch (problem) {return (problem as Error).message;}
          }}/>
      </label>)}</div>
    </details>}
    {error && <p className="physics-parameter-error" role="alert">{error}</p>}
    <FormulaEditor inline validation="draft" confirmLabel="应用参数" onClose={onClose}
      object={{id:'physics-parameter',name:label,expression:value,formula:structuredFormula(value),visible:true,color:'#4283cf'}}
      onSave={expression => {
        const message = onApply(expression, drafts);
        if (message) setError(message);
        else onClose();
      }}/>
  </dialog>;
}
