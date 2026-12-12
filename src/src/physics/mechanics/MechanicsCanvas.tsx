import {forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from 'react';
import {isDynamic, isRound, objectLabels, placeObject, rotates, worldGravity, type ExperimentObject, type ObjectKind, type Vector} from './scene';
import {ForceArrows} from './ForceArrows';
import type {ForceFrame, ForceView} from './forceAnalysis';
import {ObjectHandles} from './ObjectHandles';
import {editObject, objectHandles, type ObjectHandle} from './objectEditing';
import {createSnapContext, snapObject, snapResize, snapGeometryPoint, type SnapContext, type SnapGuide, type SnapLock} from './geometrySnap';
import {GroundSurface} from './GroundSurface';
import {placeInScene} from './placement';
import {connectionAngle, dragHangingConnection, editHangingConnection, endpointDragMode, snapConnectionPoint, type HangingEdit} from './connectionEditing';
import {ConnectionHandles} from './ConnectionHandles';
import {LiquidGlassButton} from '../../components/LiquidGlass';
import {ConnectionsLayer} from './ConnectionsLayer';
import {localToWorld, rotatedBounds, worldToLocal} from './shapeGeometry';
import {colorShades, modelColor} from './modelColors';
import {ModelSurface} from './ModelSurface';
import {ModelMaterialDefinitions} from './ModelMaterials';
import {connectionWorldPoint, type AttachmentCandidate, type ConnectionAnchor, type ConnectionKind, type ExperimentConnection} from './connections';
import {gridSpacing, initialCamera, screenToWorld, worldToScreen, zoomView, type Camera, type ViewSize} from './view';
import {FieldsLayer} from './FieldsLayer';
import {editField, finishFieldDrawing} from './fieldEditing';
import type {ExperimentField, FieldKind} from './fields';

export type MechanicsCanvasHandle = {
  pointAt: (clientX: number, clientY: number) => Vector | null;
  anchorAt: (clientX: number, clientY: number) => ConnectionAnchor | null;
  resetView: () => void;
  scale: () => number;
};
type Props = {
  fields: ExperimentField[];
  fieldTool: FieldKind | null;
  selectedField: string | null;
  drawingField: string | null;
  onPlaceField: (kind: FieldKind, point: Vector) => void;
  onSelectField: (id: string) => void;
  onEditField: (field: ExperimentField) => void;
  onFinishDrawing: () => void;
  objects: ExperimentObject[];
  forceFrame: ForceFrame | null; forceViews: Record<string, ForceView>; forceScale: number;
  gravity: number; gravityAngle: number; gravityEnabled: boolean;
  ground: boolean;
  grid: boolean;
  snap: boolean;
  tool: ObjectKind | null;
  paletteGhost: {kind: ObjectKind; point: Vector} | null;
  selected: string | null;
  running: boolean;
  panOnly: boolean;
  onSelect: (id: string | null) => void;
  onPlace: (kind: ObjectKind, position: Vector) => void;
  connections: ExperimentConnection[];
  connectionTool: ConnectionKind | null;
  pendingAnchor: ConnectionAnchor | null;
  selectedConnection: string | null;
  onPickAnchor: (anchor: ConnectionAnchor) => void;
  onSelectConnection: (id: string) => void;
  onEditObject: (object: ExperimentObject) => void;
  onPreviewObject: (object: ExperimentObject | null) => void;
  onEditConnection: (edit: HangingEdit) => void;
  attachment: AttachmentCandidate | null;
  onAttach: () => void;
  onDismissAttachment: () => void;
  onEscape: () => void;
};
type Gesture = {
  field?: ExperimentField;
  fieldHandle?: string;
  drawPoints?: Vector[];
  fieldTool?: FieldKind | null;
  start: Vector;
  camera: Camera;
  object?: ExperimentObject;
  connectionId?: string;
  objectHandle?: ObjectHandle;
  snapContext?: SnapContext;
  snapLock?: SnapLock;
  handle?: {
    kind: 'anchor' | 'endpoint';
    connection: ExperimentConnection;
    objects: ExperimentObject[];
    endpoint?: {point: Vector; edit: HangingEdit};
  };
  tool: ObjectKind | null;
  moved: boolean;
};
const center = (a: Vector, b: Vector) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const distance = (a: Vector, b: Vector) => Math.hypot(a.x - b.x, a.y - b.y);
const fitCamera = (height: number) => ({...initialCamera, y: Math.min(initialCamera.y, height / (3 * initialCamera.scale))});

function SceneObject({object, selected, scale, materials, ghost = false}: {object: ExperimentObject; selected: boolean; scale: number; materials: string; ghost?: boolean}) {
  const round = isRound(object.kind);
  const radius = object.radius;
  return <g className="mechanics-object" data-object-id={ghost ? undefined : object.id}
    data-kind={object.kind} data-selected={selected} data-ghost={ghost}
    data-position={ghost ? undefined : [object.x, object.y].join(',')}
    data-number={ghost ? undefined : object.number}
    data-geometry={[object.width, object.height, object.radius, object.angle].join(',')}
    transform={`translate(${object.x} ${object.y}) rotate(${object.angle})`}>
    <title>{objectLabels[object.kind]}</title>
    <ModelSurface object={object} materials={materials} scale={scale} selected={selected}/>
    {!ghost && object.number !== undefined && <g transform={`rotate(${-object.angle}) scale(${1 / scale} ${-1 / scale})`} pointerEvents="none">
      <text className="mechanics-item-number" x="0" y={-(Math.max(rotatedBounds(object).maxY, .1) * scale + 6)} textAnchor="middle">#{object.number}</text>
    </g>}
    {object.kind === 'circle' && <path className="mechanics-object-mark" style={{stroke: colorShades(modelColor(object.kind, object.color)).rim}} d={`M0 0H${radius * .76}`} vectorEffect="non-scaling-stroke"/>}
    {rotates(object.kind) && !round && isDynamic(object.kind) && Math.min(object.width, object.height) * scale > 8 && <circle className="mechanics-object-center" style={{fill: colorShades(modelColor(object.kind, object.color)).rim}} r={1.8 / scale}/>}
    {round && !ghost && radius * scale < 13 && <circle r={13 / scale} fill="transparent"/>}
  </g>;
}

export const MechanicsCanvas = forwardRef<MechanicsCanvasHandle, Props>(function MechanicsCanvas(props, ref) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<ViewSize>({width: 1, height: 1});
  const [camera, setCamera] = useState(initialCamera);
  const latest = useRef(camera);
  const autoFrame = useRef(true);
  const draw = useRef(0);
  const pointers = useRef(new Map<number, Vector>());
  const gesture = useRef<Gesture | null>(null);
  const pinch = useRef<{start: Vector; distance: number; camera: Camera} | null>(null);
  const [drag, setDrag] = useState<ExperimentObject | null>(null);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [hover, setHover] = useState<Vector | null>(null);
  const [connectionDrag, setConnectionDrag] = useState<HangingEdit | null>(null);
  const [fieldDrag, setFieldDrag] = useState<ExperimentField | null>(null);
  const [fieldStroke, setFieldStroke] = useState<Vector[]>([]);
  useLayoutEffect(() => {
    const current = gesture.current;
    if (!current?.field || current.moved) return;
    const next = props.fields.find(field => field.id === current.field!.id);
    if (next) current.field = next;
  }, [props.fields]);
  const pattern = useId();

  useLayoutEffect(() => {
    // A numeric field may commit on blur at the start of a gesture. Capture that
    // committed shape before the first move instead of overwriting it with a stale one.
    const current = gesture.current;
    if (!current?.object || current.moved) return;
    const next = props.objects.find(item => item.id === current.object!.id);
    if (!next || next === current.object) return;
    current.object = next;
    if (current.objectHandle) current.objectHandle = objectHandles(next, current.camera.scale).find(h => h.id === current.objectHandle!.id);
    current.snapContext = createSnapContext(props.objects, next.id, props.snap, props.ground, current.camera.scale);
  }, [props.objects]);

  useEffect(() => {
    const current = gesture.current;
    if (current && (props.running || current.object && current.object.id !== props.selected)) {
      gesture.current = null; setDrag(null); setGuides([]); setConnectionDrag(null); props.onPreviewObject(null);
    }
  }, [props.running, props.selected]);

  function changeCamera(next: Camera, automatic = false) {
    autoFrame.current = automatic;
    latest.current = next;
    if (!draw.current) draw.current = requestAnimationFrame(() => {
      draw.current = 0;
      setCamera(latest.current);
    });
  }

  useLayoutEffect(() => {
    const element = svg.current!;
    const observer = new ResizeObserver(([entry]) => {
      const {width, height} = entry.contentRect;
      if (width <= 0 || height <= 0) return;
      setSize({width, height});
      if (autoFrame.current) changeCamera(fitCamera(height), true);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => { cancelAnimationFrame(draw.current); draw.current = 0; }, []);
  useEffect(() => {
    const element = svg.current!;
    function wheel(event: WheelEvent) {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      const point = {x: event.clientX - rect.left, y: event.clientY - rect.top};
      changeCamera(zoomView(latest.current, {width: rect.width, height: rect.height}, Math.exp(-delta * .0015), point));
    }
    element.addEventListener('wheel', wheel, {passive: false});
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  function local(clientX: number, clientY: number): Vector {
    const rect = svg.current!.getBoundingClientRect();
    return {x: clientX - rect.left, y: clientY - rect.top};
  }

  function pointAt(clientX: number, clientY: number): Vector | null {
    const target = document.elementFromPoint(clientX, clientY);
    if (!target || !svg.current?.contains(target)) return null;
    const point = local(clientX, clientY);
    if (point.x < 0 || point.y < 0 || point.x > size.width || point.y > size.height) return null;
    return screenToWorld(point, latest.current, size);
  }

  useImperativeHandle(ref, () => ({
    scale: () => latest.current.scale,
    resetView: () => changeCamera(fitCamera(size.height), true),
    pointAt,
    anchorAt: (clientX, clientY) => {
      const world = pointAt(clientX, clientY);
      if (!world) return null;
      const id = document.elementFromPoint(clientX, clientY)?.closest('[data-object-id]')?.getAttribute('data-object-id');
      const object = props.objects.find(item => item.id === id);
      return object ? {bodyId: object.id, ...worldToLocal(object, world)} : {bodyId: null, ...world};
    },
  }));

  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    svg.current?.focus({preventScroll: true});
    const point = local(event.clientX, event.clientY);
    pointers.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {start: center(a, b), distance: Math.max(1, distance(a, b)), camera: latest.current};
      gesture.current = null;
      setDrag(null); setGuides([]); props.onPreviewObject(null);
      setConnectionDrag(null);
      setFieldDrag(null); setFieldStroke([]);
      setHover(null);
      return;
    }
    const control = (event.target as Element).closest('[data-object-handle]');
    const fieldTarget = (event.target as Element).closest('[data-field-id]');
    const field = props.fields.find(item => item.id === (props.drawingField ?? fieldTarget?.getAttribute('data-field-id')));
    const fieldHandle = (event.target as Element).closest('[data-field-handle]')?.getAttribute('data-field-handle') ?? undefined;
    const id = props.panOnly ? undefined : control?.getAttribute('data-edit-object') ?? (event.target as Element).closest('[data-object-id]')?.getAttribute('data-object-id');
    const connectionTarget = (event.target as Element).closest('[data-connection-id], [data-handle-connection]');
    const connectionId = props.tool || props.connectionTool || props.panOnly ? undefined : connectionTarget?.getAttribute('data-connection-id') ?? connectionTarget?.getAttribute('data-handle-connection') ?? undefined;
    const tool = props.running || props.panOnly ? null : props.tool;
    const object = tool ? undefined : props.objects.find(item => item.id === id);
    const endpoint = (event.target as Element).closest('[data-connection-handle=endpoint]');
    const connection = props.connections.find(item => item.id === connectionId && item.id === props.selectedConnection);
    const handle: Gesture['handle'] = connection && (connection.a.bodyId === null || connection.freeEnd && endpoint) && !props.running
      ? {kind: endpoint ? 'endpoint' : 'anchor', connection, objects: props.objects} : undefined;
    const objectHandle = object && object.id === props.selected && control ? objectHandles(object, latest.current.scale).find(item => item.id === control.getAttribute('data-object-handle')) : undefined;
    gesture.current = {start: point, camera: latest.current, object, objectHandle,
      field, fieldHandle, fieldTool: props.fieldTool,
      drawPoints: props.drawingField && !props.running ? [screenToWorld(point, latest.current, size)] : undefined,
      snapContext: object ? createSnapContext(props.objects, object.id, props.snap, props.ground, latest.current.scale)
        : handle ? createSnapContext(props.objects.filter(item => item.id !== connection?.a.bodyId && item.id !== connection?.b.bodyId), '', props.snap, props.ground, latest.current.scale) : undefined,
      connectionId, handle, tool, moved: false};
  }

  function connectionEdit(current: Gesture, point: Vector) {
    const handle = current.handle!;
    const start = screenToWorld(current.start, current.camera, size);
    let world = screenToWorld(point, current.camera, size);
    if (handle.kind === 'anchor') {
      const edit = dragHangingConnection(handle.connection, handle.objects, 'anchor', start, world);
      const snapped = snapGeometryPoint(edit.connection.a, {...current.snapContext!, enabled: props.snap}, current.snapLock ?? null);
      current.snapLock = snapped.lock; setGuides(snapped.guides);
      const origin = snapped.lock ? snapped.point : snapConnectionPoint(edit.connection.a, props.snap, current.camera.scale);
      return editHangingConnection(handle.connection, handle.objects, {origin});
    }

    const snapped = snapGeometryPoint(world, {...current.snapContext!, enabled: props.snap}, current.snapLock ?? null);
    current.snapLock = snapped.lock; setGuides(snapped.guides);
    world = snapped.point;
    // Use only the latest movement and retain the geometry from previous moves.
    const previous = handle.endpoint;
    const from = previous?.point ?? start;
    if (previous && from.x === world.x && from.y === world.y) return previous.edit;
    const connection = previous?.edit.connection ?? handle.connection;
    const body = previous?.edit.object;
    const objects = body ? handle.objects.map(item => item.id === body.id ? body : item) : handle.objects;
    const mode = endpointDragMode(connection, objects, {x: world.x - from.x, y: world.y - from.y});
    const next = dragHangingConnection(connection, objects, mode, from, world);
    const edit = previous && next.connection === connection ? previous.edit : next;
    handle.endpoint = {point: world, edit};
    return edit;
  }

  function objectEdit(current: Gesture, point: Vector) {
    const from = screenToWorld(current.start, current.camera, size);
    const to = screenToWorld(point, current.camera, size);
    const context = {...current.snapContext!, enabled: props.snap};
    const handle = current.objectHandle;
    const raw = editObject(current.object!, handle ?? null, from, to);
    const result = handle && handle.kind !== 'rotate'
      ? snapResize(current.object!, handle, from, to, context, current.snapLock ?? null)
      : snapObject(raw, context, current.snapLock ?? null, handle?.kind === 'rotate');
    current.snapLock = result.lock;
    return result;
  }

  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    const point = local(event.clientX, event.clientY);
    if (!pointers.current.has(event.pointerId)) {
      if ((props.tool || props.connectionTool) && !props.running && !props.panOnly) setHover(screenToWorld(point, latest.current, size));
      return;
    }
    pointers.current.set(event.pointerId, point);
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const start = pinch.current;
      changeCamera(zoomView(start.camera, size, distance(a, b) / start.distance, start.start, center(a, b)));
      return;
    }
    const current = gesture.current;
    if (!current || (!current.moved && distance(point, current.start) < 5)) return;
    current.moved = true;
    if (current.drawPoints && !props.running) {
      if (current.drawPoints.length < 256) current.drawPoints.push(screenToWorld(point, current.camera, size));
      setFieldStroke([...current.drawPoints]);
    } else if (current.field && current.field.id === props.selectedField && !props.running && !props.fieldTool && !props.tool && !props.connectionTool) {
      setFieldDrag(editField(current.field, current.fieldHandle, screenToWorld(current.start, current.camera, size), screenToWorld(point, current.camera, size)));
    } else if (props.connectionTool && !props.running) {
      setHover(screenToWorld(point, latest.current, size));
    } else if (current.handle && !props.running && !props.panOnly) {
      setConnectionDrag(connectionEdit(current, point));
    } else if (current.object && current.object.id === props.selected && !props.running && !props.panOnly) {
      const result = objectEdit(current, point);
      setDrag(result.object); setGuides(result.guides); props.onPreviewObject(result.object);
    } else {
      changeCamera(zoomView(current.camera, size, 1, current.start, point));
      setHover(null);
    }
  }

  function pointerEnd(event: PointerEvent<SVGSVGElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const current = gesture.current;
    const point = local(event.clientX, event.clientY);
    gesture.current = null;
    pinch.current = null;
    setDrag(null); setGuides([]); props.onPreviewObject(null);
    setConnectionDrag(null);
    setFieldDrag(null); setFieldStroke([]);
    if (!current || event.type !== 'pointerup') return;
    if (current.drawPoints && current.field && !props.running) {
      const next = finishFieldDrawing(current.field, current.drawPoints);
      if (next) props.onEditField(next);
      props.onFinishDrawing();
    } else if (current.fieldTool && !props.running && !current.moved) {
      props.onPlaceField(current.fieldTool, screenToWorld(point, latest.current, size));
    } else if (current.field && current.moved && current.field.id === props.selectedField && !props.running && !props.tool && !props.connectionTool) {
      props.onEditField(editField(current.field, current.fieldHandle, screenToWorld(current.start, current.camera, size), screenToWorld(point, current.camera, size)));
    } else if (current.field && !current.moved && !props.tool && !props.connectionTool) {
      props.onSelectField(current.field.id);
    } else if (props.connectionTool && !props.running && !current.moved) {
      const world = screenToWorld(point, latest.current, size);
      props.onPickAnchor({bodyId: null, ...world});
    } else if (current.moved && !props.connectionTool) {
      if (current.handle && !props.running && !props.panOnly) {
        props.onEditConnection(connectionEdit(current, point)); setGuides([]);
      } else if (current.object && current.object.id === props.selected && !props.running && !props.panOnly) props.onEditObject(objectEdit(current, point).object);
    } else if (current.connectionId) {
      props.onSelectConnection(current.connectionId);
    } else if (current.tool && !props.running) {
      props.onPlace(current.tool, screenToWorld(point, latest.current, size));
    } else if (!props.panOnly) {
      props.onSelect(current.object?.id ?? null);
    }
  }

  function keyDown(event: KeyboardEvent<SVGSVGElement>) {
    const shift: Record<string, Vector> = {ArrowLeft: {x: -1, y: 0}, ArrowRight: {x: 1, y: 0}, ArrowUp: {x: 0, y: 1}, ArrowDown: {x: 0, y: -1}};
    const direction = shift[event.key];
    if (direction) {
      event.preventDefault();
      changeCamera({...latest.current, x: latest.current.x + direction.x, y: latest.current.y + direction.y});
    } else if (event.key === 'Enter' && props.tool && !props.running) {
      event.preventDefault();
      props.onPlace(props.tool, latest.current);
    } else if (event.key === 'Escape') {
      props.onEscape();
    }
  }

  const origin = worldToScreen({x: 0, y: 0}, camera, size);
  const spacing = gridSpacing(camera.scale);
  const pixels = spacing * camera.scale;
  const ghost = props.paletteGhost ?? (hover && props.tool && !props.running && !props.panOnly ? {kind: props.tool, point: hover} : null);
  const left = camera.x - size.width / (2 * camera.scale);
  const right = camera.x + size.width / (2 * camera.scale);
  const attachLink = props.connections.find(item => item.id === props.attachment?.connectionId);
  const attachEnd = attachLink && props.attachment && connectionWorldPoint(attachLink[props.attachment.endpoint], props.objects);
  const attachScreen = attachEnd && worldToScreen(attachEnd, camera, size);
  const drawnConnections = props.connections.map(item => item.id === connectionDrag?.connection.id ? connectionDrag.connection : item);
  const drawnObjects = props.objects.map(object => object.id === connectionDrag?.object?.id ? connectionDrag.object : object.id === drag?.id ? drag : object);
  const editedObject = drawnObjects.find(item => item.id === props.selected);
  const editedConnection = drawnConnections.find(item => item.id === props.selectedConnection);
  const previewPointer = hover && props.connectionTool ? snapConnectionPoint(hover, props.snap, camera.scale) : hover;

  const gravity = worldGravity(props);
  const knownForceFrame: ForceFrame = {time: 0, interval: 1 / 120, ready: false, impacts: [],
    forces: drawnObjects.filter(body => isDynamic(body.kind) && props.gravityEnabled).map(body => ({
      id: `${body.id}:gravity`, bodyId: body.id, source: 'world', kind: 'gravity', point: {x: body.x, y: body.y},
      vector: {x: gravity.x * body.mass, y: gravity.y * body.mass}, impulse: {x: 0, y: 0}, interval: 1 / 120, time: 0, impact: false}))};
  const forceFrame = drag || connectionDrag ? knownForceFrame : props.forceFrame ?? knownForceFrame;
  return <>
    <svg ref={svg} className="mechanics-canvas" tabIndex={0} role="group" aria-label="二维力学画布"
      data-camera={`${camera.x},${camera.y},${camera.scale}`} data-grid-step={spacing} data-mode={props.panOnly ? 'pan' : (props.tool || props.connectionTool) && !props.running ? 'place' : 'select'}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd}
      onLostPointerCapture={pointerEnd} onPointerLeave={() => setHover(null)} onKeyDown={keyDown}>
      <defs><pattern id={pattern} width={pixels} height={pixels} x={origin.x} y={origin.y} patternUnits="userSpaceOnUse">
        <path className="mechanics-grid-line" d={`M0 ${pixels}V0H${pixels}`} fill="none"/>
      </pattern></defs>
      <ModelMaterialDefinitions id={pattern}/>
      {props.grid && <>
        <rect width="100%" height="100%" fill={`url(#${pattern})`}/>
        <path className="mechanics-axis" d={`M${origin.x} 0V${size.height}M0 ${origin.y}H${size.width}`}/>
        {origin.x > 20 && origin.x < size.width - 20 && <text className="mechanics-axis-label" x={origin.x + 7} y={16}>y</text>}
        {origin.y > 30 && origin.y < size.height - 15 && <text className="mechanics-axis-label" x={size.width - 15} y={origin.y - 7}>x</text>}
      </>}
      <g transform={`translate(${origin.x} ${origin.y}) scale(${camera.scale} ${-camera.scale})`}>
        {props.ground && <GroundSurface left={left} right={right} bottom={Math.min(0, camera.y - size.height / (2 * camera.scale)) - 1 / camera.scale} id={pattern}/>}
        <FieldsLayer fields={props.fields.map(field => field.id === fieldDrag?.id ? fieldDrag : field)}
          selected={props.running || props.tool || props.connectionTool || props.fieldTool ? null : props.selectedField} scale={camera.scale} time={props.forceFrame?.time ?? 0}
          bounds={{minX: left, maxX: right, minY: camera.y - size.height / (2 * camera.scale), maxY: camera.y + size.height / (2 * camera.scale)}}/>
        {fieldStroke.length > 1 && <path d={`M${fieldStroke.map(p => `${p.x},${p.y}`).join('L')}Z`} fill="#559fe2" fillOpacity=".08" stroke="#559fe2" strokeWidth={1.5 / camera.scale} pointerEvents="none"/>}
        <ConnectionsLayer connections={drawnConnections} objects={drawnObjects}
          selected={props.selectedConnection} scale={camera.scale} pending={props.pendingAnchor} pointer={previewPointer} materials={pattern}/>
        {drawnObjects.map(object => <SceneObject key={object.id} selected={object.id === props.selected || object.id === drag?.id} scale={camera.scale} materials={pattern} object={object}/>)}
        {ghost && !props.running && <SceneObject ghost selected={false} scale={camera.scale} materials={pattern} object={(() => {
          const body = placeObject(ghost.kind, ghost.point, false, '', props.ground, camera.scale);
          return {...body, ...placeInScene(body, ghost.point, props.snap, props.ground, camera.scale, props.objects)};
        })()}/>}
        {props.snap && guides.map((guide, i) => <g key={i} className="mechanics-snap-guide" data-snap-kind={guide.kind} pointerEvents="none">
          <path d={`M${guide.a.x} ${guide.a.y}L${guide.b.x} ${guide.b.y}`} vectorEffect="non-scaling-stroke"/>
          <circle cx={guide.a.x} cy={guide.a.y} r={3 / camera.scale} vectorEffect="non-scaling-stroke"/>
        </g>)}
        {editedObject && !props.running && !props.panOnly && !props.tool && !props.connectionTool && <ObjectHandles object={editedObject} scale={camera.scale}
          onNudge={(handle, delta) => {
            const from = localToWorld(editedObject, handle.point);
            props.onEditObject(editObject(editedObject, handle, from, {x: from.x + delta.x * spacing / 10, y: from.y + delta.y * spacing / 10}));
          }}/>
        }
        {editedConnection && !props.running && !props.panOnly && !props.tool && !props.connectionTool && <ConnectionHandles connection={editedConnection} objects={drawnObjects} scale={camera.scale}
          onNudge={(delta, vertical) => {
            const step = spacing / 10;
            const a = connectionWorldPoint(editedConnection.a, drawnObjects)!, b = connectionWorldPoint(editedConnection.b, drawnObjects)!;
            const patch = vertical ? editedConnection.kind === 'spring'
              ? {span: Math.max(1e-9, Math.hypot(b.x - a.x, b.y - a.y) + delta * step)}
              : {length: Math.max(1e-9, editedConnection.length + delta * step)}
              : {angle: connectionAngle(editedConnection, props.objects) + delta};
            props.onEditConnection(editHangingConnection(editedConnection, props.objects, patch));
          }}/>
        }
      </g>
      <ForceArrows frame={forceFrame} objects={drawnObjects} views={props.forceViews} scale={props.forceScale} camera={camera} size={size}/>
    </svg>
    {Object.values(props.forceViews).some(view => view.enabled && view.values) && <span className="mechanics-force-scale">
      受力 1 N = {props.forceScale} px · {forceFrame.ready ? '求解步长 8.33 ms' : '接触待求解'}
    </span>}
    {props.grid && <span className="mechanics-scale">{spacing} m / 格</span>}
    {attachScreen && !props.running && <div className="mechanics-attach-prompt" role="group" aria-label="连接物体"
      style={{left: Math.max(8, Math.min(size.width - 190, attachScreen.x - 90)), top: Math.max(64, Math.min(size.height - 130, attachScreen.y - 56))}}>
      <span>{props.attachment?.endpoint === 'a' ? '连接起点？' : '连接末端？'}</span><LiquidGlassButton onPointerUp={event => {
        if (event.pointerType === 'touch') { event.preventDefault(); props.onAttach(); }
      }} onClick={props.onAttach}>连接</LiquidGlassButton>
      <LiquidGlassButton onClick={props.onDismissAttachment}>取消</LiquidGlassButton>
    </div>}
  </>;
});
