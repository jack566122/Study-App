import {Copy, Pencil, Plus, Trash2} from 'lucide-react';
import {useEffect, useId, useState} from 'react';
import {LiquidGlassButton} from '../../components/LiquidGlass';
import {ThemeSelect} from '../../components/ThemeSelect';
import {NumberField} from './MechanicsInspector';
import {fieldLabels, type ExperimentField, type FieldShape} from './fields';
import {validateExpression} from './fieldExpressions';
import {resizeFieldGeometry} from './fieldEditing';
import {ColorSliders} from './ModelColorField';
import {PhysicsParameterInput} from '../PhysicsParameterKeyboard';
import type {Vector} from './scene';
import './fields.css';

const shapes: {value: FieldShape; label: string}[] = [
  {value: 'circle', label: '圆形'}, {value: 'ellipse', label: '椭圆'},
  {value: 'square', label: '正方形'}, {value: 'rectangle', label: '矩形'},
  {value: 'equilateral', label: '正三角形'}, {value: 'triangle', label: '三角形'},
  {value: 'polygon', label: '多边形'}, {value: 'freehand', label: '自由绘制'},
  {value: 'mathematical', label: '数学区域'},
];
const operations = [
  {value: 'intersection', label: '交集 · 且'},
  {value: 'union', label: '并集 · 或'},
  {value: 'difference', label: '差集 · 扣除'},
];
const fmt = (value: number) => String(Number(value.toPrecision(10)));
const coordinateLimits = [-100000, 100000] as const;
const dimensionLimits = [.001, 100000] as const;

/** Keep incomplete expressions visible in the editor, outside the live scene. */
function ExpressionField({label, value, unit, disabled, condition = false, onChange}: {
  label: string; value: string; unit?: string; disabled: boolean; condition?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const error = validateExpression(draft, condition);
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  function commit() {
    if (error) return;
    setEditing(false);
    if (draft.trim() !== value) onChange(draft.trim());
  }
  return <div className="mechanics-expression-field">
    <label htmlFor={id}>{label}{unit && <span>{unit}</span>}</label>
    <PhysicsParameterInput id={id} type="text" label={label} unit={unit} value={draft} disabled={disabled}
      aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
      onChange={event => {setEditing(true);setDraft(event.target.value);}} onBlur={() => {if (editing) commit();}}
      onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') {event.preventDefault(); setDraft(value); setEditing(false);}
      }}
      onApply={expression=>{
        const problem = validateExpression(expression,condition);
        if (problem) return problem;
        setEditing(false);setDraft(expression);
        if (expression !== value) onChange(expression);
      }}/>
    {error && <small id={`${id}-error`} role="alert">{error}</small>}
  </div>;
}

function SwitchRow({label, value, disabled, onChange}: {label: string; value: boolean; disabled: boolean; onChange: () => void}) {
  return <div className="mechanics-switch-row"><span>{label}</span>
    <button type="button" role="switch" aria-label={label} className="mechanics-switch" aria-checked={value}
      disabled={disabled} onClick={onChange}>
      <span className="mechanics-switch-label" aria-hidden="true">{value ? '开' : '关'}</span>
      <span className="mechanics-switch-thumb" aria-hidden="true"/>
    </button>
  </div>;
}

