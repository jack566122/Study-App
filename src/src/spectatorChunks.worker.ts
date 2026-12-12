import {compilePlot} from './plotRuntime';
import {sampleChunk,chunkPhases,type ChunkSpec} from './spectatorChunkData';
import type {MathObject} from './model';
const plots=new Map<string,ReturnType<typeof compilePlot>>();
const phases=new Map<string,ReturnType<typeof chunkPhases>>();
self.onmessage=(event:MessageEvent<{id:number;spec:ChunkSpec;object:MathObject}>)=>{
 const {id,spec,object}=event.data;
 try{let plot=plots.get(object.id);if(!plot){plot=compilePlot(object,'3d');plots.set(object.id,plot);phases.set(object.id,chunkPhases(plot,object.parameters));}const result=sampleChunk(plot,spec,phases.get(object.id));self.postMessage({id,result},{transfer:[result.positions.buffer,result.heights.buffer,result.normals.buffer,result.indices.buffer,result.coarseIndices.buffer]});}
 catch(e){self.postMessage({id,error:(e as Error).message});}
};
