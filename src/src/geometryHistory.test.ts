import {it,expect} from 'vitest';
import {createGeometryHistory} from './geometryHistory';
it('groups a continuous drag and restores operations in reverse order',()=>{const h=createGeometryHistory<number>();h.record(0,'drag1');h.record(1,'drag1');h.record(2,'drag1');h.record(3,'edit2');expect(h.pop()).toBe(3);expect(h.pop()).toBe(0);expect(h.available).toBe(false);});
it('bounds memory and discards obsolete draft operations',()=>{const h=createGeometryHistory<string>(3);for(const s of ['a','b','draft','c'])h.record(s,s);h.drop(s=>s==='draft');expect(h.pop()).toBe('c');expect(h.pop()).toBe('b');expect(h.pop()).toBeUndefined();});
