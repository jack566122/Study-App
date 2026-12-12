import type {ReactNode} from 'react';
import '../radical.css';

export function Radical({children,index,className,announce=false}:{children:ReactNode;index?:ReactNode;className?:string;announce?:boolean}){
 return <span className={`formula-root${className?' '+className:''}`}>
  {index!=null&&<sup className="radical-index">{index}</sup>}
  <span className="radical-sign" role={announce?'img':undefined} aria-label={announce?'根号':undefined} aria-hidden={announce?undefined:true}/>
  <span className="radicand">{children}</span>
 </span>;
}
