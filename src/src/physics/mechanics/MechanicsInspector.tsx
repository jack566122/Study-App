import {Copy, RotateCw, Trash2, X} from 'lucide-react';
import {useEffect, useId, useState, type ReactNode} from 'react';
import {LiquidGlassButton} from '../../components/LiquidGlass';
import {ForceSettings, ForceScaleSetting} from './ForceSettings';
import {defaultForceScale, type ForceView} from './forceAnalysis';
import {ModelColorField} from './ModelColorField';
import {ThemeSelect} from '../../components/ThemeSelect';
import {boundedNumber, defaultGroundFriction, defaultGroundRestitution, gravityLimits, isDynamic, isRound, objectLabels, objectLimits, rotates, type ExperimentObject, type ExperimentScene} from './scene';
import {arcPlatformSweep, defaultArcEnd, defaultArcStart} from './arcPlatform';
import {PhysicsParameterInput} from '../PhysicsParameterKeyboard';
import {parameterValue, type ParameterDrafts} from '../parameterValue';
import {rotateRadians} from './shapeGeometry';

type NumericKey = Exclude<keyof ExperimentObject, 'kind' | 'id' | 'number' | 'color'>;
type WorldPatch = Partial<Pick<ExperimentScene, 'gravity' | 'gravityAngle' | 'gravityEnabled' | 'ground' | 'grid' | 'snap' | 'groundFriction' | 'groundRestitution'>>;
const precision = (value: number) => String(Number(value.toPrecision(12)));
const speeds = [0.25, 0.5, 1, 2, 4].map(value => ({value: String(value), label: `${value}×`}));

export function NumberField({label, value, unit, limits, disabled, onChange, validate}: {
  label: string; value: number; unit?: string; limits: readonly [number, number]; disabled: boolean;
  onChange: (value: number) => void; validate?: (value: number) => string | undefined;
}) {
  const [draft, setDraft] = useState(precision(value));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  useEffect(() => {
    if (!editing) {
      setDraft(precision(value));
      setError('');
    }
  }, [value, editing]);

  function apply(expression: string, parameters?: ParameterDrafts) {
    if (expression === precision(value)) {setEditing(false);setError('');return;}
    let next: number;
    try {next = parameterValue(expression, parameters);}
    catch (error) {return (error as Error).message;}
    const problem = !boundedNumber(next, limits) ? `请输入 ${limits[0]} 至 ${limits[1]} 的数值` : validate?.(next);
    if (problem) return problem;
    setError('');
    setEditing(false);
    setDraft(precision(next));
    if (next !== value) onChange(next);
  }

  return <div className="mechanics-number-field">
    <label htmlFor={id}>{label}</label>
    <div>
      <PhysicsParameterInput id={id} type="text" label={label} unit={unit} value={draft} disabled={disabled} numeric onApply={apply}
        aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined}
        onChange={event => { setEditing(true); setDraft(event.target.value); setError(''); }}
        onBlur={() => {if (editing) setError(apply(draft) ?? '');}}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') { setDraft(precision(value)); setEditing(false); setError(''); }
        }}/>
      {unit && <span aria-hidden="true">{unit}</span>}
    </div>
    {error && <small id={`${id}-error`} role="alert">{error}</small>}
  </div>;
}

export function Inspector({title, close, children}: {title: string; close: () => void; children: ReactNode}) {
  return <aside className="mechanics-inspector" aria-label={title}>
    <header><h2>{title}</h2><LiquidGlassButton aria-label="关闭参数面板" onClick={close}><X size={17}/></LiquidGlassButton></header>
    <div className="mechanics-inspector-content">{children}</div>
  </aside>;
}

