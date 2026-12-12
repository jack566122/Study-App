import { LiquidGlassLabel } from './LiquidGlass';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import type { MathObject } from '../model';
import {surfaceMesh} from '../surfaceMesh';
import {roundSurface,updateRoundSurfaceClipping,visibleHeightRange} from '../roundSurface';
import {planSurface,type SurfaceFrame,type SurfacePlan} from '../surfaceLod';
import {createSurfaceStream} from '../surfaceStream';
import {compilePlot,sampleCurve,type Point3} from '../plotRuntime';
import {curvePixelTolerance} from '../curveSampling';
import {functionColor} from '../functionColor';
import type {Analysis} from '../calculus';
import { useTheme } from '../ThemeContext';
import type { Theme } from '../theme';
import {SpatialAxes,updateSpatialAxes} from './SpatialAxes';
import {spatialAxisColors} from '../spatialAxes';
import {SpectatorController} from '../spectator';
import {createCoordinatePlanes} from '../coordinatePlanes';
import type {PlaneMask} from '../coordinatePlaneModel';
import {SurfaceNavigation,type NavigationMode,type NavigationRuntime} from './SurfaceNavigation';
import '../surface-navigation.css';
import {CameraRig,orbitHome,panOrbit,type CameraRigSnapshot} from '../cameraRig';
import {surfaceGrid} from '../surfaceGridMaterial';
import {mathematicalSurfaceView,orbitSurfaceView} from '../surfaceView';
import type {CompiledPlot} from '../plotRuntime';
import {SpectatorChunkLayer} from '../spectatorChunkLayer';
import {spectatorChunkView} from '../spectatorChunkView';
import {quadraticVerticalAxis} from '../equationGeometry';

