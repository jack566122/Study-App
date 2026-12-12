import {it,expect} from 'vitest';
import {compilePlot} from './plotRuntime';
import {chunkSpec,sampleChunk,chunkPhases,chunkPositions} from './spectatorChunkData';
import {PerspectiveCamera,Vector3} from 'three';
import {spectatorChunkView} from './spectatorChunkView';
import {quadraticVerticalAxis} from './equationGeometry';
const obj=(expression:string)=>({id:'f',name:'f',expression,color:'#587bea',visible:true});
it('keeps no-hit spectator coverage near the camera rather than a distant fallback',()=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.up.set(0,0,1);c.position.set(50,24,8);c.lookAt(42,34,0);const before=c.position.toArray();
 const view=spectatorChunkView(c,[compilePlot(obj('x^2+y^2'),'3d')],15,{width:800,height:800},false,1);
 expect(Math.hypot(view.target[0]-50,view.target[1]-24)).toBeLessThan(48);expect(c.position.toArray()).toEqual(before);expect(c.far/c.near).toBeLessThan(1000);
});
it('keeps a real distant paraboloid hit when flying backward and zooming out',()=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.up.set(0,0,1);c.position.set(60,-75,60);c.lookAt(0,0,0);c.zoom=.22;c.updateProjectionMatrix();
 const plot=compilePlot(obj('z=x^2+y^2'),'3d'),view=spectatorChunkView(c,[plot],15,{width:800,height:800},true,1);
 expect(Math.hypot(view.target[0],view.target[1])).toBeLessThan(10);
 expect(Math.abs(plot.residual(...view.target))).toBeLessThan(.01);expect(view.distance).toBeGreaterThan(90);
 expect(c.position.toArray()).toEqual([60,-75,60]);
});
it('finds an open surface visible below the center sightline',()=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.up.set(0,0,1);c.position.set(70,0,20);c.lookAt(60,0,20);c.zoom=.35;c.updateProjectionMatrix();
 const view=spectatorChunkView(c,[compilePlot(obj('z=0'),'3d')],15,{width:800,height:800},false,1);
 expect(Math.abs(view.target[2])).toBeLessThan(.01);
 expect(view.target[0]).toBeLessThan(50);
});
it('finds a narrow distant paraboloid between the screen sample rays',()=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.up.set(0,0,1);c.position.set(60,-75,60);c.lookAt(0,0,0);
 const direction=c.getWorldDirection(new Vector3()).applyAxisAngle(new Vector3(0,0,1),-.2);
 c.lookAt(c.position.clone().add(direction));c.zoom=.22;c.updateProjectionMatrix();
 const plot=compilePlot(obj('x^2+y^2'),'3d'),axis=quadraticVerticalAxis(plot.source)!;
 const view=spectatorChunkView(c,[plot],15,{width:800,height:800},true,1,[axis]);
 expect(Math.hypot(view.target[0],view.target[1])).toBeLessThan(12);
 expect(Math.abs(plot.residual(...view.target))).toBeLessThan(.01);
});
it.each([-20,-100])('retains an actual implicit hit in a mixed scene at Y=%s',cameraY=>{
 const c=new PerspectiveCamera(38,1,.1,100);c.up.set(0,0,1);c.position.set(0,cameraY,0);c.lookAt(0,0,0);
 const view=spectatorChunkView(c,[compilePlot(obj('1000'),'3d'),compilePlot(obj('x^2+y^2+z^2=1'),'3d')],20,{width:800,height:800},false,1);
 expect(Math.abs(view.target[1])).toBeLessThan(2);
});
it.each(['exp(x)+sin(y)','x^4+sin(y)'])('encodes cross-origin boundary heights identically for %s',expression=>{
 const plot=compilePlot(obj(expression),'3d'),a=sampleChunk(plot,chunkSpec('f',0,0)),b=sampleChunk(plot,chunkSpec('f',1,0));expect(a.origin[2]).not.toBe(b.origin[2]);
 for(const renderZ of [0,3072,1e6]){const ap=chunkPositions(a,renderZ),bp=chunkPositions(b,renderZ);for(let j=0;j<=32;j++)expect(ap[(j*33+32)*3+2]).toBe(bp[(j*33)*3+2]);}
});
it('uses immutable world tile coordinates with matching boundary positions and normals',()=>{
 const plot=compilePlot(obj('sin(x)+cos(y)'),'3d'),a=sampleChunk(plot,chunkSpec('f',0,0)),b=sampleChunk(plot,chunkSpec('f',1,0));
 const edge=(c:typeof a,x:number)=>{const out=new Map<string,string>();for(let i=0;i<c.positions.length;i+=3){const p=[c.positions[i]+c.origin[0],c.positions[i+1]+c.origin[1],c.positions[i+2]+c.origin[2]];if(p[0]===x)out.set(p.map(v=>v.toFixed(5)).join(','),Array.from(c.normals.slice(i,i+3)).map(v=>v.toFixed(5)).join(','));}return out;};
 expect(edge(a,8).size).toBe(33);expect(edge(a,8)).toEqual(edge(b,8));expect(a.indices.length).toBeGreaterThan(0);
});
it('evaluates actual mathematical coordinates before GPU conversion at remote locations',()=>{
 const plot=compilePlot(obj('sin(x)+cos(y)'),'3d'),c=sampleChunk(plot,chunkSpec('f',125000,250000));
 expect(c.origin[0]).toBe(1e6);expect(c.indices.length).toBeGreaterThan(0);
 for(let i=0;i<c.positions.length;i+=3)expect(c.positions[i+2]+c.origin[2]).toBeCloseTo(plot.value(c.positions[i]+c.origin[0],c.positions[i+1]+c.origin[1]),4);
});
it('does not bridge undefined domains or a reciprocal pole',()=>{
 for(const expression of ['sqrt(x-.1)','1/(x-.1)']){const c=sampleChunk(compilePlot(obj(expression),'3d'),chunkSpec('f',0,0));
  expect(c.indices.length).toBeGreaterThan(0);for(let i=0;i<c.indices.length;i+=3){const xs=Array.from(c.indices.slice(i,i+3),v=>c.positions[v*3]);expect(Math.min(...xs)<.1&&Math.max(...xs)>.1).toBe(false);}
 }
});
it('does not bridge finite step jumps or connect unresolved periodic samples',()=>{
 const stepped=sampleChunk(compilePlot(obj('floor(x-.1)'),'3d'),chunkSpec('f',0,0));
 for(let i=0;i<stepped.indices.length;i+=3){const z=Array.from(stepped.indices.slice(i,i+3),v=>stepped.positions[v*3+2]);expect(new Set(z).size).toBe(1);}
 const o=obj('sin(1000*x)'),plot=compilePlot(o,'3d'),wave=sampleChunk(plot,chunkSpec('f',0,0),chunkPhases(plot));
 expect(wave.indices.length).toBe(0);expect(wave.limited).toBeGreaterThan(0);
});
it('keeps the coarse outer boundary identical to the fine boundary',()=>{
 const p=compilePlot(obj('sin(x)+cos(y)'),'3d'),c=sampleChunk(p,chunkSpec('f',0,0));
 expect(c.coarseIndices.length).toBeLessThan(c.indices.length*.7);expect(c.coarseError).toBeGreaterThan(0);
 const boundary=(indices:Uint16Array)=>new Set([...indices].filter(id=>{const x=c.positions[id*3],y=c.positions[id*3+1];return x===0||x===8||y===0||y===8;}));
 expect(boundary(c.coarseIndices)).toEqual(boundary(c.indices));
 let max=0;for(let i=0;i<c.coarseIndices.length;i+=3){const a=[...c.coarseIndices.slice(i,i+3)],x=a.reduce((s,id)=>s+c.positions[id*3],0)/3,y=a.reduce((s,id)=>s+c.positions[id*3+1],0)/3,z=a.reduce((s,id)=>s+c.positions[id*3+2],0)/3+c.origin[2];max=Math.max(max,Math.abs(z-p.value(x,y)));}expect(max).toBeLessThanOrEqual(c.coarseError);
});
