import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {defaultIntegralGeometry,IntegralGeometryInput} from './IntegralGeometryInput';
import {LimitNotation} from './LimitNotation';
it('defaults equation-defined closed curves to counterclockwise',()=>{
 expect(defaultIntegralGeometry(true).direction).toBe('逆时针');
 expect(defaultIntegralGeometry(false).direction).toBe('');
});
it('makes the viewing direction explicit for the default spatial curve direction',()=>{
 const html=renderToStaticMarkup(<IntegralGeometryInput value={{...defaultIntegralGeometry(true),dimension:'3d'}} onChange={()=>{}} curve oriented onEdit={()=>{}}/>);
 expect(html).toContain('从 +Z 方向看逆时针');
});
it('provides software-keyboard hosts for both limit fields beside lim',()=>{
 const html=renderToStaticMarkup(<LimitNotation variable="x" point="0" direction="右侧" onChange={()=>{}} onEdit={()=>{}}/>);
 expect(html).toContain('lim');expect(html).toContain('aria-label="趋近变量"');expect(html).toContain('aria-label="趋近点"');
 expect((html.match(/inputMode="none"/g)??[])).toHaveLength(2);
 expect((html.match(/formula-field-editor-host/g)??[])).toHaveLength(2);
});
