import nerdamer from 'nerdamer';
import {compensatedSum,numericalEvidence,formatNumericalResult} from './numericResult';
import {resolveEquationGeometry} from './equationGeometry';
import {compileExpression} from './math';
import {symbolicTransform} from './plotAnalysis';
import type {CalculusRequest,CalculusResult} from './calculusInput';
import type {MathObject} from './model';
export function equationIntegral(request:CalculusRequest,calculate:(request:CalculusRequest)=>CalculusResult):CalculusResult{
 const curve=request.operation.includes('曲线'),oriented=request.operation.startsWith('第二类');
 const resolved=resolveEquationGeometry(request.geometry!,curve?'curve':'surface',oriented&&(!request.preview||!!request.geometry!.direction),request.constants);
 let value=0;const results:CalculusResult[]=[];const objects:MathObject[]=[];
 for(const [index,piece] of resolved.pieces.entries()){
  if(!request.preview){const parameters={...request.parameters,orientation:resolved.orientation===-1?'反向':'参数 t 增大方向',normal:resolved.orientation===-1?'反向':'参数正向',...(curve?{path:`(${piece.coordinates.join(',')})`,interval:`${piece.exactRanges?.[0][0]??piece.ranges[0][0]}<=t<=${piece.exactRanges?.[0][1]??piece.ranges[0][1]}`}:{surface:`(${piece.coordinates.join(',')})`,domain:piece.variables.map((v,i)=>`${piece.ranges[i][0]}<=${v}<=${piece.ranges[i][1]}`).join(',')})};
   const result=calculate({...request,geometry:undefined,preview:undefined,parameters});if(result.value===undefined||!Number.isFinite(result.value))throw Error('当前积分对象未获得可靠数值');results.push(result);
  }
  objects.push({id:index===0?'source':`geometry-${index}`,name:curve?'积分路径':'积分曲面',expression:resolved.label,visible:true,color:'#587bea',plot:{kind:'parametric',expressions:resolved.dimension===2?piece.coordinates.slice(0,2):piece.coordinates,variables:piece.variables,ranges:piece.ranges}});
  if(oriented&&request.geometry!.direction&&index<8){
   const values=Object.fromEntries(piece.variables.map((v,i)=>[v,piece.ranges[i][0]+(curve?.43:i===0?.875:.65)*(piece.ranges[i][1]-piece.ranges[i][0])])),at=(s:string)=>compileExpression(s,values)(0);
   const point=piece.coordinates.map(at),du=piece.coordinates.map(s=>at(symbolicTransform(s,'derivative',piece.variables[0])));
   const dv=curve?[]:piece.coordinates.map(s=>at(symbolicTransform(s,'derivative',piece.variables[1])));
   const direction=curve?du:[du[1]*dv[2]-du[2]*dv[1],du[2]*dv[0]-du[0]*dv[2],du[0]*dv[1]-du[1]*dv[0]],length=Math.hypot(...direction);
   if(length>1e-10){const size=Math.max(.12,Math.min(1,Math.hypot(...point)*.08)),d=direction.map(n=>n/length*size*resolved.orientation),end=point.map((n,i)=>n+d[i]),side=[-d[1],d[0],0];if(Math.hypot(...side)<size*.1){side[0]=size;side[1]=0;}
    if(!curve&&['向内','向下'].includes(request.geometry!.direction))for(let i=0;i<3;i++){point[i]-=d[i];end[i]-=d[i];} const ends=[end,end.map((n,i)=>n-d[i]*.35+side[i]*.25),end.map((n,i)=>n-d[i]*.35-side[i]*.25)];
    for(let k=0;k<3;k++){const a=k===0?point:end,b=ends[k];objects.push({id:`arrow-${index}-${k}`,name:curve?'路径方向':'法向方向',expression:'方向',visible:true,color:'#e3a355',plot:{kind:'parametric',variables:['t'],ranges:[[0,1]],expressions:a.map((n,i)=>`${n}+(${b[i]-n})*t`).slice(0,resolved.dimension)}});}
   }
  }
 }
 value=compensatedSum(results.map(r=>r.value!));
 const errorEstimate=results.every(r=>r.errorEstimate!==undefined)?compensatedSum(results.map(r=>r.errorEstimate!)):undefined;
 const exact=results.length&&results.every(r=>r.precision?.kind==='exact')?nerdamer(results.map(r=>'('+r.display+')').join('+')).text('fractions'):undefined;
 if(exact!==undefined)value=compileExpression(exact)(0);
 const precision=exact!==undefined?{kind:'exact' as const,expression:exact}:numericalEvidence(value,errorEstimate);
 const numeric=formatNumericalResult(numericalEvidence(value,errorEstimate));
 return {source:request.expression,operation:request.operation,...(!request.preview?{value,display:exact??(numeric.startsWith('≈')?numeric:'≈'+numeric),precision,errorEstimate}:{}),note:resolved.label,graph:{dimension:resolved.dimension,objects,note:oriented?(curve?'箭头表示路径方向。':'箭头表示法向方向。'):undefined}};
}