function PolygonEditor({field, disabled, onChange, onDraw}: {
  field: ExperimentField; disabled: boolean; onChange: (points: Vector[]) => void; onDraw?: () => void;
}) {
  const serialize = (points: Vector[]) => points.map(point => `${fmt(point.x)}, ${fmt(point.y)}`).join('\n');
  const editablePoints = field.shape === 'triangle' && field.points.length !== 3 ? [
    {x: -field.width / 2, y: -field.height / 2}, {x: field.width / 2, y: -field.height / 2}, {x: 0, y: field.height / 2},
  ] : field.points;
  const [draft, setDraft] = useState(() => serialize(editablePoints));
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const id = useId();
  useEffect(() => { if (!editing) setDraft(serialize(editablePoints)); }, [field.points, field.width, field.height, editing]);
  function apply() {
    const lines = draft.trim().split(/[;\n]+/).filter(line => line.trim());
    if (field.shape === 'triangle' && lines.length !== 3) {setError('三角形须有 3 个顶点，每行一组 x, y。'); return;}
    if (lines.length < 3 || lines.length > 256) {setError('请输入 3 至 256 个顶点，每行一组 x, y。'); return;}
    const points = lines.map(line => line.trim().split(/[,，\s]+/).map(Number));
    if (points.some(point => point.length !== 2 || point.some(value => !Number.isFinite(value) || Math.abs(value) > 100000))) {
      setError('每行须为两个有效坐标，例如 -2, 1；坐标范围为 ±100000 m。'); return;
    }
    const area = points.reduce((sum, point, i) => {
      const next = points[(i + 1) % points.length];
      return sum + point[0] * next[1] - next[0] * point[1];
    }, 0);
    if (Math.abs(area) < 1e-10) {setError('顶点须围成有面积的区域。'); return;}
    setError(''); setEditing(false);
    onChange(points.map(([x, y]) => ({x, y})));
  }
  return <div className="mechanics-polygon-editor">
    <label htmlFor={id}>局部顶点坐标 <span>m · 每行 x, y</span></label>
    <textarea id={id} value={draft} disabled={disabled} rows={4} spellCheck={false}
      aria-invalid={!!error || undefined} aria-describedby={`${id}-note${error ? ` ${id}-error` : ''}`}
      onFocus={() => setEditing(true)} onChange={event => {setDraft(event.target.value); setError('');}}/>
    <p id={`${id}-note`} className="mechanics-field-note">坐标原点为区域中心，顶点依次连线并自动闭合。</p>
    {error && <small id={`${id}-error`} className="mechanics-expression-error" role="alert">{error}</small>}
    <div className="mechanics-field-inline-actions">
      <LiquidGlassButton disabled={disabled} onClick={apply}>应用坐标</LiquidGlassButton>
      {onDraw && <LiquidGlassButton disabled={disabled} onClick={onDraw}><Pencil size={13}/>重新绘制</LiquidGlassButton>}
    </div>
  </div>;
}

