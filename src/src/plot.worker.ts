import {createPlotRenderer,type PlotFrameInput} from './plotRenderer';
const render=createPlotRenderer();
self.onmessage=(event:MessageEvent<{id:number;input:PlotFrameInput}>)=>{
 const {id,input}=event.data;
 try{self.postMessage({id,frame:render(input)});}catch(e){self.postMessage({id,error:(e as Error).message});}
};
