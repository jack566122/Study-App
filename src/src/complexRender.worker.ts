import {createComplexRenderer,type ComplexFrameInput} from './complexRenderFrame';

const render=createComplexRenderer();
self.onmessage=({data}:{data:{id:number;input:ComplexFrameInput}})=>{
 try{self.postMessage({id:data.id,frame:render(data.input)});}
 catch(error){self.postMessage({id:data.id,error:(error as Error).message});}
};
