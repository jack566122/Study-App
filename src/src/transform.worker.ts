import {calculateTransform} from './transformEngine';
import {TransformError} from './transformModel';
import type {MathRequest} from './mathClient';

self.onmessage = (event: MessageEvent<MathRequest>) => {
 try {
  self.postMessage({result: calculateTransform(event.data.transform!)});
 } catch (error) {
  self.postMessage({error: error instanceof Error ? error.message : '数学变换计算失败。',
   ...(error instanceof TransformError?{errorCode:error.code}:{})});
 }
};
