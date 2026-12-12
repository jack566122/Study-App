import {forceScaleLimits, forceStyles, type ForceView} from './forceAnalysis';
import {NumberField} from './MechanicsInspector';

export function ForceSettings({value, ready, dynamic, rigidSphere, onChange}: {
  value: ForceView; ready: boolean; dynamic: boolean; rigidSphere: boolean; onChange: (patch: Partial<ForceView>) => void;
}) {
  return <section className="mechanics-force-settings" aria-label="受力显示设置">
    <div className="mechanics-switch-row"><span>受力分析</span>
      <button type="button" role="switch" aria-label="受力分析" className="mechanics-switch" aria-checked={value.enabled}
        onClick={() => onChange({enabled: !value.enabled})}><span className="mechanics-switch-label" aria-hidden="true">{value.enabled ? '开' : '关'}</span><span className="mechanics-switch-thumb" aria-hidden="true"/></button>
    </div>
    {value.enabled && <>
      <div className="mechanics-switch-row"><span>显示数值</span>
        <button type="button" role="switch" aria-label="显示数值" className="mechanics-switch" aria-checked={!!value.values}
          onClick={() => onChange({values: !value.values})}><span className="mechanics-switch-label" aria-hidden="true">{value.values ? '开' : '关'}</span><span className="mechanics-switch-thumb" aria-hidden="true"/></button>
      </div>
      {rigidSphere && <div className="mechanics-switch-row"><span>显示力臂</span>
        <button type="button" role="switch" aria-label="显示力臂" className="mechanics-switch" aria-checked={!!value.leverArm}
          onClick={() => onChange({leverArm: !value.leverArm})}><span className="mechanics-switch-label" aria-hidden="true">{value.leverArm ? '开' : '关'}</span><span className="mechanics-switch-thumb" aria-hidden="true"/></button>
      </div>}
      <div className="mechanics-switch-row"><span>显示合力</span>
        <button type="button" role="switch" aria-label="显示合力" className="mechanics-switch" aria-checked={value.resultant}
          onClick={() => onChange({resultant: !value.resultant})}><span className="mechanics-switch-label" aria-hidden="true">{value.resultant ? '开' : '关'}</span><span className="mechanics-switch-thumb" aria-hidden="true"/></button>
      </div>
      <div className="mechanics-force-legend">{(['gravity', 'normal', 'staticFriction', 'kineticFriction', 'tension', 'spring', 'external'] as const).map(kind =>
        <span key={kind} style={{color: forceStyles[kind].color}}>{forceStyles[kind].symbol} {forceStyles[kind].name}</span>)}</div>
      <p className="mechanics-force-note">{ready ? '接触与约束为步长平均力；虚线为碰撞冲击均值。' : '接触与约束待求解，仅显示已知重力。'}{!dynamic && '静态模型显示引擎接触与连接载荷。'}</p>
    </>}
  </section>;
}

export function ForceScaleSetting({value, onChange}: {value: number; onChange: (value: number) => void}) {
  return <div className="mechanics-force-scale-setting">
    <NumberField label="力矢量比例尺" unit="px/N" value={value} limits={forceScaleLimits} disabled={false} onChange={onChange}/>
    <label className="mechanics-slider"><span>同一场景统一比例尺</span><input type="range" aria-label="调节力矢量比例尺"
      min={Math.log10(forceScaleLimits[0])} max={Math.log10(forceScaleLimits[1])} step=".04" value={Math.log10(value)}
      onChange={event => onChange(Number((10 ** event.target.valueAsNumber).toPrecision(3)))}/></label>
  </div>;
}
