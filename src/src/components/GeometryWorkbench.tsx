import {nextGeometryPointName,geometryNameLabel} from '../geometryNaming';
import {useEffect,useMemo,useRef,useState,type SetStateAction} from 'react';
import {syncSegmentPoints} from '../geometrySegmentPoints';
import {addGeometryParts,connectedEditingDraft,dependentEdgeIds,geometryPartIds,replaceGeometryEdit,syncPartColors} from '../geometryDependencies';
import {EquationMath} from './EquationMath';
import {ArrowLeft,Check,ChevronDown,ChevronUp,Eye,EyeOff,MousePointer2,Palette,Pencil,Plus,Trash2,Undo2,X} from 'lucide-react';
import {LiquidGlassButton} from './LiquidGlass';
import type {Dimension} from '../moduleCatalog';
import {createId,palette} from '../model';
import {useTheme} from '../ThemeContext';
import {connectionType,detectGeometryParameters,GEOMETRY_EXPRESSION,geometryObjectTypes,initialGeometryValues,isGeometryPoint,objectFields,objectSummary,type GeometryObject} from '../geometryUi';
import {buildGeometry,geometryMotionFor,geometryScalar,geometryVectorResult,resolveConstructionValues} from '../geometryRuntime';
import {nearestMotionParameter,readMotion} from '../geometryMotion';
import {GeometryMotionInput} from './GeometryMotionInput';
import {axisPlane,constructionTools,coordinateText,editableSketchTypes,geometryEditLabels,localOnPlane,planeThrough,sketchValues,tupleText,type ConstructionLinks,type ConstructionTool,type DrawingDraft,type DrawingPlane,type GeometryEditTool} from '../geometryDrawing';
import type {Point3} from '../plotRuntime';
import {AnalysisField,useAnalysisKeyboard} from './AnalysisControls';
import {GeometryParameters} from './GeometryParameters';
import {GeometryDerivedInput} from './GeometryDerivedInput';
import {derivedDefinitions,derivedKinds,isDerivedKind,type DerivedKind,type DerivedGeometry} from '../geometryDerived';
import {collectNamedParameters,synchronizeNamedParameters} from '../namedParameters';
import {GeometryParameterFields} from './GeometryParameterFields';
import {createGeometryHistory} from '../geometryHistory';
import {editSegmentParameter,segmentParameterKeys,segmentParameterValue} from '../segmentParameters';
import {assertParameterLocks,constrainSegmentPatch,parameterLockReason,type GeometryParameterLocks} from '../geometryParameterLocks';
import {ThemeSelect} from './ThemeSelect';
import {GeometryGlyph,GeometryScene} from './GeometryScene';
import {GeometryDeleteRow} from './GeometryDeleteRow';
import type {GeometryDrawingMode} from './GeometryDrawingLayer';
import type {GeometryCanvasEditor} from './GeometryCanvasInspector';
import type {DraftTransformPatch} from './GeometryDraftHandle';
import {editSketchMeasurement,sketchParameterFields,type TriangleAngleLock} from '../geometryMeasurements';
import type {SketchMode} from '../geometrySketch';
import '../geometry.css';

