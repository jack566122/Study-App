import {Color,type MeshStandardMaterial} from 'three';
// A mathematical XY grid, independent of triangulation density. Showing every
// adaptive triangle edge creates dark bands and moire around refined peaks.
// Derivatives keep the grid about one screen pixel wide and suppress lines
// whose spacing is no longer resolvable. No extra geometry or draw call.
export function surfaceGrid(material:MeshStandardMaterial){
 const step={value:1},color={value:new Color()},opacity={value:.12};
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{surfaceGridStep:step,surfaceGridColor:color,surfaceGridOpacity:opacity});
  shader.vertexShader='varying vec2 surfaceGridXY;\nuniform float surfaceGridStep;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nsurfaceGridXY = position.xy + mod(modelMatrix[3].xy, vec2(surfaceGridStep));');
  shader.fragmentShader='varying vec2 surfaceGridXY;\nuniform float surfaceGridStep;\nuniform vec3 surfaceGridColor;\nuniform float surfaceGridOpacity;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
   vec2 grid = surfaceGridXY / surfaceGridStep;
   vec2 derivative = max(fwidth(grid), vec2(0.000001));
   vec2 edge = abs(fract(grid - 0.5) - 0.5) / derivative;
   vec2 visible = (vec2(1.0) - smoothstep(vec2(0.10), vec2(0.45), derivative)) * (vec2(1.0) - smoothstep(vec2(0.0), vec2(1.0), edge));
   diffuseColor.rgb = mix(diffuseColor.rgb, surfaceGridColor, max(visible.x, visible.y) * surfaceGridOpacity);
  `);
 };
 material.customProgramCacheKey=()=> 'mathspace-height-grid-v1';
 return {update(pixelSize:number,hex:string,alpha:number){
  const desired=Math.max(1e-20,pixelSize*65),power=10**Math.floor(Math.log10(desired)),fraction=desired/power;
  step.value=(fraction<2?2:fraction<5?5:10)*power;
  color.value.set(hex);opacity.value=alpha;
 }};
}
