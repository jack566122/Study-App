import {useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Delete, X} from 'lucide-react';
import {LiquidGlassButton} from '../../components/LiquidGlass';
import {compileReadout, evaluateReadout, type BodyMeasurement} from './telemetry';
import {objectLabels, type ExperimentObject} from './scene';

export function ReadoutEditor({objects, measurements, onAdd, onClose}: {
  objects: ExperimentObject[]; measurements: Map<number, BodyMeasurement>;
  onAdd: (expression: string) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const selection = useRef<number | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const preview = useMemo(() => {
    if (!draft) return '';
    try { const result = evaluateReadout(compileReadout(draft), measurements); return `${Number(result.value.toPrecision(7))} ${result.unit}`; }
    catch (error) { return (error as Error).message; }
  }, [draft, measurements]);
  useLayoutEffect(() => {
    const previous = document.activeElement;
    dialog.current!.showModal();
    input.current?.focus();
    return () => { dialog.current?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  useLayoutEffect(() => {
    if (selection.current === null) return;
    input.current?.focus();
    input.current?.setSelectionRange(selection.current, selection.current);
    selection.current = null;
  }, [draft]);

  function insert(text: string, inside = false) {
    const start = input.current?.selectionStart ?? draft.length;
    const end = input.current?.selectionEnd ?? start;
    if (text === ')' && start === end && draft[start] === ')') {
      input.current?.focus(); input.current?.setSelectionRange(start + 1, start + 1);
      return;
    }
    const next = draft.slice(0, start) + text + draft.slice(end);
    if (next.length > 160) return;
    selection.current = start + text.length - (inside ? 1 : 0);
    setDraft(next); setError('');
  }
  function erase() {
    const start = input.current?.selectionStart ?? draft.length;
    const end = input.current?.selectionEnd ?? start;
    const from = start === end ? Math.max(0, start - 1) : start;
    selection.current = from;
    setDraft(draft.slice(0, from) + draft.slice(end)); setError('');
  }
  function confirm() {
    try {
      const compiled = compileReadout(draft);
      // A readout can be added before the first step supplies acceleration.
      try { evaluateReadout(compiled, measurements); }
      catch (error) { if (!['等待下一物理步', '除数为 0'].includes((error as Error).message)) throw error; }
      onAdd(draft.trim());
    } catch (error) { setError((error as Error).message); }
  }
  return <dialog ref={dialog} className="mechanics-readout-editor" aria-label="添加信息" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><strong>添加信息</strong><LiquidGlassButton aria-label="关闭信息键盘" onClick={onClose}><X size={18}/></LiquidGlassButton></header>
    <div className="mechanics-readout-compose">
      <input ref={input} aria-label="信息公式" inputMode="none" maxLength={160} value={draft} autoComplete="off" spellCheck={false}
        onChange={event => { setDraft(event.target.value); setError(''); }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); confirm(); } }}/>
      <output aria-label="公式预览" role={error ? 'alert' : undefined}>{error || preview || 'v 速率 · a 加速度大小 · x/y 坐标'}</output>
    </div>
    <div className="mechanics-readout-keyboard">
      <section aria-label="物理量键盘" className="mechanics-quantity-keys">
        {['v', 'a', 'x', 'y'].map(name => <button key={name} type="button" onPointerDown={event => event.preventDefault()} onClick={() => insert(`${name}()`, true)}>{name}()</button>)}
      </section>
      <section aria-label="运算键盘" className="mechanics-number-keys">
        {['7','8','9','÷','4','5','6','×','1','2','3','−','0','.','(', '+',')'].map(key => <button key={key} type="button" onPointerDown={event => event.preventDefault()} onClick={() => insert(key)}>{key}</button>)}
        <button type="button" onPointerDown={event => event.preventDefault()} onClick={erase} aria-label="退格"><Delete size={18}/></button>
        <button type="button" onClick={() => { setDraft(''); setError(''); }}>清空</button>
        <button type="button" className="mechanics-primary" onClick={confirm} disabled={!draft.trim()}>确认添加</button>
      </section>
      <section aria-label="可用物体编号" className="mechanics-number-picker">
        {objects.map(object => <button key={object.id} type="button" onPointerDown={event => event.preventDefault()} onClick={() => insert(String(object.number))}>#{object.number} {objectLabels[object.kind]}</button>)}
        {objects.length === 0 && <p>先在场景中放置物体</p>}
      </section>
    </div>
  </dialog>;
}
