import {describe,it,expect} from 'vitest';
import {createPlotRenderer,plotSignature,type PlotFrameInput} from './plotRenderer';
import {plotDefinition,compatiblePlotFrame,acceptPlotFrame,settledPlotFrame,type PlotSnapshot} from './plotFrameState';
const input=(a:number,expression='a*sin(x)'):PlotFrameInput=>({view:'2d',objects:[{id:'f',name:'f',expression,color:'#587bea',visible:true,parameters:{a}}],camera:{x:0,y:0,s:60},size:{w:390,h:400}});
const render=createPlotRenderer();
function snapshot(value:PlotFrameInput,id:number,epoch=0):PlotSnapshot{return {frame:render(value),stamp:{definition:plotDefinition(value),epoch,id,signature:plotSignature(value.objects,value.view)}};}
describe('parameter plot frame lifecycle',()=>{
 it('keeps the previous curve visible until a new parameter frame is ready',()=>{
  const first=input(1),latest=input(3),old=snapshot(first,1),current={definition:plotDefinition(latest),epoch:0};
  expect(compatiblePlotFrame(old,current)).toBe(true);expect(old.frame.paths.f.length).toBeGreaterThan(20);expect(settledPlotFrame(old,latest,current)).toBe(false);
 });
 it('publishes completed intermediate values without waiting for slider silence',()=>{
  const latest=input(9),current={definition:plotDefinition(latest),epoch:0},old=snapshot(input(1),1),next=snapshot(input(2),2);
  expect(acceptPlotFrame(next,current,old)).toBe(true);expect(next.frame.paths.f).not.toBe(old.frame.paths.f);
  expect(settledPlotFrame(next,latest,current)).toBe(false);expect(settledPlotFrame(snapshot(latest,3),latest,current)).toBe(true);
 });
 it('never lets older or mismatched responses replace a newer displayed curve',()=>{
  const current={definition:plotDefinition(input(3)),epoch:0},newer=snapshot(input(3),3),old=snapshot(input(2),2);
  expect(acceptPlotFrame(old,current,newer)).toBe(false);
  expect(acceptPlotFrame({...old,stamp:{...old.stamp,id:4,signature:'wrong'}},current,newer)).toBe(false);
 });
 it('invalidates an old source/page/domain even if a user later returns to the same expression',()=>{
  const old=snapshot(input(1),1),current={definition:old.stamp.definition,epoch:2};expect(compatiblePlotFrame(old,current)).toBe(false);
  for(const next of [{...input(1),view:'polar' as const},input(1,'a*x^2'),{...input(1),objects:[{...input(1).objects[0],visible:false}]}])expect(plotDefinition(next)).not.toBe(old.stamp.definition);
 });
 it('treats parameter defaults and explicit values as the same source definition',()=>{
  const a=input(1),b={...a,objects:[{...a.objects[0],parameters:undefined}]};expect(plotDefinition(a)).toBe(plotDefinition(b));
 });
 it.each(['a*sin(x)','a*x^2','sin(b*x)','a*tan(x)'])('keeps %s valid across zero and negative parameter values',source=>{
  const vary=(value:number)=>{const p=input(value,source);p.objects[0].parameters={[source.includes('b')?'b':'a']:value};return p;};
  const original=snapshot(vary(1),1);
  for(const value of [0,-2]){const next=vary(value),frame=snapshot(next,2),current={definition:plotDefinition(next),epoch:0};expect(acceptPlotFrame(frame,current,original)).toBe(true);expect(frame.frame.paths.f.length).toBeGreaterThan(10);expect(settledPlotFrame(frame,next,current)).toBe(true);}
 });
});