export function ObjectInspector({object, disabled, duplicateDisabled, onChange, onColorChange, onDuplicate, onDelete, forceView, forceReady, onForceViewChange}: {
  object: ExperimentObject; disabled: boolean; duplicateDisabled: boolean;
  onChange: (changes: Partial<Pick<ExperimentObject, NumericKey>>) => void;
  forceView: ForceView; forceReady: boolean; onForceViewChange: (patch: Partial<ForceView>) => void;
  onColorChange: (color: string) => void;
  onDuplicate: () => void; onDelete: () => void;
}) {
  const dynamic = isDynamic(object.kind);
  const rotating = rotates(object.kind);
  const arcPlatform = object.kind === 'arcPlatform';
  const arcStart = object.arcStart ?? defaultArcStart;
  const arcEnd = object.arcEnd ?? defaultArcEnd;
  const sliderAngle = Math.abs(object.angle) <= 180 ? object.angle : ((object.angle + 180) % 360 + 360) % 360 - 180;
  function field(key: NumericKey, label: string, unit?: string) {
    return <NumberField key={key} label={label} unit={unit} value={object[key] ?? 90} limits={objectLimits[key]}
      disabled={disabled} onChange={value => onChange({[key]: value})}/>;
  }
  return <>
    <div className="mechanics-inspector-object-heading"><strong>{object.number && `#${object.number} `}{objectLabels[object.kind]}</strong>
      <div>{arcPlatform && <LiquidGlassButton aria-label="顺时针旋转 90°" title="顺时针旋转 90°" disabled={disabled}
        onClick={() => onChange({angle: (sliderAngle - 90 + 540) % 360 - 180})}><RotateCw size={16}/></LiquidGlassButton>}
      <LiquidGlassButton aria-label="复制物体" title="复制物体" disabled={disabled || duplicateDisabled} onClick={onDuplicate}><Copy size={16}/></LiquidGlassButton>
      <LiquidGlassButton aria-label="删除物体" title="删除物体" disabled={disabled} onClick={onDelete}><Trash2 size={16}/></LiquidGlassButton></div>
    </div>
    <ForceSettings value={forceView} ready={forceReady} dynamic={dynamic} rigidSphere={object.kind === 'circle'} onChange={onForceViewChange}/>
    {dynamic && <NumberField label="电荷量 q" unit="C" value={object.charge ?? 0} limits={objectLimits.charge} disabled={disabled} onChange={charge => onChange({charge})}/>}
    <ModelColorField kind={object.kind} value={object.color} disabled={disabled} onChange={onColorChange}/>
    <div className="mechanics-field-grid">
      {field('x', '水平位置 x', 'm')}{field('y', '竖直位置 y', 'm')}
      {arcPlatform ? <>
        {field('radius', '圆弧半径', 'm')}
        {field('angle', '旋转角度', '°')}
        <NumberField label="圆弧起始角" value={arcStart} unit="°" limits={objectLimits.arcStart} disabled={disabled}
          validate={value => arcPlatformSweep(value, arcEnd) === 0 ? '起止角须指向不同方向' : undefined} onChange={arcStart => onChange({arcStart})}/>
        <NumberField label="圆弧结束角" value={arcEnd} unit="°" limits={objectLimits.arcEnd} disabled={disabled}
          validate={value => arcPlatformSweep(arcStart, value) === 0 ? '起止角须指向不同方向' : undefined} onChange={arcEnd => onChange({arcEnd})}/>
      </> : object.kind === 'arc' ? <>{field('radius', '圆弧半径', 'm')}{field('arcAngle', '圆心角', '°')}</> : isRound(object.kind) ? object.kind !== 'point' && field('radius', '半径', 'm') : <>
        {field('width', '宽度', 'm')}{field('height', '高度', 'm')}
      </>}
      {rotating && !arcPlatform && field('angle', '旋转角度', '°')}
      {object.kind === 'ramp' && <p className="mechanics-field-note">坡角 { (Math.atan2(object.height, object.width) * 180 / Math.PI).toFixed(1) }°</p>}
      {dynamic && <>
        {field('mass', '质量', 'kg')}
        <VelocityFields key={object.id} vx={object.vx} vy={object.vy} disabled={disabled} onChange={onChange}/>
        {rotating && field('angularVelocity', '角速度', '°/s')}
      </>}
      {field('friction', '摩擦系数')}{field('restitution', '弹性系数')}
    </div>
    <ContactMaterialNote/>
    {rotating && !arcPlatform && !disabled && <label className="mechanics-slider">
      <span>旋转</span><input type="range" min={-180} max={180} step={1} value={sliderAngle}
        onChange={event => onChange({angle: event.target.valueAsNumber})}/>
    </label>}
  </>;
}

const speedLimit = Math.hypot(objectLimits.vx[1], objectLimits.vy[1]);
const clampSpeed = (value:number, [low,high]:readonly [number,number]) => Math.max(low,Math.min(high,value));

