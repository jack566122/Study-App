import { createSequenceRunner } from './sequence';
import type { SequenceJob, SequenceReply } from './sequenceTypes';

const calculate = createSequenceRunner();

self.onmessage = ({ data: { id, request } }: MessageEvent<SequenceJob>) => {
  let reply: SequenceReply;
  try {
    reply = { id, result: calculate(request) };
  } catch (error) {
    reply = { id, error: error instanceof Error ? error.message : '数列计算失败。' };
  }
  self.postMessage(reply);
};
