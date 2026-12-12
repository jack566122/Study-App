import {memo, useEffect, useId, useMemo, useState} from 'react';
import {Activity, ChartNoAxesCombined, Pause, Play, Waves, X} from 'lucide-react';
import {PhysicsParameterInput} from '../PhysicsParameterKeyboard';
import {parameterValue} from '../parameterValue';
import {isSource, labels, partLabel, type Circuit, type Part} from './model';
import {prepareAC, solveDC, type ACSolution, type Solution} from './solver';
import {symbolPins} from './routing';
import {engineering, frequencyScale, scopeFrame, scopeVoltage, simplifyTrace, transfer, unwrapPhase, type TracePoint, type TriggerEdge} from './traces';
import './instruments.css';

type Domain = [number, number];
type Series = {points: TracePoint[]; color: string};
type Quantity = 'voltage' | 'current' | 'power';
const quantities: Quantity[] = ['voltage', 'current', 'power'];
const quantityText = {voltage: '电压', current: '电流', power: '功率'};
const unit = {voltage: 'V', current: 'A', power: 'W'};
const green = 'var(--ei-ch1)', amber = 'var(--ei-ch2)';
const emptyHistory: Solution[] = [];
const measurable = (part: Part) => part.kind !== 'ground' && part.kind !== 'junction';

function fitY(points: TracePoint[]): Domain {
  let low = Infinity, high = -Infinity;
  for (const {y} of points) {
    if (Number.isFinite(y)) { low = Math.min(low, y); high = Math.max(high, y); }
  }
  if (low > high) return [-1, 1];
  const padding = (high - low) * 0.12 || Math.abs(high) * 0.08 || 1;
  return [low - padding, high + padding];
}

function Plot({label, series, x, y, formatX, formatY, xGrid = 10, yGrid = 6, markerX, markerY, onPickX}: {
  label: string; series: Series[]; x: Domain; y: Domain;
  formatX: (value: number) => string; formatY: (value: number) => string;
  xGrid?: number; yGrid?: number; markerX?: number | null; markerY?: number; onPickX?: (value: number) => void;
}) {
  const clip = useId();
  const left = 53, right = 385, top = 10, bottom = 103;
  const px = (v: number) => left + (v-x[0])/(x[1]-x[0])*(right-left);
  const py = (v: number) => bottom - (v-y[0])/(y[1]-y[0])*(bottom-top);
  const yText = [y[1], (y[0]+y[1])/2, y[0]];
  return <svg className="ei-plot" viewBox="0 0 398 126" role="img" aria-label={label}
    onPointerUp={onPickX ? event => {
      const svg = event.currentTarget, matrix = svg.getScreenCTM();
      if (!matrix) return;
      const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      if (local.x >= left && local.x <= right && local.y >= top && local.y <= bottom)
        onPickX(x[0] + (local.x-left) / (right-left) * (x[1]-x[0]));
    } : undefined}>
    <title>{label}</title>
    <defs><clipPath id={clip}><rect x={left} y={top} width={right-left} height={bottom-top}/></clipPath></defs>
    <g className="ei-grid">
      {Array.from({length:xGrid+1}, (_,i) => <line key={'x'+i} x1={left+i*(right-left)/xGrid} x2={left+i*(right-left)/xGrid} y1={top} y2={bottom}/>)}
      {Array.from({length:yGrid+1}, (_,i) => <line key={'y'+i} y1={top+i*(bottom-top)/yGrid} y2={top+i*(bottom-top)/yGrid} x1={left} x2={right}/>)}
    </g>
    <g clipPath={'url(#'+clip+')'}>
      {y[0] <= 0 && y[1] >= 0 && <line className="ei-axis" x1={left} x2={right} y1={py(0)} y2={py(0)}/>}
      {markerX != null && Number.isFinite(markerX) && <line className="ei-marker" x1={px(markerX)} x2={px(markerX)} y1={top} y2={bottom}/>}
      {markerY !== undefined && Number.isFinite(markerY) && <line className="ei-marker" x1={left} x2={right} y1={py(markerY)} y2={py(markerY)}/>}
      {series.map(({points,color}, i) => {
        let drawing = false, path = '';
        for (const point of simplifyTrace(points)) {
          if (!Number.isFinite(point.y)) { drawing = false; continue; }
          path += (drawing ? 'L' : 'M') + px(point.x).toFixed(2) + ',' + py(point.y).toFixed(2);
          drawing = true;
        }
        if (points.length === 1 && Number.isFinite(points[0].y))
          return <circle key={i} cx={px(points[0].x)} cy={py(points[0].y)} r="2.6" fill={color}/>;
        return <path key={i} d={path} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>;
      })}
    </g>
    <g className="ei-ticks">
      {yText.map((v,i) => <text key={i} x={left-5} y={py(v)+3} textAnchor="end">{formatY(v)}</text>)}
      {[0,0.5,1].map((fraction,i) => <text key={i} x={left+fraction*(right-left)} y={bottom+15} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>{formatX(x[0]+fraction*(x[1]-x[0]))}</text>)}
    </g>
  </svg>;
}