type Tool='color'|'move'|'scale'|'parameters'|'vector'|'path';
type Composer={type:string;id?:string;plane?:DrawingPlane;construction?:ConstructionLinks;sketch?:boolean;canvas?:boolean;adding?:boolean};
function GeometryChoiceGrid({items,selected,onChoose}:{items:readonly string[];selected?:string;onChoose:(type:string)=>void}){
 return <div className="geometry-type-grid">{items.map(type=><button key={type} type="button" aria-pressed={selected===undefined?undefined:selected===type} onClick={()=>onChoose(type)}><GeometryGlyph type={type}/><span>{type==='二维向量'?'向量':type}</span></button>)}</div>;
}
const identityTransform={x:0,y:0,z:0,scale:1};
const transformDraft=({x,y,z,scale,rotation=0,rotationAxis='z'}:GeometryObject['transform'])=>({x:String(x),y:String(y),z:String(z),scale:String(scale),rotation:String(rotation),rotationAxis});
const colors=[{name:'靛蓝',value:palette[0]},{name:'紫色',value:palette[1]},{name:'青色',value:palette[2]},{name:'琥珀',value:palette[3]},{name:'珊瑚',value:palette[4]}];
const sketchSizeKey=(type:string)=>['圆形','椭圆'].includes(type)?'radius':['矩形','正方形'].includes(type)?'size':undefined;
type GeometryUndo={kind:'objects';objects:GeometryObject[]}|{kind:'draft';objects:GeometryObject[];values:Record<string,string>;parameters:Record<string,string>;transform:ReturnType<typeof transformDraft>;segmentAnchor?:0|1};
function PathSlider({value,onChange}:{value:string;onChange:(value:string)=>void}){
 return <label className="geometry-path-slider">路径位置 t<input type="range" aria-label="路径位置 t" min="0" max="1" step=".01" value={Math.max(0,Math.min(1,Number(value)||0))} onChange={e=>onChange(e.target.value)}/></label>;
}
function VectorTools({object,onChange,objects=[]}:{object:GeometryObject;onChange:(key:string,value:string)=>void;objects?:GeometryObject[]}){
 const action=object.values.vectorAction??'向量加法',spatial=object.dimension==='3d';
 const options=['向量加法','向量减法','数量积',...(spatial?['向量积']:[]),'向量投影','长度与方向'];
 const number=(value:number)=>Number.isFinite(value)?String(Number(value.toPrecision(10))):'超出数值范围';
 const tuple=(value:number[])=>`(${value.slice(0,spatial?3:2).map(number).join(', ')})`;
 let result:string;
 try{
  const value=geometryVectorResult(object,action,objects);
  result=typeof value==='number'?number(value):Array.isArray(value)?tuple(value):`长度 ${number(value.length)} · 方向 ${value.direction?tuple(value.direction):'未定义'}`;
 }catch(error){result=(error as Error).message;}
 return <div className="geometry-extra">
  <ThemeSelect label="向量运算" value={action} options={options.map(value=>({value,label:value}))} onChange={value=>onChange('vectorAction',value)}/>
  {action!=='长度与方向'&&<AnalysisField label="另一向量 v" value={object.values.other??''} onChange={value=>onChange('other',value)}/>}
  <output className="geometry-vector-result" aria-label="向量运算结果">{result}</output>
 </div>;
}
export function GeometryWorkbench({dimension,active}:{dimension:Dimension;active:boolean}){
 const [panelHidden,setPanelHidden]=useState(false);
 const theme=useTheme(),[objects,writeObjects]=useState<GeometryObject[]>([]),[selected,setSelected]=useState(''),[picker,setPicker]=useState(false),[composer,setComposer]=useState<Composer>();
 const undoHistory=useRef(createGeometryHistory<GeometryUndo>()),operation=useRef(0),objectsRef=useRef(objects);
 const [undoRevision,setUndoRevision]=useState(0);
 const nextElementSerial=useRef(1);
 function numberElements(input:GeometryObject[],previous:GeometryObject[]){
  const serials=new Map(previous.map(o=>[o.id,o.serial]));
  for(const object of input)if(object.serial!==undefined)nextElementSerial.current=Math.max(nextElementSerial.current,object.serial+1);
  return input.map(object=>object.serial!==undefined?object:{...object,serial:serials.get(object.id)??nextElementSerial.current++});
 }
 const setObjects=(action:SetStateAction<GeometryObject[]>,record=true)=>{
  const old=objectsRef.current,input=typeof action==='function'?action(old):action;
  if(input===old)return;
  const next=numberElements(syncPartColors(old,syncSegmentPoints(old,synchronizeNamedParameters(old,input))),old);
  if(next===old)return;
  if(record){undoHistory.current.drop(entry=>entry.kind==='draft');undoHistory.current.record({kind:'objects',objects:old},`objects:${operation.current}`);}
  objectsRef.current=next;writeObjects(next);
 };
 const [drafts,setDrafts]=useState<Record<string,Record<string,string>>>({}),[values,setValues]=useState<Record<string,string>>({}),[errors,setErrors]=useState<Record<string,string>>({});
 const [parameterDrafts,setParameterDrafts]=useState<Record<string,Record<string,string>>>({}),[parameterDraft,setParameters]=useState<Record<string,string>>({});
 const keyboard=useAnalysisKeyboard(active,dimension,composer?.type===GEOMETRY_EXPRESSION||composer?.type==='动点'?'standard':'geometry',undefined,true);
 const [tool,setTool]=useState<Tool>(),[transform,setTransform]=useState(()=>transformDraft(identityTransform)),[transformError,setTransformError]=useState('');
 const [editMode,setEditMode]=useState<GeometryEditTool>(),dirtyEdit=useRef(false);
 const angleLocks=useRef<TriangleAngleLock[]>([]);
 const measurementErrors=useRef(new Map<string,string>());
 const [parameterLocks,setParameterLocks]=useState<GeometryParameterLocks>({});
 const [parameterRevision,setParameterRevision]=useState(0);
 const [segmentAnchor,setSegmentAnchor]=useState<0|1>();
 const [deleteMode,setDeleteMode]=useState(false);
 const [deleted,setDeleted]=useState<{entries:{object:GeometryObject;index:number}[];dimension?:Dimension}>(),[message,setMessage]=useState('');
 const [selectingPoints,setSelectingPoints]=useState(false),[pointIds,setPointIds]=useState<string[]>([]),[editingConnection,setEditingConnection]=useState('');
 const [drawMode,setDrawMode]=useState<'construct'|SketchMode>(),[drawTool,setDrawTool]=useState<ConstructionTool|DerivedKind>('点'),[quickPicker,setQuickPicker]=useState(false);
 useEffect(()=>{if(drawMode!=='construct')setQuickPicker(false);},[drawMode]);
 const [planeChoice,setPlaneChoice]=useState(''),[quickHistory,setQuickHistory]=useState<string[]>([]);
 const [sketch,setSketch]=useState<{candidates:DrawingDraft[];index:number;plane:DrawingPlane}>();
 const [builder,setBuilder]=useState<{kind:DerivedKind;sources:string[];quick:boolean;id?:string;plane?:DrawingPlane;seed?:Point3}>();
 const [builderError,setBuilderError]=useState('');
 useEffect(()=>{if(builder)panel.current?.querySelector('.geometry-panel-scroll')?.scrollTo(0,0);},[builder?.kind,builder?.id]);
 const [showAxes,setShowAxes]=useState(false);
 const [information,setInformation]=useState({open:false,picking:false,target:''});
 const nextNumber=useRef(1),addButton=useRef<HTMLButtonElement>(null),composerHeading=useRef<HTMLHeadingElement>(null),panel=useRef<HTMLElement>(null);
 const deleteModeButton=useRef<HTMLButtonElement>(null);
 const objectColors=[{name:'主题色',value:theme.tokens.graphCurve},...colors.filter(color=>color.value.toLowerCase()!==theme.tokens.graphCurve.toLowerCase())];
 const visible=useMemo(()=>objects.filter(o=>o.dimension===dimension),[objects,dimension]);
 const object=visible.find(o=>o.id===selected),fieldDimension=composer?.plane?'2d':dimension;
 const canUndoDeletion=!!deleted&&(!deleted.dimension||deleted.dimension===dimension);
 const showShapeFields=!editMode||editMode==='parameters'||composer?.type==='动点';
 const shapeFields=useMemo(()=>composer?objectFields(composer.type,fieldDimension).filter(({key})=>{
  if(!composer.adding&&editMode==='parameters'&&(key==='rotation'||key==='position'&&!values.end))return false;
  return !(['path','parameter'].includes(key)&&composer.type.includes('点')&&(values.pointMode??'固定点')==='固定点');
 }):[],[composer,fieldDimension,editMode,values.end,values.pointMode]);
 const fields=showShapeFields?shapeFields:[];
 const detected=useMemo(()=>composer&&!composer.canvas?detectGeometryParameters(composer.type,fieldDimension,values):{names:[],complete:true},[composer,fieldDimension,values]);
 const parameterScope=useMemo(()=>collectNamedParameters(objects),[objects]);
 const parameters=useMemo(()=>Object.fromEntries([...new Set([...Object.keys(parameterDraft),...detected.names])].map(name=>[name,parameterScope[name]===undefined?parameterDraft[name]??'1':String(parameterScope[name])])),[parameterDraft,detected.names,parameterScope]);
 const selectedParameters=useMemo(()=>object?detectGeometryParameters(object.type,object.plane?'2d':dimension,object.values):{names:[],complete:true},[object,dimension]);
 const referencePlanes=visible.filter(item=>item.type==='平面'&&item.visible);
 const plane=useMemo(()=>{
  if(dimension==='2d')return axisPlane('XY');
  if(planeChoice==='XY'||planeChoice==='XZ'||planeChoice==='YZ')return axisPlane(planeChoice);
  const source=visible.find(item=>item.id===planeChoice&&item.type==='平面'&&item.visible);
  if(source)try{
   const {center,paths}=buildGeometry(source,visible),corners=paths[0].points;
   const midway=(a:Point3,b:Point3)=>a.map((coordinate,i)=>(coordinate+b[i])/2) as Point3;
   const reference=planeThrough(center,midway(corners[1],corners[2]),midway(corners[2],corners[3]));
   if(reference)return {...reference,label:source.name};
  }catch{/* The plane picker stays available for an invalid reference. */}
  return null;
 },[dimension,planeChoice,visible]);
 useEffect(()=>{setEditMode(undefined);dirtyEdit.current=false;setDeleteMode(false);setSelected('');setPicker(false);setComposer(undefined);setTool(undefined);setErrors({});setSelectingPoints(false);setPointIds([]);setEditingConnection('');setDrawMode(undefined);setSketch(undefined);setPlaneChoice('');setBuilder(undefined);setBuilderError('');keyboard.close();},[dimension]);
 useEffect(()=>{if(composer&&!composer.canvas)composerHeading.current?.focus();},[composer?.type,composer?.id,composer?.canvas]);
 useEffect(()=>{angleLocks.current=[];},[composer?.type,composer?.id,dimension,sketch?.index]);
 useEffect(()=>{measurementErrors.current.clear();},[composer?.type,composer?.id,sketch?.index]);
 useEffect(()=>{setParameterLocks({});},[composer?.type,composer?.id,dimension,sketch?.index]);
 useEffect(()=>{setSegmentAnchor(undefined);},[composer?.type,composer?.id,dimension,sketch?.index]);
 useEffect(()=>{undoHistory.current.drop(entry=>entry.kind==='draft');},[composer?.type,composer?.id,dimension,sketch?.index]);
 function rememberDraft(){if(composer)undoHistory.current.record({kind:'draft',objects:objectsRef.current,values,parameters,transform,segmentAnchor},`draft:${operation.current}`);}
 function undoGeometry(){
  keyboard.close();
  if(composer){
   const entry=undoHistory.current.pop();
   if(entry?.kind==='draft'){objectsRef.current=entry.objects;writeObjects(entry.objects);setValues(entry.values);setParameters(entry.parameters);setTransform(entry.transform);setSegmentAnchor(entry.segmentAnchor);setParameterLocks({});measurementErrors.current.clear();setErrors({});setUndoRevision(n=>n+1);return;}
   if(entry)undoHistory.current.record(entry,`restored:${++operation.current}`);
   closeComposer();return;
  }
  const entry=undoHistory.current.pop();
  if(entry?.kind==='objects'){objectsRef.current=entry.objects;writeObjects(entry.objects);setSelected('');setTool(undefined);setPointIds([]);setDeleted(undefined);setMessage('已撤销上一步操作');}
  ++operation.current;setUndoRevision(n=>n+1);
 }
 useEffect(()=>{setInformation({open:false,picking:false,target:''});},[dimension]);
 useEffect(()=>{if(composer||picker||drawMode||editMode||selectingPoints||deleteMode)setInformation({open:false,picking:false,target:''});},[composer,picker,drawMode,editMode,selectingPoints,deleteMode,dimension]);
 function openInformation(id?:string){
  if(composer&&(composer.adding||dirtyEdit.current)){setErrors({geometry:'请先完成或取消当前图形的编辑。'});return;}
  clearComposer();setDeleteMode(false);setEditMode(undefined);setDrawMode(undefined);setSelectingPoints(false);setPointIds([]);setEditingConnection('');setSelected('');setTool(undefined);
  setInformation(id!==undefined?{open:true,picking:false,target:id}:{open:!information.open,picking:false,target:''});
 }
 function restoreFocus(){requestAnimationFrame(()=>{const row=Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('[data-object-trigger]')??[]).find(button=>button.dataset.objectTrigger===selected);(row??addButton.current)?.focus();});}
 function clearComposer(){undoHistory.current.drop(entry=>entry.kind==='draft');if(composer?.adding)setEditMode(undefined);dirtyEdit.current=false;setComposer(undefined);setSketch(undefined);setPicker(false);setErrors({});keyboard.close();}
 function closeComposer(){clearComposer();restoreFocus();}
 function ensureParts(target:GeometryObject){
  if(target.parts||!['三角形','多边形','空间三角形','空间多边形'].includes(target.type)||Object.keys(target.parameters).length)return target;
  try{
   const previous=objectsRef.current,parts=addGeometryParts(target,previous,createId);
   if(parts.length===1&&parts[0]===target)return target;
   const next=numberElements(previous.flatMap(o=>o.id===target.id?parts:[o]),previous);objectsRef.current=next;writeObjects(next);return parts[0];
  }catch{return target;}
 }
 function toggleEditMode(mode=editMode){
  if(composer?.adding){setEditMode(mode);keyboard.close();return;}
  if(mode!==editMode&&composer&&dirtyEdit.current&&editMode){setErrors(old=>({...old,geometry:'请先保存或取消当前图形的修改。'}));return;}
  setEditMode(mode===editMode?undefined:mode);setDeleteMode(false);setDrawMode(undefined);setSelectingPoints(false);setPointIds([]);setEditingConnection('');setSelected('');setTool(undefined);setMessage('');clearComposer();
 }
 function selectObject(id:string){if(builder&&id){pickDerivedSource(id);return;}if(information.picking){setInformation({open:true,picking:false,target:id});return;}const target=objectsRef.current.find(o=>o.id===id);if(target)ensureParts(target);setEditMode(undefined);dirtyEdit.current=false;setDrawMode(undefined);setSketch(undefined);setSelectingPoints(false);setPointIds([]);setEditingConnection('');setSelected(id===selected&&!composer?'':id);setTool(undefined);setComposer(undefined);setPicker(false);setErrors({});setMessage('');keyboard.close();}
 function openAdd(){setBuilder(undefined);setBuilderError('');setEditMode(undefined);setDeleteMode(false);setDrawMode(undefined);setSketch(undefined);setSelectingPoints(false);setPointIds([]);setEditingConnection('');setSelected('');setComposer(undefined);setTool(undefined);setPicker(value=>!value);setErrors({});setMessage('');keyboard.close();}
 function choose(type:string){if(isDerivedKind(type)){beginDerived(type,false);return;}setBuilder(undefined);setBuilderError('');dirtyEdit.current=false;setEditMode(undefined);setTransform(transformDraft(identityTransform));setComposer({type,adding:true});setValues(drafts[`${dimension}/${type}`]??initialGeometryValues(type,dimension));setParameters(parameterDrafts[`${dimension}/${type}`]??{});setShowAxes(false);setPicker(false);setErrors({});keyboard.close();}
 function change(key:string,value:string){
  if(value!==values[key])rememberDraft();
  const next={...values,[key]:value};
  if(key==='vertices')angleLocks.current=[];
  if(value!==values[key])dirtyEdit.current=true;
  setValues(next);
  if(composer?.construction&&['position','end','vertices','radius'].includes(key))setComposer({...composer,construction:undefined});
  if(composer&&!composer.id&&!composer.sketch)setDrafts(all=>({...all,[`${dimension}/${composer.type}`]:next}));
  setErrors(old=>({...old,[key]:'',geometry:''}));
 }
 function changeParameter(name:string,value:string){if(parameters[name]!==value)rememberDraft();if(parameters[name]!==value)dirtyEdit.current=true;const next={...parameters,[name]:value};setParameters(next);if(value.trim()&&Number.isFinite(Number(value)))setObjects(old=>old.some(o=>o.parameters[name]!==undefined&&Number(o.parameters[name])!==Number(value))?old.map(o=>o.parameters[name]!==undefined?{...o,parameters:{...o.parameters,[name]:value}}:o):old,false);if(composer&&!composer.id)setParameterDrafts(old=>({...old,[`${dimension}/${composer.type}`]:next}));setErrors(old=>({...old,coefficients:''}));}
 const editTransform=!showShapeFields&&!!composer?.id&&!composer.canvas;
 const transformFields=editMode==='rotate'?(['rotation'] as const):dimension==='3d'?(['x','y','z'] as const):(['x','y'] as const);
 const draftObject=useMemo<GeometryObject|undefined>(()=>composer?{
  id:composer.id??'',name:'',type:composer.type,dimension,values,plane:composer.plane,construction:composer.construction,
  parameters:composer.canvas||(!showShapeFields&&!composer.adding)?parameters:Object.fromEntries(detected.names.map(name=>[name,parameters[name]??'1'])),
  color:object?.color??theme.tokens.graphCurve,visible:true,transform:composer.canvas?identityTransform:editTransform||composer.adding||composer.id?{
   x:Number(transform.x),y:Number(transform.y),z:dimension==='3d'?Number(transform.z):0,scale:Number(transform.scale),rotation:Number(transform.rotation),rotationAxis:transform.rotationAxis,
  }:object?.transform??identityTransform,
 }:undefined,[composer,dimension,values,parameters,showShapeFields,detected.names,object,theme.tokens.graphCurve,editTransform,transform]);
 const addShape=useMemo(()=>{
  if(!composer?.adding||!draftObject||dimension!=='2d'||!editableSketchTypes.includes(composer.type)||detected.names.length)return;
  const {x,y,rotation}=draftObject.transform;
  if(x||y||rotation||![x,y,rotation].every(Number.isFinite))return;
  try{return buildGeometry(draftObject);}catch{/* Keep the parameter editor available while a value is incomplete. */}
 },[composer,draftObject,dimension,detected.names.length]);
 const activeEditTool=editMode;
 const previewScene=useMemo(()=>{
  if(!composer?.id||!draftObject)return visible;
  try{return replaceGeometryEdit(objects,draftObject).filter(o=>o.dimension===dimension);}catch{return visible;}
 },[composer?.id,draftObject,objects,visible,dimension]);
 function updateDraftTransform(patch:DraftTransformPatch){
  rememberDraft();
  if(draftObject?.type==='动点')return;
  if(draftObject&&isGeometryPoint(draftObject)&&!detected.names.length){
   const base=buildGeometry({...draftObject,transform:identityTransform}).point!;
   const next=base.map((value,i)=>value+(patch[(['x','y','z'] as const)[i]]??draftObject.transform[(['x','y','z'] as const)[i]]));
   setValues(old=>({...old,position:tupleText(next.slice(0,dimension==='3d'?3:2))}));
   setTransform(transformDraft(identityTransform));setErrors({});return;
  }
  setTransform(old=>({...old,...Object.fromEntries(Object.entries(patch).map(([key,value])=>[key,coordinateText(value)]))}));
  setErrors(old=>old.geometry?{...old,geometry:''}:old);
 }
 function createMovingPoint(id:string,cursor:[number,number],project:(point:Point3)=>readonly number[],hint:[number,number]){
  const source=visible.find(item=>item.id===id);if(!source)return;
  try{
   if(source.type==='平面')throw Error('平面不能唯一确定一条运动轨迹，请选择线或曲线。');
   const motion={mode:'object' as const,live:!!source.derived,objectId:id,name:source.name,snapshot:buildGeometry(source,visible)};
   if(source.type===GEOMETRY_EXPRESSION&&!motion.snapshot.paths[0]?.curve)throw Error('该函数轨迹请通过“添加对象 → 动点”输入方程或参数方程，以保证轨迹精度。');
   const item:GeometryObject={id:'',name:'',type:'动点',dimension,values:{...initialGeometryValues('动点',dimension),motion:JSON.stringify(motion)},parameters:{},color:theme.tokens.graphCurve,visible:true,transform:identityTransform};
   const t=nearestMotionParameter(geometryMotionFor(item,visible),cursor,project,hint);
   item.values.parameter=String(t);buildGeometry(item,visible);storeObject(item,true);setDrawMode(undefined);setErrors({});
  }catch(error){setMessage((error as Error).message);}
 }
 function moveMotionPoint(id:string,t:number){setObjects(old=>{
  const index=old.findIndex(item=>item.id===id);if(index<0||old[index].values.parameter===String(t))return old;
  const next=[...old];next[index]={...old[index],values:{...old[index].values,parameter:String(t)}};return next;
 });}
 function submit(){
  if(!composer||!draftObject)return;
  if(measurementErrors.current.size){setErrors({geometry:[...measurementErrors.current.values()][0]});requestAnimationFrame(()=>panel.current?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus());return;}
  const invalid=Object.fromEntries((composer.adding?shapeFields:fields).filter(f=>!['constraint','edge','angle'].includes(f.key)&&!values[f.key]?.trim()).map(f=>[f.key,`请填写${f.label}。`]));
  if(composer.adding&&(['x','y','z','rotation'] as const).some(key=>!transform[key].trim()||!Number.isFinite(Number(transform[key]))))invalid.geometry='请检查平移量和旋转角。';
  if(editTransform&&transformFields.some(key=>!transform[key].trim()||!Number.isFinite(Number(transform[key]))))invalid.geometry=editMode==='rotate'?'旋转角必须为有限数。':'平移量必须为有限数。';
  if(!Object.keys(invalid).length){
   try{buildGeometry(draftObject,visible);}
   catch(error){invalid.geometry=(error as Error).message;}
  }
  setErrors(invalid);
  if(Object.keys(invalid).length){requestAnimationFrame(()=>panel.current?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus());return;}
  if(composer.id){
   try{const next=replaceGeometryEdit(objects,draftObject);setObjects(next);}catch(error){setErrors({geometry:(error as Error).message});return;}
   setMessage('已保存编辑');
  }
  else storeObject(draftObject,!!composer.sketch);
  if(composer.adding)setEditMode(undefined);
  dirtyEdit.current=false;keyboard.close();
  setComposer(undefined);setSketch(undefined);setPicker(false);if(composer.id)restoreFocus();else requestAnimationFrame(()=>addButton.current?.focus());
 }
 function storeObject(draft:GeometryObject,quick=false){
  const title=draft.type===GEOMETRY_EXPRESSION?'表达式':draft.plane
   ?draft.type==='二维向量'?'空间向量':`空间${draft.type}`
   :draft.type;
  const ordinal=nextNumber.current++,name=isGeometryPoint(draft)?nextGeometryPointName(objectsRef.current.map(o=>o.name),draft.type==='动点'||draft.values.pointMode==='动点'?'moving':draft.derived?.kind==='交点'||draft.type==='交点'?'intersection':'point'):`${title} ${ordinal}`,id=createId();
  let savedName=name,savedId:string=id;
  setObjects(old=>{const parts=addGeometryParts({...draft,id,name},old,createId);savedName=parts[0].name;savedId=parts[0].id;const added=parts.filter(part=>!old.some(o=>o.id===part.id));return added.length?[...old,...added]:old;});
  if(quick&&savedId===id)setQuickHistory(old=>[...old,id]);
  setSelected(savedId===id?'':savedId);setMessage(savedId===id?`已添加${name}`:`已复用${savedName}`);
 }
 function stopDrawing(){setBuilder(undefined);setBuilderError('');setDrawMode(undefined);setSketch(undefined);if(composer?.canvas)closeComposer();}
 function startDrawing(mode:'construct'|SketchMode){
  if(drawMode===mode){stopDrawing();return;}
  setBuilder(mode==='construct'&&isDerivedKind(drawTool)?{kind:drawTool,sources:[],quick:true}:undefined);setBuilderError('');
  setEditMode(undefined);
  setDeleteMode(false);
  if(mode!=='construct'&&dimension==='3d'&&!plane)setPanelHidden(false);
  setDrawMode(mode);setSketch(undefined);setComposer(undefined);setPicker(false);setSelected('');setTool(undefined);
  setSelectingPoints(false);setPointIds([]);setEditingConnection('');setErrors({});keyboard.close();
 }
 function beginDerived(kind:DerivedKind,quick:boolean,target?:GeometryObject){
  keyboard.close();setComposer(undefined);setPicker(false);setSelected('');setEditMode(undefined);setSketch(undefined);setSelectingPoints(false);setPointIds([]);setInformation({open:false,picking:false,target:''});setDeleteMode(false);setErrors({});setBuilderError('');setPanelHidden(false);
  setDrawMode(quick?'construct':undefined);if(quick)setDrawTool(kind);
  let seed=target?.derived?.seed;
  if(target?.derived?.kind==='交点'&&seed)try{seed=buildGeometry(target,visible).point;}catch{/* Keep the original definition visible as unavailable. */}
  setBuilder({kind,quick,sources:target?.derived?.sources??[],id:target?.id,plane:target?.derived?.plane,seed});
 }
 function derivedChoices(current=builder){
  if(!current)return {definitions:[] as DerivedGeometry[],error:''};
  try{
   const saved=current.id?objects.find(o=>o.id===current.id):undefined;
   if(saved?.derived?.kind==='交点'&&saved.derived.seed&&current.sources.length===saved.derived.sources.length&&current.sources.every(id=>saved.derived!.sources.includes(id))){
    buildGeometry(saved,visible);return {definitions:[saved.derived],error:''};
   }
   return {definitions:derivedDefinitions(current.kind,current.sources,visible,current.plane??plane??undefined,current.seed),error:''};
  }
  catch(error){return {definitions:[] as DerivedGeometry[],error:(error as Error).message};}
 }
 const choices=useMemo(()=>derivedChoices(),[builder,objects,plane]);
 function commitDerived(definitions:DerivedGeometry[],current=builder){
  if(!current||!definitions.length)return;
  try{
   if(current.id){const definition=definitions[0];setObjects(old=>{const next=old.map(o=>o.id===current.id?{...o,derived:definition}:o);buildGeometry(next.find(o=>o.id===current.id)!,next);return next;});}
   else for(const definition of definitions)storeObject({id:'',name:'',type:definition.kind,dimension,derived:definition,values:{},parameters:{},visible:true,color:theme.tokens.graphCurve,transform:identityTransform},current.quick);
   setBuilderError('');setBuilder(current.quick?{...current,sources:[]}:undefined);
  }catch(error){setBuilderError((error as Error).message);}
 }
 function confirmDerived(branch?:number){const result=derivedChoices();if(result.error){setBuilderError(result.error);return;}commitDerived(branch===undefined?result.definitions:result.definitions.slice(branch,branch+1));}
 function pickDerivedSource(id:string){
  if(!builder)return;const source=visible.find(o=>o.id===id);if(!source||id===builder.id)return;
  let ids=builder.sources.filter(Boolean);if(ids.includes(id)){setBuilderError('请使用不同的源对象。');return;}
  if(!builder.quick){const slot=builder.sources.findIndex(id=>!id);if(slot>=0){ids=[...builder.sources];ids[slot]=id;}else ids.push(id);setBuilder({...builder,sources:ids});setBuilderError('');return;}
  ids=[...ids,id];const first=visible.find(o=>o.id===ids[0]);
  const count=['重心','垂心','内心','外心'].includes(builder.kind)?first&&isGeometryPoint(first)?3:1:['中点','垂直平分线'].includes(builder.kind)?first&&isGeometryPoint(first)?2:1:builder.kind==='角平分线'?3:2;
  const current={...builder,sources:ids};setBuilder(current);setBuilderError('');
  if(ids.length>=count){const result=derivedChoices(current);if(result.error)setBuilderError(result.error);else commitDerived(result.definitions,current);}
 }
 function pickDerivedIntersection(cursor:[number,number],project:(point:Point3)=>[number,number],shapes:ReadonlyMap<string,ReturnType<typeof buildGeometry>>){
  if(!builder||builder.kind!=='交点')return;
  const gap=(a:readonly number[],b:readonly number[],infinite=false)=>{const dx=b[0]-a[0],dy=b[1]-a[1],denom=dx*dx+dy*dy;if(!Number.isFinite(denom))return Infinity;const t=denom?((cursor[0]-a[0])*dx+(cursor[1]-a[1])*dy)/denom:0,k=infinite?t:Math.max(0,Math.min(1,t));return Math.hypot(cursor[0]-a[0]-k*dx,cursor[1]-a[1]-k*dy);};
  const near=visible.filter(o=>!isGeometryPoint(o)).map(object=>{const shape=shapes.get(object.id);let pixels=Infinity;for(const path of shape?.paths??[])for(let i=1;i<path.points.length;i++)pixels=Math.min(pixels,gap(project(path.points[i-1]),project(path.points[i]),shape?.infinite==='line'));return {object,pixels};}).filter(o=>o.pixels<18).sort((a,b)=>a.pixels-b.pixels).slice(0,6);
  let best:{definition:DerivedGeometry;pixels:number}|undefined,reason='点击位置附近没有可确定的交点。';
  for(let i=0;i<near.length;i++)for(let j=i+1;j<near.length;j++)try{
   const sources=[near[i].object.id,near[j].object.id];
   const o=project([0,0,0]),u=project([1,0,0]),v=project([0,1,0]),ux=u[0]-o[0],uy=u[1]-o[1],vx=v[0]-o[0],vy=v[1]-o[1],det=ux*vy-uy*vx;
   const hint:Point3|undefined=dimension==='2d'&&Math.abs(det)>1e-15?[((cursor[0]-o[0])*vy-(cursor[1]-o[1])*vx)/det,(ux*(cursor[1]-o[1])-uy*(cursor[0]-o[0]))/det,0]:undefined;
   const numeric=sources.some(id=>{const s=shapes.get(id);return visible.find(o=>o.id===id)?.type===GEOMETRY_EXPRESSION&&s&&!s.paths[0]?.curve;});
   const defs=derivedDefinitions('交点',sources,visible,plane??undefined,numeric?hint:undefined);
   for(const definition of defs){const source:GeometryObject={id:'preview-intersection',name:'',type:'交点',derived:definition,dimension,values:{},parameters:{},visible:true,color:'',transform:identityTransform},p=project(buildGeometry(source,visible).point!),pixels=Math.hypot(p[0]-cursor[0],p[1]-cursor[1]);if(pixels<=18&&(!best||pixels<best.pixels))best={definition,pixels};}
  }catch(error){reason=(error as Error).message;}
  if(best)commitDerived([best.definition]);else setBuilderError(reason);
 }
 function valuesForDrawing(draft:DrawingDraft):Record<string,string>{
  return {...initialGeometryValues(draft.type,'2d'),...(dimension==='3d'?{other:'(1, 0, 1)'}:{}),...draft.values};
 }
 function constructOnCanvas(draft:DrawingDraft,construction?:ConstructionLinks){
  if(!plane)return;
  const object:GeometryObject={id:'',name:'',dimension,type:draft.type,values:valuesForDrawing(draft),
   plane:dimension==='3d'?plane:undefined,construction,parameters:{},color:theme.tokens.graphCurve,visible:true,transform:{x:0,y:0,z:0,scale:1}};
  buildGeometry(object,visible);
  storeObject(object,true);
 }
 function pickCandidate(next:NonNullable<typeof sketch>){
  const draft=next.candidates[next.index],nextValues=valuesForDrawing(draft);
  const previous=sketch?.candidates===next.candidates?sketch.candidates[sketch.index]:undefined;
  const sizeKey=sketchSizeKey(draft.type),sameFamily=previous&&sizeKey&&sizeKey===sketchSizeKey(previous.type);
  if(sameFamily){
   if(values.position!==previous.values.position)nextValues.position=values.position;
   if(draft.values.rotation!==undefined&&previous.values.rotation!==undefined&&values.rotation!==previous.values.rotation)nextValues.rotation=values.rotation;
   const original=[previous.values[sizeKey],previous.values.height??previous.values[sizeKey]].map(Number);
   const edited=[values[sizeKey],previous.values.height===undefined?values[sizeKey]:values.height].map(Number);
   if([...original,...edited].every(value=>Number.isFinite(value)&&value>0)){
    // Transfer the overall scale without imposing the other candidate's aspect ratio.
    const scale=Math.sqrt((edited[0]/original[0])*(edited[1]/original[1]));
    if(Number.isFinite(scale)&&scale!==1)for(const key of [sizeKey,'height']){
     if(draft.values[key]!==undefined)nextValues[key]=coordinateText(Number(draft.values[key])*scale);
    }
   }
  }
  setSketch(next);setComposer({type:draft.type,sketch:true,canvas:true,plane:dimension==='3d'?next.plane:undefined});
  setPanelHidden(false);
  setValues(nextValues);if(!sameFamily)setParameters({});setErrors({});keyboard.close();
 }
 function recognize(drafts:DrawingDraft[]){
  if(!plane)return;
  if(drawMode==='quick'){constructOnCanvas(drafts[0]);return;}
  setShowAxes(false);pickCandidate({candidates:drafts,index:0,plane});
 }
 function canEditOnCanvas(target:GeometryObject){
  return target.visible&&!target.construction&&!target.connections&&(dimension==='2d'||!!target.plane)
   &&editableSketchTypes.includes(target.type)&&!detectGeometryParameters(target.type,target.plane?'2d':dimension,target.values).names.length;
 }
 function editObject(target=object,fromMode=false){
  if(!target)return;
  if(target.derived){beginDerived(target.derived.kind,false,target);return;}
  target=ensureParts(target);
  if(composer&&dirtyEdit.current&&composer.id!==target.id){setErrors({geometry:'请先保存或取消当前图形的编辑。'});return;}
  let current=target.values;
  let editPlane=target.plane;
  let canvas=canEditOnCanvas(target);
  if(target.connections||target.construction&&['线段','空间线段','三角形','多边形'].includes(target.type)){
   try{
    const snapshot=connectedEditingDraft(target,visible);
    current=snapshot.values;editPlane=snapshot.plane;
    canvas=editableSketchTypes.includes(snapshot.type)&&(dimension==='2d'||!!editPlane);
    dirtyEdit.current=false;keyboard.close();setSelected(target.id);setValues(current);setParameters({});setTransform(transformDraft(identityTransform));
    setComposer({type:snapshot.type,id:target.id,plane:editPlane,canvas});setPanelHidden(false);setShowAxes(false);setPicker(false);setTool(undefined);setErrors({});
    requestAnimationFrame(()=>{const scroll=panel.current?.querySelector('.geometry-panel-scroll');if(scroll)scroll.scrollTop=0;});return;
   }catch(error){setErrors({geometry:(error as Error).message});return;}
  }
  if(canvas)try{
   const {x,y,z,scale,rotation}=target.transform;
   if(x||y||z||scale!==1||rotation){
    const shape=buildGeometry({...target,dimension:'2d',plane:undefined,transform:{x:editPlane?0:x,y:editPlane?0:y,z:0,scale,rotation}});
    current={...current,...sketchValues(target.type,shape)};
    if(editPlane)editPlane={...editPlane,origin:[editPlane.origin[0]+x,editPlane.origin[1]+y,editPlane.origin[2]+z]};
   }else buildGeometry(target,visible);
  }catch{canvas=false;current=target.values;editPlane=target.plane;}
  if(target.construction)try{current=resolveConstructionValues(target,visible);}catch{/* A manual coordinate edit can release the conflicting link. */}
  if(!canvas){setTransform(transformDraft(target.transform));}
  if(isGeometryPoint(target)&&target.type!=='动点'&&!Object.keys(target.parameters).length){
   const point=buildGeometry(target,visible).point!;current={...current,position:tupleText(point.slice(0,dimension==='3d'?3:2))};editPlane=undefined;setTransform(transformDraft(identityTransform));
  }
  setPanelHidden(false);
  if(fromMode&&!canvas)setTransform(transformDraft(target.transform));
  dirtyEdit.current=false;keyboard.close();setSelected(target.id);
  setValues({...current});setParameters({...target.parameters});setComposer({type:target.type,id:target.id,plane:editPlane,construction:target.construction,canvas});
  setShowAxes(false);
  setPicker(false);setTool(undefined);setErrors({});
  requestAnimationFrame(()=>{const scroll=panel.current?.querySelector('.geometry-panel-scroll');if(scroll)scroll.scrollTop=0;});
 }
 function selectFromCanvas(id:string){
  if(builder){pickDerivedSource(id);return;}
  if(information.picking){setInformation({open:true,picking:false,target:id});return;}
  if(deleteMode||composer?.adding)return;
  const target=visible.find(item=>item.id===id);
  if(!target)return;
  if(editMode){
   if(composer?.id===id){setPanelHidden(false);return;}
   if(composer&&dirtyEdit.current){setErrors(old=>({...old,geometry:'请先保存或取消当前图形的修改。'}));return;}
   editObject(target,true);return;
  }
  selectObject(id);
 }
 function beginSelection(existing?:GeometryObject){setBuilder(undefined);setBuilderError('');setEditMode(undefined);setDeleteMode(false);stopDrawing();setSelected('');setComposer(undefined);setPicker(false);setTool(undefined);keyboard.close();setSelectingPoints(true);setEditingConnection(existing?.id??'');setPointIds((existing?.connections??[]).map(point=>point.id).filter(id=>visible.some(item=>item.id===id&&item.visible&&isGeometryPoint(item))));}
 function cancelSelection(){setSelectingPoints(false);setPointIds([]);setSelected(editingConnection);setEditingConnection('');}
 function pickPoint(id:string){if(!selectingPoints||!visible.some(item=>item.id===id&&item.visible&&isGeometryPoint(item)))return;setPointIds(old=>old.includes(id)?old.filter(point=>point!==id):[...old,id]);}
 function commitConnection(){const points=pointIds.map(id=>visible.find(item=>item.id===id&&item.visible&&isGeometryPoint(item))).filter((point):point is GeometryObject=>!!point),type=connectionType(points.length,dimension);if(!type)return;
  const connections=points.map(point=>({id:point.id,name:point.name,live:!!point.derived,position:buildGeometry(point,visible).point!})),existing=objects.find(item=>item.id===editingConnection),serial=existing?.name.match(/\d+$/)?.[0]??String(nextNumber.current++);
  const linked:GeometryObject={id:existing?.id??createId(),name:`${type} ${serial}`,type,dimension,values:{vertices:connections.map(point=>point.name).join(' → ')},parameters:{},connections,color:existing?.color??theme.tokens.graphCurve,visible:existing?.visible??true,transform:existing?.transform??{x:0,y:0,z:0,scale:1}};
  let savedId=linked.id;
  setObjects(old=>{if(existing)return old.map(item=>item.id===existing.id?linked:item);const parts=addGeometryParts(linked,old,createId);savedId=parts[0].id;const added=parts.filter(part=>!old.some(o=>o.id===part.id));return added.length?[...old,...added]:old;});setSelected(savedId);setSelectingPoints(false);setPointIds([]);setEditingConnection('');setMessage(savedId!==linked.id?'已复用已有图形':`${existing?'已更新':'已添加'}${linked.name}`);
 }
 function addSelectionPoint(){setSelectingPoints(false);setPointIds([]);setEditingConnection('');choose(dimension==='3d'?'空间点':'点');}
 function toggleVisibility(id:string){setObjects(old=>old.map(item=>item.id===id?{...item,visible:!item.visible}:item));setPointIds(old=>old.filter(point=>point!==id));}
 function openTool(next:Tool){setComposer(undefined);setPicker(false);setTool(value=>value===next?undefined:next);setTransformError('');if(object)setTransform(transformDraft(object.transform));}
 function invalidTransform(key:string){const value=transform[key as keyof typeof transform],n=Number(value);return !value.trim()||!Number.isFinite(n)||(key==='scale'?n<.1||n>10:Math.abs(n)>100);}
 function applyTransform(){if(!object||!tool)return;const keys=tool==='scale'?['scale']:dimension==='3d'?['x','y','z']:['x','y'];if(keys.some(invalidTransform)){setTransformError(tool==='scale'?'缩放比例请填写 0.1 到 10 之间的数值。':'偏移量请填写 −100 到 100 之间的数值。');return;}
  setObjects(old=>old.map(o=>o.id===object.id?{...o,transform:{...o.transform,...(tool==='scale'?{scale:Number(transform.scale)}:{x:Number(transform.x),y:Number(transform.y),z:dimension==='3d'?Number(transform.z):0})}}:o));setTransformError('');setMessage('已变换对象');
 }
 function removeFromScene(source:GeometryObject){
  const removed=new Set([source.id,...dependentEdgeIds(source,objects)]);
  let position:Point3|undefined;
  if(isGeometryPoint(source))try{position=buildGeometry(source,visible).point;}catch{/* Retain the last saved endpoint. */}
  const endpoint=position;
  setObjects(old=>old.filter(o=>!removed.has(o.id)).map(item=>{
   if(item.type==='动点')try{
    const motion=readMotion(item.values.motion);
    if(motion.mode==='object'&&motion.objectId===source.id)return {...item,values:{...item.values,motion:JSON.stringify({...motion,snapshot:buildGeometry(source,old)})}};
   }catch{/* Invalid pending definitions remain editable. */}
   if(!endpoint)return item;
   if(item.connections?.some(point=>point.id===source.id))return {
    ...item,connections:item.connections.map(point=>point.id===source.id?{...point,position:endpoint}:point),
   };
   const construction=item.construction;
   if(!construction?.links.some(link=>link.id===source.id))return item;
   const local=localOnPlane(endpoint,item.plane??axisPlane('XY'));
   if(!local)return item;
   const points=construction.points.map((point,index)=>construction.links.some(link=>link.index===index&&link.id===source.id)?local:point);
   return {...item,construction:{...construction,points}};
  }));
 }
 function toggleDeleteMode(){
  if(!deleteMode)selectObject('');
  setDeleteMode(!deleteMode);
 }
 function remove(source=object){
  if(!source)return;
  const index=objects.findIndex(item=>item.id===source.id);
  if(index<0)return;
  const removed=new Set([source.id,...dependentEdgeIds(source,objects)]);
  setDeleted({entries:objects.flatMap((object,index)=>removed.has(object.id)?[{object,index}]:[]),dimension:source.dimension});
  removeFromScene(source);
  setSelected('');setTool(undefined);setComposer(undefined);setMessage(`已删除${source.name}`);
  if(!deleteMode)requestAnimationFrame(()=>addButton.current?.focus());
 }
 function clearGeometry(){
  if(!objects.length)return;
  setDeleted({entries:objects.map((object,index)=>({object,index}))});
  setObjects([]);setPlaneChoice('');setMessage(`已删除 ${objects.length} 个几何对象`);
  deleteModeButton.current?.focus();
 }
 function undoDelete(){
  if(!deleted)return;
  setObjects(old=>{
   const next=[...old];
   for(const {object,index} of deleted.entries)next.splice(index,0,object);
   return next;
  });
  setDeleted(undefined);setMessage(`已恢复 ${deleted.entries.length} 个几何对象`);
  if(deleteMode)deleteModeButton.current?.focus();
 }
 const undoable=quickHistory.filter(id=>visible.some(item=>item.id===id)).at(-1);
 function undoConstruct(){
  const last=visible.find(item=>item.id===undoable);
  if(!last)return;
  removeFromScene(last);
  setObjects(old=>old.filter(item=>item.segmentEndpoint?.segmentId!==last.id));
  setQuickHistory(old=>old.filter(id=>id!==undoable));setMessage('已撤销构造');
 }
 const sketchMode=drawMode==='construct'?undefined:drawMode;
 let drawing:GeometryDrawingMode|undefined=drawMode==='construct'&&!isDerivedKind(drawTool)?{kind:'construct',tool:drawTool}:sketchMode?{kind:'sketch',recognition:sketchMode}:undefined;
 let canvasEditor:GeometryCanvasEditor|undefined;
 if(composer&&draftObject&&(composer.canvas||addShape)){
  const local={...draftObject,dimension:'2d' as const,plane:undefined};
  const shape=addShape??buildGeometry(local);
  // The initial ellipse may store its longer radius on the second axis. Keep
  // the panel's major/minor axis convention and its inclination together.
  if(local.type==='椭圆')local.values={...local.values,...sketchValues(local.type,shape)};
  function applyPatch(proposal:Record<string,string>,editedKey?:string,solved=false){
   const effectiveLocks={...parameterLocks};if(editedKey)delete effectiveLocks[editedKey];
   const patch=solved?proposal:constrainSegmentPatch(local.type,shape,proposal,effectiveLocks,editedKey);
   if(!Object.keys(patch).length)return;
   const next={...local.values,...patch};
   const updated=buildGeometry({...local,values:next});
   assertParameterLocks(local.type,updated,effectiveLocks);
   if(composer?.id)replaceGeometryEdit(objects,{...draftObject!,values:next});
   rememberDraft();
   if(Object.entries(patch).some(([key,value])=>value!==local.values[key]))dirtyEdit.current=true;
   setValues(next);setErrors({});measurementErrors.current.clear();setParameterRevision(n=>n+1);
   if(editedKey&&editedKey in parameterLocks){
    const value=['线段','直线','射线'].includes(local.type)&&segmentParameterKeys.includes(editedKey)?segmentParameterValue(updated,editedKey):sketchParameterFields(local.type,updated).find(row=>row.key===editedKey)?.value;
    if(value!==undefined)setParameterLocks(old=>({...old,[editedKey]:value}));
   }
  }
  function editMeasurement(key:string,input:string){
   try{
    // Blank fields add no independent condition. On leaving the field they
    // revert to the value derived from the last valid geometric definition.
    if(!input.trim())return;
    // Preserve the existing symbolic parameter entry when an added primitive
    // moves from numeric canvas editing into the general expression form.
    const sourceKey=key==='vertex:0'?'position':key==='vertex:1'?'end':key==='majorAxis'?'radius':key==='minorAxis'?'height':key;
    const sourceValue=key==='majorAxis'||key==='minorAxis'?`(${input})/2`:input;
    if(composer?.adding&&!composer.canvas&&['position','end','radius','height','size','rotation','startAngle','endAngle'].includes(sourceKey)
     &&detectGeometryParameters(local.type,'2d',{...local.values,[sourceKey]:sourceValue}).names.length){
     if(Object.keys(parameterLocks).length)throw Error('请先解锁参数，再输入含符号的表达式。');
     change(sourceKey,sourceValue);keyboard.close();return;
    }
    const index=local.type==='三角形'&&key.startsWith('angle:')?Number(key.slice(6)):-1;
    const previous=angleLocks.current.find(lock=>lock.index!==index);
    const explicitAngle=Object.keys(parameterLocks).find(other=>other!==key&&other.startsWith('angle:'));
    const lockedAngle=explicitAngle?{index:Number(explicitAngle.slice(6)),value:Number(parameterLocks[explicitAngle])}:previous;
    const segment=['线段','直线','射线'].includes(local.type)&&segmentParameterKeys.includes(key);
    const conditions={...parameterLocks};
    if(segment&&(key==='length:0'||key==='rotation')){
     const anchor='vertex:1' in parameterLocks?1:'vertex:0' in parameterLocks?0:segmentAnchor??0;
     conditions[`vertex:${anchor}`]??=segmentParameterValue(shape,`vertex:${anchor}`);
    }
    if(segment&&segmentAnchor!==undefined&&key===`vertex:${segmentAnchor}`&&!(`vertex:${1-segmentAnchor}` in conditions)){
     conditions['length:0']??=segmentParameterValue(shape,'length:0');conditions.rotation??=segmentParameterValue(shape,'rotation');
    }
    const patch=segment?editSegmentParameter(shape,key,input,conditions):editSketchMeasurement(local.type,shape,key,input,index>=0?lockedAngle:undefined);
    applyPatch(patch,key,segment);
    if(segment){
     if(key==='length:0'||key==='rotation')setSegmentAnchor('vertex:1' in parameterLocks?1:'vertex:0' in parameterLocks?0:segmentAnchor??0);
     else if(key.startsWith('vertex:')&&key!==`vertex:${segmentAnchor}`)setSegmentAnchor(undefined);
    }
    if(index>=0){
     const value=geometryScalar(input.replace(/°/g,'').replace(/√\s*(?=\()/g,'sqrt'),{},'角度');
     angleLocks.current=[{index,value},...(previous?[previous]:[])];
    }else if(key.startsWith('vertex:')||key.startsWith('length:'))angleLocks.current=[];
   }
   catch(error){return (error as Error).message;}
  }
  drawing={kind:'preview',type:draftObject.type,tool:activeEditTool,shape,color:draftObject.color,showAxes,onEdit:(patch,key)=>{
   keyboard.close();
   try{applyPatch(patch,key);if(activeEditTool!=='move'&&activeEditTool!=='rotate')angleLocks.current=[];}catch(error){const message=(error as Error).message;setErrors(old=>old.geometry===message?old:{geometry:message});}
  },onEditCoordinates:key=>{
   setPanelHidden(false);
   requestAnimationFrame(()=>{
    const input=panel.current?.querySelector<HTMLInputElement>(`[data-parameter="${key}"] input`);
    if(input){input.focus({preventScroll:true});input.click();}
   });
  }};
  canvasEditor={type:draftObject.type,tool:activeEditTool,adding:composer.adding,shape,name:composer.id?object?.name:undefined,planeLabel:composer.plane?.label,
   revision:parameterRevision,locks:parameterLocks,onToggleLock:key=>{
    keyboard.close();
    angleLocks.current=[];
    if(key in parameterLocks){setParameterLocks(old=>{const next={...old};delete next[key];return next;});setErrors({});return;}
    const error=measurementErrors.current.get(key)??parameterLockReason(local.type,shape,parameterLocks,key);
    if(error){setErrors({geometry:error});return;}
    const row=sketchParameterFields(local.type,shape).find(row=>row.key===key);
    if(row){const value=['线段','直线','射线'].includes(local.type)&&segmentParameterKeys.includes(key)?segmentParameterValue(shape,key):row.value;setParameterLocks(old=>({...old,[key]:value}));setErrors({});}
   },
   candidates:sketch?.candidates,candidateIndex:sketch?.index,onCandidate:index=>{if(sketch)pickCandidate({...sketch,index});},
   axes:showAxes,onAxes:()=>setShowAxes(old=>!old),onEdit:editMeasurement,
   onConfirm:submit,onCancel:closeComposer,onRedraw:sketch?closeComposer:undefined,error:errors.geometry};
 }
 return <section onPointerDownCapture={()=>{++operation.current;}} onKeyDownCapture={event=>{if(event.key==='Escape'&&builder){event.preventDefault();event.stopPropagation();setBuilder(undefined);setDrawMode(undefined);return;}if(event.key.length===1||event.key==='Backspace')++operation.current;}} className={`geometry-workbench ${composer?'geometry-composing':''} ${drawMode?'geometry-drawing-workbench':''} ${keyboard.editor?'geometry-editing-expression':''}`} data-panel-hidden={panelHidden} aria-label="几何与向量工作区">
  <GeometryScene derivedPicking={builder?{kind:builder.kind,quick:builder.quick,ids:builder.sources}:undefined} onDerivedCanvas={pickDerivedIntersection} dimension={dimension} objects={previewScene} selected={selected} onSelect={selectFromCanvas} selecting={selectingPoints} pointIds={pointIds} editingConnection={!!editingConnection} onToggleSelection={()=>selectingPoints?cancelSelection():beginSelection()} onPickPoint={pickPoint} onUndoPoint={()=>setPointIds(old=>old.slice(0,-1))} onClearPoints={()=>setPointIds([])} onCancelSelection={cancelSelection} onCommitConnection={commitConnection} onAddPoint={addSelectionPoint}
   information={information} onInformation={openInformation} onInformationPick={()=>setInformation({open:true,picking:true,target:''})} onCancelInformation={()=>setInformation({open:false,picking:false,target:''})} editingObject={composer?.id?draftObject:undefined}
   canUndo={!!composer||undoHistory.current.available} onUndo={undoGeometry}
   onMotionSource={createMovingPoint} onMotionParameter={moveMotionPoint}
   drawing={drawing} sketchMode={sketchMode} onSketchMode={startDrawing} editMode={activeEditTool} editIdle={!!editMode&&!composer} onToggleEdit={toggleEditMode} drawingKey={`${dimension}:${drawing?.kind}:${activeEditTool??''}:${composer?.id??(composer?.adding?composer.type:'')}:${sketchMode??''}:${drawTool}:${planeChoice}:${sketch?.index??''}`} plane={composer?.canvas?composer.plane??plane:plane} canvasEditor={canvasEditor} editingId={composer?.id}
   addPreview={composer&&draftObject&&!composer.canvas?{editing:!!composer.id,type:composer.type,object:addShape?undefined:draftObject,onTransform:updateDraftTransform,onMotionParameter:t=>change('parameter',String(t)),onConfirm:submit,onCancel:closeComposer}:undefined}
   onConstruct={constructOnCanvas} onRecognize={recognize} onCancelDrawing={stopDrawing}/>
  {panelHidden&&<LiquidGlassButton className="geometry-panel-restore" aria-label="展开几何工作区" aria-expanded={false} onClick={()=>setPanelHidden(false)}><ChevronUp size={21}/></LiquidGlassButton>}
  <section ref={panel} className="geometry-panel" hidden={panelHidden} aria-label="几何对象工作区" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();if(deleteMode){setDeleteMode(false);deleteModeButton.current?.focus();}else if(selectingPoints)cancelSelection();else if(composer||picker)closeComposer();else if(drawMode)stopDrawing();else if(editMode)toggleEditMode();else if(tool){setTool(undefined);restoreFocus();}else{setSelected('');addButton.current?.focus();}}}}>
   <header className="geometry-panel-header"><button ref={addButton} type="button" className="geometry-add" aria-label="添加几何对象" aria-expanded={picker||!!composer&&!composer.id} onClick={openAdd}><Plus size={18}/><span>添加对象</span></button>
    {!deleteMode&&<button type="button" className="geometry-quick-construct" aria-pressed={drawMode==='construct'} onClick={()=>{startDrawing('construct');setQuickPicker(drawMode!=='construct');}}><MousePointer2 size={14}/>快速构造</button>}
    <span>{visible.length?`${visible.length} 个对象`:dimension==='3d'?'3D':'2D'}</span>
    <LiquidGlassButton ref={deleteModeButton} className="geometry-delete-mode-toggle" aria-label={deleteMode?'退出删除模式':'删除模式'} title={deleteMode?'退出删除模式':'删除模式'} aria-pressed={deleteMode} onClick={toggleDeleteMode}>{deleteMode?<Check size={17}/>:<Trash2 size={16}/>}</LiquidGlassButton>
    <LiquidGlassButton className="geometry-panel-collapse" aria-label="收起几何工作区" aria-expanded={true} onClick={()=>{keyboard.close();setPanelHidden(true);}}><ChevronDown size={21}/></LiquidGlassButton>
   </header>
   {deleteMode&&<div className="geometry-delete-actions" role="group" aria-label="删除几何对象">
    <span>右滑对象可删除</span>
    {canUndoDeletion&&<button type="button" aria-label="撤销删除" onClick={undoDelete}>撤销</button>}
    <button type="button" title="清空 2D 和 3D 的全部对象" aria-description="清空 2D 和 3D 的全部对象" disabled={!objects.length} onClick={clearGeometry}>一键删除</button>
   </div>}
   <div className="geometry-panel-scroll">
   {(drawMode&&!sketch||builder&&dimension==='3d')&&<div className="geometry-drawing-settings">
    {undoable&&<button type="button" className="geometry-icon" aria-label="撤销构造" title="撤销最近添加的绘图对象" onClick={undoConstruct}><Undo2 size={14}/></button>}
    {drawMode==='construct'&&<button type="button" className="geometry-tool-picker-trigger" aria-label="构造工具" aria-expanded={quickPicker} onClick={()=>setQuickPicker(value=>!value)}><GeometryGlyph type={drawTool} size={14}/><span>{drawTool==='二维向量'?'向量':drawTool}</span><ChevronDown size={12}/></button>}
    {dimension==='3d'&&<ThemeSelect label="构造平面" value={planeChoice} onChange={value=>{setPlaneChoice(value);if(builder)setBuilder({...builder,plane:undefined});}} topLayer options={[
     {value:'',label:'选择构造平面'},...['XY','XZ','YZ'].map(value=>({value,label:`${value} 平面`})),...referencePlanes.map(item=>({value:item.id,label:item.name})),
    ]}/>}
   </div>}
   {picker&&<section className="geometry-type-picker" aria-label="选择几何对象"><div className="geometry-inline-heading"><span>选择对象</span><button type="button" className="geometry-icon" aria-label="关闭对象选择" onClick={closeComposer}><X size={16}/></button></div><GeometryChoiceGrid items={geometryObjectTypes(dimension)} onChoose={choose}/></section>}
   {drawMode==='construct'&&quickPicker&&<section className="geometry-type-picker" aria-label="选择构造工具"><div className="geometry-inline-heading"><span>快速构造</span><button type="button" className="geometry-icon" aria-label="关闭构造工具选择" onClick={()=>setQuickPicker(false)}><X size={16}/></button></div><GeometryChoiceGrid items={[GEOMETRY_EXPRESSION,...constructionTools,...derivedKinds]} selected={drawTool} onChoose={value=>{setQuickPicker(false);if(value===GEOMETRY_EXPRESSION){stopDrawing();choose(value);}else if(isDerivedKind(value))beginDerived(value,true);else{setBuilder(undefined);setBuilderError('');setDrawTool(value as ConstructionTool);}}}/></section>}
   {builder&&<GeometryDerivedInput key={`${builder.kind}:${builder.id??'new'}`} kind={builder.kind} objects={visible.filter(o=>o.id!==builder.id)} sources={builder.sources} quick={builder.quick} editing={!!builder.id} initialBranch={objects.find(o=>o.id===builder.id)?.derived?.branch} count={choices.definitions.length} error={builderError||(builder.sources.some(Boolean)?choices.error:undefined)} onSources={sources=>{setBuilder({...builder,sources});setBuilderError('');}} onConfirm={confirmDerived} onCancel={()=>{setBuilder(undefined);setBuilderError('');setDrawMode(undefined);}}/>}
   {composer&&<section className={`geometry-composer ${canvasEditor?'geometry-compact-composer':''}`} aria-label="几何参数编辑"><div className="geometry-inline-heading"><h2 ref={composerHeading} tabIndex={-1}>{composer.id?`编辑${object?.name??composer.type}`:`${composer.sketch?'预览':'添加'}${composer.type}`}</h2>{composer.type==='线段'&&canvasEditor&&<div className="geometry-segment-definition"><ThemeSelect label="线段确定条件" value={segmentAnchor===undefined?'endpoints':String(segmentAnchor)} topLayer options={[{value:'endpoints',label:'两端点'},{value:'0',label:'起点＋长度＋角度'},{value:'1',label:'终点＋长度＋角度'}]} onChange={value=>{rememberDraft();keyboard.close();setSegmentAnchor(value==='endpoints'?undefined:value==='0'?0:1);measurementErrors.current.clear();setErrors({});setParameterRevision(n=>n+1);}}/></div>}{!composer.id&&<button type="button" className="geometry-icon" aria-label="返回对象选择" onClick={()=>{keyboard.close();setComposer(undefined);setPicker(true);}}><ArrowLeft size={16}/></button>}</div>
   {composer.plane&&<p className="geometry-form-hint">坐标使用{composer.plane.label??'构造平面'}内的两个分量</p>}
   {composer.construction&&<p className="geometry-form-hint">已引用已有点，手动改坐标或半径会解除引用</p>}
   {composer.type==='动点'&&<GeometryMotionInput key={composer.id??'new-motion'} dimension={dimension} value={values.motion} onChange={value=>change('motion',value)} onEdit={input=>keyboard.open(input.getAttribute('aria-label')??'轨迹',input.value,()=>{},input)}/>}
   <form noValidate onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault();}} onSubmit={e=>{e.preventDefault();if(!composer.adding)submit();}}>{canvasEditor?<GeometryParameterFields key={`${composer.type}:${composer.id??'new'}:${sketch?.index??''}:${undoRevision}`} editor={canvasEditor} activeField={keyboard.fieldLabel} onOpen={keyboard.open} onEdit={(key,value)=>{
    const error=canvasEditor!.onEdit(key,value);
    if(error)measurementErrors.current.set(key,error);else measurementErrors.current.delete(key);
    return error;
   }}/>:<div className="module-fields">{fields.map(field=>composer.type==='圆弧'&&field.key==='direction'
    ?<div className="module-field" key={field.key}><span>{field.label}</span><ThemeSelect label={field.label} value={values.direction} options={['逆时针','顺时针'].map(value=>({value,label:value}))} onChange={value=>change('direction',value)} topLayer/></div>
    :<AnalysisField key={field.key} label={field.label} value={values[field.key]??''} onChange={value=>change(field.key,value)} math={field.math} onEdit={field.math?input=>keyboard.open(field.label,values[field.key]??'',value=>change(field.key,value),input):undefined} wide={['expression','vertices','path'].includes(field.key)} error={errors[field.key]}/>)}</div>}
    {(editTransform||composer.adding&&!showShapeFields&&!addShape)&&<fieldset className="geometry-edit-transform"><legend>{editMode==='rotate'?'旋转':'平移'}</legend><div className="module-fields">
     {transformFields.map(key=><AnalysisField key={key} label={key==='rotation'?'图形旋转角（°）':`Δ${key}`} value={transform[key]} onChange={value=>{
      if(value!==transform[key])dirtyEdit.current=true;
      setTransform(old=>({...old,[key]:value}));setErrors(old=>({...old,geometry:''}));
     }}/>) }
     {dimension==='3d'&&!composer.plane&&editMode==='rotate'&&<div className="module-field"><span>旋转轴</span><ThemeSelect label="旋转轴" value={transform.rotationAxis} options={[{value:'x',label:'X 轴'},{value:'y',label:'Y 轴'},{value:'z',label:'Z 轴'}]} onChange={value=>{
      if(value==='x'||value==='y'||value==='z'){dirtyEdit.current=true;setTransform(old=>({...old,rotationAxis:value}));}
     }} topLayer/></div>}
    </div></fieldset>}
    {showShapeFields&&(detected.names.length>0||composer.type===GEOMETRY_EXPRESSION)&&<section className="geometry-auto-parameters" aria-label="自动参数识别"><p role="status">{detected.names.length?`识别到参数 ${detected.names.join('、')}`:detected.complete?'无可调参数':'参数待识别'}{detected.names.length>0&&!detected.complete?' · 部分输入待识别':''}</p>{detected.names.length>0&&<GeometryParameters objectName={composer.type} names={detected.names} values={parameters} onChange={changeParameter}/>}</section>}
    {composer.type==='动点'&&<AnalysisField label="路径位置 t" value={values.parameter} onChange={value=>change('parameter',value)} math standardNotation onEdit={input=>keyboard.open('路径位置 t',values.parameter,value=>change('parameter',value),input)}/>}
    {showShapeFields&&draftObject&&composer.type.includes('向量')&&<VectorTools object={draftObject} onChange={change} objects={visible}/>}
    {Object.values(errors).some(Boolean)&&<p className="geometry-error" role="alert">{errors.geometry||'请填写标出的参数后再完成。'}</p>}
    {composer.adding&&<div className="geometry-parameter-complete"><button type="button" aria-label="完成对象参数" onClick={submit}><Check size={13}/>完成</button></div>}
   </form></section>}
   <div className="geometry-object-list" aria-label="已添加对象">{visible.map(o=>{
    let summary;
    try{summary=objectSummary({...o,values:resolveConstructionValues(o,visible)});}
    catch{summary='构造点不满足约束';}
    const content=<><span className="geometry-element-number" aria-label={`元素编号 ${o.serial}`}>({o.serial})</span><span className="geometry-object-color" style={{background:o.color}}/><span className="geometry-object-copy"><strong>{geometryNameLabel(o.name)}</strong><small title={summary}><EquationMath text={summary}/></small></span><GeometryGlyph type={o.type} size={17}/></>;
    if(deleteMode)return <GeometryDeleteRow key={o.id} name={o.name} onDelete={()=>remove(o)} onRestoreFocus={()=>deleteModeButton.current?.focus()}>{content}</GeometryDeleteRow>;
    return <div key={o.id} className={`geometry-object-row ${selected===o.id?'is-selected':''}`}>
    <div className="geometry-object-line"><button type="button" className="geometry-icon geometry-visibility" aria-label={`${o.visible?'隐藏':'显示'}${o.name}`} onClick={()=>toggleVisibility(o.id)}>{o.visible?<Eye size={16}/>:<EyeOff size={16}/>}</button><button data-object-trigger={o.id} type="button" className="geometry-object-trigger" aria-label={`选择${o.name}`} aria-expanded={selected===o.id} onClick={()=>selectObject(o.id)}>{content}</button></div>
    {selected===o.id&&!composer&&<><div role="toolbar" aria-label={`${o.name}工具栏`} className="geometry-object-tools"><button type="button" aria-label="修改颜色" aria-expanded={tool==='color'} onClick={()=>openTool('color')}><Palette size={15}/>颜色</button><button type="button" aria-label="编辑元素" onClick={()=>editObject(object)}><Pencil size={15}/>编辑</button>{o.type.includes('向量')&&<button type="button" aria-expanded={tool==='vector'} onClick={()=>openTool('vector')}>向量运算</button>}{isGeometryPoint(o)&&o.type!=='动点'&&o.values.pointMode==='动点'&&<button type="button" aria-expanded={tool==='path'} onClick={()=>openTool('path')}>路径位置</button>}<button type="button" className="geometry-delete" aria-label={`删除${o.name}`} onClick={()=>remove()}><Trash2 size={15}/></button></div>
     {geometryPartIds(o,visible).length>0&&<div className="geometry-part-list" role="group" aria-label={`${o.name}组成元素`}>{geometryPartIds(o,visible).map(id=>{const part=visible.find(p=>p.id===id);return part?<button key={id} type="button" aria-label={`选择组成元素${part.name}`} onClick={()=>{selectObject(id);requestAnimationFrame(()=>panel.current?.querySelector('.geometry-object-row.is-selected')?.scrollIntoView({block:'nearest'}));}}>{part.name}</button>:null;})}</div>}
     {selectedParameters.names.length>0&&<section className="geometry-object-parameters" aria-label={`${o.name}调参`}><GeometryParameters objectName={o.name} color={o.color} names={selectedParameters.names} values={o.parameters} onChange={(name,value)=>setObjects(old=>old.map(item=>item.id===o.id?{...item,parameters:{...item.parameters,[name]:value}}:item))}/></section>}
     {tool==='vector'&&<section className="geometry-object-parameters" aria-label="对象向量运算"><VectorTools object={o} objects={visible} onChange={(key,value)=>setObjects(old=>old.map(item=>item.id===o.id?{...item,values:{...item.values,[key]:value}}:item))}/></section>}
     {tool==='path'&&<section className="geometry-object-parameters"><PathSlider value={o.values.parameter} onChange={value=>setObjects(old=>old.map(item=>item.id===o.id?{...item,values:{...item.values,parameter:value}}:item))}/></section>}
     {tool==='color'&&<div className="geometry-color-options" role="group" aria-label="对象颜色">{objectColors.map(color=><button key={color.value} type="button" aria-label={`颜色：${color.name}`} aria-pressed={o.color.toLowerCase()===color.value.toLowerCase()} onClick={()=>setObjects(old=>old.map(item=>item.id===o.id?{...item,color:color.value}:item))}><span style={{background:color.value}}/></button>)}</div>}
     {(tool==='move'||tool==='scale')&&<form className="geometry-transform" noValidate onSubmit={e=>{e.preventDefault();applyTransform();}}><div className="geometry-transform-fields">{(tool==='scale'?['scale']:dimension==='3d'?['x','y','z']:['x','y']).map(key=><AnalysisField key={key} label={key==='scale'?'缩放比例':`Δ${key}`} value={transform[key as keyof typeof transform]} error={transformError&&invalidTransform(key)?transformError:undefined} onChange={value=>{setTransform(old=>({...old,[key]:value}));setTransformError('');}}/>)}</div>{transformError&&<p className="geometry-error" role="alert">{transformError}</p>}<div className="geometry-transform-action"><button type="submit">{tool==='move'?'应用平移':'应用缩放'}</button></div></form>}
    </>}
   </div>;})}</div>
   {!visible.length&&!picker&&!composer&&<p className="geometry-empty">添加点、线或图形</p>}
   {!deleteMode&&canUndoDeletion&&<button type="button" className="geometry-undo" onClick={undoDelete}><Undo2 size={14}/>撤销删除</button>}
   <p className="geometry-live-status" role="status">{message}</p>
   </div>
  </section>
  {keyboard.editor}
 </section>;
}
