import {afterEach,it,expect,vi} from 'vitest';
import {createKeyRepeater} from './keyRepeater';
afterEach(()=>vi.useRealTimers());
it('leaves short presses to the normal click action',()=>{vi.useFakeTimers();const press=vi.fn(),repeat=createKeyRepeater(press);repeat.start();vi.advanceTimersByTime(200);repeat.stop();vi.advanceTimersByTime(1000);expect(press).not.toHaveBeenCalled();expect(repeat.repeated).toBe(false);});
it('repeats a held key and stops on release or cancellation',()=>{vi.useFakeTimers();const press=vi.fn(),repeat=createKeyRepeater(press);repeat.start();vi.advanceTimersByTime(350+45*5);expect(press).toHaveBeenCalledTimes(6);expect(repeat.repeated).toBe(true);repeat.stop();vi.advanceTimersByTime(1000);expect(press).toHaveBeenCalledTimes(6);repeat.start();expect(repeat.repeated).toBe(false);repeat.stop();});
