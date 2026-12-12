export type Dimension='2d'|'3d';
export const modules=[
 {value:'functions',label:'函数与方程',description:'二维与三维函数绘图'},
 {value:'geometry',label:'几何与向量',description:'几何构造与向量计算'},
 {value:'sequences',label:'数列与级数',description:'通项、递推与部分和'},
 {value:'calculus',label:'微积分',description:'求导、积分与极限'},
 {value:'scientific',label:'科学计算',description:'日常运算与科学函数'},
 {value:'equations',label:'方程求解',description:'普通方程与微分方程'},
 {value:'complex',label:'复平面',description:'复数、映射与可视化'},
 {value:'expansion',label:'函数展开',description:'泰勒、傅里叶与洛朗'},
 {value:'transforms',label:'数学变换',description:'傅里叶、拉普拉斯与 Z'},
] as const;
export type ModuleId=typeof modules[number]['value'];
export type CalculatorModuleId=Exclude<ModuleId,'functions'|'geometry'|'complex'>;
export const categories={complex:['复数','复函数','复分析']};
export const operations:Record<string,string[]>={
 '普通计算器':['科学计算','复数运算'],
 '积分计算器':['不定积分','定积分','二重积分','三重积分','曲线积分','曲面积分'],
 '级数展开':['泰勒展开','麦克劳林展开','傅里叶级数','洛朗展开','其他级数'],
 '数学变换':['傅里叶变换','傅里叶逆变换','拉普拉斯变换','拉普拉斯逆变换','Z 变换','Z 逆变换','卷积'],
 '复数':['复数坐标','共轭复数','复数运算'],
 '复函数':['复函数映射','模长可视化','相位可视化','定义域着色','零点与极点'],
 '复分析':['洛朗展开','复积分','留数','留数定理','奇点分析','解析函数'],
 'functions2d':['普通函数','隐函数','参数方程','极坐标方程','分段函数','不等式区域','多函数叠加'],
 'functions3d':['三维显函数','隐式曲面','参数曲面','空间曲线','多曲面叠加'],
 'geometry2d':['点','线段','直线','射线','三角形','正方形','矩形','圆形','椭圆','多边形','二维向量'],
 'geometry3d':['空间点','空间线段','空间向量','平面','正方体','长方体','球体','圆柱体','圆锥体','其他空间几何体'],
};
export type Field={key:string;label:string;initial:string;math?:boolean};
const f=(key:string,label:string,initial:string,math=false):Field=>({key,label,initial,math});
export function inputFields(operation:string):Field[]{
 const expression=f('expression',operation==='卷积'?'函数 f(t)':'表达式','sin(x)',true),variable=f('variable','变量','x');
 if(operation==='科学计算')return [f('expression','数学表达式','2+3*sin(pi/2)',true)];
 if(operation==='复数运算')return [f('expression','复数表达式','(2+3i)+(1-i)',true)];
 if(operation==='复数坐标'||operation==='共轭复数')return [f('re','实部 Re','2'),f('im','虚部 Im','1')];
 if(['复函数映射','模长可视化','相位可视化','定义域着色','零点与极点'].includes(operation))return [f('expression','复函数 f(z)','z^2',true),f('domain','定义域','-3 ≤ Re(z), Im(z) ≤ 3'),f('sample','采样点 z','1+i')];
 if(['留数','留数定理','奇点分析','解析函数','复积分'].includes(operation))return [f('expression','复函数 f(z)','1/(z^2+1)',true),f('point','研究点 / 奇点','i'),...(operation==='复积分'||operation==='留数定理'?[f('path','积分路径（正向）','|z|=2')]:[])];
 if(operation.includes('积分')){
  const base=[f('expression','被积函数',operation==='不定积分'||operation==='定积分'?'x^2':'x^2+y^2',true)];
  if(operation==='不定积分')return [...base,variable];
  if(operation==='定积分')return [...base,variable,f('lower','下限','0'),f('upper','上限','1')];
  if(operation==='二重积分'||operation==='三重积分')return [...base,f('variable','积分变量',operation==='二重积分'?'x, y':'x, y, z'),f('domain','积分域',operation==='二重积分'?'x^2+y^2 ≤ 1':'x^2+y^2+z^2 ≤ 1')];
  return [...base,f('path',operation==='曲线积分'?'路径 r(t)':'曲面 r(u,v)',operation==='曲线积分'?'(cos(t), sin(t), 0)':'(u, v, u^2+v^2)'),f('interval','参数范围',operation==='曲线积分'?'0 ≤ t ≤ 2π':'0 ≤ u,v ≤ 1')];
 }
 if(operation==='洛朗展开')return [f('expression','函数 f(z)','1/(z*(z-1))',true),f('variable','变量','z'),f('center','展开中心','0'),f('order','阶数','5'),f('annulus','收敛环域','0 < |z| < 1')];
 if(operation.includes('展开')||operation.includes('级数'))return [expression,variable,...(operation==='麦克劳林展开'?[]:[f('center',operation==='傅里叶级数'?'区间':'展开中心',operation==='傅里叶级数'?'[-pi, pi]':'0')]),f('order','阶数','5')];
 if(operation.includes('变换')||operation==='卷积'){
  const inverse=operation.includes('逆'),z=operation.startsWith('Z'),fourier=operation.includes('傅里叶');
  const frequency=fourier?'ω':z?'z':'s',time=z?'n':'t';
  return [f('expression',operation==='卷积'?'函数 f(t)':'输入函数',inverse?(z?'z/(z-1)':fourier?'exp(-ω^2)':'1/(s+1)'):'exp(-t)',true),...(operation==='卷积'?[f('second','函数 g(t)','sin(t)',true)]:[]),f('variable','输入变量',inverse?frequency:time),f('target','输出变量',operation==='卷积'?'t':inverse?time:frequency)];
 }
 if(operation==='参数方程')return [f('expression','x(t)','cos(t)',true),f('second','y(t)','sin(t)',true),f('interval','t 范围','[0, 2pi]')];
 if(operation==='极坐标方程')return [f('expression','r(θ)','1+cos(θ)',true),f('interval','θ 范围','[0, 2pi]')];
 if(operation==='分段函数')return [f('expression','表达式','',true),f('domain1','定义域','')];
 if(operation==='不等式区域')return [f('expression','不等式','x^2+y^2 ≤ 4',true)];
 if(operation==='隐式曲面')return [f('expression','F(x,y,z) = 0','x^2+y^2+z^2-4',true)];
 if(operation==='参数曲面'||operation==='空间曲线')return [f('expression','x','cos(t)',true),f('second','y','sin(t)',true),f('third','z',operation==='空间曲线'?'t':'u',true),f('interval','参数范围','[0, 2pi]')];
 return [expression];
}
export function geometryFields(object:string,dimension:Dimension):Field[]{
 const position=f('position','位置 / 起点 A',dimension==='3d'?'(0, 0, 0)':'(0, 0)');
 if(object.includes('点'))return [position,f('path','动点路径','圆周'),f('parameter','路径参数 t','0.25')];
 if(object.includes('向量')||['线段','直线','射线','空间线段'].includes(object))return [position,f('end','终点 B',dimension==='3d'?'(2, 1, 2)':'(2, 1)')];
 if(object==='三角形'||object==='多边形')return [f('vertices','顶点坐标',object==='三角形'?'A(-2,-2/sqrt(3)), B(2,-2/sqrt(3)), C(0,4/sqrt(3))':'(-2,-1), (1,-1), (2,1), (0,2)'),f('constraint','几何约束','无约束'),...(object==='三角形'?[f('edge','指定边长（可选约束）','AB = 4'),f('angle','指定角度（可选约束）','不约束')]:[])];
 if(['圆形','球体','圆柱体','圆锥体','椭圆'].includes(object))return [position,f('radius',object==='椭圆'?'长半轴 a':'半径','2'),...(['圆柱体','圆锥体','椭圆'].includes(object)?[f('height',object==='椭圆'?'短半轴 b':'高度','3')]:[])];
 return [position,f('size','边长 / 宽','2'),...(['矩形','长方体','平面'].includes(object)?[f('height','高 / 长','3')]:[]),...(dimension==='3d'?[f('rotation','方向（欧拉角）','(0°, 0°, 0°)')]:[])];
}
