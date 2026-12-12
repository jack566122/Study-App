import {describe,expect,it} from 'vitest';
import {compileRelation,contourPaths,contourSegments,type ContourBounds} from './implicit';

type Point=[number,number];
type Segment=[Point,Point];
function distance(point:Point,segments:Segment[],scale:number){
 return Math.min(...segments.map(([a,b])=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy)));
  return Math.hypot(point[0]-a[0]-t*dx,point[1]-a[1]-t*dy)*scale;
 }));
}
function pathSegments(paths:Point[][]):Segment[]{return paths.flatMap(path=>path.slice(1).map((point,index)=>[path[index],point] as Segment));}

describe('implicit singular crossings',()=>{
 it('keeps both sine equality diagonals straight and covered while panning and zooming',()=>{
  for(const scale of [12,32,80,240])for(const [cx,cy] of [[0,0],[1.43,1.69],[Math.PI/2,Math.PI/2]]){
   const bounds={left:cx-280/scale,right:cx+280/scale,bottom:cy-190/scale,top:cy+190/scale};
   const segments=pathSegments(contourPaths(compileRelation('sin(x)=sin(y)'),bounds,[scale,scale]));
   expect(segments.length).toBeGreaterThan(20);
   const lineError=(x:number,y:number)=>Math.min(Math.abs((x-y)/(2*Math.PI)-Math.round((x-y)/(2*Math.PI)))*2*Math.PI,
    Math.abs((x+y-Math.PI)/(2*Math.PI)-Math.round((x+y-Math.PI)/(2*Math.PI)))*2*Math.PI)/Math.SQRT2*scale;
   const worst=segments.map(segment=>({segment,error:lineError((segment[0][0]+segment[1][0])/2,(segment[0][1]+segment[1][1])/2)})).sort((a,b)=>b.error-a.error)[0];
   expect(worst.error,`midpoint error at scale ${scale}, center ${cx},${cy}: ${JSON.stringify(worst.segment)}`).toBeLessThan(.02);
   for(let k=-4;k<=4;k++)for(let n=-4;n<=4;n++){
    const x=Math.PI/2+(k+n)*Math.PI,y=Math.PI/2+(n-k)*Math.PI;
    if(x<bounds.left+1/scale||x>bounds.right-1/scale||y<bounds.bottom+1/scale||y>bounds.top-1/scale)continue;
    for(const sign of [-1,1])for(const offset of [-.7,0,.7])expect(distance([x+offset/scale,y+sign*offset/scale],segments,scale)).toBeLessThan(.02);
   }
  }
 });
 it('preserves a genuine saddle crossing for arbitrary scalar residual consumers',()=>{
  const bounds:ContourBounds={left:-1.03,right:1.17,bottom:-.92,top:1.08};
  for(const scale of [21,75,190])for(const fn of [
   (x:number,y:number)=>(x-.137)*(y+.043),
   (x:number,y:number)=>(x-.137)**2-(y+.043)**2,
   (x:number,y:number)=>Math.cos(x-.137)-Math.cos(y+.043),
  ]){
   const segments=pathSegments(contourPaths(fn,bounds,[scale,scale]));
   const crossing:Point=[.137,-.043];
   expect(distance(crossing,segments,scale),`scale ${scale}, ${fn}`).toBeLessThan(.02);
   for(const [a,b] of segments)expect(Math.abs(fn((a[0]+b[0])/2,(a[1]+b[1])/2)),`scale ${scale}, ${fn}: ${JSON.stringify([a,b])}`).toBeLessThan(1e-7);
  }
 });
 it('separates trigonometric branches for equivalent syntax and parameterized arguments',()=>{
  const bounds={left:-4.13,right:4.67,bottom:-3.21,top:3.89},scale=65;
  const cases:[string,(x:number,y:number)=>number][]=[
   ['sin(x)-sin(y)=0',(x,y)=>Math.min(Math.abs(Math.sin((x-y)/2)),Math.abs(Math.cos((x+y)/2)))],
   ['sin(x)+sin(y)=0',(x,y)=>Math.min(Math.abs(Math.sin((x+y)/2)),Math.abs(Math.cos((x-y)/2)))],
   ['cos(x)=cos(y)',(x,y)=>Math.min(Math.abs(Math.sin((x+y)/2)),Math.abs(Math.sin((x-y)/2)))],
   ['cos(x)+cos(y)=0',(x,y)=>Math.min(Math.abs(Math.cos((x+y)/2)),Math.abs(Math.cos((x-y)/2)))],
   ['sin(2*x+a)=sin(3*y-b)',(x,y)=>Math.min(Math.abs(Math.sin((2*x+.3-3*y+.2)/2)),Math.abs(Math.cos((2*x+.3+3*y-.2)/2)))],
  ];
  for(const [expression,error] of cases){
   const residual=compileRelation(expression,{a:.3,b:.2}),segments=pathSegments(contourPaths(residual,bounds,[scale,scale]));
   expect(segments.length,expression).toBeGreaterThan(30);
   for(const [a,b] of segments)expect(error((a[0]+b[0])/2,(a[1]+b[1])/2),expression).toBeLessThan(1e-6);
  }
  const residual=compileRelation('sin(x)=sin(y)');
  expect(residual(.2,.7)).toBe(Math.sin(.2)-Math.sin(.7));
  expect(residual(.7,.2)).toBeGreaterThan(0);
  expect(residual(.2,.7)).toBeLessThan(0);
  expect(contourSegments(compileRelation('sin(sqrt(x))=sin(y)'),{left:-4,right:-.1,bottom:-2,top:2},30,30)).toEqual([]);
 });
 it('keeps ordinary ellipse paths closed and rejects pole sign changes',()=>{
  const bounds={left:-3.1,right:3.2,bottom:-2.2,top:2.3},scale=90;
  const [ellipse]=contourPaths(compileRelation('x^2/4+y^2=1'),bounds,[scale,scale]);
  expect(ellipse.length).toBeGreaterThan(30);
  expect(ellipse[0]).toEqual(ellipse.at(-1));
  for(const [x,y] of ellipse)expect(Math.abs(x*x/4+y*y-1)).toBeLessThan(1e-7);
  expect(contourPaths(compileRelation('1/(x-.013)=0'),bounds,[scale,scale])).toEqual([]);
 });
 it('does not draw auxiliary trigonometric factors for an identity that fills the plane',()=>{
  const bounds={left:-4,right:4,bottom:-4,top:4};
  for(const expression of ['sin(x)=sin(x)','cos(x+y)=cos(x+y)','sin(x)+sin(-x)=0','cos(x+y)=cos(-(x+y))','sin(2*x)+sin(-2*x)=0'])expect(contourSegments(compileRelation(expression),bounds,40,40).length,expression).toBe(0);
 });
 it('bounds additional sampling work near a singularity at the maximum grid size',()=>{
  let evaluations=0;
  const source=(x:number,y:number)=>{evaluations++;return (x-.137)**2-(y+.043)**2;};
  const segments=contourSegments(source,{left:-1.03,right:1.17,bottom:-.92,top:1.08},160,160,undefined,[500,500]);
  expect(distance([.137,-.043],segments,500)).toBeLessThan(.02);
  expect(segments.length).toBeLessThan(2000);
  expect(evaluations).toBeLessThan(180000);
 });
 it('does not turn a nearby nonzero saddle into a crossing',()=>{
  const bounds={left:-.93,right:1.07,bottom:-.91,top:1.09},scale=120;
  const segments=contourSegments((x,y)=>x*y-.0004,bounds,34,34,undefined,[scale,scale]);
  expect(distance([0,0],segments,scale)).toBeGreaterThan(2);
  expect(segments.every(([a,b])=>a[0]*b[0]>0&&a[1]*b[1]>0)).toBe(true);
 });
});
