import {Crosshair, FolderOpen, House, List, Pause, Play, Radio, RotateCcw, Settings2, StepForward, TimerReset} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {FloatingGlassToolbar, LiquidGlassButton} from '../../components/LiquidGlass';
import {MechanicsActionButton} from './MechanicsActionButton';
import {ExperimentLibrary} from './ExperimentLibrary';
import {loadExperiments, saveExperiment, type SavedExperiment} from './experimentFiles';
import {MechanicsCanvas, type MechanicsCanvasHandle} from './MechanicsCanvas';
import {Inspector, ObjectInspector, WorldInspector} from './MechanicsInspector';
import {ObjectPalette} from './ObjectPalette';
import {createScene, maxObjects, objectLabels, placementPosition, placeObject, updateObject, type ExperimentObject, type ExperimentScene, type ObjectKind, type Vector} from './scene';
import {ConnectionInspector} from './ConnectionInspector';
import {connectionLabels, connectionWorldPoint, findHangingAttachment, attachHangingConnection, isValidConnections, maxConnections, createHangingConnection, type AttachmentCandidate, type ConnectionAnchor, type ConnectionKind, type ExperimentConnection} from './connections';
import {createHangingFromPoints, editHangingConnection, snapConnectionPoint, type HangingEdit} from './connectionEditing';
import {gridSpacing} from './view';
import {placeInScene} from './placement';
import {createSimulation, SIMULATION_IMPLEMENTATION, updateSimulationImplementation} from './simulation';
import {ItemList, ReadoutPanel} from './DataPanels';
import {ReadoutEditor} from './ReadoutEditor';
import {isDynamic} from './scene';
import {defaultForceScale, type ForceFrame, type ForceView} from './forceAnalysis';
import {isModelColor} from './modelColors';
import {numberSceneItems} from './itemNumbers';
import type {BodyMeasurement} from './telemetry';
import {compileField, createField, validField, fieldLabels, type ExperimentField, type FieldKind} from './fields';
import {FieldInspector} from './FieldInspector';
import './mechanics.css';
import './inventory.css';
import './dataPanels.css';