export function FieldInspector({field, disabled, onChange, onDelete, onDuplicate, onDraw}: {
  field: ExperimentField; disabled: boolean; onChange: (field: ExperimentField) => void;
  onDelete: () => void; onDuplicate?: () => void; onDraw?: () => void;
}) {
  const [vectorMode, setVectorMode] = useState<'components' | 'polar'>('components');
  const [magnitude, setMagnitude] = useState('1');
  const [direction, setDirection] = useState('0');
  useEffect(() => {setVectorMode('components');}, [field.id]);
  function patch(changes: Partial<ExperimentField>) {onChange({...field, ...changes});}
  const magnetic = field.kind === 'magneticField';
  const unit = magnetic ? 'T' : field.kind === 'electricField' ? 'N/C' : 'N';
  const uniformDimensions = ['circle', 'square', 'equilateral'].includes(field.shape);
  function resize(key: 'width' | 'height', value: number) {
    if (uniformDimensions) {
      const factor = value / field[key];
      onChange(resizeFieldGeometry(field, field.width * factor, field.height * factor));
    } else onChange(resizeFieldGeometry(field, key === 'width' ? value : field.width, key === 'height' ? value : field.height));
  }
  function chooseShape(shape: FieldShape) {
    const changes: Partial<ExperimentField> = {shape};
    if (shape === 'circle' || shape === 'square') changes.height = field.width;
    if (shape === 'equilateral') changes.height = field.width * Math.sqrt(3) / 2;
    if (shape === 'triangle') changes.points = [
      {x: -field.width / 2, y: -field.height / 2}, {x: field.width / 2, y: -field.height / 2}, {x: 0, y: field.height / 2},
    ];
    if ((shape === 'polygon' || shape === 'freehand') && field.points.length < 3) {
      changes.points = [
        {x: -field.width / 2, y: -field.height / 2}, {x: field.width / 2, y: -field.height / 2},
        {x: field.width / 2, y: field.height / 2}, {x: -field.width / 2, y: field.height / 2},
      ];
    }
    if (shape === 'mathematical' && !field.conditions.length) {
      changes.conditions = [{id: `${field.id}-condition-${Date.now()}`, expression: 'x^2 + y^2 <= 9', operation: 'intersection'}];
    }
    patch(changes);
  }
  function showPolar() {
    const x = Number(field.fx), y = Number(field.fy);
    if (field.fx.trim() && field.fy.trim() && Number.isFinite(x) && Number.isFinite(y)) {
      setMagnitude(fmt(Math.hypot(x, y))); setDirection(fmt(Math.atan2(y, x) * 180 / Math.PI));
    } else {
      setMagnitude(`sqrt((${field.fx})^2+(${field.fy})^2)`);
      setDirection(`atan2((${field.fy}),(${field.fx}))*180/pi`);
    }
    setVectorMode('polar');
  }
  function setPolar(nextMagnitude: string, nextDirection: string) {
    setMagnitude(nextMagnitude); setDirection(nextDirection);
    patch({fx: `(${nextMagnitude})*cos((${nextDirection})*pi/180)`, fy: `(${nextMagnitude})*sin((${nextDirection})*pi/180)`});
  }
  function conditionChange(id: string, changes: Partial<ExperimentField['conditions'][number]>) {
    patch({conditions: field.conditions.map(condition => condition.id === id ? {...condition, ...changes} : condition)});
  }
  const color = /^#[\da-f]{6}$/i.test(field.color) ? field.color : '#7DBCF0';
  return <div className="mechanics-field-inspector">
    <div className="mechanics-inspector-object-heading"><strong>{field.number && `#${field.number} `}{fieldLabels[field.kind]}</strong>
      <div>{onDuplicate && <LiquidGlassButton aria-label="复制场" title="复制场" disabled={disabled} onClick={onDuplicate}><Copy size={16}/></LiquidGlassButton>}
        <LiquidGlassButton aria-label="删除场" title="删除场" disabled={disabled} onClick={onDelete}><Trash2 size={16}/></LiquidGlassButton></div>
    </div>
    <SwitchRow label="场作用" value={field.enabled} disabled={disabled} onChange={() => patch({enabled: !field.enabled})}/>
    <SwitchRow label="区域显示" value={field.visible} disabled={disabled} onChange={() => patch({visible: !field.visible})}/>
    <SwitchRow label={magnetic ? '磁场方向标记' : '场矢量标记'} value={field.markings} disabled={disabled} onChange={() => patch({markings: !field.markings})}/>

    <fieldset className="mechanics-field-section" disabled={disabled}>
      <legend>区域形状</legend>
      <ThemeSelect label="场区域形状" value={field.shape} options={shapes} onChange={value => chooseShape(value as FieldShape)} popupPlacement="auto" topLayer/>
      <>
        <div className="mechanics-field-grid">
          <NumberField label="中心 x" value={field.x} unit="m" limits={coordinateLimits} disabled={disabled} onChange={x => patch({x})}/>
          <NumberField label="中心 y" value={field.y} unit="m" limits={coordinateLimits} disabled={disabled} onChange={y => patch({y})}/>
          <NumberField label={field.shape === 'circle' ? '直径' : uniformDimensions ? '边长' : '宽度'} value={field.width} unit="m" limits={dimensionLimits} disabled={disabled} onChange={width => resize('width', width)}/>
          {!uniformDimensions && <NumberField label="高度" value={field.height} unit="m" limits={dimensionLimits} disabled={disabled} onChange={height => resize('height', height)}/>}
          {field.shape !== 'circle' && <NumberField label="旋转角度" value={field.angle} unit="°" limits={[-360000, 360000]} disabled={disabled} onChange={angle => patch({angle})}/>}
        </div>
        <p className="mechanics-field-note">0° 向右，逆时针为正。可拖动区域及边界控制点。</p>
      </>
      {(field.shape === 'polygon' || field.shape === 'freehand' || field.shape === 'triangle') && <PolygonEditor key={`${field.id}-${field.shape}`} field={field} disabled={disabled} onDraw={onDraw}
        onChange={points => {
          const xs = points.map(point => point.x), ys = points.map(point => point.y);
          const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
          const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
          const angle = field.angle * Math.PI / 180;
          patch({points: points.map(point => ({x: point.x - cx, y: point.y - cy})),
            x: field.x + cx * Math.cos(angle) - cy * Math.sin(angle),
            y: field.y + cx * Math.sin(angle) + cy * Math.cos(angle),
            width: maxX - minX, height: maxY - minY});
        }}/>}
      {field.shape === 'mathematical' && <p className="mechanics-field-note">条件使用场内坐标 x、y（m），区域随场移动、旋转和缩放；不受编辑边框限制。</p>}
    </fieldset>

    <fieldset className="mechanics-field-section" disabled={disabled}>
      <legend>{magnetic ? '磁感应强度' : field.kind === 'electricField' ? '电场强度' : '施加的力'}</legend>
      {magnetic ? <>
        <ExpressionField label="垂直分量 Bz" unit={unit} value={field.bz} disabled={disabled} onChange={bz => patch({bz})}/>
        <div className="mechanics-field-segments" aria-label="磁场方向">
          <button type="button" disabled={disabled} onClick={() => patch({bz: `abs(${field.bz})`})}>⊙ 向外 · 正</button>
          <button type="button" disabled={disabled} onClick={() => patch({bz: `-abs(${field.bz})`})}>⊗ 向内 · 负</button>
        </div>
        <p className="mechanics-field-note">正值指向屏幕外；负值指向屏幕内。</p>
      </> : <>
        <div className="mechanics-field-segments" aria-label="矢量输入方式">
          <button type="button" disabled={disabled} aria-pressed={vectorMode === 'components'} onClick={() => setVectorMode('components')}>分量</button>
          <button type="button" disabled={disabled} aria-pressed={vectorMode === 'polar'} onClick={showPolar}>大小与方向</button>
        </div>
        {vectorMode === 'components' ? <div className="mechanics-field-grid">
          <ExpressionField label={field.kind === 'electricField' ? '水平分量 Ex' : '水平分量 Fx'} unit={unit} value={field.fx} disabled={disabled} onChange={fx => patch({fx})}/>
          <ExpressionField label={field.kind === 'electricField' ? '竖直分量 Ey' : '竖直分量 Fy'} unit={unit} value={field.fy} disabled={disabled} onChange={fy => patch({fy})}/>
        </div> : <div className="mechanics-field-grid">
          <ExpressionField label="大小" unit={unit} value={magnitude} disabled={disabled} onChange={value => setPolar(value, direction)}/>
          <ExpressionField label="方向" unit="°" value={direction} disabled={disabled} onChange={value => setPolar(magnitude, value)}/>
        </div>}
      </>}
      <p className="mechanics-field-note">场强使用世界坐标 x、y（m）和时间 t（s），支持 sin、cos、sqrt。力在物体质心处计算{field.kind === 'electricField' ? '，F = qE' : field.kind === 'magneticField' ? '，F = q(v × B)' : ''}。</p>
    </fieldset>

    <fieldset className="mechanics-field-section" disabled={disabled}>
      <legend>{field.shape === 'mathematical' ? '区域条件' : '附加区域条件'}</legend>
      {field.conditions.map((condition, index) => <div key={condition.id} className="mechanics-field-condition">
        <div className="mechanics-field-condition-heading">
          {index === 0 && field.shape === 'mathematical' ? <span>条件 1 · 起始区域</span> : <ThemeSelect label={`条件 ${index + 1} 的组合方式`} value={condition.operation} options={operations}
            onChange={operation => conditionChange(condition.id, {operation: operation as typeof condition.operation})} popupPlacement="auto" topLayer/>}
          <LiquidGlassButton disabled={disabled} aria-label={`删除条件 ${index + 1}`} onClick={() => patch({conditions: field.conditions.filter(item => item.id !== condition.id)})}><Trash2 size={13}/></LiquidGlassButton>
        </div>
        <ExpressionField label={`条件 ${index + 1}`} condition value={condition.expression} disabled={disabled} onChange={expression => conditionChange(condition.id, {expression})}/>
      </div>)}
      <LiquidGlassButton className="mechanics-field-add-condition" disabled={disabled || field.conditions.length >= 32}
        onClick={() => patch({conditions: [...field.conditions, {id: `${field.id}-condition-${Date.now()}`, expression: 'x >= 0', operation: 'intersection'}]})}><Plus size={14}/>添加条件</LiquidGlassButton>
      <p className="mechanics-field-note">场内坐标，例如 x^2 + y^2 &lt;= 9、y &gt;= sin(x)。条件按顺序组合；重叠的场分别叠加。</p>
      {field.conditions.length > 0 && <p className="mechanics-field-note">线性、二次条件解析求交；一般非线性边界采用数值定位，高频或不连续条件需检查跨界结果。</p>}
    </fieldset>

    <ColorSliders label="场颜色" color={color.toUpperCase()} disabled={disabled} onChange={color=>patch({color})}/>
    <label className="mechanics-slider"><span>填充透明度 {Math.round(field.opacity * 100)}%</span>
      <input type="range" aria-label="场填充透明度" min={0} max={1} step={.01} value={field.opacity} disabled={disabled}
        onChange={event => patch({opacity: event.target.valueAsNumber})}/>
    </label>
  </div>;
}
