import {expect,it} from 'vitest';
import {recognizeSketch,type SketchMode} from './geometrySketch';
import {buildGeometry} from './geometryRuntime';
import type {PlanePoint} from './geometryDrawing';
function recognizedAngle(degrees:number,mode:SketchMode){
 const a=degrees*Math.PI/180,stroke:PlanePoint[]=Array.from({length:41},(_,i)=>{
  const t=i/40-.5,wobble=.006*Math.sin(i*.8);return [5+4*t*Math.cos(a)-wobble*Math.sin(a),5+4*t*Math.sin(a)+wobble*Math.cos(a)];
 });
 const draft=recognizeSketch(stroke,undefined,180,{mode,origin:null})[0];expect(draft.type).toBe('线段');
 const [p,q]=buildGeometry({...draft,id:'line',name:'line',dimension:'2d',parameters:{},color:'#000',visible:true,transform:{x:0,y:0,z:0,scale:1}}).paths[0].points;
 return (Math.atan2(q[1]-p[1],q[0]-p[0])*180/Math.PI+360)%180;
}
it.each([16,18,25,65,74,106,115,155,205,245])('keeps an intentional %s degree quick line tilted',angle=>{
 expect(recognizedAngle(angle,'quick')).toBeCloseTo(angle%180,0);
});
it.each([[10,0],[14,0],[76,90],[100,90]])('still corrects a near-axis quick line from %s to %s', (angle,expected)=>{
 expect(recognizedAngle(angle,'quick')).toBeCloseTo(expected,5);
});
it('keeps precise-mode line direction unchanged',()=>{expect(recognizedAngle(10,'precise')).toBeCloseTo(10,0);});
