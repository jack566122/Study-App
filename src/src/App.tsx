import { CalculatorWorkbench } from './components/CalculatorWorkbench';
import { FunctionLabels } from './components/FunctionLabels';
import { ModuleHome } from './components/ModuleHome';
import { ModuleWorkbench } from './components/ModuleWorkbench';
import { ThemeSelect } from './components/ThemeSelect';
import { modules,type ModuleId,type Dimension } from './moduleCatalog';
import {compilePlot,validatePlot} from './plotRuntime';
import type {PlotDefinition} from './plotTypes';
import { LiquidGlassButton } from './components/LiquidGlass';
import { lazy,Suspense,useEffect,useRef,useState } from 'react';
import { Check,ChevronDown,FolderOpen,House,Maximize2,Minimize2,ArrowLeftToLine,ArrowRightToLine,ChevronUp,Plus,Redo2,Save,Settings2,Undo2,X } from 'lucide-react';
import { createId,palette,parseProject,slot,switchPage,viewNames,type Formula,type MathObject,type Region,type View,type Workspace } from './model';
import { requestMath } from './mathClient';
import type { Analysis,SeriesData } from './calculus';
import { loadWorkspaceCollection,storageKey } from './storage';
import { Plot2D,type RegionMode } from './components/Plot2D';
import { PlotFunctionInput } from './components/PlotFunctionInput';
import { ContextPanel } from './components/Panels';
import { ObjectList,type FunctionOperation } from './components/ObjectList';
import { Dialogs,type DisplaySettings } from './components/Dialogs';
import { normalizeDisplaySettings,themes,themeVariables } from './theme';
import { ThemeProvider } from './ThemeContext';
import {synchronizeWorkspaceParameters} from './namedParameters';

type WorkbenchId=ModuleId|'mechanics'|'electricity';
const ElectricalWorkbench=lazy(()=>import('./physics/electricity/ElectricalWorkbench'));
const MechanicsWorkbench=lazy(()=>import('./physics/mechanics/MechanicsWorkbench').then(m=>({default:m.MechanicsWorkbench})));
const Surface3D=lazy(()=>import('./components/Surface3D').then(m=>({default:m.Surface3D})));
const plotModule=(view:View)=>view==='integral'||view==='region'?'calculus':view==='taylor'||view==='fourier'?'expansion':'functions';