type Mode = 'edit' | 'running' | 'paused';
type WorldPatch = Partial<Pick<ExperimentScene, 'gravity' | 'gravityAngle' | 'gravityEnabled' | 'ground' | 'snap' | 'grid' | 'groundFriction' | 'groundRestitution'>>;
const newId = () => globalThis.crypto.randomUUID?.() ?? `physics-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const unnamed = '未命名实验';

export function MechanicsWorkbench({active, onHome}: {active: boolean; onHome: () => void; onSettings: () => void}) {
  const [scene, setScene] = useState(createScene);
  const [savedScene, setSavedScene] = useState(scene);
  const [file, setFile] = useState<{id: string; name: string} | null>(null);
  const [mode, setMode] = useState<Mode>('edit');
  const [speed, setSpeed] = useState('1');
  const [frame, setFrame] = useState<{time: number; objects: ExperimentObject[]; connections: ExperimentConnection[]; measurements: BodyMeasurement[]; forces: ForceFrame; fieldErrors: {id: string; message: string}[]} | null>(null);
  const [liveWorld, setLiveWorld] = useState<ExperimentScene | null>(null);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [objectPreview, setObjectPreview] = useState<ExperimentObject | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<ObjectKind | null>(null);
  const [fieldTool, setFieldTool] = useState<FieldKind | null>(null);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [drawingField, setDrawingField] = useState<string | null>(null);
  const [connectionTool, setConnectionTool] = useState<ConnectionKind | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<ConnectionAnchor | null>(null);
  const [selectedConnection, setSelectedConnection] = useState<string | null>(null);
  const [inspector, setInspector] = useState<'object' | 'world' | 'connection' | 'field' | null>(null);
  const [ghost, setGhost] = useState<{kind: ObjectKind; point: Vector} | null>(null);
  const [library, setLibrary] = useState<'open' | 'save' | null>(null);
  const [experiments, setExperiments] = useState<SavedExperiment[]>([]);
  const [fileError, setFileError] = useState('');
  const [message, setMessage] = useState('');
  const [attachment, setAttachment] = useState<AttachmentCandidate | null>(null);
  const [showItems, setShowItems] = useState(false);
  const [showReadouts, setShowReadouts] = useState(false);
  const [readoutEditor, setReadoutEditor] = useState(false);
  const nextItemNumber = useRef(1);
  const canvas = useRef<MechanicsCanvasHandle>(null);
  const home = useRef<HTMLButtonElement>(null);
  const simulation = useRef<ReturnType<typeof createSimulation> | null>(null);

  const running = mode === 'running';
  const world = liveWorld ?? scene;
  const fields = world.fields ?? [];
  const field = fields.find(item => item.id === selectedField);
  const objectStates = frame?.objects ?? scene.objects;
  const connectionStates = frame?.connections ?? scene.connections;
  const objects = useMemo(() => objectStates.map(item => colors[item.id] ? {...item, color: colors[item.id]} : item), [objectStates, colors]);
  const connections = useMemo(() => (connectionStates ?? []).map(item => colors[item.id] ? {...item, color: colors[item.id]} : item), [connectionStates, colors]);
  const connection = connections.find(item => item.id === selectedConnection);
  const object = objectPreview?.id === selected ? objectPreview : objects.find(item => item.id === selected);
  const full = objects.length >= maxObjects;
  const measurements = useMemo(() => new Map((frame?.measurements ?? objects.map(item => ({...item,
    vx: isDynamic(item.kind) ? item.vx : 0, vy: isDynamic(item.kind) ? item.vy : 0,
    ax: isDynamic(item.kind) ? null : 0, ay: isDynamic(item.kind) ? null : 0}))).flatMap(item => item.number === undefined ? [] : [[item.number, item] as [number, BodyMeasurement]])), [frame, objects]);

  function allocateNumber() {
    const number = nextItemNumber.current++;
    setScene(old => ({...old, nextItemNumber: nextItemNumber.current}));
    return number;
  }

  function publish() {
    const current = simulation.current!;
    const fieldErrors = current.fieldErrors();
    if (fieldErrors.length) setMode('paused');
    setFrame({time: current.time, objects: current.snapshot(), connections: current.connectionSnapshot(), measurements: current.measurements(), forces: current.forceSnapshot(), fieldErrors});
  }

  useEffect(() => {
    // Refresh a retained live solver after preview code updates, keeping the scene and clock.
    if (simulation.current) {
      const next = updateSimulationImplementation(simulation.current, world);
      if (next !== simulation.current) { simulation.current = next; publish(); }
    }
    if (!active) {
      setMode(current => current === 'running' ? 'paused' : current);
      setLibrary(null);
      setReadoutEditor(false);
      return;
    }
    home.current?.focus({preventScroll: true});
  }, [active ? SIMULATION_IMPLEMENTATION : null]);

  useEffect(() => {
    if (!active || !running) return;
    let animation = 0;
    let previous: number | null = null;
    function tick(now: number) {
      if (previous !== null && simulation.current?.advance((now - previous) / 1000, Number(speed))) publish();
      previous = now;
      animation = requestAnimationFrame(tick);
    }
    function visibility() { previous = null; }
    animation = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(animation);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [active, running, speed]);

  function prepare() {
    const error = fields.filter(field => field.enabled).map(field => compileField(field).error).find(Boolean);
    if (error) {setMessage(`请先修正场表达式：${error}`); return false;}
    if (simulation.current) return true;
    simulation.current = createSimulation(scene);
    setLiveWorld(scene);
    publish();
    return true;
  }

  function toggleRun() {
    setFieldTool(null); setDrawingField(null);
    setAttachment(null);
    if (running) {
      setMode('paused');
    } else {
      if (!prepare()) return;
      setTool(null);
      setConnectionTool(null);
      setPendingAnchor(null);
      setGhost(null);
      setMode('running');
    }
  }

  function step() {
    if (!prepare()) return;
    simulation.current!.step();
    publish();
    setMode('paused');
  }

  function resetTime() {
    if (!prepare()) return;
    simulation.current!.resetTime();
    publish();
    setMode('paused');
    clearTools();
  }

  function reset(next = scene) {
    setFieldTool(null); setDrawingField(null); setSelectedField(null);
    if (inspector === 'field') setInspector(null);
    setAttachment(null);
    simulation.current = null;
    setFrame(null);
    setLiveWorld(null);
    setMode('edit');
    setConnectionTool(null);
    setPendingAnchor(null);
    setSelectedConnection(null);
    if (inspector === 'connection') setInspector(null);
    setTool(null);
    setGhost(null);
    if (!next.objects.some(item => item.id === selected)) {
      setSelected(null);
      if (inspector === 'object') setInspector(null);
    }
  }

  function changeWorld(patch: WorldPatch) {
    if (running && ('gravity' in patch || 'gravityAngle' in patch || 'gravityEnabled' in patch || 'ground' in patch || 'snap' in patch || 'groundFriction' in patch || 'groundRestitution' in patch)) return;
    if (!simulation.current) {
      setScene(old => ({...old, ...patch}));
      return;
    }
    const next = {...world, ...patch};
    setLiveWorld(next);
    if ('gravity' in patch || 'gravityAngle' in patch || 'gravityEnabled' in patch || 'ground' in patch || 'groundFriction' in patch || 'groundRestitution' in patch) {simulation.current.setWorld(next); publish();}
  }

  function chooseObject(id: string | null) {
    if (id && fields.some(item => item.id === id)) {chooseField(id); return;}
    setSelectedField(null);
    setAttachment(null);
    setSelectedConnection(null);
    setSelected(id);
    setInspector(id ? 'object' : current => current === 'object' ? null : current);
  }

  function changeForceView(id: string, patch: Partial<ForceView>) {
    setScene(old => ({...old, forceAnalysis: {...old.forceAnalysis,
      [id]: {...(old.forceAnalysis?.[id] ?? {enabled: false, resultant: false}), ...patch}}}));
  }

  function changeModelColor(id: string, color: string) {
    if (running || !isModelColor(color)) return;
    // Appearance is stored on the scene but overlaid on live solver snapshots.
    // Do not replace any body/joint, reset motion, or advance time for a color edit.
    setColors(old => ({...old, [id]: color}));
    setScene(old => ({...old, objects: old.objects.map(item => item.id === id ? {...item, color} : item),
      connections: old.connections?.map(item => item.id === id ? {...item, color} : item)}));
  }

  function writeObject(next: ExperimentObject) {
    if (simulation.current) {
      simulation.current.replaceObject(next);
      publish();
    } else {
      setScene(old => ({...old, objects: old.objects.some(item => item.id === next.id)
        ? old.objects.map(item => item.id === next.id ? next : item)
        : [...old.objects, next]}));
    }
    setMessage('');
  }

  function place(kind: ObjectKind, point: Vector) {
    if (running || full) return;
    const scale = canvas.current?.scale() ?? 54;
    const body = {...placeObject(kind, point, false, newId(), world.ground, scale), number: allocateNumber()};
    const next = {...body, ...placeInScene(body, point, world.snap, world.ground, scale, objects)};
    writeObject(next);
    setTool(null);
    setSelected(null); setSelectedConnection(null); setInspector(null);
    setAttachment(findHangingAttachment(next, connections, scale, objects));
  }

  function selectTool(kind: ObjectKind) {
    setFieldTool(null); setSelectedField(null); setDrawingField(null);
    setAttachment(null);
    setConnectionTool(null);
    setPendingAnchor(null);
    setSelectedConnection(null);
    setTool(tool === kind ? null : kind);
    setInspector(null);
    setSelected(null);
    setMessage('');
  }

  function patchObject(target: ExperimentObject, patch: Parameters<typeof updateObject>[1]) {
    if (running) return;
    const next = updateObject(target, patch, world.ground);
    if (next) writeObject(next);
  }

  function duplicate(target: ExperimentObject) {
    if (running || full) return;
    const offset = Math.max(1, target.kind === 'circle' || target.kind === 'particle' ? target.radius * 2 : target.width);
    const next = {...target, ...placementPosition({x: target.x + offset + .2, y: target.y}, false), id: newId(), number: allocateNumber()};
    writeObject(next);
    chooseObject(next.id);
  }

  function remove(id: string) {
    if (running) return;
    if (simulation.current) {
      simulation.current.removeObject(id);
      publish();
    } else {
      setScene(old => ({...old, objects: old.objects.filter(item => item.id !== id), connections: (old.connections ?? []).filter(item => item.a.bodyId !== id && item.b.bodyId !== id)}));
    }
    setScene(old => {
      const views = {...old.forceAnalysis}; delete views[id]; return {...old, forceAnalysis: views};
    });
    if (pendingAnchor?.bodyId === id) setPendingAnchor(null);
    chooseObject(null);
  }

  function selectConnectionTool(kind: ConnectionKind) {
    setFieldTool(null); setSelectedField(null); setDrawingField(null);
    setAttachment(null);
    if (connections.length >= maxConnections) {
      setMessage(`最多添加 ${maxConnections} 条连接`);
      return;
    }
    setTool(null);
    setConnectionTool(connectionTool === kind ? null : kind);
    setPendingAnchor(null);
    setSelected(null);
    setSelectedConnection(null);
    setInspector(null);
    setMessage('');
  }

  function chooseConnection(id: string) {
    setSelectedField(null);
    setAttachment(null);
    setSelected(null);
    setSelectedConnection(id);
    setInspector('connection');
  }

  function writeConnection(next: ExperimentConnection, movedBody?: ExperimentObject) {
    if (running) return;
    const nextObjects = movedBody ? objects.map(item => item.id === movedBody.id ? movedBody : item) : objects;
    const nextConnections = connections.some(item => item.id === next.id)
      ? connections.map(item => item.id === next.id ? next : item) : [...connections, next];
    if (!isValidConnections(nextConnections, nextObjects) || movedBody && !updateObject(movedBody, {x: movedBody.x, y: movedBody.y})) {
      setMessage('请检查连接点、长度及附着对象');
      return;
    }
    if (simulation.current) {
      if (movedBody) simulation.current.replaceObject(movedBody);
      simulation.current.replaceConnection(next);
      publish();
    } else {
      setScene(old => ({...old, objects: movedBody ? old.objects.map(item => item.id === movedBody.id ? movedBody : item) : old.objects, connections: nextConnections}));
    }
    setMessage('');
  }

  function applyHangingEdit(edit: HangingEdit) {
    setAttachment(null);
    writeConnection(edit.connection, edit.object);
    const candidates = edit.object ? objects.map(item => item.id === edit.object!.id ? edit.object! : item) : objects;
    setAttachment(candidates.map(body => findHangingAttachment(body, [edit.connection], canvas.current?.scale() ?? 54, candidates)).find(Boolean) ?? null);
  }

  function pickAnchor(anchor: ConnectionAnchor) {
    if (running || !connectionTool) return;
    const point = connectionWorldPoint(anchor, objects);
    if (!point) return;
    const picked = {bodyId: null, ...snapConnectionPoint(point, world.snap, canvas.current?.scale() ?? 54)};
    if (connectionTool === 'spring') {
      const next = {...createHangingConnection('spring', picked, gridSpacing(canvas.current?.scale() ?? 54), newId(), 0), number: allocateNumber()};
      writeConnection(next);
      clearTools(); setSelected(null); setSelectedConnection(null); setInspector(null);
      setAttachment(objects.map(body => findHangingAttachment(body, [next], canvas.current?.scale() ?? 54, objects)).find(Boolean) ?? null);
      return;
    }
    if (!pendingAnchor) {
      setPendingAnchor(picked);
      setMessage('');
      return;
    }
    const next = createHangingFromPoints(connectionTool, pendingAnchor, picked, newId());
    if (!next) {
      setMessage('请选择与悬挂点不同的终点');
      return;
    }
    next.number = allocateNumber();
    writeConnection(next);
    clearTools(); setSelected(null); setSelectedConnection(null); setInspector(null);
    setAttachment(objects.map(body => findHangingAttachment(body, [next], canvas.current?.scale() ?? 54, objects)).find(Boolean) ?? null);
  }

  function editObjectGeometry(object: ExperimentObject) {
    setObjectPreview(null);
    if (running) return;
    const next = updateObject(object, {x: object.x, y: object.y, width: object.width, height: object.height, radius: object.radius,
      angle: object.angle, ...(object.arcStart === undefined ? {} : {arcStart: object.arcStart}),
      ...(object.arcEnd === undefined ? {} : {arcEnd: object.arcEnd}), ...(object.arcAngle === undefined ? {} : {arcAngle: object.arcAngle})});
    if (next) {
      writeObject(next);
      setAttachment(findHangingAttachment(next, connections, canvas.current?.scale() ?? 54, objects));
    }
  }

  function confirmAttachment() {
    if (!attachment || running) return;
    const target = objects.find(item => item.id === attachment.bodyId);
    const link = connections.find(item => item.id === attachment.connectionId);
    if (target && link) {
      const result = attachHangingConnection(link, target, attachment.endpoint, objects);
      writeConnection(result.connection, result.body);
    }
    setAttachment(null);
  }

  function removeConnection(id: string) {
    if (running) return;
    if (simulation.current) {
      simulation.current.removeConnection(id);
      publish();
    } else {
      setScene(old => ({...old, connections: (old.connections ?? []).filter(item => item.id !== id)}));
    }
    setSelectedConnection(null);
    setInspector(null);
  }

  function clearTools() {
    setFieldTool(null); setDrawingField(null);
    setAttachment(null);
    setTool(null);
    setConnectionTool(null);
    setPendingAnchor(null);
    setGhost(null);
  }

  function writeFields(next: ExperimentField[]) {
    if (running || next.length > 48 || !next.every(validField)) return;
    if (simulation.current) {
      const changed = {...world, fields: next};
      setLiveWorld(changed); simulation.current.setWorld(changed); publish();
    } else setScene(old => ({...old, fields: next}));
  }

  function chooseField(id: string) {
    clearTools(); setSelected(null); setSelectedConnection(null); setSelectedField(id); setInspector('field');
  }

  function selectFieldTool(kind: FieldKind) {
    const next = fieldTool === kind ? null : kind;
    clearTools(); setFieldTool(next); setSelected(null); setSelectedField(null); setSelectedConnection(null); setInspector(null);
  }

  function placeField(kind: FieldKind, point: Vector) {
    if (running || fields.length >= 48) {setMessage('最多添加 48 个场区域'); return;}
    const next = {...createField(kind, point, newId(), gridSpacing(canvas.current?.scale() ?? 54)), number: allocateNumber()};
    writeFields([...fields, next]); clearTools(); setSelected(null); setSelectedField(null); setSelectedConnection(null); setInspector(null);
  }

  function removeField(id: string) {
    writeFields(fields.filter(item => item.id !== id));
    if (selectedField === id) {setSelectedField(null); setInspector(null); setDrawingField(null);}
  }

  function showLibrary(view: 'save' | 'open') {
    setFileError('');
    if (view === 'open') {
      try {
        setExperiments(loadExperiments(localStorage));
      } catch {
        setExperiments([]);
        setFileError('无法读取本机实验。请检查浏览器存储权限或保存的数据。');
      }
    }
    setLibrary(view);
  }

  function save(name: string, copy: boolean) {
    const id = copy || !file ? newId() : file.id;
    try {
      const stored = saveExperiment(localStorage, {id, name, scene});
      setExperiments(stored);
      setFile({id, name});
      setSavedScene(scene);
      setLibrary(null);
      setMessage('实验已保存到此浏览器');
    } catch {
      setFileError('无法保存实验。请检查浏览器存储权限或可用空间。');
    }
  }

  function open(record?: SavedExperiment) {
    if (scene !== savedScene && !window.confirm('当前实验有未保存的修改。要切换实验吗？')) return;
    const next = numberSceneItems(record?.scene ?? createScene());
    nextItemNumber.current = next.nextItemNumber ?? 1;
    setScene(next);
    setColors({});
    setSavedScene(next);
    setFile(record ? {id: record.id, name: record.name} : null);
    setSelected(null);
    setInspector(null);
    setLibrary(null);
    setMessage('');
    setShowItems(false); setShowReadouts(false); setReadoutEditor(false);
    reset(next);
    canvas.current?.resetView();
  }

  const status = running ? '运行中' : mode === 'paused' ? '已暂停' : '编辑模式';

  return <main className="mechanics-workbench" aria-label="二维力学实验">
    <header className="mechanics-header">
      <MechanicsActionButton ref={home} className="mechanics-icon-button" aria-label="返回首页" title="返回首页" onActivate={onHome}><House size={21}/></MechanicsActionButton>
      <div className="mechanics-playback" role="group" aria-label="模拟控制">
        <MechanicsActionButton className="mechanics-primary" title={running ? '暂停' : mode === 'paused' ? '继续' : '开始'} onActivate={toggleRun}>
          {running ? <Pause size={17}/> : <Play size={17}/>}<span>{running ? '暂停' : mode === 'paused' ? '继续' : '开始'}</span>
        </MechanicsActionButton>
        <div className="mechanics-clock" aria-label="仿真状态" title={status}><span className="mechanics-time" aria-label="仿真时间">{(frame?.time ?? 0).toFixed(3)} s</span></div>
        <MechanicsActionButton className="mechanics-icon-button" aria-label="单步推进" title="单步推进" disabled={running} onActivate={step}><StepForward size={17}/></MechanicsActionButton>
        <MechanicsActionButton className="mechanics-icon-button" aria-label="重置实验" title="重置实验" disabled={mode === 'edit'} onActivate={() => reset()}><RotateCcw size={17}/></MechanicsActionButton>
        <MechanicsActionButton className="mechanics-icon-button" aria-label="重置时间" title="时间归零并暂停" onActivate={resetTime}><TimerReset size={17}/></MechanicsActionButton>
      </div>
      <div className="mechanics-file-actions">
        <MechanicsActionButton className="mechanics-icon-button" aria-label="实验文件" title="实验文件" onActivate={() => showLibrary('open')}><FolderOpen size={19}/></MechanicsActionButton>
        <MechanicsActionButton className="mechanics-icon-button" aria-label="力学设置" title="力学设置" aria-expanded={inspector === 'world'}
          onActivate={() => setInspector(inspector === 'world' ? null : 'world')}><Settings2 size={19}/></MechanicsActionButton>
      </div>
    </header>
    <div className="mechanics-body">
      <section className="mechanics-stage" aria-label="实验场景">
        <MechanicsCanvas ref={canvas} fields={fields} fieldTool={fieldTool} selectedField={inspector === 'world' ? null : selectedField} drawingField={drawingField}
          onPlaceField={placeField} onSelectField={chooseField} onEditField={next => writeFields(fields.map(item => item.id === next.id ? next : item))}
          onFinishDrawing={() => {setDrawingField(null); setMessage('');}}
          objects={objects} ground={world.ground} grid={world.grid} snap={world.snap} selected={inspector === 'world' ? null : selected}
          tool={tool} connections={connections} connectionTool={connectionTool} pendingAnchor={pendingAnchor} selectedConnection={inspector === 'connection' ? selectedConnection : null}
          onPickAnchor={pickAnchor} onSelectConnection={chooseConnection} running={running} panOnly={false} paletteGhost={ghost} onPlace={place} onSelect={chooseObject}
          onEditObject={editObjectGeometry} onPreviewObject={setObjectPreview} attachment={attachment} onAttach={confirmAttachment} onDismissAttachment={() => setAttachment(null)}
          onEditConnection={applyHangingEdit}
          forceFrame={frame?.forces ?? null} forceViews={scene.forceAnalysis ?? {}} forceScale={scene.forceScale ?? defaultForceScale}
          gravity={world.gravity} gravityAngle={world.gravityAngle} gravityEnabled={world.gravityEnabled !== false}
          onEscape={() => { clearTools(); chooseObject(null); }}/>
        <div className="mechanics-stage-top">
          <FloatingGlassToolbar className="mechanics-toolbar" role="group" aria-label="画布工具">
            <button type="button" aria-label="恢复视角" title="恢复视角" onClick={() => canvas.current?.resetView()}><Crosshair size={17}/></button>
          </FloatingGlassToolbar>
        </div>
        <div className="mechanics-data-tools" role="group" aria-label="数据工具">
          <MechanicsActionButton aria-label="场景物品" title="场景物品" aria-pressed={showItems}
            onActivate={() => { setShowItems(!showItems); clearTools(); }}><List size={19}/></MechanicsActionButton>
          <MechanicsActionButton aria-label="信息显示" title="信息显示" aria-pressed={showReadouts}
            onActivate={() => { setShowReadouts(!showReadouts); setInspector(null); clearTools(); }}><Radio size={19}/></MechanicsActionButton>
        </div>
        {showItems && <ItemList objects={objects} fields={fields} connections={connections} running={running} onClose={() => setShowItems(false)}
          onSelect={(id, connection) => { if (connection) chooseConnection(id); else chooseObject(id); setShowItems(false); }}
          onDelete={(id, connection) => fields.some(item => item.id === id) ? removeField(id) : connection ? removeConnection(id) : remove(id)}/>}
        {showReadouts && <ReadoutPanel expressions={scene.readouts ?? []} measurements={measurements}
          onClose={() => setShowReadouts(false)} onAdd={() => setReadoutEditor(true)}
          onRemove={index => setScene(old => ({...old, readouts: (old.readouts ?? []).filter((_, item) => item !== index)}))}/>}
        {!!frame?.fieldErrors.length && <div className="mechanics-field-runtime-error" role="alert">{frame.fieldErrors.map(error => <p key={error.id}>场计算：{error.message}（请暂停并检查表达式或参数）</p>)}</div>}
        <div className="mechanics-stage-message" role="status">{message || (full ? `场景已达 ${maxObjects} 个物体`
          : connectionTool === 'spring' && !running ? '点按画布放置弹簧'
          : connectionTool && !running ? pendingAnchor ? `再点终点，确定${connectionLabels[connectionTool]}长度和角度` : `点按确定${connectionLabels[connectionTool]}悬挂点`
          : fieldTool && !running ? `点按画布放置${fieldLabels[fieldTool]}`
          : tool && !running ? `点按画布放置${objectLabels[tool]}`
          : objects.length === 0 && !running ? '点选下方物品，或将物品拖入场景' : '')}</div>
      </section>
      {inspector === 'world' && <Inspector title="力学设置" close={() => setInspector(null)}><WorldInspector scene={{...world, forceScale: scene.forceScale}} running={running} onChange={changeWorld} speed={speed} onSpeedChange={setSpeed} onForceScaleChange={forceScale => setScene(old => ({...old, forceScale}))}/></Inspector>}
      {inspector === 'field' && field && <Inspector title="场参数" close={() => setInspector(null)}>
        <FieldInspector key={field.id} field={field} disabled={running} onChange={next => writeFields(fields.map(item => item.id === next.id ? next : item))}
          onDelete={() => removeField(field.id)} onDraw={() => {setDrawingField(field.id); setInspector(null); setMessage('按住拖动绘制区域，松手闭合');}}
          onDuplicate={() => {
            if (fields.length >= 48) {setMessage('最多添加 48 个场区域'); return;}
            const next = {...field, id: newId(), number: allocateNumber(), x: field.x + gridSpacing(canvas.current?.scale() ?? 54)};
            writeFields([...fields, next]); chooseField(next.id);
          }}/>
      </Inspector>}
      {inspector === 'connection' && connection && <Inspector title="连接参数" close={() => setInspector(null)}>
        <ConnectionInspector key={connection.id} connection={connection} objects={objects} disabled={running} onChange={writeConnection} onColorChange={color => changeModelColor(connection.id, color)}
          onEdit={patch => applyHangingEdit(editHangingConnection(connection, objects, patch))} onDelete={() => removeConnection(connection.id)}/>
      </Inspector>}
      {inspector === 'object' && object && <Inspector title="物体参数" close={() => setInspector(null)}>
        <ObjectInspector key={object.id} object={object} disabled={running} duplicateDisabled={full}
          forceView={scene.forceAnalysis?.[object.id] ?? {enabled: false, resultant: false}} forceReady={!objectPreview && (frame?.forces.ready ?? false)}
          onForceViewChange={patch => changeForceView(object.id, patch)} onColorChange={color => changeModelColor(object.id, color)} onChange={patch => patchObject(object, patch)}
          onDuplicate={() => duplicate(object)} onDelete={() => remove(object.id)}/>
      </Inspector>}
    </div>
    <footer className="mechanics-dock">
      <ObjectPalette active={active} value={tool} fieldTool={fieldTool} fieldDisabled={fields.length >= 48} onField={selectFieldTool} onDropField={placeField} disabled={running} objectDisabled={full} connectionDisabled={connections.length >= maxConnections} onChoose={selectTool} connectionTool={connectionTool} onConnect={selectConnectionTool}
        onSwitch={clearTools}
        atAnchor={(x, y) => canvas.current?.anchorAt(x, y) ?? null}
        onDropConnection={(kind, anchor) => {
          const point = connectionWorldPoint(anchor, objects);
          if (!point || running) return;
          if (kind === 'spring') {
            const picked = snapConnectionPoint(point, world.snap, canvas.current?.scale() ?? 54);
            const next = {...createHangingConnection(kind, picked, gridSpacing(canvas.current?.scale() ?? 54), newId(), 0), number: allocateNumber()};
            writeConnection(next); clearTools(); setSelected(null); setSelectedConnection(null); setInspector(null);
            setAttachment(objects.map(body => findHangingAttachment(body, [next], canvas.current?.scale() ?? 54, objects)).find(Boolean) ?? null);
            return;
          }
          selectConnectionTool(kind); setConnectionTool(kind);
          setPendingAnchor({bodyId: null, ...snapConnectionPoint(point, world.snap, canvas.current?.scale() ?? 54)});
        }}
        atPoint={(x, y) => canvas.current?.pointAt(x, y) ?? null} onPreview={setGhost}
        onDrop={place}/>
    </footer>
    {active && library && <ExperimentLibrary mode={library} name={file?.name ?? unnamed} currentId={file?.id ?? null} experiments={experiments}
      error={fileError} onModeChange={showLibrary} close={() => setLibrary(null)} onSave={save} onOpen={open} onNew={() => open()}/>}
    {active && readoutEditor && <ReadoutEditor objects={objects} measurements={measurements} onClose={() => setReadoutEditor(false)}
      onAdd={expression => { setScene(old => ({...old, readouts: [...(old.readouts ?? []), expression]})); setReadoutEditor(false); }}/>
    }
  </main>;
}