function PartPicker({caption, parts, id, onChange}: {
  caption: string; parts: Part[]; id: string; onChange: (id: string) => void;
}) {
  return <label className="ei-field">{caption}<select value={id} onChange={e => onChange(e.target.value)}>
    {parts.map(part => <option key={part.id} value={part.id}>{partLabel(part)} · {labels[part.kind]}</option>)}
  </select></label>;
}

function reference(part: Part) {
  const pins = symbolPins(part.kind);
  const index = ['scope','npn','pnp','nmos','pmos'].includes(part.kind) || (part.kind === 'spdt' && Number(part.p.closed)) ? 2 : 1;
  return '电压取端子 '+pins[0].label+' 对 '+pins[index].label+'，正电流流入端子 '+pins[0].label+'。';
}

function DCView({circuit, part}: {circuit: Circuit; part: Part}) {
  const result = useMemo(() => {
    try { return {point:solveDC(circuit)}; }
    catch (problem) { return {error:(problem as Error).message}; }
  }, [circuit]);
  if (!result.point) return <p className="ei-error" role="status">{result.error}</p>;
  const reading = result.point.parts[part.id];
  return <>
    <div className="ei-figure-title"><strong>直流工作点</strong><small>交流源取直流偏置</small></div>
    <dl className="ei-ac-readings">
      {quantities.map(q => <div key={q}><dt>{quantityText[q]}</dt><dd>{engineering(reading[q],unit[q],5)}</dd></div>)}
      {reading.energy !== undefined && <div><dt>储能</dt><dd>{engineering(reading.energy,'J',5)}</dd></div>}
    </dl>
    <table className="ei-dc-pins"><thead><tr><th>端子</th><th>对地电压</th><th>流入电流</th></tr></thead>
      <tbody>{symbolPins(part.kind).map((pin,i) => <tr key={i}><th>{pin.label}</th>
        <td>{engineering(result.point.nodes[part.id+':'+i],'V',5)}</td><td>{engineering(reading.pinCurrents[i],'A',5)}</td></tr>)}</tbody>
    </table>
    <p className="ei-note">{reference(part)}正功率表示吸收能量。{result.point.warnings.join('；')}</p>
  </>;
}

function HistoryView({part, history}: {part: Part; history: Solution[]}) {
  const [quantity, setQuantity] = useState<Quantity>('voltage');
  const points = useMemo(() => history.map(s => ({x:s.time, y:s.parts[part.id]?.[quantity] ?? NaN})), [history, part.id, quantity]);
  const last = history.at(-1), reading = last?.parts[part.id];
  const start = history[0]?.time ?? 0, end = last?.time ?? 0;
  return <>
    <div className="ei-readings" aria-label="显示历史量">
      {quantities.map(q => <button type="button" key={q} aria-pressed={quantity === q} onClick={() => setQuantity(q)}>
        <span>{quantityText[q]}</span><b>{engineering(reading?.[q] ?? NaN, unit[q])}</b>
      </button>)}
    </div>
    <div className="ei-figure-title"><strong>{quantityText[quantity]}随时间变化</strong><small>{history.length} 个采样</small></div>
    <Plot label={partLabel(part)+' '+quantityText[quantity]+'历史'} x={[start, end > start ? end : start + 1]} y={fitY(points)} series={[{points,color:green}]}
      formatX={v => engineering(v,'s')} formatY={v => engineering(v,unit[quantity])}/>
    <p className="ei-note">{history.length < 2 ? '运行电路以连续记录。' : ''}{reference(part)}正功率表示吸收能量。</p>
  </>;
}