const emptyAnalyses:Record<string,Analysis>={};
function triangleGeometry(positions:Float32Array|number[],normals?:Float32Array,shade?:Float32Array){
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions instanceof Float32Array?positions:new Float32Array(positions),3));
 if(shade?.length===positions.length/3)geometry.setAttribute('shadeHeight',new THREE.BufferAttribute(shade,1));
 if(normals?.length===positions.length&&normals.length)geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));else geometry.computeVertexNormals();
 return geometry;
}
function updateCurveGeometry(geometry:THREE.BufferGeometry,lines:Point3[][]){
 const count=lines.reduce((sum,line)=>sum+2*Math.max(0,line.length-1),0);
 let positions=geometry.getAttribute('position');
 if(!(positions instanceof THREE.BufferAttribute)||positions.count<count){
  positions=new THREE.BufferAttribute(new Float32Array(Math.max(256,2**Math.ceil(Math.log2(count)))*3),3).setUsage(THREE.DynamicDrawUsage);
  if(geometry.getAttribute('position'))geometry.dispose();
  geometry.setAttribute('position',positions);
 }
 let at=0;
 for(const line of lines)for(let i=1;i<line.length;i++){
  positions.setXYZ(at++,...line[i-1]);
  positions.setXYZ(at++,...line[i]);
 }
 geometry.setDrawRange(0,count);
 positions.clearUpdateRanges();
 if(count)positions.addUpdateRange(0,count*3);
 positions.needsUpdate=true;
}
export function Surface3D({objects,grid,axes:showAxes=true,analyses=emptyAnalyses}:{objects:MathObject[];grid:boolean;axes?:boolean;analyses?:Record<string,Analysis>}){
 const theme=useTheme(),themeRef=useRef(theme),appearance=useRef<(theme:Theme)=>void>(()=>{});themeRef.current=theme;
 const host=useRef<HTMLDivElement>(null),gizmo=useRef<SVGSVGElement>(null),worldAxes=useRef<SVGSVGElement>(null),reset=useRef<(axis?:string)=>void>(()=>{});
 const [navigationMode,setNavigationMode]=useState<NavigationMode>('orbit'),[planes,setPlanes]=useState<PlaneMask>([false,false,false]);
 const modeRef=useRef<NavigationMode>('orbit'),planesRef=useRef(planes);planesRef.current=planes;
 const navigation=useRef<NavigationRuntime>({setMode:()=>{},hold:()=>{},release:()=>{}});
 const [error,setError]=useState(''),[note,setNote]=useState(''),[precisionLimited,setPrecisionLimited]=useState(false);const savedRig=useRef<CameraRigSnapshot|null>(null);
 const refreshParameters=useRef<(next:MathObject[])=>void>(()=>{});
 // Height parameters change geometry, not the WebGL context or camera rig.
 // Static/implicit/parametric objects retain their established scene lifecycle.
 const liveHeightfields=useMemo(()=>objects.some(o=>o.visible)&&objects.filter(o=>o.visible).every(o=>{
  try{return !o.plot&&compilePlot(o,'3d').kind==='explicit';}catch{return false;}
 }),[objects]);
 const sceneKey=JSON.stringify(liveHeightfields?objects.map(o=>({...o,parameters:undefined})):objects),analysisKey=JSON.stringify(analyses);
 useEffect(()=>{
  const el=host.current!;let renderer:THREE.WebGLRenderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}catch{setError('当前浏览器无法启用 WebGL，请开启硬件加速后重试。');return;}
  setError('');const mobile=matchMedia('(pointer:coarse)').matches||/Android/i.test(navigator.userAgent);renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.5:2));renderer.setClearColor('#fbfcff',1);el.appendChild(renderer.domElement);
  const scene=new THREE.Scene(),resources:(THREE.BufferGeometry|THREE.Material)[]=[];
  const rig=new CameraRig(savedRig.current??undefined);let mode=modeRef.current,camera=rig.switch(mode),epoch=0;
  function makeOrbit(){
   const position=rig.orbit.position.clone(),orbit=new OrbitControls(rig.orbit,renderer.domElement);rig.orbit.position.copy(position);
   orbit.enableDamping=true;orbit.enablePan=true;orbit.target.set(0,0,0);orbit.minDistance=0;orbit.maxDistance=Infinity;orbit.touches={ONE:THREE.TOUCH.ROTATE,TWO:THREE.TOUCH.DOLLY_PAN};orbit.update();return orbit;
  }
  let controls=makeOrbit();
  const flight=new SpectatorController(rig.spectator,renderer.domElement);flight.scale=rig.speedScale;
  if(mode==='spectator'){controls.dispose();flight.setEnabled(true);}
  let displayed:{frames:SurfaceFrame[];plan:SurfacePlan}|null=null;
  const frameCache:Partial<Record<NavigationMode,{frames:SurfaceFrame[];plan:SurfacePlan}>>={};
  function switchMode(next:NavigationMode){
   if(mode===next)return;
   if(displayed&&(displayed.plan.epoch??0)===epoch)frameCache[mode]=displayed;
   if(mode==='orbit')controls.dispose();else flight.setEnabled(false);
   camera=rig.switch(next);mode=next;modeRef.current=next;epoch++;
   if(next==='orbit')controls=makeOrbit();else{flight.scale=rig.speedScale;flight.setEnabled(true,true);}
   pending=frameCache[next]??null;if(pending){pending={frames:pending.frames,plan:{...pending.plan,epoch}};
    if(next==='orbit'&&displayed?.frames===pending.frames){displayed=pending;frameCache.orbit=displayed;pending=null;el.dataset.surfaceEpoch=String(epoch);}else commitSurfaces();
   }
  }
  navigation.current={setMode:switchMode,hold:(action,token)=>flight.hold(action,token),release:token=>flight.release(token)};
  const lastPositions={orbit:rig.orbit.position.clone(),spectator:rig.spectator.position.clone()};
  scene.add(new THREE.AmbientLight(0xffffff,1.7));const light=new THREE.DirectionalLight(0xffffff,2.1);light.position.set(4,-5,10);scene.add(light);
  const coordinatePlanes=createCoordinatePlanes(scene,grid);
  type Surface={geometry:THREE.BufferGeometry;material:THREE.MeshStandardMaterial;mesh:THREE.Mesh;wire:THREE.LineBasicMaterial|null;wireMesh:THREE.LineSegments|null;mathGrid:ReturnType<typeof surfaceGrid>|null;color:string;object:MathObject;origin:number[];points:THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>|null;spectatorOnly:boolean};
  const lineMaterials:{material:THREE.LineBasicMaterial|THREE.MeshBasicMaterial;object:MathObject}[]= [];
  const analyticCurves:{plot:CompiledPlot;geometry:THREE.BufferGeometry;lastView:string}[]=[];
  const surfaces:Surface[]=[],dynamicObjects:MathObject[]=[],compiledViews:CompiledPlot[]=[],messages:string[]=[],boundaries:string[]=[];
  const roundDefinitions:NonNullable<ReturnType<typeof roundSurface>>[]=[],cylinders:Surface[]=[];
  function addSurface(object:MathObject,geometry:THREE.BufferGeometry,origin=[0,0,0],samples?:Float32Array,spectatorOnly=false,heightfield=false){
   geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count*3),3));
   const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.58,metalness:.02,transparent:false,opacity:1,depthWrite:true,depthTest:true,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:1}),mesh=new THREE.Mesh(geometry,material);mesh.position.fromArray(origin);scene.add(mesh);
   let wire:THREE.LineBasicMaterial|null=null,wireMesh:THREE.LineSegments|null=null;
   const mathGrid=grid&&heightfield?surfaceGrid(material):null;
   if(grid&&!heightfield){wire=new THREE.LineBasicMaterial({color:object.color,transparent:true,opacity:.12,depthTest:true,depthWrite:false});wireMesh=new THREE.LineSegments(new THREE.WireframeGeometry(geometry),wire);wireMesh.position.copy(mesh.position);scene.add(wireMesh);}
   let points:THREE.Points<THREE.BufferGeometry,THREE.PointsMaterial>|null=null;
   if(samples?.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(samples,3));points=new THREE.Points(g,new THREE.PointsMaterial({color:functionColor(object,themeRef.current),size:1.7,sizeAttenuation:false,depthTest:true,depthWrite:true}));points.position.fromArray(origin);scene.add(points);}
   const surface={geometry,material,mesh,wire,wireMesh,mathGrid,color:object.color,object,origin,points,spectatorOnly};surfaces.push(surface);return surface;
  }
  function addFrame(object:MathObject,data:SurfaceFrame,spectatorOnly=false){addSurface(object,triangleGeometry(data.positions,data.normals,data.shade),data.origin,data.points,spectatorOnly,compiledViews[dynamicObjects.findIndex(o=>o.id===object.id)]?.kind==='explicit');}
  function removeSurface(surface:Surface){scene.remove(surface.mesh);surface.geometry.dispose();surface.material.dispose();if(surface.points){scene.remove(surface.points);surface.points.geometry.dispose();surface.points.material.dispose();}if(surface.wireMesh){scene.remove(surface.wireMesh);surface.wireMesh.geometry.dispose();surface.wire?.dispose();}surfaces.splice(surfaces.indexOf(surface),1);}
  for(const object of objects.filter(o=>o.visible)){
   try{
    const plot=compilePlot(object,'3d');if(plot.kind==='region')boundaries.push(object.name);
    const round=roundSurface(object,plot);
    if(round){const surface=addSurface(object,round.geometry,round.center);roundDefinitions.push(round);if(round.kind==='cylinder')cylinders.push(surface);continue;}
    if(plot.kind!=='parametric'){dynamicObjects.push(object);compiledViews.push(plot);continue;}
    // Parameter ranges are part of the mathematical definition, not a view cutoff.
    const data=surfaceMesh(object);
    if(object.plot?.kind==='parametric'&&object.plot.variables.length===1){
     const geometry=new THREE.BufferGeometry(),material=new THREE.LineBasicMaterial({color:functionColor(object,themeRef.current)});
     const curve=new THREE.LineSegments(geometry,material);
     curve.frustumCulled=false; // The vertex buffer reserves room for subsequent view updates.
     updateCurveGeometry(geometry,data.lines);
     scene.add(curve);resources.push(geometry,material);lineMaterials.push({material,object});
     analyticCurves.push({plot,geometry,lastView:''});
    }
    if(data.positions.length)addSurface(object,triangleGeometry(data.positions));
   }catch(e){messages.push(`${object.name}：${(e as Error).message}`);}
  }
  const chunkObjects=dynamicObjects.filter((_,i)=>compiledViews[i].kind==='explicit'),chunkIds=new Set(chunkObjects.map(o=>o.id));
  const surfaceAxes=dynamicObjects.flatMap((object,i)=>{
   const plot=compiledViews[i];if(plot.kind!=='explicit'||object.plot||object.restrictions?.length)return [];
   const axis=quadraticVerticalAxis(plot.source,object.parameters);return axis?[axis]:[];
  });
  let chunks=new SpectatorChunkLayer(scene,chunkObjects,grid,themeRef.current,mobile),previousChunks:SpectatorChunkLayer|null=null;
  let pending:{frames:SurfaceFrame[];plan:SurfacePlan}|null=null,commits=0;
  const stream=createSurfaceStream(dynamicObjects,(frames,plan)=>{if((plan.epoch??0)===epoch){pending={frames,plan};setError(messages.join('；'));}},(message,plan)=>{if(!plan||(plan.epoch??0)===epoch)setError(message);});
  // Non-heightfield surfaces retain their established sampler, with their own
  // spectator resources so background updates cannot replace the orbit frame.
  const legacyObjects=dynamicObjects.filter(o=>!chunkIds.has(o.id)),legacyReady=new Set<string>();
  let pendingLegacy:{frames:SurfaceFrame[];plan:SurfacePlan}|null=null;
  const legacyStream=createSurfaceStream(legacyObjects,(frames,plan)=>{if(mode==='spectator'&&plan.epoch===epoch)pendingLegacy={frames,plan};},(message,plan)=>{if(mode==='spectator'&&plan?.epoch===epoch)setError(message);});
  let parameterSnapshot=objects;
  refreshParameters.current=next=>{
   if(!liveHeightfields||next===parameterSnapshot)return;
   parameterSnapshot=next;
   dynamicObjects.splice(0,dynamicObjects.length,...next.filter(o=>o.visible));
   compiledViews.splice(0,compiledViews.length,...dynamicObjects.map(o=>compilePlot(o,'3d')));
   chunkObjects.splice(0,chunkObjects.length,...dynamicObjects);
   surfaceAxes.splice(0,surfaceAxes.length,...dynamicObjects.flatMap(o=>{
    const axis=!o.restrictions?.length&&quadraticVerticalAxis(compilePlot(o,'3d').source,o.parameters);return axis?[axis]:[];
   }));
   epoch++;pending=null;displayed=null;delete frameCache.orbit;delete frameCache.spectator;
   stream.updateObjects(dynamicObjects.slice());viewKey='';
   // Keep the last complete spectator layer until its replacement covers the
   // view; discard only unfinished replacements during rapid parameter input.
   if(chunks.covered&&!previousChunks)previousChunks=chunks;else chunks.dispose();
   chunks=new SpectatorChunkLayer(scene,chunkObjects.slice(),grid,themeRef.current,mobile);
  };
  function commitSurfaces(){
   if(!pending)return;const {frames,plan}=pending;pending=null;
   // Prepare every replacement before removing anything visible. Installation
   // occurs once per RAF, so no intermediate blank or overlapping generation.
   const previous=surfaces.filter(s=>!s.spectatorOnly&&dynamicObjects.some(o=>o.id===s.object.id));
   for(const data of frames){const object=dynamicObjects.find(o=>o.id===data.id)!;addFrame(object,data);}
   previous.forEach(removeSurface);displayed={frames,plan};frameCache[mode]=displayed;setPrecisionLimited(frames.some(f=>f.limitedCells>0));appearance.current(themeRef.current);
   el.dataset.surfaceExtent=String(plan.unit*32);el.dataset.surfaceCenter=plan.origin.join(',');el.dataset.surfaceGeneration=String(++commits);el.dataset.surfaceTriangles=String(surfaces.filter(s=>!s.spectatorOnly).reduce((sum,s)=>sum+(s.geometry.getIndex()?.count??s.geometry.getAttribute('position').count)/3,0));
   el.dataset.surfacePoints=String(frames.reduce((sum,f)=>sum+f.points.length/3,0));el.dataset.precisionLimited=String(frames.some(f=>f.limitedCells>0));el.dataset.surfaceTiles=String(frames.reduce((sum,f)=>sum+f.tiles,0));el.dataset.surfaceKey=plan.key;el.dataset.surfaceEpoch=String(plan.epoch??0);
  }
  setError(messages.join('；'));setNote(boundaries.length?`${boundaries.join('、')}：仅显示不等式边界，解集方向由表达式指定；暂未填充体积。`:'');
  for(const o of objects.filter(o=>o.visible))for(const point of analyses[o.id]?.points??[]){if(point.z===undefined)continue;const geometry=new THREE.SphereGeometry(.055,10,8),material=new THREE.MeshBasicMaterial({color:functionColor(o,themeRef.current)}),dot=new THREE.Mesh(geometry,material);dot.position.set(point.x,point.y,point.z);scene.add(dot);resources.push(geometry,material);lineMaterials.push({material,object:o});}
  appearance.current=next=>{
   chunks.setTheme(next);previousChunks?.setTheme(next);
   const ui=next.tokens;renderer.setClearColor(ui.graphBackground,1);coordinatePlanes.setTheme(next);
   for(const {material,object} of lineMaterials)material.color.set(functionColor(object,next));
   for(const surface of surfaces){if(surface.points)surface.points.material.color.set(functionColor(surface.object,next));const {geometry,material,wire}=surface,base=new THREE.Color(surface.object.hue!==undefined?functionColor(surface.object,next):surface.color==='#587bea'?ui.graphSurfaceMaterial:surface.color),highlight=new THREE.Color(ui.graphSurfaceHighlight),attribute=geometry.getAttribute('color'),position=geometry.getAttribute('position'),color=new THREE.Color(),white=new THREE.Color('#FFFFFF');
    for(let i=0;i<attribute.count;i++){const amount=Math.max(0,Math.min(1,((geometry.getAttribute('shadeHeight')?.getX(i)??position.getZ(i))+surface.origin[2]+2)/6));color.copy(base);if(next.id==='minimal'){if(surface.color!=='#587bea')color.lerp(white,.48);color.lerp(highlight,amount*.32);}else color.lerp(highlight,amount*(next.id==='cyber'?.72:.6));attribute.setXYZ(i,color.r,color.g,color.b);}attribute.needsUpdate=true;
    material.roughness=next.id==='jelly'?.32:next.id==='cyber'?.38:.56;material.metalness=.03;material.emissive.set(next.id==='cyber'?ui.graphSurfaceMaterial:'#000000');material.emissiveIntensity=next.id==='cyber'?.28:0;material.opacity=1;if(wire){wire.color.set(ui.graphCurve);wire.opacity=next.id==='minimal'?.1:.16;}
   }
  };
  appearance.current(themeRef.current);
  reset.current=axis=>{
   epoch++;flight.clear();
   if(mode==='orbit'){
    const position:readonly [number,number,number]=axis==='X'?[13,0,0]:axis==='Y'?[0,-13,0]:axis==='Z'?[.01,0,13]:orbitHome;
    controls.dispose();rig.orbit.clearViewOffset();rig.orbit.position.set(...position);controls=makeOrbit();
   }else{
    if(axis){
     const direction=axis==='X'?new THREE.Vector3(-1,0,0):axis==='Y'?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,-1);
     camera.lookAt(camera.position.clone().add(direction));
    }else{rig.resetSpectator();flight.scale=rig.speedScale;}
    flight.sync();
   }
  };
  const ro=new ResizeObserver(()=>{const w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;renderer.setSize(w,h);rig.resize(w/h);});ro.observe(el);
  const directions=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)],inverse=new THREE.Quaternion(),projected=new THREE.Vector3(),indicators=[...(gizmo.current?.querySelectorAll('g')??[])];
  const lookDirection=new THREE.Vector3();
  let viewKey='',view:ReturnType<typeof mathematicalSurfaceView>|null=null;
  function updateView(){
   const key=[...camera.position.toArray(),...camera.quaternion.toArray(),camera.zoom,camera.aspect,camera.view?.offsetX,camera.view?.offsetY,el.clientHeight,el.clientWidth,epoch].join('/');
   if(key!==viewKey){
    viewKey=key;const size={width:el.clientWidth,height:el.clientHeight};view=mode==='orbit'?orbitSurfaceView(camera,size,mobile,dynamicObjects.length,epoch):chunkObjects.length?spectatorChunkView(camera,compiledViews,rig.speedScale,size,mobile,epoch,surfaceAxes):mathematicalSurfaceView(camera,compiledViews,rig.speedScale,size,mobile,epoch);
    if(mode==='spectator')updateRoundSurfaceClipping(camera,roundDefinitions);
    if(cylinders.length){
     const [min,max]=visibleHeightRange(camera),height=max-min,center=min+height/2;
     if(height>0&&Number.isFinite(height)&&Number.isFinite(center))for(const {mesh,wireMesh} of cylinders){
      mesh.scale.z=height;mesh.position.z=center;
      if(wireMesh){wireMesh.scale.z=height;wireMesh.position.z=center;}
     }
    }
   }
   return view!;
  }
  const cameraPoint=new THREE.Vector3();
  let lastCurveUpdate=-Infinity,nextCurve=0;
  function updateCurve(time:number){
   if(!analyticCurves.length||time-lastCurveUpdate<(mobile?95:65))return;
   let selected=nextCurve;
   while(analyticCurves[selected].lastView===viewKey){
    selected=(selected+1)%analyticCurves.length;
    if(selected===nextCurve)return;
   }
   const curve=analyticCurves[selected];
   nextCurve=(selected+1)%analyticCurves.length;lastCurveUpdate=time;curve.lastView=viewKey;
   camera.updateMatrixWorld();
   const halfWidth=el.clientWidth/2,halfHeight=el.clientHeight/2,near=camera.near;
   const project=(point:Point3):Point3=>{
    cameraPoint.set(...point).applyMatrix4(camera.matrixWorldInverse);
    if(cameraPoint.z>-near)return [NaN,NaN,NaN];
    cameraPoint.applyMatrix4(camera.projectionMatrix);
    return [cameraPoint.x*halfWidth,-cameraPoint.y*halfHeight,0];
   };
   updateCurveGeometry(curve.geometry,sampleCurve(curve.plot,curve.plot.range,mobile?360:520,curvePixelTolerance,project));
   el.dataset.curveSegments=String(analyticCurves.reduce((sum,item)=>sum+item.geometry.drawRange.count/2,0));
  }
  let frame=0,lastTime=performance.now(),lastSurfaceRequest=-Infinity,requestedEpoch=-1,lastChunkLimited=false;function render(time=performance.now()){
   const dt=(time-lastTime)/1000;lastTime=time;frame=requestAnimationFrame(render);if(!el.clientWidth||!el.clientHeight)return;
   if(mode==='orbit'){controls.update();if(controls.target.lengthSq()>0)panOrbit(rig.orbit,controls.target);controls.target.set(0,0,0);}else flight.update(dt);
   if(!camera.position.toArray().every(Number.isFinite))camera.position.copy(lastPositions[mode]);else lastPositions[mode].copy(camera.position);
   const renderView=updateView(),distance=renderView.distance,plan=planSurface(renderView);updateCurve(time);if(mode==='orbit'&&plan&&dynamicObjects.length){
    // Navigation epochs invalidate publication, not already installed geometry.
    const geometryKey=(key:string)=>key.slice(0,key.lastIndexOf('/'));
    if(!displayed||geometryKey(plan.key)!==geometryKey(displayed.plan.key))stream.request(plan);
   }else if(mode==='spectator'&&plan&&legacyObjects.length&&(requestedEpoch!==epoch||time-lastSurfaceRequest>=200)){legacyStream.request(plan);lastSurfaceRequest=time;requestedEpoch=epoch;}commitSurfaces();
   if(mode==='spectator'&&pendingLegacy){const {frames,plan:readyPlan}=pendingLegacy;pendingLegacy=null;if(readyPlan.epoch===epoch){const previous=surfaces.filter(s=>s.spectatorOnly);for(const data of frames){addFrame(legacyObjects.find(o=>o.id===data.id)!,data,true);legacyReady.add(data.id);}previous.forEach(removeSurface);appearance.current(themeRef.current);}}
   chunks.setActive(mode==='spectator');if(mode==='spectator')chunks.update(renderView,camera);
   if(previousChunks){previousChunks.setActive(mode==='spectator');if(mode==='spectator')previousChunks.update(renderView,camera);if(chunks.covered){previousChunks.dispose();previousChunks=null;}}
   for(const surface of surfaces){const visible=surface.spectatorOnly?mode==='spectator':mode==='orbit'||(chunkIds.has(surface.object.id)?!(chunks.covered||previousChunks?.covered):!legacyReady.has(surface.object.id));surface.mesh.visible=visible;if(surface.wireMesh)surface.wireMesh.visible=visible;surface.mathGrid?.update(renderView.distance*2*Math.tan(camera.getEffectiveFOV()*Math.PI/360)/el.clientHeight,themeRef.current.tokens.graphCurve,themeRef.current.id==='minimal'?.12:.16);}
   const chunkLimited=mode==='spectator'&&chunks.stats.limited;if(chunkLimited!==lastChunkLimited){lastChunkLimited=chunkLimited;setPrecisionLimited(chunkLimited);}
   if(mode==='spectator')el.dataset.precisionLimited=String(chunkLimited);el.dataset.chunkCoarse=String(chunks.stats.coarse);
   el.dataset.chunkWanted=String(chunks.stats.wanted);el.dataset.chunkReady=String(chunks.stats.ready);el.dataset.chunkComputed=String(chunks.stats.computed);el.dataset.chunkHits=String(chunks.stats.hits);el.dataset.chunkUploads=String(chunks.stats.uploads);el.dataset.chunkResident=String(chunks.stats.resident);el.dataset.chunkBytes=String(chunks.stats.bytes);el.dataset.chunkPending=String(chunks.stats.pending);el.dataset.chunkCenter=chunks.stats.center;el.dataset.chunkCovered=String(chunks.covered);el.dataset.chunkLimited=String(chunkLimited);
   el.dataset.cameraDistance=String(distance);el.dataset.navigationMode=mode;el.dataset.cameraPosition=camera.position.toArray().join(',');el.dataset.cameraDirection=camera.getWorldDirection(lookDirection).toArray().join(',');el.dataset.cameraZoom=String(camera.zoom);el.dataset.orbitTarget=controls.target.toArray().join(',');el.dataset.navigationEpoch=String(epoch);el.dataset.flightSpeedScale=String(rig.speedScale);el.dataset.flightMoving=String(flight.moving);el.dataset.coordinatePlanes=planesRef.current.map(Number).join('');el.dataset.planeTriangles=String(coordinatePlanes.update(camera,distance,el.clientHeight,planesRef.current));el.dataset.depthRatio=String(camera.far/camera.near);
   inverse.copy(camera.quaternion).invert();indicators.forEach((g,i)=>{projected.copy(directions[i]).applyQuaternion(inverse);g.querySelector('line')?.setAttribute('x2',String(30+projected.x*21));g.querySelector('line')?.setAttribute('y2',String(30-projected.y*21));g.querySelector('text')?.setAttribute('x',String(30+projected.x*28));g.querySelector('text')?.setAttribute('y',String(33-projected.y*28));});
   if(worldAxes.current)updateSpatialAxes(worldAxes.current,camera,distance,el.clientWidth,el.clientHeight);renderer.render(scene,camera);el.dataset.gpuGeometries=String(renderer.info.memory.geometries);el.dataset.drawCalls=String(renderer.info.render.calls);el.dataset.drawnTriangles=String(renderer.info.render.triangles);el.dataset.drawnPoints=String(renderer.info.render.points);
  }render();
  return()=>{refreshParameters.current=()=>{};appearance.current=()=>{};savedRig.current=rig.snapshot();cancelAnimationFrame(frame);navigation.current={setMode:()=>{},hold:()=>{},release:()=>{}};flight.dispose();chunks.dispose();previousChunks?.dispose();coordinatePlanes.dispose();stream.dispose();legacyStream.dispose();pending=null;pendingLegacy=null;[...surfaces].forEach(removeSurface);ro.disconnect();controls.dispose();resources.forEach(r=>r.dispose());renderer.dispose();renderer.domElement.remove();};
 },[sceneKey,grid,showAxes,analysisKey]);
 useEffect(()=>refreshParameters.current(objects),[objects]);
 useEffect(()=>appearance.current(theme),[theme]);
 return <div className="surface-wrap" data-navigation={navigationMode}><div ref={host} className="surface-canvas" aria-label="本页函数的真实三维曲面" data-surface-count={objects.filter(o=>o.visible).length}/><SurfaceNavigation mode={navigationMode} onMode={next=>{navigation.current.setMode(next);setNavigationMode(next);}} planes={planes} onPlanes={setPlanes} runtime={navigation} onReset={axis=>reset.current(axis)}/><SpatialAxes ref={worldAxes} visible={showAxes} theme={theme.id}/>{precisionLimited&&<LiquidGlassLabel className="surface-runtime-note surface-precision-note" role="status">当前区域的细节超出渲染精度，请靠近{navigationMode==='orbit'?'或放大':''}观察。</LiquidGlassLabel>}{error&&<div className="webgl-error">{error}</div>}{note&&<LiquidGlassLabel className="surface-runtime-note" role="note">{note}</LiquidGlassLabel>}<svg ref={gizmo} className="view-axis direction-gizmo" viewBox="0 0 60 60" aria-label="随相机更新的 XYZ 方向">{['X','Y','Z'].map((a,i)=><g key={a} style={{'--axis-color':spatialAxisColors(theme.id)[i]} as import('react').CSSProperties}><line x1="30" y1="30" x2="30" y2="30" stroke="currentColor"/><text x="30" y="30" fill="currentColor" textAnchor="middle" fontSize="10">{a}</text></g>)}</svg></div>;
}

