import type {MathObject} from './model';
import {compilePlot} from './plotRuntime';
import {sampleChunk,chunkPhases,type ChunkData,type ChunkSpec} from './spectatorChunkData';

// One immutable definition snapshot per stream; camera motion only changes
// priorities. Completed offscreen work remains useful on the return journey.
export class ChunkStream{
 readonly cache=new Map<string,ChunkData>();
 readonly stats={hits:0,computed:0,bytes:0,entries:0,errors:0};
 private worker:Worker|null=null;private alive=true;private serial=0;
 private running:{id:number;spec:ChunkSpec}|null=null;private queue:ChunkSpec[]=[];
 private wanted=new Set<string>();private failed=new Set<string>();private timer:ReturnType<typeof setTimeout>|undefined;
 private definitions:Map<string,MathObject>;private options:{maxBytes:number;maxEntries:number};
 private plots=new Map<string,ReturnType<typeof compilePlot>>();
 private phases=new Map<string,ReturnType<typeof chunkPhases>>();
 constructor(objects:MathObject[],options={maxBytes:24*1024*1024,maxEntries:192}){
  this.definitions=new Map(objects.map(o=>[o.id,structuredClone(o)]));this.options=options;
  try{this.worker=new Worker(new URL('./spectatorChunks.worker.ts',import.meta.url),{type:'module'});this.worker.onmessage=e=>this.complete(e.data.id,e.data.result,e.data.error);this.worker.onerror=e=>{e.preventDefault();this.worker?.terminate();this.worker=null;if(this.running)this.fallback(this.running);};}catch{this.worker=null;}
 }
 want(specs:ChunkSpec[]){
  if(!this.alive)return;this.wanted=new Set(specs.map(s=>s.key));
  const unique=new Set<string>();this.queue=[];
  for(const spec of specs){if(unique.has(spec.key))continue;unique.add(spec.key);if(this.cache.has(spec.key)){this.stats.hits++;continue;}if(spec.key!==this.running?.spec.key&&!this.failed.has(spec.key))this.queue.push(spec);}
  this.pump();
 }
 get(key:string){const data=this.cache.get(key);if(data){this.cache.delete(key);this.cache.set(key,data);}return data;}
 get pending(){return this.queue.length+Number(Boolean(this.running));}
 private pump(){
  if(!this.alive||this.running)return;const spec=this.queue.shift();if(!spec)return;const object=this.definitions.get(spec.objectId);if(!object){this.pump();return;}
  this.running={id:++this.serial,spec};if(this.worker)this.worker.postMessage({...this.running,object});else this.fallback(this.running);
 }
 private fallback(job:{id:number;spec:ChunkSpec}){
  this.timer=setTimeout(()=>{if(!this.alive)return;try{let plot=this.plots.get(job.spec.objectId);if(!plot){const object=this.definitions.get(job.spec.objectId)!;plot=compilePlot(object,'3d');this.plots.set(job.spec.objectId,plot);this.phases.set(job.spec.objectId,chunkPhases(plot,object.parameters));}this.complete(job.id,sampleChunk(plot,job.spec,this.phases.get(job.spec.objectId)));}catch(e){this.complete(job.id,undefined,(e as Error).message);}},0);
 }
 private complete(id:number,result?:ChunkData,error?:string){
  if(!this.alive||this.running?.id!==id)return;
  const key=this.running.spec.key;
  if(result&&result.key===key){this.cache.set(key,result);this.stats.computed++;this.stats.bytes+=result.bytes;}
  else{this.stats.errors++;this.failed.add(key);if(this.failed.size>192)this.failed.delete(this.failed.values().next().value!);void error;}
  this.running=null;this.trim();this.pump();
 }
 private trim(){
  while(this.cache.size>this.options.maxEntries||this.stats.bytes>this.options.maxBytes){
   const key=[...this.cache.keys()].find(k=>!this.wanted.has(k))??this.cache.keys().next().value;
   if(key===undefined)break;this.stats.bytes-=this.cache.get(key)!.bytes;this.cache.delete(key);
  }this.stats.entries=this.cache.size;
 }
 dispose(){this.alive=false;this.worker?.terminate();clearTimeout(this.timer);this.queue=[];this.cache.clear();this.plots.clear();}
}
