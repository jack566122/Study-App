import {expect,it} from 'vitest';
import {isDifferentialCondition} from './equationSyntax';
it.each(['y(0)=1',"y'(0)=2",'y″(pi/2)=0','y^(3)(2)=1','u(1)=3'])('recognizes fixed-coordinate condition %s',s=>expect(isDifferentialCondition(s)).toBe(true));
it.each(["y''+y=0",'y(x)=x^2',"y'(x)=y(x)",'sin(0)=0',''])('keeps equation or unfinished input %s',s=>expect(isDifferentialCondition(s)).toBe(false));
it('uses the selected independent variable',()=>{expect(isDifferentialCondition('y(t)=t^2','t')).toBe(false);expect(isDifferentialCondition('y(2)=1','t')).toBe(true);});
