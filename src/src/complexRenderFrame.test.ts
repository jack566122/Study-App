import {expect,it} from 'vitest';
import {complexDefinitionKey,createComplexRenderer,reuseComplexFrame,type ComplexFrameInput} from './complexRenderFrame';
import {complex} from './expansionComplex';

const request=(source:string,...rows:string[]):ComplexFrameInput=>({
 source,definition:{equations:rows.map((expression,i)=>({id:String(i),expression})),constraints:[]},
 environment:{},camera:{x:0,y:0,s:85},size:{w:390,h:422},
});

it.each(['1/(z-3)','(z-3)^-1'])('keeps the arcs and exact exterior of a disk for %s',source=>{
 const frame=createComplexRenderer()(request(source,'|z|<4'));
 expect(frame.source.circle).toMatchObject({center:complex(0),radius:4,relation:'<'});
 expect(frame.image.circle?.center.re).toBeCloseTo(3/7,13);
 expect(frame.image.circle?.radius).toBeCloseTo(4/7,13);
 expect(frame.image.circle?.relation).toBe('>');
 expect(frame.image.area).toBe('');
});

it('preserves a circle at deep zoom without rebuilding it into viewport-sampled pieces',()=>{
 const render=createComplexRenderer(),input=request('(z-1)/(z+1)','|z|=2');
 const near=render(input);
 const far=render({...input,camera:{x:near.image.circle!.center.re+near.image.circle!.radius,y:0,s:1e7}});
 expect(far.image.circle).toEqual(near.image.circle);
 expect(far.image.path).toBe('');
});

it('keeps inverse exponential coverage in a compact buffered frame',()=>{
 const render=createComplexRenderer(),input={...request('exp(z)','|z|<2000'),camera:{x:0,y:0,s:1e-5}};
 const frame=render(input);
 expect(frame.image.area.length).toBeGreaterThan(0);
 expect(frame.image.area.length).toBeLessThan(200);
 expect(frame.size.w).toBeGreaterThan(input.size.w);
 expect(reuseComplexFrame(frame,{...input,camera:{...input.camera,x:24/input.camera.s}})).toBe(true);
 expect(reuseComplexFrame(frame,{...input,camera:{...input.camera,x:120/input.camera.s}})).toBe(false);
 expect(reuseComplexFrame(frame,{...input,camera:{...input.camera,s:2*input.camera.s}})).toBe(false);
});

it('computes the constrained region using the current parameters',()=>{
 const render=createComplexRenderer(),input=request('a*z','|z|<2','Re(z)>0');
 const first=render({...input,environment:{a:complex(1)}});
 const latest=render({...input,environment:{a:complex(-1)}});
 expect(first.source.area).toBeTruthy();
 expect(first.image.area).toBeTruthy();
 expect(latest.image.area).toBeTruthy();
 expect(latest.image.area).not.toBe(first.image.area);
 expect(latest.source.area).toBe(first.source.area);
 expect(reuseComplexFrame(first,{...input,environment:{a:complex(-1)}})).toBe(false);
});

it('rebuilds the frame for new functions and keeps complex intersection markers',()=>{
 const render=createComplexRenderer(),input=request('z^2','|z-1|=1','|z|=1');
 const frame=render(input);
 expect(frame.points).toHaveLength(2);
 for(const {source,image} of frame.points){
  expect(image?.re).toBeCloseTo(source.re**2-source.im**2,12);
  expect(image?.im).toBeCloseTo(2*source.re*source.im,12);
 }
 const changed=request('1/z','|z|=2');
 expect(reuseComplexFrame(frame,changed)).toBe(false);
 expect(render(changed).points).toHaveLength(0);
});

it('can show the previous frame during a drag while requesting the new region',()=>{
 const input={...request('exp(z)','|z|<1'),definitionRevision:1};
 const moved={...request('exp(z)','|z-1|<1'),definitionRevision:1};
 const typed={...moved,definitionRevision:2};
 expect(complexDefinitionKey(input)).toBe(complexDefinitionKey(moved));
 expect(complexDefinitionKey(moved)).not.toBe(complexDefinitionKey(typed));
 expect(reuseComplexFrame(createComplexRenderer()(input),moved)).toBe(false);
});
