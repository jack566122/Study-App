import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {CalculusWorkbench} from './CalculusWorkbench';
import {TransformWorkbench} from './TransformWorkbench';
import {ComplexWorkbench} from './ComplexWorkbench';
import {ExpansionWorkbench} from './ExpansionWorkbench';
import {defaultIntegralGeometry} from './IntegralGeometryInput';
import {defaultMotion} from '../geometryMotion';
import {objectFields,GEOMETRY_EXPRESSION} from '../geometryUi';

function expectEmpty(html:string,label:string){
 const input=(html.match(/<input\b[^>]*>/g)??[]).find(tag=>tag.includes(`aria-label="${label}"`));
 expect(input, label).toBeDefined();expect(input,label).toContain('value=""');
}
it('starts calculus, transforms and expansion with blank expressions',()=>{
 expectEmpty(renderToStaticMarkup(<CalculusWorkbench active={false}/>),'原始函数');
 expectEmpty(renderToStaticMarkup(<TransformWorkbench active={false}/>),'时域函数 f(t)');
 expectEmpty(renderToStaticMarkup(<ExpansionWorkbench active={false}/>),'原函数');
});
it('starts complex mapping with blank function and source, without a fabricated point or input error',()=>{
 const html=renderToStaticMarkup(<ComplexWorkbench active={false}/>);
 expectEmpty(html,'映射函数 w = f(z)');expectEmpty(html,'原像 z');
 expect(html).not.toContain('请填写这一行');expect(html).not.toContain('像点结果');
});
it('starts geometry and integral definitions with blank independent rows',()=>{
 for(const curve of [true,false])expect(defaultIntegralGeometry(curve).equations.every(row=>row.expression==='')).toBe(true);
 for(const dimension of ['2d','3d'] as const){
  expect(defaultMotion(dimension).equations.every(row=>row.expression==='')).toBe(true);
  expect(objectFields(GEOMETRY_EXPRESSION,dimension)[0].initial).toBe('');
 }
});