const timeScales = [1e-6,5e-6,1e-5,5e-5,1e-4,5e-4,1e-3,2e-3,5e-3,.01,.02,.05,.1,.2,.5,1];
const voltageScales = [.001,.002,.005,.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100];
function Scale({label, values, scale, units, set}: {label: string; values: number[]; scale: number; units: string; set: (value: number) => void}) {
  return <label className="ei-field">{label}<select value={scale} onChange={e => set(Number(e.target.value))}>
    {values.map(value => <option key={value} value={value}>{engineering(value, units)}/格</option>)}
  </select></label>;
}

function AnalysisNumber({label, unit, value, set, disabled, positive}: {
  label:string; unit:string; value:string; set:(value:string)=>void; disabled?:boolean; positive?:boolean;
}) {
  const id=useId();
  return <div className="ei-field">
    <label htmlFor={id}>{label} ({unit})</label>
    <PhysicsParameterInput id={id} readOnly label={label} unit={unit} value={value} disabled={disabled} numeric
      onApply={(expression,parameters)=>{
        try {
          const result=parameterValue(expression,parameters);
          if(positive&&result<=0)return '请输入大于零的数值';
          set(String(result));
        } catch(e) {return (e as Error).message;}
      }}/>
  </div>;
}

function ScopeView({scope, circuit, history}: {scope: Part; circuit: Circuit; history: Solution[]}) {
  const [timeScale, setTimeScale] = useState(.005);
  const [v1, setV1] = useState(2), [v2, setV2] = useState(2);
  const [edge, setEdge] = useState<TriggerEdge>('auto');
  const [channel, setChannel] = useState<0|1>(0);
  const [level, setLevel] = useState('0');
  const [frozen, setFrozen] = useState<Solution[]|null>(null);
  const acquisition = frozen ?? history;
  const attached = (pin: number) => circuit.wires.some(w => [w.a,w.b].includes(scope.id + ':' + pin));
  const connected = [attached(0) && attached(2), attached(1) && attached(2)];
  const triggerLevel = level.trim() ? Number(level) : NaN;
  const frame = useMemo(() => scopeFrame(acquisition, scope.id, timeScale*10, channel, connected[channel] ? edge : 'auto', triggerLevel),
    [acquisition, scope.id, timeScale, channel, connected[channel], edge, triggerLevel]);
  const series = ([0,1] as const).filter(i => connected[i]).map(i => ({
    points: frame.samples.map(s => ({x:s.time, y:scopeVoltage(s.nodes, scope.id, i)/(i===0?v1:v2)})), color: i===0?green:amber,
  }));
  const latest = frame.samples.filter(sample => sample.time <= frame.end).at(-1);
  return <>
    <div className="ei-figure-title"><div className="ei-channels">{([0,1] as const).map(i => <span key={i} className={'ei-channel c'+i}>
      CH{i+1} <b>{connected[i] ? engineering(latest ? scopeVoltage(latest.nodes,scope.id,i) : NaN,'V') : '未接'}</b>
    </span>)}</div><button className="ei-hold" type="button" aria-pressed={!!frozen} disabled={!acquisition.length}
      onClick={() => setFrozen(frozen ? null : [...history])}>{frozen ? <Play size={13}/> : <Pause size={13}/>} {frozen ? '继续采集' : '冻结波形'}</button></div>
    <Plot label="双通道示波器波形" series={series} x={[frame.start,frame.end]} y={[-3,3]}
      formatX={v => engineering(v - (frame.triggerTime ?? 0), 's')} formatY={v => v+' 格'} markerX={frame.triggerTime}
      markerY={edge !== 'auto' ? triggerLevel/(channel === 0 ? v1 : v2) : undefined}/>
    <div className="ei-scope-status"><span>{frozen ? '已冻结' : '采集'} · {edge === 'auto' ? '自由扫描' : frame.triggerTime !== null ? '已触发' : '等待触发'}</span>
      <span>电压参考端 REF</span></div>
    {!attached(2) && <p className="ei-note">将 REF 接至测量参考节点，再连接 CH1 或 CH2。</p>}
    <div className="ei-controls ei-three">
      <Scale label="时基" values={timeScales} scale={timeScale} units="s" set={setTimeScale}/>
      <Scale label="CH1 量程" values={voltageScales} scale={v1} units="V" set={setV1}/>
      <Scale label="CH2 量程" values={voltageScales} scale={v2} units="V" set={setV2}/>
    </div>
    <div className="ei-controls ei-three">
      <label className="ei-field">触发边沿<select value={edge} onChange={e => setEdge(e.target.value as TriggerEdge)}>
        <option value="auto">自由扫描</option><option value="rising">上升沿</option><option value="falling">下降沿</option>
      </select></label>
      <label className="ei-field">触发通道<select disabled={edge === 'auto'} value={channel} onChange={e => setChannel(Number(e.target.value) as 0|1)}>
        <option value={0}>CH1</option><option value={1}>CH2</option>
      </select></label>
      <AnalysisNumber label="触发电平" unit="V" value={level} set={setLevel} disabled={edge==='auto'}/>
    </div>
  </>;
}

