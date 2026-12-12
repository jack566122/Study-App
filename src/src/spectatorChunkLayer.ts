import * as THREE from 'three';
import type {MathObject} from './model';
import type {SurfaceView} from './surfaceLod';
import type {Theme} from './theme';
import {functionColor} from './functionColor';
import {ChunkStream} from './spectatorChunkStream';
import {CHUNK_SIZE,chunkSpec,chunkPositions,type ChunkData,type ChunkSpec} from './spectatorChunkData';
import {surfaceGrid} from './surfaceGridMaterial';

type Resident={data:ChunkData;mesh:THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;bytes:number;lod:number;variants:THREE.BufferGeometry[];bounds:THREE.Box3;renderZ:number};
export class SpectatorChunkLayer{
 readonly group=new THREE.Group();
 readonly stats={wanted:0,ready:0,computed:0,hits:0,uploads:0,resident:0,bytes:0,pending:0,limited:false,center:'',coarse:0};
 covered=false;private active=false;private planKey='';private desired:ChunkSpec[]=[];private core:string[]=[];private retained=new Set<string>();
 private stream:ChunkStream|null=null;private resident=new Map<string,Resident>();
 private materials=new Map<string,{face:THREE.MeshStandardMaterial;mathGrid:ReturnType<typeof surfaceGrid>|null}>();
 private objectMap:Map<string,MathObject>;private theme:Theme;
 private frustum=new THREE.Frustum();private matrix=new THREE.Matrix4();
 private renderZ=0;
 constructor(private scene:THREE.Scene,private objects:MathObject[],private grid:boolean,theme:Theme,private mobile:boolean){
  this.objectMap=new Map(objects.map(o=>[o.id,o]));this.theme=theme;this.group.visible=false;scene.add(this.group);
 }
 setActive(active:boolean){if(this.active===active)return;this.active=active;if(!active){this.group.visible=false;this.stream?.want([]);}else this.planKey='';}
 update(view:SurfaceView,camera:THREE.PerspectiveCamera){
  if(!this.active||!this.objects.length)return;
  this.renderZ=Math.round(camera.position.z/256)*256;
  this.stream??=new ChunkStream(this.objects,{maxBytes:(this.mobile?16:24)*1024*1024,maxEntries:this.mobile?160:240});
  const cx=Math.floor(view.target[0]/CHUNK_SIZE),cy=Math.floor(view.target[1]/CHUNK_SIZE),ex=Math.floor(camera.position.x/CHUNK_SIZE),ey=Math.floor(camera.position.y/CHUNK_SIZE);
  const anchors=new Map<string,[number,number]>();
  for(const [x,y] of view.surfaceHits??[]){const i=Math.floor(x/CHUNK_SIZE),j=Math.floor(y/CHUNK_SIZE);if(i!==cx||j!==cy)anchors.set(`${i}/${j}`,[i,j]);}
  const radius=Math.min(this.mobile?2:3,Math.max(2,Math.ceil(view.distance*Math.tan(camera.getEffectiveFOV()*Math.PI/360)/CHUNK_SIZE)));
  const nearEye=Math.max(Math.abs(ex-cx),Math.abs(ey-cy))<=radius+1;
  const key=[cx,cy,nearEye?ex:'',nearEye?ey:'',radius,[...anchors.keys()].sort().join(':')].join('/');
  if(key!==this.planKey){
   this.planKey=key;this.retained=new Set([...this.resident].filter(([,r])=>r.mesh.visible).map(([key])=>key));
   const tiles=new Map<string,{x:number;y:number;priority:number}>();
   const add=(x:number,y:number,priority:number)=>{const k=`${x}/${y}`;if(priority<(tiles.get(k)?.priority??Infinity))tiles.set(k,{x,y,priority});};
   for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++)add(cx+i,cy+j,Math.hypot(i,j));
   if(nearEye)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)add(ex+i,ey+j,1+Math.hypot(i,j));
   // Rays near the edges can see a different part of an open surface than
   // the center. Load those intersections within the same tile budget.
   for(const [x,y] of anchors.values())for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)add(x+i,y+j,2+Math.hypot(i,j));
   const budget=Math.max(this.objects.length,this.mobile?25:49),perObject=Math.max(1,Math.floor(budget/this.objects.length));
   const order=[...tiles.values()].sort((a,b)=>a.priority-b.priority).slice(0,perObject);
   this.desired=order.flatMap(t=>this.objects.map(o=>chunkSpec(o.id,t.x,t.y)));
   this.core=order.filter(t=>Math.abs(t.x-cx)<=1&&Math.abs(t.y-cy)<=1).flatMap(t=>this.objects.map(o=>chunkSpec(o.id,t.x,t.y).key));
   this.stream.want(this.desired);this.stats.center=`${cx*CHUNK_SIZE},${cy*CHUNK_SIZE}`;
  }
  // Only install a small number of prepared tiles per frame. Existing tiles
  // stay allocated across movement and are reused directly on backtracking.
  const started=performance.now(),wanted=new Set(this.desired.map(s=>s.key));let installs=0,ready=0;
  for(const spec of this.desired){
   if(this.resident.has(spec.key)){ready++;continue;}
   if(installs>=2||performance.now()-started>1.5)continue;
   const data=this.stream.get(spec.key);if(!data)continue;this.install(data);installs++;ready++;
  }
  if(this.core.length>0&&this.core.every(k=>this.resident.has(k))){this.covered=true;if(view.surfaceHits?.length!==0)this.retained.clear();}
  // Once first coverage exists, never hide the whole layer while crossing a tile.
  if(this.covered)this.group.visible=true;
  camera.updateMatrixWorld();this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const [key,r] of this.resident)if((wanted.has(key)||this.retained.has(key))&&r.renderZ!==this.renderZ)this.rebase(r);
  this.group.updateMatrixWorld(true);let limited=false,changes=0,coarse=0;
  const pixels=view.height/(2*Math.tan(camera.getEffectiveFOV()*Math.PI/360));
  for(const [k,r] of this.resident){
   r.mesh.visible=(wanted.has(k)||this.retained.has(k))&&r.data.indices.length>0&&this.frustum.intersectsBox(r.bounds);
   if(!r.mesh.visible)this.retained.delete(k);

   if(r.mesh.visible){
    const distance=Math.max(camera.near,r.bounds.distanceToPoint(camera.position)),error=r.data.coarseError*pixels/distance;
    const lod=distance>CHUNK_SIZE*2&&Number.isFinite(error)&&error<(r.lod?1.5:.75)?1:0;
    if(lod!==r.lod&&changes<2&&performance.now()-started<1.5){this.setLod(r,lod);changes++;}
    if(r.lod)coarse++;
    if(r.data.error*pixels/distance>3)limited=true;
   }
   if(wanted.has(k)&&r.data.limited>0)limited=true;
  }
  this.trim(wanted);
  for(const m of this.materials.values())m.mathGrid?.update(view.distance*2*Math.tan(camera.getEffectiveFOV()*Math.PI/360)/view.height,this.theme.tokens.graphCurve,this.theme.id==='minimal'?.12:.16);
  const s=this.stream.stats;Object.assign(this.stats,{wanted:this.desired.length,ready,computed:s.computed,hits:s.hits,resident:this.resident.size,pending:this.stream.pending,limited:limited||s.errors>0,coarse});
 }
 private material(id:string){
  let m=this.materials.get(id);if(!m){const face=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.56,metalness:.03,depthTest:true,depthWrite:true,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:1});m={face,mathGrid:this.grid?surfaceGrid(face):null};this.materials.set(id,m);}return m;
 }
 private install(data:ChunkData){
  const geometry=new THREE.BufferGeometry(),index=[new THREE.BufferAttribute(data.indices,1),new THREE.BufferAttribute(data.coarseIndices,1)];geometry.setAttribute('position',new THREE.BufferAttribute(chunkPositions(data,this.renderZ),3));geometry.setAttribute('normal',new THREE.BufferAttribute(data.normals,3));geometry.setAttribute('color',new THREE.BufferAttribute(new Float32Array(data.positions.length),3));geometry.setIndex(index[0]);geometry.computeBoundingSphere();geometry.computeBoundingBox();
  const materials=this.material(data.objectId),mesh=new THREE.Mesh(geometry,materials.face);mesh.position.set(data.origin[0],data.origin[1],this.renderZ);this.group.add(mesh);
  const coarseGeometry=new THREE.BufferGeometry();for(const [name,attribute] of Object.entries(geometry.attributes))coarseGeometry.setAttribute(name,attribute);coarseGeometry.setIndex(index[1]);coarseGeometry.boundingSphere=geometry.boundingSphere!.clone();coarseGeometry.boundingBox=geometry.boundingBox!.clone();
  const r:Resident={data,mesh,bytes:data.bytes+data.positions.byteLength*2,lod:0,variants:[geometry,coarseGeometry],bounds:geometry.boundingBox!.clone().translate(mesh.position),renderZ:this.renderZ};this.resident.set(data.key,r);this.color(r);this.stats.uploads++;this.stats.bytes+=r.bytes;
 }
 private setLod(r:Resident,lod:number){
  r.mesh.geometry=r.variants[lod];r.lod=lod;

 }
 private rebase(r:Resident){
  const geometry=r.variants[0],attribute=geometry.getAttribute('position') as THREE.BufferAttribute;chunkPositions(r.data,this.renderZ,attribute.array as Float32Array);attribute.needsUpdate=true;r.mesh.position.z=this.renderZ;r.renderZ=this.renderZ;
  geometry.computeBoundingBox();geometry.computeBoundingSphere();r.variants[1].boundingBox=geometry.boundingBox!.clone();r.variants[1].boundingSphere=geometry.boundingSphere!.clone();r.bounds.copy(geometry.boundingBox!).translate(r.mesh.position);
 }
 private color(r:Resident){
  const theme=this.theme,object=this.objectMap.get(r.data.objectId)!,ui=theme.tokens,base=new THREE.Color(object.hue!==undefined?functionColor(object,theme):object.color==='#587bea'?ui.graphSurfaceMaterial:object.color),highlight=new THREE.Color(ui.graphSurfaceHighlight),white=new THREE.Color('#fff'),color=new THREE.Color(),a=r.mesh.geometry.getAttribute('color');
  for(let i=0;i<a.count;i++){const z=r.data.heights[i],amount=Math.max(0,Math.min(1,(z+2)/6));color.copy(base);if(theme.id==='minimal'){if(object.color!=='#587bea')color.lerp(white,.48);color.lerp(highlight,amount*.32);}else color.lerp(highlight,amount*(theme.id==='cyber'?.72:.6));a.setXYZ(i,color.r,color.g,color.b);}a.needsUpdate=true;
  const m=this.material(r.data.objectId);m.face.roughness=theme.id==='jelly'?.32:theme.id==='cyber'?.38:.56;m.face.emissive.set(theme.id==='cyber'?ui.graphSurfaceMaterial:'#000');m.face.emissiveIntensity=theme.id==='cyber'?.28:0;
 }
 setTheme(theme:Theme){this.theme=theme;for(const r of this.resident.values())this.color(r);}
 private trim(wanted:Set<string>){
  const max=this.mobile?96:144,bytes=(this.mobile?16:24)*1024*1024;
  while(this.resident.size>max||this.stats.bytes>bytes){const keys=[...this.resident.keys()],key=keys.find(k=>!wanted.has(k)&&!this.retained.has(k))??keys.find(k=>!wanted.has(k));if(key===undefined)break;this.remove(key);}
 }
 private remove(key:string){const r=this.resident.get(key)!;this.group.remove(r.mesh);for(const geometry of r.variants)geometry.dispose();this.stats.bytes-=r.bytes;this.resident.delete(key);}
 dispose(){this.stream?.dispose();for(const key of [...this.resident.keys()])this.remove(key);for(const m of this.materials.values()){m.face.dispose();}this.scene.remove(this.group);}
}
