import {geometryFields,operations,type Dimension,type Field} from './moduleCatalog';
import {freeVariables} from './expression';
import {defaultMotion,readMotion} from './geometryMotion';
import type {Point3} from './plotRuntime';
import type {ConstructionLinks,DrawingPlane} from './geometryDrawing';
import {derivedKinds,derivedPointKinds,isDerivedKind,type DerivedGeometry} from './geometryDerivedTypes';
export const GEOMETRY_EXPRESSION='函数 / 方程';
export type GeometryConnectionPoint={live?:boolean;id:string;name:string;position:Point3};
export type GeometryRotationAxis='x'|'y'|'z';
export type GeometryObject={serial?:number;derived?:DerivedGeometry;parts?:{vertices:string[];edges:string[]};componentOf?:string;segmentEndpoint?:{segmentId:string;index:0|1};id:string;name:string;type:string;dimension:Dimension;values:Record<string,string>;parameters:Record<string,string>;connections?:GeometryConnectionPoint[];plane?:DrawingPlane;construction?:ConstructionLinks;color:string;visible:boolean;transform:{x:number;y:number;z:number;scale:number;rotation?:number;rotationAxis?:GeometryRotationAxis}};
export function isGeometryPoint(object:GeometryObject){return !!object.derived&&(derivedPointKinds as readonly string[]).includes(object.derived.kind)||object.type==='点'||object.type==='空间点'||object.type==='动点';}
export function connectionType(count:number,dimension:Dimension){if(!Number.isInteger(count)||count<2)return undefined;return count===2?(dimension==='3d'?'空间线段':'线段'):count===3?(dimension==='3d'?'空间三角形':'三角形'):(dimension==='3d'?'空间多边形':'多边形');}
export function geometryObjectTypes(dimension:Dimension){const [point,...shapes]=operations[`geometry${dimension}`];return [GEOMETRY_EXPRESSION,point,'动点',...shapes,...(dimension==='2d'?['圆弧']:[]),...derivedKinds];}
export function objectFields(type:string,dimension:Dimension):Field[]{
 if(isDerivedKind(type)||type==='动点')return [];
 if(type===GEOMETRY_EXPRESSION)return [{key:'expression',label:'函数或方程',initial:'',math:true}];
 if(type==='等边三角形')return [
  {key:'position',label:'底边端点 A',initial:'(-2, 0)',math:true},
  {key:'end',label:'底边端点 B',initial:'(2, 0)',math:true},
 ];
 if(type==='圆弧')return [
  {key:'position',label:'中心坐标',initial:'(0, 0)',math:true},{key:'radius',label:'半径',initial:'2',math:true},
  {key:'startAngle',label:'起始角（°）',initial:'0',math:true},{key:'endAngle',label:'终止角（°）',initial:'90',math:true},
  {key:'direction',label:'弧线方向',initial:'逆时针'},
 ];
 if(type==='其他空间几何体')return [{key:'vertices',label:'四面体顶点',initial:'A(0,0,0), B(2,0,0), C(0,2,0), D(0,0,2)'}];
 // This editor constructs from coordinates and dimensions. Constraint solving needs its own inputs.
 const fields=geometryFields(type,dimension).filter(field=>!['constraint','edge','angle'].includes(field.key)).map(field=>field.key==='position'?{...field,label:type.includes('点')?'坐标':type.includes('向量')||['线段','直线','射线','空间线段'].includes(type)?'起点 A':['圆形','椭圆','球体'].includes(type)?'中心坐标':'位置'}:field.key==='size'?{...field,label:['正方形','正方体'].includes(type)?'边长':type==='长方体'?'长度':'宽度'}:field.key==='height'&&['矩形','长方体','平面'].includes(type)?{...field,label:type==='长方体'?'宽度':'高度'}:field);
 if(type==='长方体')fields.splice(fields.length-1,0,{key:'depth',label:'高度',initial:'2'});
 if(['圆柱体','圆锥体'].includes(type))fields.push({key:'direction',label:'轴向',initial:'(0, 0, 1)'});
 if(['椭圆','矩形','正方形'].includes(type))fields.push({key:'rotation',label:'旋转角（°）',initial:'0'});
 if(['圆形','椭圆','三角形','矩形','正方形','多边形'].includes(type))return fields.map(field=>({...field,math:true}));
 return fields.map(field=>({...field,math:true}));
}
export function initialGeometryValues(type:string,dimension:Dimension){return {...Object.fromEntries(objectFields(type,dimension).map(f=>[f.key,f.initial])),...(type==='动点'?{parameter:'0',motion:JSON.stringify(defaultMotion(dimension))}:{}),pointMode:type==='动点'?'动点':'固定点',vectorAction:'向量加法',other:dimension==='3d'?'(1, 0, 1)':'(1, 0)'};}
export function objectSummary(object:GeometryObject){
 const v=object.values;
 if(object.derived)return `${object.derived.kind}${object.derived.numeric?'（数值）':''}(${(object.derived.names??object.derived.sources).join('、')})`;
 if(object.type==='动点')try{const m=readMotion(v.motion);return m.mode==='object'?`沿${m.name}运动`:m.mode==='equation'?m.equations.map((r:{expression:string})=>r.expression).join('，'):`(${m.coordinates.join(', ')})`;}catch{return '轨迹待填写';}
 if(object.connections)return object.connections.map(point=>point.name).join(' → ');
 if(v.vertices)return v.vertices;
 if(object.type===GEOMETRY_EXPRESSION)return v.expression;
 if(object.type.includes('点'))return `${v.position} · ${v.pointMode??'固定点'}`;
 if(object.type==='圆弧')return `r = ${v.radius} · ${v.startAngle}° → ${v.endAngle}° · ${v.direction}`;
 if(v.radius)return `${object.type==='椭圆'?'a':'r'} = ${v.radius}${v.height?` · ${object.type==='椭圆'?'b':'h'} = ${v.height}`:''} · ${v.position}`;
 if(v.end)return `${v.position} → ${v.end}`;
 return `${['正方形','正方体'].includes(object.type)?'边长 ':''}${v.size}${v.height?` × ${v.height}`:''}${v.depth?` × ${v.depth}`:''} · ${v.position}`;
}
// Token metadata only: coordinates, function bindings and vertex labels are not coefficients.
export function detectGeometryParameters(type:string,dimension:Dimension,values:Record<string,string>){
 if(type==='动点'){
  try{
   const m=readMotion(values.motion),sources:string[]=m.mode==='equation'?[...m.equations,...m.conditions].map((r:{expression:string})=>r.expression):m.mode==='parametric'?[...m.coordinates,m.lower,m.upper,...m.conditions.map((r:{expression:string})=>r.expression)]:[];
   const names=new Set<string>();for(const source of sources)for(const side of source.split(/[=＝<>≤≥]/).filter((s:string)=>s.trim()))freeVariables(side,['x','y','z','t']).forEach(n=>names.add(n));
   return {names:[...names].sort(),complete:true};
  }catch{return {names:[],complete:false};}
 }
 const names=new Set<string>(),exclude=dimension==='3d'?['x','y','z']:['x','y'];let complete=true;
 const vertices=[...(values.vertices??'').matchAll(/\b([A-Z])\s*\(/g)].map(match=>match[1]);
 exclude.push(...vertices);
 const fields=type===GEOMETRY_EXPRESSION?['expression']:objectFields(type,dimension).map(field=>field.key).filter(key=>!['path','parameter'].includes(key)||values.pointMode==='动点');
 if(type==='圆弧')fields.splice(fields.indexOf('direction'),1);
 if(type==='三角形')for(const key of ['edge','angle'])if(values[key])fields.push(key);
 if(type.includes('向量'))fields.push('other');
 for(const key of fields){let source=values[key]?.trim();if(!source||['无约束','不约束','圆周'].includes(source)){if(key==='expression')complete=false;continue;}
  const binding=source.match(/^\s*\p{L}[\p{L}\p{N}_]*\s*\(([^()]*)\)\s*[=＝]/u);
  const independent=key==='path'?[...exclude,'t']:[...exclude];if(binding){independent.push(...binding[1].split(',').map(value=>value.trim()));source=source.slice(binding[0].length);}
  if(key==='vertices')source=source.replace(/\b[A-Z]\s*(?=\()/g,'');
  source=source.replace(/°/g,'').replace(/，/g,',').replace(/,/g,'+');
  const sides=source.split(/[=＝<>≤≥≠]/).filter(side=>side.trim());if(!sides.length||/[=＝<>≤≥≠]\s*$/.test(source))complete=false;
  for(const side of sides)try{freeVariables(side,independent).forEach(name=>names.add(name));}catch{complete=false;}
 }
 return {names:[...names].sort(),complete};
}
