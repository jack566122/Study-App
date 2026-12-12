import {expect,it} from 'vitest';
import {formatNumeric,numericalEvidence,formatNumericalResult,compensatedSum} from './numericResult';
it('keeps genuinely small values and does not mutate a near-zero approximation',()=>{
 expect(formatNumeric(1e-12)).toBe('1e-12');expect(formatNumericalResult(numericalEvidence(1e-12,1e-27))).toBe('1e-12');
 const r=numericalEvidence(2e-15,5e-15);expect(formatNumericalResult(r)).toBe('≈0');expect(r.value).toBe(2e-15);expect(r.kind).toBe('approximate');
 expect(formatNumericalResult(numericalEvidence(2e-15))).toBe('2e-15');
});
it('preserves cancellation terms in sums',()=>{expect(compensatedSum([1e16,1,-1e16])).toBe(1);});
