type Field = (x:number,state:number[])=>number[];
type Sample = {x:number;state:number[]};

function rk4(field:Field,x:number,state:number[],h:number){
 const advance=(rates:number[],step:number)=>state.map((value,i)=>value+step*rates[i]);
 const k1=field(x,state), k2=field(x+h/2,advance(k1,h/2));
 const k3=field(x+h/2,advance(k2,h/2)),k4=field(x+h,advance(k3,h));
 return state.map((value,i)=>value+h*(k1[i]+2*k2[i]+2*k3[i]+k4[i])/6);
}

// A full RK4 step and two half steps give a local error estimate (difference / 15).
// Both directions start independently from the supplied initial state.
export function integrateInitialValue(field:Field,origin:Sample,min:number,max:number,maxStep:number,checkpoints:number[]=[]){
 const relative=1e-8, absolute=1e-10;
 let attempts=0,steps=0;
 field(origin.x,origin.state);
 function sweep(bound:number):Sample[]{
  const points:Sample[]=[];
  let {x,state}=origin,step=maxStep;
  const direction=Math.sign(bound-x);
  const stops=checkpoints.filter(value=>direction*(value-x)>0&&direction*(bound-value)>0).sort((a,b)=>direction*(a-b));
  for(const endpoint of [...new Set(stops),bound])while(x!==endpoint){
   if(++attempts>12000)throw Error('达到数值积分预算，请缩短区间或检查是否接近奇点。');
   const remaining=Math.abs(endpoint-x),next=step>=remaining?endpoint:x+direction*step;
   const h=next-x;
   if(h===0)throw Error('无法继续积分，可能接近奇点或所需步长低于机器精度。');
   let whole:number[],half:number[];
   try{
    whole=rk4(field,x,state,h);
    half=rk4(field,x+h/2,rk4(field,x,state,h/2),h/2);
    field(next,half);
   }catch(error){
    if(step<=maxStep*1e-8)throw error;
    step=Math.abs(h)/2;continue;
   }
   const ratio=Math.max(...half.map((value,i)=>Math.abs(value-whole[i])/(15*(absolute+relative*Math.max(Math.abs(value),Math.abs(state[i]))))));
   if(!Number.isFinite(ratio))throw Error('数值积分出现溢出。');
   if(ratio<=1){
    x=next;state=half;steps++;points.push({x,state});
   }
   step=Math.min(maxStep,Math.abs(h)*Math.min(2,Math.max(.15,.9*ratio**(-1/5))));
  }
  return points;
 }
 return {samples:[...sweep(min).reverse(),origin,...sweep(max)],steps};
}

export function solveDerivativeSystem(matrix:number[][],values:number[]){
 const n=values.length, rows=matrix.map((row,i)=>[...row,values[i]]);
 for(let i=0;i<n;i++){
  let pivot=i;
  for(let j=i+1;j<n;j++)if(Math.abs(rows[j][i])>Math.abs(rows[pivot][i]))pivot=j;
  const scale=Math.max(...rows[pivot].slice(0,n).map(Math.abs));
  if(!Number.isFinite(scale)||!(Math.abs(rows[pivot][i])>1e-13*scale))throw Error('最高阶导数系数矩阵奇异，不能唯一确定导数。');
  [rows[i],rows[pivot]]=[rows[pivot],rows[i]];
  for(let j=i+1;j<n;j++){
   const factor=rows[j][i]/rows[i][i];
   for(let k=i+1;k<=n;k++)rows[j][k]-=factor*rows[i][k];
  }
 }
 const solved=Array<number>(n);
 for(let i=n-1;i>=0;i--)solved[i]=(rows[i][n]-rows[i].slice(i+1,n).reduce((sum,value,k)=>sum+value*solved[i+k+1],0))/rows[i][i];
 return solved;
}
