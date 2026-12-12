import {it,expect,vi} from 'vitest';
import {createSurfaceStream} from './surfaceStream';
import {planSurface} from './surfaceLod';
it('rejects stale mode generations while continuing the newest queued render',()=>{
 let worker:any;class FakeWorker{onmessage:any;onerror:any;sent:any[]=[];constructor(){worker=this;}postMessage(job:any){this.sent.push(job);}terminate(){}}
 vi.stubGlobal('Worker',FakeWorker);const publish=vi.fn(),fail=vi.fn(),p=(epoch:number)=>planSurface({target:[0,0,0],radius:60,distance:15,aspect:1,height:800,mobile:false,objects:1,epoch})!;
 const stream=createSurfaceStream([{id:'f',name:'f',expression:'sin(x)',color:'#587bea',visible:true}],publish,fail);
 try{
  stream.request(p(0));stream.request(p(1));stream.request(p(2));const first=worker.sent[0];worker.onmessage({data:{id:first.id,frames:[]}});
  expect(publish).not.toHaveBeenCalled();expect(worker.sent).toHaveLength(2);expect(worker.sent[1].plan.epoch).toBe(2);
  worker.onmessage({data:{id:worker.sent[1].id,frames:[]}});expect(publish).toHaveBeenCalledTimes(1);expect(fail).not.toHaveBeenCalled();
 }finally{stream.dispose();vi.unstubAllGlobals();}
});
it('coalesces parameter snapshots without restarting the worker or publishing obsolete definitions',()=>{
 let worker:any,created=0;class FakeWorker{onmessage:any;onerror:any;sent:any[]=[];constructor(){worker=this;created++;}postMessage(job:any){this.sent.push(job);}terminate(){}}
 vi.stubGlobal('Worker',FakeWorker);
 const object=(a:number)=>({id:'f',name:'f',expression:'a*tan(x+y)',parameters:{a},color:'#587bea',visible:true});
 const p=(epoch:number)=>planSurface({target:[0,0,0],radius:60,distance:15,aspect:1,height:800,mobile:false,objects:1,epoch})!;
 const publish=vi.fn(),stream=createSurfaceStream([object(1)],publish,vi.fn());
 try{
  stream.request(p(0));
  for(let epoch=1;epoch<=10;epoch++){stream.updateObjects([object(epoch+1)]);stream.request(p(epoch));}
  expect(created).toBe(1);expect(worker.sent).toHaveLength(1);
  worker.onmessage({data:{id:worker.sent[0].id,frames:[]}});
  expect(publish).not.toHaveBeenCalled();expect(worker.sent).toHaveLength(2);
  expect(worker.sent[1].objects[0].parameters.a).toBe(11);
  expect(worker.sent[1].plan.epoch).toBe(10);
  worker.onmessage({data:{id:worker.sent[1].id,frames:[]}});
  expect(publish).toHaveBeenCalledTimes(1);
 }finally{stream.dispose();vi.unstubAllGlobals();}
});
