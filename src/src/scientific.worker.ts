import {calculateScientific,type ScientificRequest} from './scientificCalculator';

self.onmessage=({data}:MessageEvent<ScientificRequest>)=>{
 try{
  self.postMessage({result:calculateScientific(data.source,data.mode,data.ans)});
 }catch(error){
  self.postMessage({error:(error as Error).message});
 }
};