function VelocityFields({vx, vy, disabled, onChange}: {
  vx:number; vy:number; disabled:boolean; onChange:(patch:{vx:number;vy:number})=>void;
}) {
  const [polar, setPolar] = useState(false);
  const [restDirection, setRestDirection] = useState(0);
  const speed = Math.hypot(vx, vy);
  const direction = Math.atan2(vy,vx)*180/Math.PI;
  const angle = speed ? (direction<0?direction+360:direction) : restDirection;
  function components(magnitude: number, degrees: number) {
    const {x,y} = rotateRadians({x:magnitude,y:0}, (degrees%360)*(Math.PI/180));
    return {vx:x, vy:y};
  }
  function validate(magnitude: number, degrees: number) {
    const vector = components(magnitude,degrees);
    if (Math.abs(vector.vx) > objectLimits.vx[1] + 1e-12 || Math.abs(vector.vy) > objectLimits.vy[1] + 1e-12) {
      return '水平和竖直速度分量必须在 ±100 m/s 内';
    }
  }
  function apply(magnitude: number, degrees: number) {
    const {vx,vy} = components(magnitude,degrees);
    setRestDirection(degrees);
    if (magnitude || speed) onChange({vx:clampSpeed(vx,objectLimits.vx),vy:clampSpeed(vy,objectLimits.vy)});
  }
  return <>
    <div className="mechanics-velocity-mode">
      <span>速度</span>
      <div className="mechanics-field-segments" role="group" aria-label="速度输入方式">
        <button type="button" aria-pressed={!polar} onClick={() => setPolar(false)}>坐标式</button>
        <button type="button" aria-pressed={polar} onClick={() => setPolar(true)}>极坐标式</button>
      </div>
    </div>
    {polar ? <>
      <NumberField key="magnitude" label="速度模长" value={speed} unit="m/s" limits={[0,speedLimit]} disabled={disabled}
        validate={magnitude=>validate(magnitude,angle)} onChange={magnitude=>apply(magnitude,angle)}/>
      <NumberField key="direction" label="速度方向角" value={angle} unit="°" limits={objectLimits.angle} disabled={disabled}
        validate={degrees=>validate(speed,degrees)} onChange={degrees=>apply(speed,degrees)}/>
      <p className="mechanics-field-note">0° 向右，逆时针为正</p>
    </> : <>
      <NumberField key="vx" label="水平速度 vx" value={vx} unit="m/s" limits={objectLimits.vx} disabled={disabled} onChange={vx=>onChange({vx,vy})}/>
      <NumberField key="vy" label="竖直速度 vy" value={vy} unit="m/s" limits={objectLimits.vy} disabled={disabled} onChange={vy=>onChange({vx,vy})}/>
    </>}
  </>;
}

function ContactMaterialNote() {
  return <p className="mechanics-field-note" title="速度指碰撞法向的相对速度；低速接触保留引擎防抖处理。">接触系数均取几何平均；弹性 e 对应速度保留比例，速度损失比例为 1−e。</p>;
}

export function WorldInspector({scene, running, onChange, speed, onSpeedChange, onForceScaleChange}: {
  scene: ExperimentScene; running: boolean; onChange: (patch: WorldPatch) => void;
  onForceScaleChange: (scale: number) => void;
  speed: string; onSpeedChange: (speed: string) => void;
}) {
  return <>
    <ForceScaleSetting value={scene.forceScale ?? defaultForceScale} onChange={onForceScaleChange}/>
    <div className="mechanics-speed-setting"><span>时间流逝速度</span>
      <ThemeSelect label="模拟速度" value={speed} options={speeds} onChange={onSpeedChange} appearance="glass" popupPlacement="auto" topLayer/>
    </div>
    <div className="mechanics-switch-row"><span>重力</span>
      <button type="button" role="switch" aria-label="启用重力" aria-checked={scene.gravityEnabled !== false} disabled={running}
        className="mechanics-switch" onClick={() => onChange({gravityEnabled: scene.gravityEnabled === false})}>
        <span className="mechanics-switch-label" aria-hidden="true">{scene.gravityEnabled !== false ? '开' : '关'}</span>
        <span className="mechanics-switch-thumb" aria-hidden="true"/>
      </button>
    </div>
    {scene.gravityEnabled !== false && <>
    <div className="mechanics-field-grid">
      <NumberField label="重力加速度" unit="m/s²" value={scene.gravity} limits={gravityLimits} disabled={running} onChange={gravity => onChange({gravity})}/>
      <NumberField label="重力方向" unit="°" value={scene.gravityAngle} limits={objectLimits.angle} disabled={running} onChange={gravityAngle => onChange({gravityAngle})}/>
    </div>
    <p className="mechanics-field-note">0° 向右，逆时针为正</p>
    </>}
    <label className="mechanics-check"><input type="checkbox" checked={scene.ground} disabled={running} onChange={event => onChange({ground: event.target.checked})}/> 默认地面</label>
    {scene.ground && <div className="mechanics-field-grid">
      <NumberField label="地面摩擦系数" value={scene.groundFriction ?? defaultGroundFriction} limits={objectLimits.friction} disabled={running} onChange={groundFriction => onChange({groundFriction})}/>
      <NumberField label="地面弹性系数" value={scene.groundRestitution ?? defaultGroundRestitution} limits={objectLimits.restitution} disabled={running} onChange={groundRestitution => onChange({groundRestitution})}/>
    </div>}
    {scene.ground && <ContactMaterialNote/>}
    <label className="mechanics-check"><input type="checkbox" checked={scene.grid} onChange={event => onChange({grid: event.target.checked})}/> 显示坐标网格</label>
    <label className="mechanics-check"><input type="checkbox" checked={scene.snap} disabled={running} onChange={event => onChange({snap: event.target.checked})}/> 靠近时吸附边缘</label>
  </>;
}
