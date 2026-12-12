import {plotSignature,type PlotFrame,type PlotFrameInput} from './plotRenderer';

export type PlotEpoch={definition:string;epoch:number};
export type PlotFrameStamp=PlotEpoch&{id:number;signature:string};
export type PlotSnapshot={stamp:PlotFrameStamp;frame:PlotFrame};
// Parameter values may advance within one definition. Source, page, domain,
// identity and visibility changes are a different epoch and cannot reuse it.
export function plotDefinition(input:Pick<PlotFrameInput,'view'|'objects'|'anchors'>){
 return JSON.stringify([input.view,input.objects.map(o=>[o.id,o.expression,o.plot,o.restrictions,o.visible]),input.anchors?.map(({x,y})=>[x,y])]);
}
export function compatiblePlotFrame(snapshot:PlotSnapshot|null,current:PlotEpoch){
 return !!snapshot&&snapshot.stamp.epoch===current.epoch&&snapshot.stamp.definition===current.definition;
}
export function acceptPlotFrame(snapshot:PlotSnapshot,current:PlotEpoch,previous:PlotSnapshot|null){
 return compatiblePlotFrame(snapshot,current)&&snapshot.frame.signature===snapshot.stamp.signature&&(!previous||snapshot.stamp.id>previous.stamp.id);
}
export function settledPlotFrame(snapshot:PlotSnapshot|null,input:PlotFrameInput,current:PlotEpoch){
 return compatiblePlotFrame(snapshot,current)&&snapshot!.frame.signature===plotSignature(input.objects,input.view,input.anchors);
}
