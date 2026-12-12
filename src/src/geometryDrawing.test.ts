import {describe,expect,it} from 'vitest';
import {axisPlane,worldOnPlane,type PlanePoint} from './geometryDrawing';
import {createGeometryPerspective,geometryOrbitHome} from './geometryPerspective';
import {createOrbitCamera} from './cameraRig';
import {Vector3} from 'three';
import {buildGeometry} from './geometryRuntime';
import {recognizeSketch} from './geometrySketch';
import type {Point3} from './plotRuntime';

describe('geometry drawing coordinates',()=>{
 const viewport={x:0,y:0,s:20};
 const home=createGeometryPerspective(geometryOrbitHome,viewport,900,600);
 it.each(['XY','XZ','YZ'] as const)('round-trips points on the %s plane',name=>{
  const plane=axisPlane(name),world=worldOnPlane([2,-3],plane);
  const hit=home.unproject(home.project(world),plane);
  expect(hit?.[0]).toBeCloseTo(2);
  expect(hit?.[1]).toBeCloseTo(-3);
 });
 it('rejects a plane viewed edge-on',()=>{
  const side=createGeometryPerspective({azimuth:0,elevation:0},viewport,900,600);
  expect(side.canIntersect(axisPlane('XY'))).toBe(false);
  expect(side.unproject([0,0],axisPlane('XY'))).toBeNull();
 });
 it('keeps touch coordinates aligned after panning and independent axis stretching',()=>{
  const camera=createGeometryPerspective({...geometryOrbitHome,stretch:[1.4,.8,2]},{x:4,y:-3,s:31},900,600);
  const point:Point3=[2,0,3],plane={...axisPlane('XZ'),origin:[0,.5,0] as Point3};
  const hit=camera.unproject(camera.project([point[0],.5,point[2]]),plane);
  expect(hit?.[0]).toBeCloseTo(2);
  expect(hit?.[1]).toBeCloseTo(3);
 });
 it('matches the functions orbit camera and clips paths crossing the camera',()=>{
  const camera=createOrbitCamera();
  camera.aspect=1.5;camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const expected=new Vector3(2,3,4).project(camera);
  const [x,y]=home.project([2,3,4]);
  expect(x).toBeCloseTo(expected.x*450,9);
  expect(y).toBeCloseTo(-expected.y*300,9);
  const paths=home.projectPath([[0,0,0],[30,-25,20],[0,0,3]]);
  expect(paths).toHaveLength(2);
  expect(paths.every(path=>path.points.flat().every(Number.isFinite))).toBe(true);
 });
});

