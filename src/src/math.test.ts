import { describe, it, expect, vi } from 'vitest';
import { evaluate, squareIntegral, taylorSin, fourierSquare, regionResult, translateBounds } from './math';
import { parseProject, initialWorkspace, flattenFormula, template, createId, recoverProjects, duplicateProject, deleteSelection } from './model';
describe('bounded prototype mathematics',()=>{
 it('evaluates functions, powers, implicit multiplication and rejects code',()=>{expect(evaluate('sin(x)',Math.PI/2)).toBeCloseTo(1);expect(evaluate('2x^2+1',3)).toBe(19);expect(()=>evaluate('alert(1)',0)).toThrow();expect(()=>evaluate('x+',0)).toThrow();});
 it('preserves integral orientation and empty interval',()=>{expect(squareIntegral(0,1)).toBeCloseTo(1/3,12);expect(squareIntegral(1,0)).toBeCloseTo(-1/3,12);expect(squareIntegral(2,2)).toBe(0);});
 it('translates an integral interval without changing its length at limits',()=>{expect(translateBounds([9,10],.25)).toEqual([9,10]);expect(translateBounds([1,0],.25)).toEqual([1.25,.25]);expect(translateBounds([-10,-9],-.25)).toEqual([-10,-9]);});
 it('uses the sin Taylor polynomial and odd Fourier harmonics',()=>{expect(taylorSin(1,3)).toBeCloseTo(5/6,12);expect(taylorSin(0,9)).toBe(0);expect(fourierSquare(Math.PI/2,1)).toBeCloseTo(4/Math.PI,12);});
 it('calculates the quadratic integrand over the actual region',()=>{expect(regionResult({kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]})).toBeCloseTo(Math.PI/2,12);expect(regionResult({kind:'rect',cx:0,cy:0,rx:1,ry:1,points:[]})).toBeCloseTo(8/3,12);expect(regionResult({kind:'free',cx:0,cy:0,rx:1,ry:1,points:[]})).toBeNull();});
});
describe('project boundary and structured editor',()=>{
 it('preserves valid projects when one saved entry is corrupt',()=>{const r=recoverProjects(JSON.stringify([initialWorkspace,{version:999}, {...initialWorkspace,id:'other'}]));expect(r.projects.map(p=>p.id)).toEqual(['welcome','other']);expect(r.invalid).toBe(1);});
 it('copies a maximum-length project name without invalidating storage',()=>{const copy=duplicateProject({...initialWorkspace,name:'数'.repeat(100)});expect(copy.name.length).toBeLessThanOrEqual(100);expect(parseProject(JSON.stringify(copy)).name).toBe(copy.name);expect(copy.id).not.toBe(initialWorkspace.id);});
 it('deletes only selected text, or the previous character for a caret',()=>{expect(deleteSelection('2x+1',1,2)).toEqual({value:'2+1',caret:1});expect(deleteSelection('2x+1',2,2)).toEqual({value:'2+1',caret:1});expect(deleteSelection('2x',0,0)).toEqual({value:'2x',caret:0});});
 it('creates distinct IDs even on insecure LAN HTTP without randomUUID',()=>{vi.stubGlobal('crypto',{});try{const a=createId(),b=createId();expect(a.length).toBeGreaterThan(5);expect(a).not.toBe(b);}finally{vi.unstubAllGlobals();}});
 it('round trips and rejects malformed projects',()=>{expect(parseProject(JSON.stringify(initialWorkspace)).objects.length).toBe(2);expect(()=>parseProject('{"objects":[]}')).toThrow();expect(()=>parseProject(JSON.stringify({...initialWorkspace,bounds:[null,1]}))).toThrow();});
 it('keeps fraction and power slots in an editable tree',()=>{const f=template('fraction');expect(f.kind).toBe('fraction');expect(flattenFormula(f)).toBe('(x)/(2)');expect(flattenFormula(template('power'))).toBe('(x)^(2)');});
});
