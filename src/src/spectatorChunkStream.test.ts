import {it,expect,vi} from 'vitest';
import {ChunkStream} from './spectatorChunkStream';
import {chunkSpec,type ChunkData} from './spectatorChunkData';
const object={id:'f',name:'f',expression:'sin(x)',color:'#587bea',visible:true};
const data=(key:ReturnType<typeof chunkSpec>):ChunkData=>({...key,origin:[0,0,0],heights:new Float64Array(3),positions:new Float32Array(9),normals:new Float32Array(9),indices:new Uint16Array([0,1,2]),coarseIndices:new Uint16Array(),coarseError:0,error:0,limited:0,minZ:0,maxZ:1,bytes:78});
it('deduplicates pending work and reuses backtracking tiles without sampling',()=>{
 let worker:any;class FakeWorker{onmessage:any;onerror:any;sent:any[]=[];postMessage(x:any){this.sent.push(x);}terminate(){}}vi.stubGlobal('Worker',class extends FakeWorker{constructor(){super();worker=this;}});
 const stream=new ChunkStream([object],{maxBytes:1000,maxEntries:8});const a=chunkSpec('f',0,0),b=chunkSpec('f',1,0);
 try{stream.want([a,b]);stream.want([a,b]);expect(worker.sent).toHaveLength(1);worker.onmessage({data:{id:worker.sent[0].id,result:data(a)}});expect(worker.sent).toHaveLength(2);worker.onmessage({data:{id:worker.sent[1].id,result:data(b)}});stream.want([b]);stream.want([a,b]);expect(worker.sent).toHaveLength(2);expect(stream.get(a.key)).toBeDefined();expect(stream.stats.hits).toBeGreaterThan(0);}finally{stream.dispose();vi.unstubAllGlobals();}
});
it('keeps useful in-flight results but discards obsolete pending requests and bounds cache bytes',()=>{
 let worker:any;vi.stubGlobal('Worker',class{onmessage:any;onerror:any;sent:any[]=[];constructor(){worker=this;}postMessage(x:any){this.sent.push(x);}terminate(){}});
 const stream=new ChunkStream([object],{maxBytes:160,maxEntries:2});const a=chunkSpec('f',0,0),b=chunkSpec('f',1,0),c=chunkSpec('f',2,0);
 try{stream.want([a,b]);stream.want([c]);worker.onmessage({data:{id:worker.sent[0].id,result:data(a)}});expect(worker.sent[1].spec.key).toBe(c.key);worker.onmessage({data:{id:worker.sent[1].id,result:data(c)}});expect(stream.get(a.key)).toBeDefined();stream.want([b]);worker.onmessage({data:{id:worker.sent[2].id,result:data(b)}});expect(stream.stats.bytes).toBeLessThanOrEqual(160);expect(stream.stats.entries).toBeLessThanOrEqual(2);}finally{stream.dispose();vi.unstubAllGlobals();}
});
it('ignores completions after disposal and never republishes an old definition',()=>{
 let worker:any;vi.stubGlobal('Worker',class{onmessage:any;onerror:any;sent:any[]=[];constructor(){worker=this;}postMessage(x:any){this.sent.push(x);}terminate(){}});
 const stream=new ChunkStream([object]),a=chunkSpec('f',0,0);stream.want([a]);const job=worker.sent[0];stream.dispose();worker.onmessage({data:{id:job.id,result:data(a)}});expect(stream.cache.size).toBe(0);expect(stream.stats.computed).toBe(0);vi.unstubAllGlobals();
});