describe('local sketch recognition',()=>{
 function loop(rx:number,ry:number,angle=0):PlanePoint[]{
  return Array.from({length:97},(_,i)=>{
   const t=i*Math.PI/48,x=rx*Math.cos(t),y=ry*Math.sin(t);
   return [3+x*Math.cos(angle)-y*Math.sin(angle),-2+x*Math.sin(angle)+y*Math.cos(angle)];
  });
 }
 it('fits circles and tilted ellipses with editable sizes',()=>{
  const circle=recognizeSketch(loop(2,2))[0];
  expect(circle.type).toBe('圆形');
  expect(Number(circle.values.radius)).toBeCloseTo(2,2);
  const ellipse=recognizeSketch(loop(3,1,.5))[0];
  expect(ellipse.type).toBe('椭圆');
  expect(Number(ellipse.values.radius)).toBeCloseTo(3,1);
  expect(Number(ellipse.values.rotation)).toBeCloseTo(.5*180/Math.PI,0);
 });
 it('favors circles and snaps a nearby center only in quick recognition',()=>{
  const stroke=loop(3,2.34,.15).map(([x,y]):PlanePoint=>[x-2.7,y+2.2]);
  const options={mode:'quick' as const,screenDistance:(a:PlanePoint,b:PlanePoint)=>Math.hypot((a[0]-b[0])*20,(a[1]-b[1])*20)};
  expect(recognizeSketch(stroke,undefined,160)[0].type).toBe('椭圆');
  const quick=recognizeSketch(stroke,undefined,160,options)[0];
  expect(quick.type).toBe('圆形');
  expect(quick.values.position).toBe('(0, 0)');
  expect(recognizeSketch(stroke,undefined,160,{...options,origin:null})[0].values.position).not.toBe('(0, 0)');
  const far=stroke.map(([x,y]):PlanePoint=>[x+3,y+3]);
  expect(recognizeSketch(far,undefined,160,options)[0].values.position).not.toBe('(0, 0)');
 });
 it('snaps a near-axis ellipse in quick mode while preserving clearly diagonal shapes',()=>{
  const classify=(angle:number)=>recognizeSketch(loop(3,1,angle*Math.PI/180),undefined,150,{mode:'quick'})[0];
  expect(classify(27).values.rotation).toBe('0');
  expect(Number(classify(45).values.rotation)).toBeCloseTo(45,0);
  expect(classify(27).type).toBe('椭圆');
 });
 it('offers segment and line for one straight stroke',()=>{
  const stroke=Array.from({length:31},(_,i)=>[i/10,1+i/20+.02*Math.sin(i)] as PlanePoint);
  expect(recognizeSketch(stroke).map(draft=>draft.type)).toEqual(['线段','直线']);
 });
 it('distinguishes simple polygons and rectangular shapes',()=>{
  expect(recognizeSketch([[0,0],[2,0],[2,2],[0,2],[0,0]])[0].type).toBe('正方形');
  expect(recognizeSketch([[0,0],[4,0],[4,2],[0,2],[0,0]])[0].type).toBe('矩形');
  expect(recognizeSketch([[0,0],[3,0],[1,2],[0,0]])[0].type).toBe('三角形');
  expect(recognizeSketch([[0,0],[2,0],[3,1],[1,3],[-1,1],[0,0]])[0].type).toBe('多边形');
  expect(recognizeSketch([[0,0],[.01,.01]])).toEqual([]);
 });
 function curve(count:number,sweep:number,radii:PlanePoint,rotation=0,wobble=0):PlanePoint[]{
  return Array.from({length:count},(_,i)=>{
   const t=sweep*(i/(count-1))**1.3+.35;
   const noise=1+wobble*(Math.sin(3*t)+.18*Math.sin(21*t));
   const x=noise*radii[0]*Math.cos(t),y=noise*radii[1]*Math.sin(t);
   return [2+x*Math.cos(rotation)-y*Math.sin(rotation),-1+x*Math.sin(rotation)+y*Math.cos(rotation)];
  });
 }
 it.each([33,149])('keeps a hand-drawn circle curved with %i samples and light jitter',count=>{
  const points=curve(count,2*Math.PI,[2,2],0,.108);
  expect(recognizeSketch(points,points.map((_,i)=>i*11+(i>count/3?85:0)))[0]?.type).toBe('圆形');
 });
 it.each([0,.77])('fits a slightly open ellipse at rotation %s',rotation=>{
  const ellipse=recognizeSketch(curve(65,Math.PI*1.87,[3,1.15],rotation,.055))[0];
  expect(ellipse?.type).toBe('椭圆');
  expect(Number(ellipse.values.radius)).toBeCloseTo(3,0);
  expect(Math.abs(Number(ellipse.values.rotation)-rotation*180/Math.PI)).toBeLessThan(6);
 });
 it('closes a nearly complete circle without adding its missing chord to the fit',()=>{
  expect(recognizeSketch(curve(47,Math.PI*1.85,[2,2],0,.045))[0]?.type).toBe('圆形');
 });
 it.each([[Math.PI,'逆时针'],[-Math.PI/2,'顺时针']] as const)('recognizes a directed open arc with sweep %s',(sweep,direction)=>{
  const arc=recognizeSketch(curve(48,sweep,[2.5,2.5],0,.01))[0];
  expect(arc?.type).toBe('圆弧');
  expect(arc.values.direction).toBe(direction);
  expect(Number(arc.values.radius)).toBeCloseTo(2.5,0);
 });
 it('rejects an S curve and an open angle without inventing a closed shape',()=>{
  expect(recognizeSketch(Array.from({length:50},(_,i)=>[i/10,Math.sin(i/8)]))).toEqual([]);
  expect(recognizeSketch([[0,2],[1,1],[2,0],[3,1],[4,2]])).toEqual([]);
 });
 it.each([0,160])('identifies straight-sided pentagons with %i ms pauses at the corners',pause=>{
  const vertices:PlanePoint[]=[[0,0],[3,0],[4,2],[1.7,3.5],[-.7,2],[0,0]];
  const points:PlanePoint[]=[],times:number[]=[];
  for(let side=0;side<vertices.length-1;side++){
   const a=vertices[side],b=vertices[side+1];
   for(let i=0;i<8;i++){
    points.push([a[0]+(b[0]-a[0])*i/8,a[1]+(b[1]-a[1])*i/8+.025*Math.sin(i*2)]);
    times.push((side*8+i)*8+side*pause);
   }
  }
  points.push(vertices[0]);times.push(times.at(-1)!+8);
  const result=recognizeSketch(points,times)[0];
  expect(result?.type).toBe('多边形');
  expect(result.values.vertices.match(/\(/g)).toHaveLength(5);
 });
 function loosePolygon(vertices:PlanePoint[],gap=.25,bow=.09):PlanePoint[]{
  return vertices.flatMap((a,i)=>{
   const b=vertices[(i+1)%vertices.length],dx=b[0]-a[0],dy=b[1]-a[1];
   const end=i===vertices.length-1?1-gap:1;
   return Array.from({length:19},(_,j)=>{
    const t=end*j/18,jitter=.008*Math.sin(j*7);
    const bend=bow*Math.sin(Math.PI*t)+jitter;
    return [a[0]+dx*t-dy*bend,a[1]+dy*t+dx*bend] as PlanePoint;
   });
  });
 }
 it('closes a loose, scalene triangle and fits its three sides',()=>{
  const shape=recognizeSketch(loosePolygon([[0,0],[4,0],[1,3]],.36,.11))[0];
  expect(shape?.type).toBe('三角形');
  const coordinates=shape.values.vertices.match(/-?[\d.]+/g)!.map(Number);
  expect(coordinates).toHaveLength(6);
  const vertices=Array.from({length:3},(_,i)=>coordinates.slice(2*i,2*i+2));
  expect(vertices.every(([x,y])=>Math.abs(x)<5&&Math.abs(y)<4)).toBe(true);
  const lengths=vertices.map(([x,y],i)=>Math.hypot(x-vertices[(i+1)%3][0],y-vertices[(i+1)%3][1]));
  expect(Math.max(...lengths)-Math.min(...lengths)).toBeGreaterThan(.6);
 });
 it.each([
  ['矩形',[[0,0],[5,.18],[4.65,2.65],[-.22,2.4]]],
  ['正方形',[[0,0],[3.3,.18],[3.1,3.03],[-.18,3.1]]],
 ] as [string,PlanePoint[]][])('regularizes a %s with bowed edges and a small gap',(type,vertices)=>{
  const result=recognizeSketch(loosePolygon(vertices,.32,.105));
  expect(result[0]?.type).toBe(type);
  expect(result[0].values.rotation).toBeDefined();
  expect(result.some(candidate=>candidate.type==='多边形')).toBe(true);
  const shape=buildGeometry({id:'',name:'',dimension:'2d',...result[0],parameters:{},color:'#000',visible:true,transform:{x:0,y:0,z:0,scale:1}});
  const points=shape.paths[0].points;
  const edges=points.slice(0,4).map(([x,y],i)=>[points[(i+1)%4][0]-x,points[(i+1)%4][1]-y]);
  expect(edges).toHaveLength(4);
  const lengths=edges.map(edge=>Math.hypot(...edge));
  for(let i=0;i<4;i++){
   const [x,y]=edges[i],[u,v]=edges[(i+1)%4];
   expect(x*u+y*v).toBeCloseTo(0,6);
   expect(lengths[i]).toBeCloseTo(lengths[(i+2)%4],6);
   if(type==='正方形')expect(lengths[i]).toBeCloseTo(lengths[0],6);
  }
 });
 it.each([45,440])('closes a square drawn from the middle of an edge at %i CSS pixels',screenSpan=>{
  const stroke:PlanePoint[]=[[1.75,0],[4,.05],[3.94,3.91],[-.12,4],[0,0],[1.05,.06]];
  expect(recognizeSketch(stroke,undefined,screenSpan)[0]?.type).toBe('正方形');
  expect(recognizeSketch([...stroke].reverse(),undefined,screenSpan)[0]?.type).toBe('正方形');
 });
 it.each([
  ['三角形',[[0,0],[5,0],[1.4,4]],.65],
  ['矩形',[[0,0],[5.6,.16],[5.3,2.95],[-.18,2.7]],.67],
  ['正方形',[[0,0],[3.8,.15],[3.65,3.7],[-.18,3.65]],.61],
 ] as [string,PlanePoint[],number][])('completes a %s from directional evidence across a wide gap',(type,vertices,gap)=>{
  const stroke=loosePolygon(vertices,gap,.079);
  const timestamps=stroke.map((_,index)=>index*5);
  expect(recognizeSketch(stroke,timestamps,160)[0]?.type).toBe(type);
  expect(recognizeSketch([...stroke].reverse(),timestamps,160)[0]?.type).toBe(type);
 });
 it('joins a partially drawn edge when the pen starts and ends mid-side',()=>{
  const stroke:PlanePoint[]=[[3.7,.06],[5,0],[5.05,2.4],[-.08,2.38],[0,0],[1.48,-.04]];
  const result=recognizeSketch(stroke,undefined,120);
  expect(result.map(candidate=>candidate.type)).toEqual(['矩形','多边形']);
 });
 it('keeps one vertex per real turn despite quick wiggles near the corners',()=>{
  const stroke:PlanePoint[]=[[0,0],[4.6,-.14],[4.84,-.06],[4.79,.19],[5.02,.08],[5.04,2.52],
   [4.93,2.75],[4.76,2.6],[4.67,2.86],[-.02,2.72],[-.22,2.51],[.01,2.61],[-.15,2.4],[-.03,1.13]];
  const result=recognizeSketch(stroke,stroke.map((_,i)=>i*8),120);
  expect(result[0]?.type).toBe('矩形');
  expect(result.find(candidate=>candidate.type==='多边形')?.values.vertices.match(/\(/g)).toHaveLength(4);
 });
 it.each([2*Math.PI/3,4*Math.PI/3,5*Math.PI/3])('keeps a lightly uneven open circular stroke curved at sweep %s',sweep=>{
  expect(recognizeSketch(curve(50,sweep,[2.7,2.7],.35,.018),undefined,140).map(candidate=>candidate.type)).toEqual(['圆弧']);
 });
 it('leaves a long open zigzag and a backwards seam unclosed',()=>{
  expect(recognizeSketch([[0,0],[4,0],[2,2],[6,3]],undefined,130)).toEqual([]);
  expect(recognizeSketch([[0,0],[3,0],[1,3],[1.5,4]],undefined,130)).toEqual([]);
 });
 it('keeps a skewed parallelogram irregular and rejects an open U',()=>{
  const skew=recognizeSketch(loosePolygon([[0,0],[4,0],[5.65,2.5],[1.6,2.5]],.2,.065));
  expect(skew.map(candidate=>candidate.type)).toEqual(['多边形']);
  expect(recognizeSketch([[0,0],[0,3],[4,3],[4,0]])).toEqual([]);
  expect(recognizeSketch([[0,0],[0,4],[.8,4],[.8,0]])).toEqual([]);
 });
 it('prefers a circle for a slightly flattened outline and retains an ellipse candidate',()=>{
  const result=recognizeSketch(curve(85,2*Math.PI,[2.4,2.03],.31,.026));
  expect(result.slice(0,2).map(candidate=>candidate.type)).toEqual(['圆形','椭圆']);
 });
 it.each([[5,0],[85,90],[26,26]])('regularizes an ellipse drawn at %s° to %s°',(rotation,expected)=>{
  const shape=recognizeSketch(curve(91,2*Math.PI,[3.2,1.36],rotation*Math.PI/180,.018))[0];
  expect(shape?.type).toBe('椭圆');
  expect(Math.abs(Number(shape.values.rotation))).toBeCloseTo(expected,0);
 });
 const rotateStroke=(points:PlanePoint[],angle:number):PlanePoint[]=>{
  const radians=angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
  return points.map(([x,y])=>[x*c-y*s,x*s+y*c]);
 };
 it.each([['矩形',5,2.6,17,0],['矩形',5,2.6,72,90],['正方形',4,3.15,15,0],['矩形',5,2.6,33,33]] as const)
 ('prioritizes %s from a %s by %s outline at %s°',(type,width,height,angle,expected)=>{
  const outline=loosePolygon([[0,0],[width,.08],[width-.12,height],[-.14,height-.12]],.35,.056);
  const draft=recognizeSketch(rotateStroke(outline,angle),undefined,150)[0];
  expect(draft?.type).toBe(type);
  const rotation=Number(draft.values.rotation);
  if(expected===33)expect(Math.abs(rotation-expected)).toBeLessThan(4);
  else expect(rotation).toBe(expected);
 });
 it('recommends an upright rectangle for a modestly skewed four-sided sketch',()=>{
  const stroke=loosePolygon([[0,0],[5,0],[6,2.6],[1,2.6]],.15,.018);
  const drafts=recognizeSketch(stroke,undefined,180);
  expect(drafts.slice(0,2).map(draft=>draft.type)).toEqual(['矩形','多边形']);
  expect(drafts[0].values.rotation).toBe('0');
 });
 it.each([18,73])('aligns the axes of a hand-drawn ellipse at %s°',angle=>{
  const draft=recognizeSketch(curve(91,2*Math.PI,[3.2,1.36],angle*Math.PI/180,.018))[0];
  expect(draft?.type).toBe('椭圆');
  expect(Math.abs(Number(draft.values.rotation))).toBe(angle<45?0:90);
 });
 it.each([16,75])('aligns the long base of a scalene triangle drawn at %s°',angle=>{
  const outline=rotateStroke(loosePolygon([[0,0],[6,0],[2.2,3.1]],.35,.055),angle);
  for(const stroke of [outline,[...outline].reverse()]){
   const draft=recognizeSketch(stroke,undefined,150)[0];
   expect(draft?.type).toBe('三角形');
   const {paths:[{points}]}=buildGeometry({id:'',name:'',dimension:'2d',...draft,parameters:{},color:'#000',visible:true,transform:{x:0,y:0,z:0,scale:1}});
   const edges=points.map(([x,y],i)=>[points[(i+1)%3][0]-x,points[(i+1)%3][1]-y]);
   edges.sort((a,b)=>Math.hypot(...b)-Math.hypot(...a));
   expect(edges[0][angle<45?1:0],JSON.stringify(edges)).toBeCloseTo(0,6);
  }
 });
});