type AcQuantity = 'voltage' | 'current' | 'ch1' | 'ch2';
function acPoint(circuit: Circuit, result: ACSolution, source: Part, target: Part, quantity: AcQuantity, combined=false) {
  const input = result.parts[source.id][source.kind === 'current' ? 'current' : 'voltage'];
  let output;
  if (quantity === 'voltage' || quantity === 'current') {
    output = result.parts[target.id][quantity];
  } else {
    const ch = target.id + (quantity === 'ch1' ? ':0' : ':1'), ref = target.id + ':2';
    if (![ch, ref].every(pin => circuit.wires.some(w => w.a === pin || w.b === pin)))
      throw new Error('请接好示波器测量通道和 REF 参考端。');
    output = {re:result.nodes[ch].re - result.nodes[ref].re, im:result.nodes[ch].im - result.nodes[ref].im};
  }
  const ratio = transfer(output, input);
  if (!ratio&&!combined) throw new Error('激励的交流幅值须大于零。');
  return {
    frequency:result.frequency, gainDb:ratio?.gainDb??NaN,phase:ratio?.phase??null, amplitude: Math.hypot(output.re,output.im),
    angle: output.re || output.im ? Math.atan2(output.im,output.re)*180/Math.PI : null,
    inputAmplitude: Math.hypot(input.re,input.im), warnings: result.warnings,
  };
}