export default function App(){
 const [startup]=useState(loadWorkspaceCollection);
 const [projects,setProjects]=useState<Workspace[]>(startup.projects);
 const [workspace,setWorkspace]=useState<Workspace>(()=>{try{return startup.projects.find(p=>p.id===localStorage.getItem('mathspace.active'))??startup.projects[0];}catch{return startup.projects[0];}});
 const [activeModule,setActiveModule]=useState<WorkbenchId|null>(null);
 const [electricityVisited,setElectricityVisited]=useState(false);
 const [mechanicsVisited,setMechanicsVisited]=useState(false);
 const [openedModules,setOpenedModules]=useState<ModuleId[]>([]);
 const [legacyView,setLegacyView]=useState(false),[plotVisited,setPlotVisited]=useState(false);
 const [functionDimension,setFunctionDimension]=useState<Dimension|'polar'>(workspace.view==='3d'?'3d':workspace.view==='polar'?'polar':'2d'),[geometryDimension,setGeometryDimension]=useState<Dimension>('2d');
 const mechanicsActive=activeModule==='mechanics';
 const electricityActive=activeModule==='electricity';
 const physicsActive=mechanicsActive||electricityActive;
 const showPlot=activeModule!==null&&!physicsActive&&(activeModule==='functions'||legacyView);
 const moduleLabel=modules.find(module=>module.value===activeModule)?.label;
 function activateModule(value:WorkbenchId|null,legacy=false){
  setActiveModule(value);setLegacyView(legacy);setFullscreen(false);
  if(value==='mechanics')setMechanicsVisited(true);
  else if(value==='electricity')setElectricityVisited(true);
  else if(value)setOpenedModules(old=>old.includes(value)?old:[...old,value]);
  if(value==='functions'||legacy)setPlotVisited(true);
 }
 function navigate(value:WorkbenchId,legacy=false){
  const state={...window.history.state,mathspaceModule:value,mathspaceLegacy:legacy};
  if(activeModule===null)window.history.pushState(state,'');else window.history.replaceState(state,'');
  activateModule(value,legacy);
 }
 function chooseModule(value:ModuleId){
  cancelCalculation();setPlaying(false);navigate(value);
  if(value==='functions')changePage(functionDimension);
 }
 function goHome(){window.history.back();}
 function chooseDimension(value:Dimension|'polar'){setEditor(undefined);if(activeModule==='geometry')setGeometryDimension(value==='polar'?'2d':value);else {setFunctionDimension(value);changePage(value);}}
 const currentWorkspace=useRef(workspace);currentWorkspace.current=workspace;
 const [selected,setSelected]=useState(workspace.objects[0]?.id??''),[dialog,setDialog]=useState(''),[editor,setEditor]=useState<MathObject|null|undefined>(undefined),[toast,setToast]=useState(startup.warning);
 const [mode,setMode]=useState<RegionMode>('select'),[tool,setTool]=useState<Region['kind']>('circle');
 const [playing,setPlaying]=useState(false),[speed,setSpeed]=useState(1500),[loop,setLoop]=useState(true);
 const [drawer,setDrawer]=useState(44),[drawerTab,setDrawerTab]=useState<'objects'|'controls'>('objects'),[storageError,setStorageError]=useState(false),[fullscreen,setFullscreen]=useState(false);
 const [workspaceHidden,setWorkspaceHidden]=useState(false),[editorDrawer,setEditorDrawer]=useState(105);
 const [analyses,setAnalyses]=useState<Record<string,Analysis>>({}),[pending,setPending]=useState(false);
 const [series,setSeries]=useState<SeriesData>(),[seriesStatus,setSeriesStatus]=useState('');
 const [settings,setSettings]=useState<DisplaySettings>(()=>{try{return normalizeDisplaySettings(JSON.parse(localStorage.getItem('mathspace.display')??'{}'));}catch{return normalizeDisplaySettings(null);}});
 const undo=useRef<Workspace[]>([]),redo=useRef<Workspace[]>([]),lastRecord=useRef(0),calculation=useRef<AbortController|null>(null);
 const drawerDrag=useRef<{y:number;value:number;editing:boolean}|null>(null),drawerWasDragged=useRef(false);
 const object=workspace.objects.find(o=>o.id===selected)??workspace.objects[0];
 const hasPageTools=!['2d','3d','polar'].includes(workspace.view);

 function notify(message:string){setToast(message);}
 function startDrawer(e:React.PointerEvent){(e.target as HTMLElement).setPointerCapture(e.pointerId);drawerWasDragged.current=false;drawerDrag.current={y:e.clientY,value:editor!==undefined?editorDrawer:drawer,editing:editor!==undefined};}
 function moveDrawer(e:React.PointerEvent){const d=drawerDrag.current;if(!d)return;const delta=d.y-e.clientY;if(Math.abs(delta)>5)drawerWasDragged.current=true;if(d.editing)setEditorDrawer(Math.max(64,Math.min(220,window.innerHeight*.28,d.value+delta)));else setDrawer(Math.max(12,Math.min(83,d.value+delta/window.innerHeight*100)));}
 function endDrawer(){const d=drawerDrag.current;drawerDrag.current=null;if(!d?.editing)setDrawer(v=>v<25?12:v>62?83:44);}
 function cycleDrawer(){if(!drawerWasDragged.current){if(editor!==undefined)setEditorDrawer(v=>v<90?105:v<150?180:64);else setDrawer(v=>v<25?44:v<65?83:12);}drawerWasDragged.current=false;}
 function commit(next:Workspace){next=synchronizeWorkspaceParameters(currentWorkspace.current,next);if(Date.now()-lastRecord.current>350){undo.current.push(structuredClone(currentWorkspace.current));if(undo.current.length>80)undo.current.shift();lastRecord.current=Date.now();}redo.current=[];currentWorkspace.current=next;setWorkspace(next);}
 function update(values:Partial<Workspace>){commit({...workspace,...values});}
 function cancelCalculation(){calculation.current?.abort();calculation.current=null;setPending(false);}
 function changePage(view:View){if(view===workspace.view)return;cancelCalculation();setPlaying(false);setEditor(undefined);const next=switchPage(workspace,view);commit(next);lastRecord.current=0;setSelected(next.objects[0]?.id??'');setDrawerTab('objects');}
 function showProjectPage(view:View){
  const module=plotModule(view);
  if(view==='2d'||view==='3d'||view==='polar')setFunctionDimension(view);
  navigate(module,module!=='functions');
 }
 function openProject(w:Workspace){cancelCalculation();setEditor(undefined);showProjectPage(w.view);if(w.id!==workspace.id)setProjects(old=>old.map(p=>p.id===workspace.id?workspace:p));setWorkspace(structuredClone(w));setSelected(w.objects[0]?.id??'');setPlaying(false);undo.current=[];redo.current=[];setAnalyses({});}
 function history(direction:'undo'|'redo'){cancelCalculation();const from=direction==='undo'?undo.current:redo.current,to=direction==='undo'?redo.current:undo.current;const next=from.pop();if(next){setEditor(undefined);showProjectPage(next.view);to.push(structuredClone(workspace));setWorkspace(next);setSelected(next.objects[0]?.id??'');setAnalyses({});lastRecord.current=0;}}
 function editObject(id:string,values:Partial<MathObject>){cancelCalculation();setAnalyses(old=>{const next={...old};delete next[id];return next;});update({objects:workspace.objects.map(o=>o.id===id?{...o,...values}:o)});}
 function saveFormula(expression:string,formula:Formula,existing?:MathObject|null,plot?:PlotDefinition){
  let parameters;try{parameters=validatePlot({id:'draft',name:'f',expression,plot,color:'#587bea',visible:true,parameters:existing?.parameters},workspace.view);}catch(e){notify((e as Error).message);return;}
  const o:MathObject=existing?{...existing,expression,formula,parameters,plot,features:existing.features,restrictions:undefined,operation:undefined,sourceName:undefined}:{id:createId(),name:'f'+(workspace.objects.length+1),expression,formula,parameters,plot,color:palette[workspace.objects.length%palette.length],visible:true};
  const objects=existing?workspace.objects.map(n=>n.id===o.id?o:n):[...workspace.objects,o];
  if(workspace.view==='3d'&&objects.length>8){notify('原型三维页面最多支持 8 个曲面');return;}
  try{parseProject(JSON.stringify({...workspace,objects}));}catch{notify('公式过长、层级过深或对象超过 100 个；请简化后重试');return;}
  cancelCalculation();setAnalyses(old=>{const next={...old};delete next[o.id];return next;});update({objects});setSelected(o.id);setEditor(undefined);setDrawerTab('objects');notify('已保存到当前页面');
 }
 function duplicate(o:MathObject){if(workspace.objects.length>=(workspace.view==='3d'?8:100)){notify('已达到本页对象上限');return;}const copy={...structuredClone(o),id:createId(),name:o.name+'副本'};update({objects:[...workspace.objects,copy]});setSelected(copy.id);}
 async function operate(o:MathObject,operation:FunctionOperation,range:[number,number],order=1,variable='x'):Promise<string>{
  cancelCalculation();const controller=new AbortController();calculation.current=controller;setPending(true);
  const expected=JSON.stringify(o),projectId=workspace.id,view=workspace.view;
  try{
   if(operation==='zeros'||operation==='extrema'){const result=await requestMath<Analysis>({operation:'plotAnalysis',action:operation,object:o,view,expression:o.expression,amplitude:o.parameters??{},range},controller.signal);setAnalyses(old=>({...old,[o.id]:result}));return result.note;}
   const result=await requestMath<MathObject>({operation:'plotTransform',action:operation,object:o,view,expression:o.expression,amplitude:o.parameters??{},order,variable},controller.signal);
   const current=currentWorkspace.current,source=current.objects.find(n=>n.id===o.id);
   if(current.id!==projectId||current.view!==view||JSON.stringify(source)!==expected)throw Error('原函数或页面已改变，请重新计算');
   const kind=compilePlot(o,view).kind;
   if(kind==='implicit'||kind==='region')return `${view==='3d'?'∂z':'dy'}${order>1?'⁽'+order+'⁾':''}/${variable} = ${result.expression}（在原关系上、分母非零处成立）`;
   if(current.objects.length>=(view==='3d'?8:100))throw Error('已达到本页对象上限');
   const base=operation==='derivative'?o.name+(order===1?'′':`⁽${order}⁾`):'F',names=new Set(current.objects.map(n=>n.name));let name=base,i=2;while(names.has(name))name=base+i++;
   const generated={...result,id:createId(),name,visible:true,color:palette[current.objects.length%palette.length],hue:undefined,showFormula:true};
   generated.parameters=validatePlot(generated,view);const next={...current,objects:[...current.objects,generated]};parseProject(JSON.stringify(next));lastRecord.current=0;commit(next);setSelected(generated.id);
   return operation==='derivative'?`已生成 ${order} 阶导函数 ${name}`:o.plot?.kind==='piecewise'?'已生成各分支原函数；各连通分支的积分常数独立。':'已生成原函数；绘图取 C = 0';
  }catch(e){if(!controller.signal.aborted)notify((e as Error).message);throw e;}finally{if(calculation.current===controller){calculation.current=null;setPending(false);}}
 }
 // Each enabled feature recomputes from current source/parameters; cancelled workers cannot publish stale points.
 useEffect(()=>{
  const controller=new AbortController();setAnalyses({});const timer=setTimeout(()=>{
   for(const o of workspace.objects.filter(o=>o.visible&&(o.features?.zeros||o.features?.extrema))){
    const actions=(['zeros','extrema'] as const).filter(k=>o.features?.[k]);
    Promise.all(actions.map(action=>requestMath<Analysis>({operation:'plotAnalysis',action,object:o,view:workspace.view,expression:o.expression,amplitude:o.parameters??{},range:o.features!.range},controller.signal))).then(results=>{if(!controller.signal.aborted)setAnalyses(old=>({...old,[o.id]:{points:results.flatMap(r=>r.points),range:o.features!.range,note:results.map(r=>r.note).filter((v,i,a)=>a.indexOf(v)===i).join(' ')}}));}).catch(e=>{if(!controller.signal.aborted)setAnalyses(old=>({...old,[o.id]:{points:[],range:o.features!.range,note:e.message}}));});
   }
  },150);return()=>{clearTimeout(timer);controller.abort();};
 },[workspace.id,workspace.view,JSON.stringify(workspace.objects)]);

 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),4300);return()=>clearTimeout(timer);},[toast]);
 useEffect(()=>{if(startup.protected){setStorageError(true);return;}try{const saved=projects.some(p=>p.id===workspace.id)?projects.map(p=>p.id===workspace.id?workspace:p):[...projects,workspace];localStorage.setItem(storageKey,JSON.stringify(saved));localStorage.setItem('mathspace.active',workspace.id);setStorageError(false);}catch{setStorageError(true);}},[workspace,projects,startup.protected]);
 useEffect(()=>{try{localStorage.setItem('mathspace.display',JSON.stringify(settings));}catch{setStorageError(true);}},[settings]);
 useEffect(()=>()=>calculation.current?.abort(),[]);
 useEffect(()=>{
  window.history.replaceState({...window.history.state,mathspaceModule:null,mathspaceLegacy:false},'');
  function onPop(event:PopStateEvent){
   const target=event.state?.mathspaceModule;
   const value=target==='mechanics'||target==='electricity'?target:modules.find(module=>module.value===target)?.value??null;
   activateModule(value,event.state?.mathspaceLegacy===true);
   calculation.current?.abort();calculation.current=null;setPending(false);setPlaying(false);setDialog('');
  }
  window.addEventListener('popstate',onPop);
  return()=>window.removeEventListener('popstate',onPop);
 },[]);
 useEffect(()=>{setSeries(undefined);if(workspace.view!=='taylor'&&workspace.view!=='fourier'){setSeriesStatus('');return;}if(!object){setSeriesStatus('请在此页输入函数后展开');return;}setSeriesStatus('正在计算当前函数的展开…');const controller=new AbortController();const timer=setTimeout(()=>{requestMath<SeriesData>({operation:workspace.view as 'taylor'|'fourier',expression:object.expression,amplitude:object.parameters??{},order:workspace.order},controller.signal).then(result=>{setSeries(result);setSeriesStatus(workspace.view==='taylor'?'x = 0 处的泰勒多项式':'周期 2π · 系数为数值近似');}).catch(e=>{if(!controller.signal.aborted){setSeriesStatus(e.message);setPlaying(false);}});},100);return()=>{clearTimeout(timer);controller.abort();};},[workspace.view,workspace.order,object?.id,object?.expression,JSON.stringify(object?.parameters??{})]);
 useEffect(()=>{if(!playing)return;const timer=setInterval(()=>setWorkspace(old=>{const max=old.view==='taylor'?15:20;if(old.order>=max){if(!loop){setPlaying(false);return old;}return {...old,order:1};}return {...old,order:old.order+1};}),speed);return()=>clearInterval(timer);},[playing,speed,loop]);
 useEffect(()=>{function key(e:KeyboardEvent){if(e.key==='Escape'){setFullscreen(false);if(showPlot)setEditor(undefined);setDialog('');}if(showPlot&&!['INPUT','TEXTAREA','SELECT'].includes((e.target as HTMLElement).tagName)&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();history(e.shiftKey?'redo':'undo');}}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);});

 const homeButton=useRef<HTMLButtonElement>(null),lastModule=useRef<WorkbenchId|null>(null);
 useEffect(()=>{
  if(activeModule){lastModule.current=activeModule;if(!physicsActive)homeButton.current?.focus({preventScroll:true});}
  else if(lastModule.current)document.querySelector<HTMLButtonElement>(`[data-module="${lastModule.current}"]`)?.focus({preventScroll:true});
 },[activeModule,physicsActive]);

 const context=<ContextPanel workspace={workspace} object={object} update={update} mode={mode} setMode={setMode} tool={tool} setTool={setTool} playing={playing} setPlaying={setPlaying} speed={speed} setSpeed={setSpeed} loop={loop} setLoop={setLoop} seriesStatus={seriesStatus}/>;
 const plotProps={view:workspace.view,objects:workspace.objects,selected:object?.id??'',onSelect:(id:string)=>{setSelected(id);setDrawerTab('objects');if(drawer<25)setDrawer(44);},bounds:workspace.bounds,onBounds:(bounds:[number,number])=>update({bounds}),region:workspace.region,onRegion:(region:Region)=>update({region}),mode,tool,order:workspace.order,amplitude:1,grid:settings.grid,axes:settings.axes,series,analyses};
 return <ThemeProvider theme={settings.theme}><div className={`app independent-pages themed-workspace ${fullscreen?'focus-mode':''} ${showPlot&&editor!==undefined?'editing-formula':''} ${showPlot&&workspaceHidden?'workspace-hidden':''} ${showPlot?'plot-module':activeModule?'task-module':'home-module'}`} data-theme={settings.theme} data-reduced-motion={settings.reducedMotion} style={{...themeVariables(themes[settings.theme]),'--drawer-height':`${drawer}dvh`,'--editor-drawer-height':`${editorDrawer}px`} as React.CSSProperties}>
  <ModuleHome hidden={activeModule!==null} onChoose={chooseModule} onMechanics={()=>navigate('mechanics')} onElectricity={()=>navigate('electricity')} onProjects={()=>setDialog('projects')} onSettings={()=>setDialog('settings')}/>
  <header className="topbar" hidden={activeModule===null||physicsActive}><LiquidGlassButton ref={homeButton} className="module-home-trigger" aria-label="返回首页" title="返回首页" onClick={goHome}><House size={21}/></LiquidGlassButton>{showPlot&&<LiquidGlassButton className="workspace-toggle" aria-label={workspaceHidden?'展开工作区':'收起工作区'} aria-expanded={!workspaceHidden} onClick={()=>setWorkspaceHidden(!workspaceHidden)}><span className="workspace-horizontal-icon">{workspaceHidden?<ArrowRightToLine size={21}/>:<ArrowLeftToLine size={21}/>}</span><span className="workspace-vertical-icon">{workspaceHidden?<ChevronUp size={22}/>:<ChevronDown size={22}/>}</span></LiquidGlassButton>}{(activeModule==='functions'||activeModule==='geometry')&&<div className="module-dimension"><ThemeSelect appearance="glass" label="选择维度" value={activeModule==='geometry'?geometryDimension:functionDimension} onChange={v=>chooseDimension(v as Dimension|'polar')} options={[{value:'2d',label:'2D'},{value:'3d',label:'3D'},...(activeModule==='functions'?[{value:'polar',label:'极坐标'}]:[])]}/></div>}{activeModule&&activeModule!=='functions'&&activeModule!=='geometry'&&activeModule!=='complex'&&<span className="workspace-module-label">{moduleLabel}</span>}<span className="top-divider"/><span className={`save-status ${storageError?'error':''}`}><span/>{storageError?'存储失败，请导出':'已自动保存'}</span><div className="top-actions"><LiquidGlassButton aria-label="撤销" disabled={!undo.current.length} onClick={()=>history('undo')}><Undo2 size={18}/></LiquidGlassButton><LiquidGlassButton aria-label="重做" disabled={!redo.current.length} onClick={()=>history('redo')}><Redo2 size={18}/></LiquidGlassButton><span/><LiquidGlassButton aria-label="保存项目" onClick={()=>{try{if(startup.protected)throw Error();localStorage.setItem(storageKey,JSON.stringify(projects.map(p=>p.id===workspace.id?workspace:p)));notify('已保存至当前浏览器');}catch{notify('存储失败，请导出项目');}}}><Save size={18}/></LiquidGlassButton><LiquidGlassButton aria-label="项目管理" onClick={()=>setDialog('projects')}><FolderOpen size={19}/></LiquidGlassButton><LiquidGlassButton aria-label="设置" onClick={()=>setDialog('settings')}><Settings2 size={21}/></LiquidGlassButton></div></header>
  {plotVisited&&<div className="app-body" hidden={!showPlot}><aside className="sidebar">
   <div className="drawer-grip" onPointerDown={startDrawer} onPointerMove={moveDrawer} onPointerUp={endDrawer} onPointerCancel={()=>{drawerDrag.current=null;}}><button aria-label="切换工作区抽屉高度" onClick={cycleDrawer}><span/></button></div>
   {legacyView&&activeModule&&<div className="legacy-return"><button onClick={()=>{setEditor(undefined);navigate(activeModule);}}>← 返回{moduleLabel}</button><span>{viewNames[workspace.view]} · 已有可视化</span></div>}<div className="sidebar-title page-workspace-title"><button className="portrait-panel-toggle" aria-label="收起工作区" aria-expanded="true" onClick={()=>setWorkspaceHidden(true)}><ChevronDown size={21}/></button><h2 className="workspace-expression-title">表达式 <span>{workspace.objects.length}</span></h2><button className="icon-button" aria-label="添加本页函数" title="添加函数" onClick={()=>setEditor(null)}><Plus size={18}/></button></div>
   {hasPageTools&&<div className="mobile-panel-tabs"><button className={drawerTab==='objects'?'active':''} onClick={()=>{setDrawerTab('objects');if(drawer<25)setDrawer(44);}}>函数</button><button className={drawerTab==='controls'?'active':''} onClick={()=>{setDrawerTab('controls');if(drawer<25)setDrawer(44);}}>工具</button></div>}
   <div className={`sidebar-scroll tab-${hasPageTools?drawerTab:'objects'}`}><ObjectList key={workspace.id+workspace.view} objects={workspace.objects} selected={object?.id??''} view={workspace.view} select={setSelected} edit={o=>{setSelected(o.id);setEditor(o);}} update={editObject} duplicate={duplicate} remove={id=>{cancelCalculation();update({objects:workspace.objects.filter(o=>o.id!==id)});}} add={()=>setEditor(null)} operate={operate} pending={pending} analyses={analyses}/>{hasPageTools&&<div className="context-section">{context}</div>}</div>
  </aside>
  <main className="main-workspace page-layout"><section className={`canvas-card ${workspace.view==='taylor'||workspace.view==='fourier'?'multi-view':''}`}>
   <FunctionLabels objects={workspace.objects} view={workspace.view}/><div className="graph-overlay-actions"><LiquidGlassButton aria-label={fullscreen?'退出图像全屏':'图像全屏'} title={fullscreen?'退出图像全屏':'图像全屏'} onClick={()=>setFullscreen(!fullscreen)}>{fullscreen?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</LiquidGlassButton></div>
   {workspace.view==='3d'?<Suspense fallback={<div className="loading-surface">正在加载三维渲染器…</div>}><Surface3D objects={workspace.objects} grid={settings.grid} analyses={analyses} axes={settings.axes}/></Suspense>:<Plot2D {...plotProps}/>}
   {(['taylor','fourier'] as View[]).includes(workspace.view)&&object&&<div className="secondary-plot"><span>{workspace.view==='taylor'?'误差 · 当前函数 − Pₙ(x)':'当前函数的第一谐波'}</span><Plot2D {...plotProps} errorView/></div>}
   {!workspace.objects.length&&workspace.view!=='3d'&&<div className="empty-page"><span className="empty-page-icon">{workspace.view==='integral'?'∫':'f'}</span><h2>{viewNames[workspace.view]}</h2><p>在此页面重新输入函数，开始绘图与探索。</p><button className="primary" onClick={()=>setEditor(null)}><Plus size={16}/>输入本页函数</button></div>}

  </section></main></div>}
  {electricityVisited&&<div className="module-host edge-to-edge" hidden={!electricityActive}>
   <Suspense fallback={<div className="loading-surface" role="status">正在打开电路实验…</div>}><ElectricalWorkbench active={electricityActive} onHome={goHome}/></Suspense>
  </div>}
  {mechanicsVisited&&<div className="module-host edge-to-edge" hidden={!mechanicsActive}>
   <Suspense fallback={<div className="loading-surface" role="status">正在打开力学实验…</div>}><MechanicsWorkbench active={mechanicsActive} onHome={goHome} onSettings={()=>setDialog('settings')}/></Suspense>
  </div>}
  {openedModules.filter(module=>module!=='functions').map(module=>{
   const active=!showPlot&&activeModule===module;
   return <div key={module} className="module-host edge-to-edge" hidden={!active}>
    {module==='geometry'||module==='complex'?<ModuleWorkbench active={active} module={module} dimension={module==='geometry'?geometryDimension:'2d'}/>:<CalculatorWorkbench active={active} page={module}/>}
   </div>;
  })}
  {editor!==undefined&&<div className="input-dock plot-editor-dock" hidden={!showPlot}><PlotFunctionInput workspaceHidden={workspaceHidden} onRestoreWorkspace={()=>setWorkspaceHidden(false)} key={editor?.id??'new'} object={editor??undefined} view={workspace.view} onClose={()=>setEditor(undefined)} onSave={(expression,formula,plot)=>saveFormula(expression,formula,editor,plot)}/></div>}
  {showPlot&&workspaceHidden&&editor===undefined&&<LiquidGlassButton className="portrait-panel-restore" aria-label="展开工作区" aria-expanded="false" onClick={()=>setWorkspaceHidden(false)}><ChevronUp size={21}/></LiquidGlassButton>}
  {dialog&&<Dialogs type={dialog} onClose={()=>setDialog('')} projects={projects} current={workspace} onOpen={openProject} onProjects={setProjects} settings={settings} onSettings={setSettings} notify={notify}/>}
  {pending&&<div className="calculation-status" role="status">正在计算…<button onClick={cancelCalculation}>取消</button></div>}
  {toast&&<div className="toast" role="status"><Check size={16}/>{toast}<button aria-label="关闭提示" onClick={()=>setToast('')}><X size={14}/></button></div>}
 </div></ThemeProvider>;
}






