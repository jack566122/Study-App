import {calculateExpansion} from './expansionEngine';
import type {MathRequest} from './mathClient';

self.onmessage=(event:MessageEvent<MathRequest>)=>{
 try{
  if(!event.data.expansion)throw Error('缺少展开参数。');
  self.postMessage({result:calculateExpansion(event.data.expansion)});
 }catch(error){
  self.postMessage({error:(error as Error).message});
 }
};
