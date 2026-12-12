import { useLayoutEffect,useRef,useState } from 'react';
import { Expand,Monitor,Smartphone,Tablet } from 'lucide-react';
type Mode='responsive'|'portrait'|'landscape';
const sizes={portrait:{width:390,height:844},landscape:{width:844,height:390}};
export function PreviewShell(){
 const [mode,setMode]=useState<Mode>(()=>{try{const saved=localStorage.getItem('mathspace.preview');return saved==='portrait'||saved==='landscape'?saved:'responsive';}catch{return 'responsive';}}),[available,setAvailable]=useState({width:800,height:700});
 const stage=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{const observer=new ResizeObserver(([entry])=>setAvailable({width:entry.contentRect.width,height:entry.contentRect.height}));if(stage.current)observer.observe(stage.current);return()=>observer.disconnect();},[]);
 function choose(value:Mode){setMode(value);try{localStorage.setItem('mathspace.preview',value);}catch{}}
 const size=mode==='responsive'?available:sizes[mode],scale=mode==='responsive'?1:Math.min(1,(available.width-32)/size.width,(available.height-28)/size.height);
 return <div className="preview-shell"><div className="preview-toolbar"><span className="preview-title"><Monitor size={15}/>UI 预览</span><div role="group" aria-label="预览方向">{([['responsive',Expand,'自适应'],['portrait',Smartphone,'竖屏'],['landscape',Tablet,'横屏']] as const).map(([value,Icon,label])=><button key={value} aria-pressed={mode===value} onClick={()=>choose(value)}><Icon size={14}/>{label}</button>)}</div><span className="preview-size">{mode==='responsive'?'随窗口变化':`${size.width} × ${size.height}`}</span></div><div ref={stage} className={`preview-stage mode-${mode}`}><div className="preview-device" style={mode==='responsive'?undefined:{width:size.width*scale,height:size.height*scale}}><iframe title="慧学 交互预览" src="/?preview=1" style={mode==='responsive'?undefined:{width:size.width,height:size.height,transform:`scale(${Math.max(.1,scale)})`}}/></div></div></div>;
}
