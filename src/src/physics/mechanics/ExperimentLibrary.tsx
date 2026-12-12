import {FolderOpen, Plus, Save, X} from 'lucide-react';
import {useLayoutEffect, useRef, useState} from 'react';
import {LiquidGlassButton} from '../../components/LiquidGlass';
import type {SavedExperiment} from './experimentFiles';

type Props = {
  mode: 'save' | 'open';
  onModeChange: (mode: 'save' | 'open') => void;
  name: string;
  currentId: string | null;
  experiments: SavedExperiment[];
  error: string;
  close: () => void;
  onSave: (name: string, copy: boolean) => void;
  onOpen: (experiment: SavedExperiment) => void;
  onNew: () => void;
};

export function ExperimentLibrary({mode, onModeChange, name, currentId, experiments, error, close, onSave, onOpen, onNew}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(name);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const heading = mode === 'save' ? '保存实验' : '打开实验';
  return <dialog ref={dialog} className="mechanics-library" aria-label={heading}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2>{heading}</h2><LiquidGlassButton aria-label="关闭实验文件" onClick={close}><X size={18}/></LiquidGlassButton></header>
    <nav className="mechanics-library-tabs" aria-label="实验文件操作">
      <LiquidGlassButton aria-pressed={mode === 'open'} onClick={() => onModeChange('open')}><FolderOpen size={16}/>打开实验</LiquidGlassButton>
      <LiquidGlassButton aria-pressed={mode === 'save'} onClick={() => onModeChange('save')}><Save size={16}/>保存实验</LiquidGlassButton>
    </nav>
    {error && <p className="mechanics-library-error" role="alert">{error}</p>}
    {mode === 'save' ? <form onSubmit={event => { event.preventDefault(); if (draft.trim()) onSave(draft.trim(), false); }}>
      <label>实验名称<input value={draft} maxLength={60} onChange={event => setDraft(event.target.value)} autoFocus/></label>
      <p>保存实验的初始条件。运行和暂停时的临时状态在重置后恢复。</p>
      <div className="mechanics-library-actions">
        {currentId && <LiquidGlassButton disabled={!draft.trim()} onClick={() => onSave(draft.trim(), true)}>另存为</LiquidGlassButton>}
        <button type="submit" className="mechanics-primary" disabled={!draft.trim()}><Save size={16}/>保存</button>
      </div>
    </form> : <>
      <div className="mechanics-library-list">
        {experiments.length === 0 && !error && <p>这个浏览器中还没有保存的实验。</p>}
        {experiments.map(item => <button key={item.id} type="button" onClick={() => onOpen(item)}>
          <FolderOpen size={18}/><span>{item.name}</span><small>{item.scene.objects.length} 个物体</small>
        </button>)}
      </div>
      <div className="mechanics-library-actions"><LiquidGlassButton onClick={onNew}><Plus size={18}/>新建空白实验</LiquidGlassButton></div>
    </>}
  </dialog>;
}
