import {Trash2} from 'lucide-react';
import {LiquidGlassButton} from '../../components/LiquidGlass';
import {ThemeSelect} from '../../components/ThemeSelect';
import {ModelColorField} from './ModelColorField';
import {NumberField} from './MechanicsInspector';
import {connectionLabels, connectionLimits, connectionWorldPoint, withConnectionLength, type ConnectionAnchor, type ExperimentConnection} from './connections';
import {isDynamic, objectLabels, type ExperimentObject} from './scene';
import {connectionAngle, type HangingPatch} from './connectionEditing';

export function ConnectionInspector({connection, objects, disabled, onChange, onEdit, onDelete, onColorChange}: {
  connection: ExperimentConnection; objects: ExperimentObject[]; disabled: boolean;
  onChange: (next: ExperimentConnection) => void; onDelete: () => void;
  onColorChange: (color: string) => void;
  onEdit: (patch: HangingPatch) => void;
}) {
  const a = connectionWorldPoint(connection.a, objects)!, b = connectionWorldPoint(connection.b, objects)!;
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  const hanging = connection.a.bodyId === null;
  const angle = connection.fixed ? connection.angle ?? connectionAngle(connection, objects) : connectionAngle(connection, objects);
  function endpoint(key: 'a' | 'b', label: string) {
    const anchor = connection[key];
    function patch(changes: Partial<ConnectionAnchor>) {
      onChange({...connection, [key]: {...anchor, ...changes}});
    }
    return <fieldset className="mechanics-endpoint" disabled={disabled}>
      <legend>{label}</legend>
      <ThemeSelect label={label + '附着对象'} value={anchor.bodyId ?? ''}
        options={[...(objects.some(item => item.id === connection[key === 'a' ? 'b' : 'a'].bodyId && isDynamic(item.kind)) ? [{value: '', label: '固定在世界'}] : []), ...objects.filter(object => {
          const other = connection[key === 'a' ? 'b' : 'a'].bodyId;
          const otherBody = objects.find(item => item.id === other);
          return object.id !== other && (isDynamic(object.kind) || (otherBody && isDynamic(otherBody.kind)));
        }).map((object, i) => ({value: object.id, label: `${objectLabels[object.kind]} · ${i + 1}`}))]}
        onChange={bodyId => patch({bodyId: bodyId || null, x: 0, y: 0})} topLayer/>
      <div className="mechanics-field-grid">
        <NumberField label={label + ' x'} unit="m" value={anchor.x} limits={connectionLimits.anchor} disabled={disabled} onChange={x => patch({x})}/>
        <NumberField label={label + ' y'} unit="m" value={anchor.y} limits={connectionLimits.anchor} disabled={disabled} onChange={y => patch({y})}/>
      </div>
    </fieldset>;
  }
  return <>
    <div className="mechanics-inspector-object-heading"><strong>{connection.number && `#${connection.number} `}{connectionLabels[connection.kind]}</strong>
      <LiquidGlassButton aria-label="删除连接" disabled={disabled} onClick={onDelete}><Trash2 size={16}/></LiquidGlassButton>
    </div>
    <ModelColorField kind={connection.kind} value={connection.color} disabled={disabled} onChange={onColorChange}/>
    <div className="mechanics-field-grid">
      <NumberField label={connection.kind === 'spring' ? '弹簧原长' : connection.kind === 'rope' ? '绳长上限' : '杆长'}
        unit="m" value={connection.length} limits={connectionLimits.length} disabled={disabled} onChange={length => connection.kind === 'spring' ? onChange({...connection, length}) : hanging || connection.freeEnd ? onEdit({length}) : onChange(withConnectionLength(connection, length))}/>
      {(hanging || connection.freeEnd) && <NumberField label="旋转角度" unit="°" value={angle} limits={[-360000, 360000]} disabled={disabled} onChange={angle => onEdit({angle})}/>}
      {hanging && (['x', 'y'] as const).map(key => <NumberField key={key} label={`悬挂点 ${key}`} unit="m"
        value={connection.a[key]} limits={connectionLimits.anchor} disabled={disabled} onChange={value => onEdit({origin: {...connection.a, [key]: value}})}/>)}
      {connection.kind === 'spring' && <>
        <NumberField label="弹簧实际长度" unit="m" value={span} limits={connectionLimits.length} disabled={disabled || !hanging && !connection.freeEnd} onChange={span => onEdit({span})}/>
        <NumberField label="弹簧刚度" unit="N/m" value={connection.stiffness} limits={connectionLimits.stiffness} disabled={disabled} onChange={stiffness => onChange({...connection, stiffness})}/>
        <NumberField label="阻尼系数" unit="N·s/m" value={connection.damping} limits={connectionLimits.damping} disabled={disabled} onChange={damping => onChange({...connection, damping})}/>
      </>}
    </div>
    {hanging ? connection.kind !== 'spring' && <>
      <div className="mechanics-switch-row"><span>{connection.kind === 'rod' ? '固定杆' : '固定绳'}</span>
        <button type="button" role="switch" aria-label={connection.kind === 'rod' ? '固定杆' : '固定绳'} aria-checked={!!connection.fixed}
          disabled={disabled} className="mechanics-switch" onClick={() => onEdit({fixed: !connection.fixed})}>
          <span className="mechanics-switch-label" aria-hidden="true">{connection.fixed ? '开' : '关'}</span><span className="mechanics-switch-thumb" aria-hidden="true"/>
        </button>
      </div>
    </> : !connection.freeEnd && <>{endpoint('a', '连接点 A')}{endpoint('b', '连接点 B')}</>}
  </>;
}
