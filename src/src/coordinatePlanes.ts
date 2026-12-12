import * as THREE from 'three';
import {coordinatePlanePatches,gridPhase,planeDefinitions,planePaintOrder,type PlaneMask} from './coordinatePlaneModel';
import {spatialAxisColors} from './spatialAxes';
import {gridStep} from './viewport';
import type {Theme} from './theme';
const vertexShader=`
varying vec2 vGrid;
varying float vDepth;
uniform vec2 gridScale;
uniform vec2 gridOffset;
void main(){vGrid=uv*gridScale+gridOffset;vec4 viewPoint=modelViewMatrix*vec4(position,1.0);vDepth=-viewPoint.z;gl_Position=projectionMatrix*viewPoint;}`;
const fragmentShader=`
varying vec2 vGrid;
varying float vDepth;
uniform vec3 tint;
uniform float opacity;
uniform float farDistance;
uniform float gridStrength;
void main(){
 vec2 derivative=max(fwidth(vGrid),vec2(0.00001));
 vec2 cell=abs(fract(vGrid-0.5)-0.5)/derivative;
 float line=1.0-min(1.0,min(cell.x,cell.y));
 float resolved=1.0-smoothstep(0.3,1.0,max(derivative.x,derivative.y));
 float fade=1.0-smoothstep(farDistance*0.65,farDistance*0.95,vDepth);
 gl_FragColor=vec4(tint,(opacity+line*resolved*gridStrength)*fade);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export function createCoordinatePlanes(scene:THREE.Scene,grid=true){
 const geometries=[0,1,2].map(axis=>{
  const g=new THREE.BufferGeometry(),tangent=[0,1,2].filter(i=>i!==axis),positions:number[]=[];
  for(const [a,b] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]){const p=[0,0,0];p[tangent[0]]=a;p[tangent[1]]=b;positions.push(...p);}
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));g.setIndex([0,1,2,0,2,3]);return g;
 });
 const patches=planeDefinitions.map(def=>{
  const material=new THREE.ShaderMaterial({uniforms:{gridScale:{value:new THREE.Vector2(1,1)},gridOffset:{value:new THREE.Vector2()},tint:{value:new THREE.Color()},opacity:{value:.035},farDistance:{value:100},gridStrength:{value:grid?.045:0}},vertexShader,fragmentShader,transparent:true,depthTest:true,depthWrite:false,side:THREE.DoubleSide});
  material.forceSinglePass=true;
  const mesh=new THREE.Mesh(geometries[def.axis],material);mesh.visible=false;mesh.frustumCulled=false;scene.add(mesh);return {def,mesh,material};
 });
 let geometryKey='',lastTheme='';
 return {
  setTheme(theme:Theme){if(lastTheme===theme.id)return;lastTheme=theme.id;const colors=spatialAxisColors(theme.id);for(const {def,material} of patches){material.uniforms.tint.value.set(colors[def.axis]);material.uniforms.opacity.value=theme.id==='cyber'?.05:.035;}},
  update(camera:THREE.PerspectiveCamera,scale:number,height:number,enabled:PlaneMask){
   if(!enabled.some(Boolean)){for(const {mesh} of patches)mesh.visible=false;return 0;}
   const order=planePaintOrder(camera.position.toArray()),step=gridStep(height/(2*scale*Math.tan(camera.getEffectiveFOV()*Math.PI/360))),plan=coordinatePlanePatches(camera.position.toArray(),camera.far,camera.aspect);
   const key=JSON.stringify(plan)+`/${step}`;
   const dirty=geometryKey!==key;geometryKey=key;
   let triangles=0;
   for(const {def,mesh,material} of patches){
    const patch=plan.find(p=>p.id===def.id);mesh.visible=enabled[def.axis]&&Boolean(patch);mesh.renderOrder=100+order.indexOf(def.id);material.uniforms.farDistance.value=camera.far;
    if(mesh.visible)triangles+=2;
    if(!patch||!dirty)continue;
    mesh.position.fromArray(patch.center);mesh.scale.set(1,1,1);const axes=[0,1,2].filter(i=>i!==def.axis);mesh.scale.setComponent(axes[0],patch.size[0]);mesh.scale.setComponent(axes[1],patch.size[1]);
    material.uniforms.gridScale.value.set(patch.size[0]/step,patch.size[1]/step);material.uniforms.gridOffset.value.set(gridPhase(patch.lower[0],step),gridPhase(patch.lower[1],step));
   }
   return triangles;
  },
  dispose(){for(const {mesh,material} of patches){scene.remove(mesh);material.dispose();}geometries.forEach(g=>g.dispose());}
 };
}
