import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {TransformGraph} from './TransformGraph';
it('keeps a genuinely tiny weighted impulse visible instead of applying an amplitude cutoff',()=>{
 const html=renderToStaticMarkup(<TransformGraph request={{kind:'fourier',source:'1e-18',variable:'t',target:'ω',inverse:false}} spectrum="实部" onSpectrum={()=>{}} result={{method:'exact',distribution:{regularExpression:'0',principalValues:[],inputImpulses:[],inputPrincipalValues:[],impulses:[{location:'0',weight:'1/1000000000000000000',order:0,position:0,re:1e-18,im:0}]}}}/>);
 expect(html).toContain('data-transform-impulse="0"');
 expect(html).toContain('data-impulse-weight="1/1000000000000000000"');
});
