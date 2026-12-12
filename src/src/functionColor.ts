import type {MathObject} from './model';
import type {Theme} from './theme';
export function hueFromHex(hex:string){const values=hex.replace('#','').match(/../g)?.map(v=>parseInt(v,16)/255)??[0,0,0],max=Math.max(...values),min=Math.min(...values),d=max-min;if(!d)return 0;const [r,g,b]=values;return ((max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360;}
export function hueColor(hue:number,theme:Theme){const s=theme.id==='cyber'?.88:theme.id==='jelly'?.67:.62,l=theme.id==='cyber'?.68:theme.id==='jelly'?.55:.43,c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(hue/60%2-1)),m=l-c/2,rgb=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x];return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');}
export function functionColor(object:MathObject,theme:Theme){return object.hue!==undefined?hueColor(object.hue,theme):object.color==='#587bea'?theme.tokens.graphCurve:object.color;}
