import {it} from 'vitest';
import {compilePlot,sampleCurve} from './plotRuntime';
it('records zoom coverage',()=>{for(const span of [12,40,100,300,1000,3000,10000])for(const sy of [800/span,60]){
const s=800/span,plot=compilePlot({id:'f',name:'f',expression:'tan(x)',visible:true,color:'#fff'},'2d');let calls=0;const fn=plot.point;plot.point=x=>{calls++;return fn(x)};const t=performance.now();const lines=sampleCurve(plot,[-span/2,span/2],480,.6,p=>[400+p[0]*s,300-p[1]*sy,0],{left:0,right:800,top:0,bottom:600});
const samplingMs=performance.now()-t;let zeros=0,hit=0,poles=0;const bins=Array(8).fill(0);for(let k=Math.ceil(-span/2/Math.PI);k<=Math.floor(span/2/Math.PI);k++){zeros++;const x=k*Math.PI;if(lines.some(l=>l[0][0]<=x&&l.at(-1)![0]>=x)){hit++;bins[Math.min(7,Math.floor((x+span/2)/span*8))]++;}}
for(const l of lines)for(let i=1;i<l.length;i++)if(Math.floor((l[i-1][0]+Math.PI/2)/Math.PI)!==Math.floor((l[i][0]+Math.PI/2)/Math.PI))poles++;
console.log(JSON.stringify({span,sy,calls,samplingMs,points:lines.reduce((s,l)=>s+l.length,0),lines:lines.length,zeros,hit,bins,poles}));}});
