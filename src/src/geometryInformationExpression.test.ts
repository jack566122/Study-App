import {describe,expect,it} from 'vitest';
import {compileInformationExpression,evaluateInformationExpression,informationExpressionFormula,informationReferenceNames,insertInformationReference,informationFunctions} from './geometryInformationExpression';
import {flattenFormula} from './model';
import {structuredFormula} from './structuredFormula';
import {buildGeometry} from './geometryRuntime';
import {initialGeometryValues,type GeometryObject} from './geometryUi';
const object=(type:string,name:string,values:Record<string,string>={},serial=1):GeometryObject=>({id:name,name,type,serial,dimension:'2d',values:{...initialGeometryValues(type,'2d'),...values},parameters:{},color:'#456',visible:true,transform:{x:0,y:0,z:0,scale:1}});
const points=[object('点','A',{position:'(0,0)'},1),object('点','B',{position:'(4,0)'},2),object('点','C',{position:'(0,3)'},3),object('点','D',{position:'(0,0)'},4)];
const run=(source:string,objects=points)=>evaluateInformationExpression(compileInformationExpression(source,objects),new Map(objects.map(o=>[o.id,buildGeometry(o,objects)])),objects);
describe('live geometry information expressions',()=>{
 it('keeps letter-plus-index names available to coordinate and length formulas',()=>{
  const objects=[object('点','A1',{position:'(0,0)'},1),object('点','B1',{position:'(3,4)'},2),object('点','P1',{position:'(2,0)'},3)];
  expect(run('X(P1)+L(A1B1)',objects).value).toBe(7);
 });
 it('uses the requested S=perimeter and C=area convention with point-name polygons',()=>{
  expect(run('S(ABC)').value).toBe(12);expect(run('C(ABC)').value).toBe(6);
  expect(run('L(AB)/L(CD)').value).toBeCloseTo(4/3);
  expect(run('C(ABC)+2*S(ABC)-L(AB)^2').value).toBe(14);
 });
 it('supports coordinates, slopes, element numbers and ordinary arithmetic',()=>{
  expect(run('X(B)+Y(C)').value).toBe(7);expect(run('X(2)+Y(#3)').value).toBe(7);
  expect(run('K(AB)').value).toBe(0);expect(()=>run('K(AC)')).toThrow(/斜率/);
  expect(run('（L（AB）＋L（AC））÷2').value).toBe(3.5);
  const tiny=points.slice(0,2).map(o=>o.id==='B'?{...o,values:{...o.values,position:'(1e-20,0)'}}:o);expect(run('K(AB)',tiny).value).toBe(0);
 });
 it('binds identities so deleting a point and reusing its name/number cannot silently retarget a card',()=>{
  const expression=compileInformationExpression('X(B)',points),replacement={...points[1],id:'new-b',values:{...points[1].values,position:'(99,0)'}};
  expect(()=>evaluateInformationExpression(expression,new Map([[replacement.id,buildGeometry(replacement)]]),[replacement])).toThrow(/删除|不存在/);
  const edited=compileInformationExpression('X(B)+1',[replacement],expression);
  expect(()=>evaluateInformationExpression(edited,new Map([[replacement.id,buildGeometry(replacement)]]),[replacement])).toThrow(/删除|不存在/);
  const explicitReplacement={...replacement,serial:5},updated=compileInformationExpression('X(#5)+1',[explicitReplacement],expression);
  expect(evaluateInformationExpression(updated,new Map([[replacement.id,buildGeometry(replacement)]]),[explicitReplacement]).value).toBe(100);
 });
 it('updates the same compiled expression with new source positions',()=>{
  const expression=compileInformationExpression('L(AB)/L(AC)',points),next=points.map(o=>o.id==='B'?{...o,values:{...o.values,position:'(6,0)'}}:o);
  expect(evaluateInformationExpression(expression,new Map(next.map(o=>[o.id,buildGeometry(o)])),next).value).toBe(2);
 });
 it('measures conics and arcs from true geometry, and rejects unbounded or wrong types',()=>{
  const circle=object('圆形','圆形 1',{radius:'2'},10),arc=object('圆弧','圆弧 2',{radius:'2',startAngle:'0',endAngle:'90'},11),line=object('直线','直线 3',{},12);
  expect(run('C(10)',[circle]).value).toBeCloseTo(4*Math.PI);expect(run('S(#10)',[circle]).value).toBeCloseTo(4*Math.PI);expect(run('L(11)',[arc]).value).toBeCloseTo(Math.PI);
  expect(()=>run('L(12)',[line])).toThrow(/有限|线段|曲线段/);expect(()=>run('X(10)',[circle])).toThrow(/点/);expect(()=>run('L(10)',[circle])).toThrow(/周长|曲线段|闭合/);
 });
 it('rejects invalid arithmetic, ambiguous references and unsafe expressions',()=>{
  expect(()=>run('L(AB)/0')).toThrow(/零/);expect(()=>run('window.alert(1)')).toThrow();expect(()=>run('L(AB+CD)')).toThrow();
  expect(()=>run('X(999)')).toThrow(/编号/);expect(()=>run('C(AB)')).toThrow(/三个|面积|多边形/);
  const overlapping=['A','AA','AAA','AAAA'].map((name,i)=>object('点',name,{},i+1));
  expect(()=>compileInformationExpression('L('+('A'.repeat(30))+'Z)',overlapping)).toThrow(/复杂/);
 });
 it('preserves metric calls, numbered references and arithmetic precedence in the shared formula layout',()=>{
  for(const source of ['L(AB)/L(AC)','-(X(#2)/L(AC))^2','2*(X(B)-Y(C))','C(ABC)/(S(ABC)+1)']){
   const expression=compileInformationExpression(source,points),rendered=flattenFormula(informationExpressionFormula(expression));
   expect(run(rendered).value).toBeCloseTo(run(source).value);expect(rendered).toContain('(');
  }
  expect(insertInformationReference('L()/L()',2,'X')).toBe('L(#2)/L()');
  expect(insertInformationReference('L(#2)/L()',3,'X')).toBe('L(#2)/L(#3)');
  const renamed=points.map(o=>({...o,name:o.name+'1'}));
  for(const source of ['L(A1,B1)/L(A1,C1)','L（A1，B1）/L（A1，C1）']){
   const reopened=flattenFormula(structuredFormula(source,informationReferenceNames(source),informationFunctions));
   expect(run(reopened,renamed).value).toBeCloseTo(4/3);
  }
 });
});
