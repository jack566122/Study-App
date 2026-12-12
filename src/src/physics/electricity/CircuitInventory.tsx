import {useRef,useState,type PointerEvent} from 'react';
import {Cable} from 'lucide-react';
import {CategoryBar} from '../CategoryBar';
import {CircuitSymbol} from './CircuitSymbol';
import {groups, toolLabel, type Tool} from './model';

function Icon({item}:{item:Tool}) {
  return item==='wire'?<Cable aria-hidden="true" size={25}/>:<CircuitSymbol kind={item} width={34} height={34}/>;
}
type Drag = {id: number; item: Tool; x: number; y: number};
export function CircuitInventory({tool, onTool, onDrop, locked}: {
  tool: Tool | null;
  onTool: (tool: Tool | null) => void;
  onDrop: (item: Tool, x: number, y: number) => void;
  locked: boolean;
}) {
  const [ghost, setGhost] = useState<{item: Tool; x: number; y: number} | null>(null);
  const drag=useRef<Drag|null>(null),skip=useRef(false);
  function handlers(item: Tool) {
    return {
      onPointerDown:(e:PointerEvent<HTMLButtonElement>)=>{
        skip.current=false;
        if(drag.current||locked||e.button!==0) return;
        drag.current={id:e.pointerId,item,x:e.clientX,y:e.clientY};
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove:(e:PointerEvent<HTMLButtonElement>)=>{
        const d=drag.current;
        if(d?.id===e.pointerId&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>9) {
          skip.current=true;setGhost({item:d.item,x:e.clientX,y:e.clientY});
        }
      },
      onPointerCancel:()=>{drag.current=null;setGhost(null);},
      onPointerUp:(e:PointerEvent<HTMLButtonElement>)=>{
        const current = drag.current;
        if (current?.id !== e.pointerId) return;
        drag.current = null;
        setGhost(null);
        if (!skip.current || locked) return;
        if (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-circuit-canvas]')) {
          onDrop(current.item, e.clientX, e.clientY);
        }
      },
    };
  }
  return <>
    <CategoryBar label="电学快捷栏" className="el-hotbar" groups={groups}
      disabled={locked || !!ghost} onSwitch={() => onTool(null)}>
      {(item, index) => <button key={item} type="button" data-circuit-slot={index} data-catalog-item={item}
        aria-label={toolLabel(item)} title={toolLabel(item)} aria-pressed={tool === item} disabled={locked}
        {...handlers(item)} onClick={event => {
          if (!skip.current || event.detail === 0) onTool(tool === item ? null : item);
        }}>
        <Icon item={item}/>
      </button>}
    </CategoryBar>
    {ghost&&<div className="el-drag-ghost" style={{left:ghost.x,top:ghost.y}}><Icon item={ghost.item}/></div>}
  </>;
}