type FrequencyPoint = ReturnType<typeof acPoint>;
function FrequencyView({circuit, selected}: {circuit: Circuit; selected: string|null}) {
  const sources = circuit.parts.filter(p => isSource(p.kind)), targets = circuit.parts.filter(measurable);
  const [inputId, setInputId] = useState(''), [outputId, setOutputId] = useState('');
  const source = sources.find(p => p.id === inputId) ?? sources.find(p => p.id === selected) ?? sources[0];
  const target = targets.find(p => p.id === outputId) ?? targets.find(p => p.id === selected && p.id !== source?.id)
    ?? targets.find(p => p.kind === 'voltmeter' || p.kind === 'scope')
    ?? targets.find(p => p.kind === 'capacitor' || p.kind === 'inductor') ?? targets.find(p => !isSource(p.kind)) ?? targets[0];
  const [measured, setMeasured] = useState<AcQuantity>('voltage');
  const [combineSources,setCombineSources]=useState(false);
  const quantity = target?.kind === 'scope' ? (measured === 'ch2' ? 'ch2' : 'ch1') : (measured === 'current' ? 'current' : 'voltage');
  const [frequency, setFrequency] = useState(String(Number(source?.p.frequency) || 50));
  const [band, setBand] = useState<Domain>([1,1e4]);
  const [start, setStart] = useState('1'), [end, setEnd] = useState('10000'), [bandError, setBandError] = useState('');
  const [sweep, setSweep] = useState<{points: FrequencyPoint[]; error?: string}>();
  const hz = Number(frequency);
  const analysis = useMemo(() => {
    if (!source) return null;
    try { return {at:prepareAC(circuit, source.id),combined:combineSources?prepareAC(circuit):null}; }
    catch (e) { return {error:(e as Error).message}; }
  }, [circuit, source,combineSources]);
  const cursor = useMemo(() => {
    if (!source || !target) return null;
    if (!analysis?.at) return {error:analysis?.error};
    if (!(hz > 0 && Number.isFinite(hz))) return {error:'分析频率须大于零。'};
    try { return {point:acPoint(circuit,(analysis.combined??analysis.at)(hz),source,target,quantity,combineSources)}; }
    catch (e) { return {error:(e as Error).message}; }
  }, [analysis, circuit, source, target, quantity, hz,combineSources]);
  useEffect(() => {
    setSweep(undefined);
    if (!source || !target) return;
    const solve = analysis?.at;
    if (!solve) { setSweep({points:[]}); return; }
    const frequencies = frequencyScale(band[0],band[1]), points: FrequencyPoint[] = [];
    let timer: number;
    const runBatch = () => {
      const deadline = performance.now() + 6;
      try {
        do {
          points.push(acPoint(circuit,solve(frequencies[points.length]),source,target,quantity));
        } while (points.length < frequencies.length && performance.now() < deadline);
      } catch (e) {
        setSweep({points, error:engineering(frequencies[points.length],'Hz') + ' · ' + (e as Error).message});
        return;
      }
      if (points.length === frequencies.length) setSweep({points});
      else timer = window.setTimeout(runBatch, 0);
    };
    timer = window.setTimeout(runBatch,0);
    return () => window.clearTimeout(timer);
  }, [analysis, circuit, source, target, quantity, band]);

  if (!source || !target) return <p className="ei-empty">添加独立电源并连接待测支路后，即可分析交流响应。</p>;
  const inputUnit = source.kind === 'current' ? 'A' : 'V', outputUnit = quantity === 'current' ? 'A' : 'V';
  const transferUnit = inputUnit === outputUnit ? 'dB' : outputUnit === 'V' ? 'dBΩ' : 'dBS';
  const points = sweep?.points ?? [];
  const phases = unwrapPhase(points.map(p => p.phase));
  const magnitude = points.map(p => ({x:Math.log10(p.frequency), y:p.gainDb}));
  const phase = points.map((p,i) => ({x:Math.log10(p.frequency), y:phases[i] ?? NaN}));
  const point = cursor?.point;
  const bandLog: Domain = [Math.log10(band[0]), Math.log10(band[1])];
  const pick = (logHz: number) => setFrequency(String(Number((10 ** logHz).toPrecision(5))));
  const frequencyLabel = (logHz: number) => engineering(10 ** logHz, 'Hz');
  const displayPhase = (angle: number|null) => angle === null ? '—' : Number(angle.toFixed(2)) + '°';
  const displayGain = (db: number) => (db === -Infinity ? '−∞' : Number(db.toFixed(2))) + ' ' + transferUnit;
  return <>
    <div className="ei-controls ei-two">
      <PartPicker caption="交流激励" parts={sources} id={source.id} onChange={setInputId}/>
      <PartPicker caption="测量元件" parts={targets} id={target.id} onChange={setOutputId}/>
      <label className="ei-field">输出量<select value={quantity} onChange={e => setMeasured(e.target.value as AcQuantity)}>
        {target.kind === 'scope' ? <><option value="ch1">CH1 − REF</option><option value="ch2">CH2 − REF</option></> :
          <><option value="voltage">端电压</option><option value="current">支路电流</option></>}
      </select></label>
      <AnalysisNumber label="分析频率" unit="Hz" value={frequency} set={setFrequency} positive/>
    </div>
    <div className="ei-figure-title"><strong>交流稳态</strong><small>直流工作点处的小信号</small></div>
    {sources.length>1&&<label><input type="checkbox" checked={combineSources} onChange={e=>setCombineSources(e.target.checked)}/> 叠加所有电源的小信号</label>}
    {cursor?.error && <p className="ei-error" role="status">{cursor.error}</p>}
    {point && <>
      <dl className="ei-ac-readings">
        <div><dt>输出峰值</dt><dd>{engineering(point.amplitude,outputUnit,4)}</dd></div>
        <div><dt>输出相位</dt><dd>{displayPhase(point.angle)}</dd></div>
        <div><dt>输入峰值</dt><dd>{engineering(point.inputAmplitude,inputUnit,4)}</dd></div>
        {!combineSources&&<div><dt>输出 / 输入</dt><dd>{displayGain(point.gainDb)}<span> · {displayPhase(point.phase)}</span></dd></div>}
      </dl>
      {point.warnings.length > 0 && <p className="ei-note">{point.warnings.join('；')}</p>}
    </>}
    <form className="ei-band" onSubmit={e => {
      e.preventDefault();
      try { const next: Domain = [Number(start), Number(end)]; frequencyScale(...next, 2); setBand(next); setBandError(''); }
      catch (problem) { setBandError((problem as Error).message); }
    }}>
      <AnalysisNumber label="起始频率" unit="Hz" value={start} set={setStart} positive/>
      <AnalysisNumber label="终止频率" unit="Hz" value={end} set={setEnd} positive/>
      <button type="submit">扫频</button>
    </form>
    {(bandError || sweep?.error) && <p className="ei-error" role="status">{bandError || sweep?.error}</p>}
    <div className="ei-figure-title"><strong>幅频响应</strong><small>{sweep ? points.length+' 个频点 · 对数频轴' : '扫频中…'}</small></div>
    <Plot label="幅频响应曲线" series={[{points:magnitude,color:green}]} x={bandLog} y={fitY(magnitude)}
      formatX={frequencyLabel} formatY={v => Number(v.toFixed(1))+' '+transferUnit} markerX={Math.log10(hz)} onPickX={pick}/>
    <div className="ei-figure-title"><strong>相频响应</strong><small>输出相对于激励</small></div>
    <Plot label="相频响应曲线" series={[{points:phase,color:amber}]} x={bandLog} y={fitY(phase)}
      formatX={frequencyLabel} formatY={v => Number(v.toFixed(1))+'°'} markerX={Math.log10(hz)} onPickX={pick}/>
    <p className="ei-note">{points.length > 0 && points.every(p => p.gainDb === -Infinity) ? '输出幅值为零，增益为 −∞，相位无定义。' : ''}
      仅所选电源提供交流激励。{inputUnit !== outputUnit && (outputUnit === 'V' ? '幅值以 1 Ω 为基准。' : '幅值以 1 S 为基准。')}点选曲线可读取相应频率。</p>
  </>;
}

