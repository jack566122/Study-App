import type { SequenceJob, SequenceReply, SequenceRequest, SequenceResult } from './sequenceTypes';

type Pending = { finish: (reply: SequenceReply) => void; fail: (error: Error) => void };
type Lane = {worker?:Worker; pending:Map<number,Pending>};
class SequenceWorkerLoadError extends Error {}
const drawing:Lane = {pending:new Map()};
const analysis:Lane = {pending:new Map()};
let nextId = 0;

function stopWorker(lane:Lane, activeWorker: Worker, error: Error) {
  if (lane.worker !== activeWorker) return;
  lane.worker = undefined;
  activeWorker.terminate();
  for (const job of lane.pending.values()) job.fail(error);
}

function getWorker(lane:Lane) {
  if (lane.worker) return lane.worker;
  const activeWorker = new Worker(new URL('./sequence.worker.ts', import.meta.url), { type: 'module' });
  lane.worker = activeWorker;
  activeWorker.onmessage = ({ data }: MessageEvent<SequenceReply>) => {
    if (lane.worker === activeWorker) lane.pending.get(data.id)?.finish(data);
  };
  activeWorker.onerror = () => stopWorker(lane,activeWorker, new SequenceWorkerLoadError('数列计算模块未能加载，请重试。'));
  activeWorker.onmessageerror = () => stopWorker(lane,activeWorker, new Error('未能读取数列计算结果。'));
  return activeWorker;
}

export async function requestSequence(request: SequenceRequest, signal?: AbortSignal): Promise<SequenceResult> {
  try {
    return await requestFromWorker(request, signal);
  } catch (error) {
    if (!(error instanceof SequenceWorkerLoadError)) throw error;
    // A new worker can recover a failed script load without discarding the user's input.
    return requestFromWorker(request, signal);
  }
}

function requestFromWorker(request: SequenceRequest, signal?: AbortSignal): Promise<SequenceResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('计算已取消', 'AbortError'));
      return;
    }
    const lane = request.action==='graph'?drawing:analysis;
    const {pending}=lane;
    const activeWorker = getWorker(lane);
    const id = ++nextId;
    const timer = setTimeout(() => stopWorker(lane,activeWorker, new Error('数列计算超时，请简化公式或缩小范围。')), 8000);
    const abort = () => {
      clear();
      reject(new DOMException('计算已取消', 'AbortError'));
    };
    function clear() {
      pending.delete(id);
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    pending.set(id, {
      fail(error) {
        clear();
        reject(error);
      },
      finish(reply) {
        clear();
        if ('error' in reply) reject(new Error(reply.error));
        else resolve(reply.result);
      },
    });
    signal?.addEventListener('abort', abort, { once: true });
    try {
      const job: SequenceJob = { id, request };
      activeWorker.postMessage(job);
    } catch (error) {
      clear();
      reject(error);
    }
  });
}
