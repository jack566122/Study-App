import {useMemo} from 'react';
import {Plus, Trash2, X} from 'lucide-react';
import {LiquidGlassButton, LiquidGlassLabel} from '../../components/LiquidGlass';
import {objectLabels, type ExperimentObject} from './scene';
import {connectionLabels, type ExperimentConnection} from './connections';
import {compileReadout, evaluateReadout, type BodyMeasurement} from './telemetry';
import {fieldLabels, type ExperimentField} from './fields';

export function ItemList({objects, connections, fields = [], running, onSelect, onDelete, onClose}: {
  objects: ExperimentObject[]; connections: ExperimentConnection[]; running: boolean;
  fields?: ExperimentField[];
  onSelect: (id: string, connection: boolean) => void; onDelete: (id: string, connection: boolean) => void; onClose: () => void;
}) {
  const items = [...objects.map(item => ({...item, label: objectLabels[item.kind], connection: false})),
    ...connections.map(item => ({...item, label: connectionLabels[item.kind], connection: true})),
    ...fields.map(item => ({...item, label: fieldLabels[item.kind], connection: false}))].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  return <LiquidGlassLabel className="mechanics-item-list" role="region" aria-label="场景物品列表">
    <header><strong>场景物品 · {items.length}</strong><LiquidGlassButton aria-label="关闭物品列表" onClick={onClose}><X size={16}/></LiquidGlassButton></header>
    <div className="mechanics-item-rows">{items.map(item => <div key={item.id}>
      <button type="button" className="mechanics-item-select" onClick={() => onSelect(item.id, item.connection)}>#{item.number} {item.label}</button>
      <LiquidGlassButton aria-label={`删除 #${item.number}`} title={running ? '暂停后删除' : `删除 #${item.number}`} disabled={running} onClick={() => onDelete(item.id, item.connection)}><Trash2 size={15}/></LiquidGlassButton>
    </div>)}{items.length === 0 && <p>场景中还没有物品</p>}</div>
  </LiquidGlassLabel>;
}

export function ReadoutPanel({expressions, measurements, onAdd, onRemove, onClose}: {
  expressions: string[]; measurements: Map<number, BodyMeasurement>;
  onAdd: () => void; onRemove: (index: number) => void; onClose: () => void;
}) {
  const compiled = useMemo(() => expressions.map(expression => {
    try { return {expression, compiled: compileReadout(expression)}; }
    catch (error) { return {expression, error: (error as Error).message}; }
  }), [expressions]);
  return <LiquidGlassLabel className="mechanics-readouts" role="region" aria-label="信息显示栏">
    <header><strong>信息</strong><div>
      <LiquidGlassButton aria-label="添加信息" onClick={onAdd}><Plus size={17}/></LiquidGlassButton>
      <LiquidGlassButton aria-label="关闭信息显示" onClick={onClose}><X size={16}/></LiquidGlassButton>
    </div></header>
    <div className="mechanics-readout-rows">{compiled.map((item, index) => {
      let value = '—', unit = '', error = item.error;
      if (item.compiled) try {
        const result = evaluateReadout(item.compiled, measurements);
        value = String(Number(result.value.toPrecision(7))); unit = result.unit;
      } catch (problem) { error = (problem as Error).message; }
      return <div className="mechanics-readout-row" key={`${index}-${item.expression}`} data-expression={item.expression}>
        <span className="mechanics-readout-expression">{item.expression}</span>
        <output aria-label={item.expression} title={error} data-value={error ? undefined : value}><b>{value}</b><small>{unit}</small></output>
        <LiquidGlassButton aria-label={`移除信息 ${index + 1}`} onClick={() => onRemove(index)}><X size={13}/></LiquidGlassButton>
        {error && <small className="mechanics-readout-error">{error}</small>}
      </div>;
    })}</div>
  </LiquidGlassLabel>;
}