export const Instruments = memo(function Instruments({circuit, history, selectedId, onClose}: {
  circuit: Circuit; history: Solution[]; selectedId: string|null; onClose: () => void;
}) {
  const parts = circuit.parts.filter(measurable), scopes = circuit.parts.filter(p => p.kind === 'scope');
  const [tab, setTab] = useState<'history'|'scope'|'ac'>(() => scopes.some(p => p.id === selectedId) ? 'scope' : 'history');
  const [dc, setDC] = useState(false);
  const [partId, setPartId] = useState(selectedId ?? ''), [scopeId, setScopeId] = useState('');
  useEffect(() => {
    if (selectedId) { setPartId(selectedId); if (scopes.some(p => p.id === selectedId)) setScopeId(selectedId); }
  }, [selectedId, circuit.parts]);
  const part = parts.find(p => p.id === partId) ?? parts[0];
  const scope = scopes.find(p => p.id === scopeId) ?? scopes[0];
  return <aside className="ei-panel" aria-label="电路测量与分析">
    <header className="ei-header"><h2>测量与分析</h2><button type="button" aria-label="关闭测量与分析" onClick={onClose}><X size={17}/></button></header>
    <nav className="ei-tabs" aria-label="分析模式">
      <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}><Activity size={15}/>时域曲线</button>
      <button type="button" aria-pressed={tab === 'scope'} onClick={() => setTab('scope')}><Waves size={15}/>示波器</button>
      <button type="button" aria-pressed={tab === 'ac'} onClick={() => setTab('ac')}><ChartNoAxesCombined size={15}/>交流分析</button>
    </nav>
    <div className="ei-scroll">
      {tab === 'history' && (part ? <>
        <PartPicker caption="测量元件" parts={parts} id={part.id} onChange={setPartId}/>
        <div className="ei-record-mode" aria-label="测量类型">
          <button type="button" aria-pressed={!dc} onClick={() => setDC(false)}>瞬态记录</button>
          <button type="button" aria-pressed={dc} onClick={() => setDC(true)}>直流工作点</button>
        </div>
        {dc ? <DCView circuit={circuit} part={part}/> : <HistoryView part={part} history={history}/>}
      </> : <p className="ei-empty">添加元件后即可查看电压、电流和功率曲线。</p>)}
      <div hidden={tab !== 'scope'} className="ei-scope">
        {scope ? <>
          <PartPicker caption="示波器" parts={scopes} id={scope.id} onChange={setScopeId}/>
          <ScopeView key={scope.id} scope={scope} circuit={circuit} history={tab === 'scope' ? history : emptyHistory}/>
        </> : <p className="ei-empty">在“测量仪器”中添加双通道示波器。将 CH1、CH2 接至待测节点，REF 接至共同参考节点。</p>}
      </div>
      {tab === 'ac' && <FrequencyView circuit={circuit} selected={selectedId}/>}
    </div>
  </aside>;
});
