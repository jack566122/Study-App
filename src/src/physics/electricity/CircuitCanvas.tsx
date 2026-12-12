import {useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {createPart, labels, partLabel, type Circuit, type Kind, type Part, type Point} from './model';
import {CircuitSymbol} from './CircuitSymbol';
import {compileNetwork} from './solverTopology';
import {engineering} from './traces';
import {GRID, circuitGeometry, closestContact, connectContacts, moveCorner, moveSegment, rotatePoint, snapPoint, symbolPins, wireCurrents, type Contact, type Routes} from './routing';
import './canvas.css';

export type CanvasController = {pointAt:(clientX:number,clientY:number)=>Point; fit:()=>void};
type Reading = {voltage:number;current:number;power:number;energy?:number;pinCurrents?:number[]};
type Display = {flow:boolean;potentials:boolean;values:boolean;energy:boolean;ids:boolean;nominal:boolean;voltage?:boolean;current?:boolean;power?:boolean};
type Props = {
  circuit:Circuit; onChange:(next:Circuit)=>void; selection:string[]; onSelect:(ids:string[])=>void;
  tool:Kind|'wire'|null; onPlaced:()=>void; snap:boolean; grid:boolean; multi:boolean; running:boolean; locked:boolean;
  readings?:{nodes:Record<string,number>;parts:Record<string,Reading>}; display:Display;
  onLive:(id:string,patch:Record<string,number|string>)=>void; onCanvasRef?:(controller:CanvasController|null)=>void;
};
type Camera = Point & {zoom:number};
type GestureAction =
  | {type:'pan'|'marquee'|'place'|'tap'}
  | {type:'move';part:Part;ids:string[]}
  | {type:'select-wire';id:string}
  | {type:'route';start:Contact;armed:boolean}
  | {type:'bend';id:string;at:number;style:'corner'|'segment';path:Point[]}
  | {type:'live';part:Part}
  | {type:'wiper';part:Part};
type Gesture = {id:number; action:GestureAction; screen:Point; start:Point; camera:Camera; moved:boolean};
type Size = {width:number;height:number};
const length = (a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const midpoint = (a:Point,b:Point)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
const asPath = (points:Point[])=>points.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ');
const clamp = (v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const toggle = (list:string[],id:string)=>list.includes(id)?list.filter(x=>x!==id):[...list,id];
const worldAt = (p:Point,c:Camera,size:Size)=>({x:c.x+(p.x-size.width/2)/c.zoom,y:c.y+(p.y-size.height/2)/c.zoom});
const anchoredZoom = (c:Camera,from:Point,to:Point,factor:number,size:Size):Camera => {
  const pivot=worldAt(from,c,size), zoom=clamp(c.zoom*factor,.15,6);
  return {x:pivot.x-(to.x-size.width/2)/zoom,y:pivot.y-(to.y-size.height/2)/zoom,zoom};
};
function fitScene(c:Circuit,size:Size):Camera {
  if(!c.parts.length) return {x:0,y:0,zoom:1};
  const points=[...c.parts,...c.wires.flatMap(w=>w.bends)];
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs)-48,right=Math.max(...xs)+48,top=Math.min(...ys)-36,bottom=Math.max(...ys)+36;
  return {x:(left+right)/2,y:(top+bottom)/2,zoom:clamp(Math.min((size.width-22)/(right-left),(size.height-24)/(bottom-top)),.15,1.5)};
}

function metric(n:number,unit:string) {
  if(!Number.isFinite(n)) return '—';
  const levels:[number,string][]=[[1e9,'G'],[1e6,'M'],[1e3,'k'],[1,''],[1e-3,'m'],[1e-6,'μ'],[1e-9,'n'],[1e-12,'p']];
  if(Math.abs(n)<1e-12) return engineering(n,unit);
  const [factor,prefix]=levels.find(([threshold])=>Math.abs(n)>=threshold) ?? levels[levels.length-1];
  return Number((n/factor).toPrecision(3))+' '+prefix+unit;
}
function nominal(part:Part) {
  const units:Partial<Record<Kind,string>>={resistor:'Ω',pot:'Ω',lamp:'Ω',voltage:'V',ac:'V',signal:'V',current:'A',capacitor:'F',inductor:'H',zener:'V'};
  return units[part.kind]?metric(Number(part.p.value),units[part.kind]!):'';
}
function translateGroup(circuit:Circuit,ids:string[],delta:Point) {
  const selected=new Set(ids);
  const shift=(p:Point)=>({x:p.x+delta.x,y:p.y+delta.y});
  return {...circuit,parts:circuit.parts.map(p=>selected.has(p.id)?{...p,...shift(p)}:p),
    wires:circuit.wires.map(w=>selected.has(w.a.split(':')[0])&&selected.has(w.b.split(':')[0])
      ?{...w,bends:w.bends.map(shift)}:w)};
}
function crossings(routes:Routes) {
  const marks:{x:number;y:number;horizontal:boolean}[]=[];
  const segments:{a:Point;b:Point;wire:string;horizontal:boolean}[]=[];
  for(const [wire,path] of routes) {
    for(let i=1;i<path.length;i++) {
      const a=path[i-1],b=path[i],horizontal=a.y===b.y;
      for(const s of segments) {
        if(s.horizontal===horizontal || s.wire===wire) continue;
        const h=horizontal?{a,b}:s, v=horizontal?s:{a,b}, x=v.a.x, y=h.a.y;
        if(x>Math.min(h.a.x,h.b.x)&&x<Math.max(h.a.x,h.b.x)&&y>Math.min(v.a.y,v.b.y)&&y<Math.max(v.a.y,v.b.y))
          marks.push({x,y,horizontal});
      }
      segments.push({wire,a,b,horizontal});
    }
  }
  return marks;
}
function selectedInBox(c:Circuit,routes:Routes,a:Point,b:Point) {
  const left=Math.min(a.x,b.x),right=Math.max(a.x,b.x),top=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);
  const ids=c.parts.filter(p=>left<=p.x&&p.x<=right&&top<=p.y&&p.y<=bottom).map(p=>p.id);
  for(const [id,path] of routes) {
    if(path.some((p,i)=>i>0 && Math.min(p.x,path[i-1].x)<=right && Math.max(p.x,path[i-1].x)>=left &&
      Math.min(p.y,path[i-1].y)<=bottom && Math.max(p.y,path[i-1].y)>=top)) ids.push(id);
  }
  return ids;
}
function voltageColor(voltage:number,range:number) {
  const amount=clamp(Math.abs(voltage)/range,0,1);
  if(amount<1e-6) return '#576876';
  return voltage>0?`hsl(${13+16*(1-amount)} 72% ${38+15*(1-amount)}%)`:
    `hsl(217 70% ${40+15*(1-amount)}%)`;
}

export function CircuitCanvas(props:Props) {
  const {circuit,display,selection,locked,tool}=props;
  const svg=useRef<SVGSVGElement>(null);
  const latest=useRef(props);
  latest.current=props;
  const [size,setSize]=useState<Size>({width:1,height:1});
  const dimensions=useRef(size);
  const [camera,setCamera]=useState<Camera>({x:0,y:0,zoom:1});
  const view=useRef(camera),autoFit=useRef(true);
  const [draft,setDraft]=useState<Circuit|null>(null);
  const draftRef=useRef<Circuit|null>(null);
  const shown=draft ?? circuit;
  const geometry=useMemo(()=>circuitGeometry(shown),[shown]);
  const nodeLabels=useMemo(()=>{
    const marked=new Set<number>();
    return compileNetwork(shown,false).devices.flatMap(d=>d.nodes.flatMap((n,i)=>{
      if(n===-2||marked.has(n))return [];
      marked.add(n);
      const endpoint=d.part.id+':'+i;
      return [{pin:geometry.pins.get(endpoint)!,endpoint,label:n===-1?'0':'N'+(n+1)}];
    }));
  },[shown,geometry]);
  const intersections=useMemo(()=>crossings(geometry.routes),[geometry]);
  const flows=useMemo(()=>display.flow && props.readings ? wireCurrents(shown,props.readings.parts) : new Map<string,number>(),[shown,display.flow,props.readings]);
  const magnitude=Object.values(props.readings?.nodes ?? {}).reduce((max,v)=>Math.max(max,Math.abs(v)),1e-6);
  const [pending,setPending]=useState<Contact|null>(null);
  const [link,setLink]=useState<{from:Point;to:Point;target:boolean}|null>(null);
  const [box,setBox]=useState<{a:Point;b:Point}|null>(null);
  const pointerMap=useRef(new Map<number,Point>());
  const gesture=useRef<Gesture|null>(null);
  const pinch=useRef<{center:Point;span:number;camera:Camera}|null>(null);
  const pattern=useId().replace(/:/g,'');

  function updateCamera(c:Camera,automatic=false) {
    autoFit.current=automatic;view.current=c;setCamera(c);
  }
  function changeDraft(c:Circuit|null) {draftRef.current=c;setDraft(c);}
  function local(clientX:number,clientY:number) {
    const r=svg.current!.getBoundingClientRect();
    return {x:clientX-r.left,y:clientY-r.top};
  }
  const [controller]=useState<CanvasController>(()=>({
    pointAt:(x,y)=>snapPoint(worldAt(local(x,y),view.current,dimensions.current),latest.current.snap),
    fit:()=>updateCamera(fitScene(latest.current.circuit,dimensions.current),true)
  }));
  useLayoutEffect(()=>{props.onCanvasRef?.(controller);return ()=>props.onCanvasRef?.(null);},[controller,props.onCanvasRef]);
  useLayoutEffect(()=>{
    const element=svg.current!;
    const resize=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      if(width<1||height<1) return;
      dimensions.current={width,height};setSize({width,height});
      if(autoFit.current) controller.fit();
    });
    resize.observe(element);
    const wheel=(e:WheelEvent)=>{
      e.preventDefault();
      const anchor=local(e.clientX,e.clientY);
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?dimensions.current.height:1);
      updateCamera(anchoredZoom(view.current,anchor,anchor,Math.exp(-delta*.0018),dimensions.current));
    };
    element.addEventListener('wheel',wheel,{passive:false});
    return ()=>{resize.disconnect();element.removeEventListener('wheel',wheel);};
  },[controller]);

  function cancelGesture() {
    const action=gesture.current?.action;
    if(action?.type==='live'&&action.part.kind==='button') latest.current.onLive(action.part.id,{closed:0});
    gesture.current=null;changeDraft(null);setLink(null);setBox(null);
  }
  useEffect(()=>{cancelGesture();setPending(null);},[locked,tool]);
  useEffect(()=>{if(pending && !(pending.kind==='pin'?geometry.pins:geometry.routes).has(pending.id)) setPending(null);},[pending,geometry]);
  useEffect(()=>{
    const dismiss=(e:KeyboardEvent)=>{if(e.key==='Escape'){cancelGesture();setPending(null);}};
    window.addEventListener('keydown',dismiss);
    return ()=>window.removeEventListener('keydown',dismiss);
  },[]);

  const findContact=(p:Point)=>closestContact(p,geometry.pins,geometry.routes,Math.min(22,12/view.current.zoom),props.snap);
  function pointerDown(e:PointerEvent<SVGSVGElement>) {
    if(e.button!==0 && e.button!==1) return;
    const screen=local(e.clientX,e.clientY);
    pointerMap.current.set(e.pointerId,screen);
    e.currentTarget.setPointerCapture(e.pointerId);
    if(pointerMap.current.size>=2) {
      cancelGesture();setPending(null);
      const [a,b]=[...pointerMap.current.values()];
      pinch.current={center:midpoint(a,b),span:Math.max(1,length(a,b)),camera:view.current};
      return;
    }
    const world=worldAt(screen,view.current,size),target=e.target as Element;
    const partId=target.closest('[data-part-id]')?.getAttribute('data-part-id');
    const part=circuit.parts.find(p=>p.id===partId);
    const handle=target.closest<SVGElement>('[data-bend]');
    const wireId=target.closest('[data-wire-id]')?.getAttribute('data-wire-id');
    const contact=findContact(world);
    let action:GestureAction;
    if(e.button===1 || e.altKey) action={type:'pan'};
    else if(!locked && tool && tool!=='wire') action={type:'place'};
    else if(!locked && handle && !pending) {
      const id=handle.dataset.wireId!,style=handle.dataset.bend as 'corner'|'segment';
      action={type:'bend',id,at:Number(handle.dataset.index),style,path:geometry.routes.get(id)!};
    } else if(!locked && (pending || tool==='wire' || contact?.kind==='pin' && (!props.multi || !part))) {
      const start=pending ?? contact;
      if(start) {action={type:'route',start,armed:!!pending};setLink({from:start.point,to:contact?.point ?? world,target:!!contact});}
      else action={type:'pan'};
    } else if(part && part.kind==='pot' && target.closest('[data-wiper]') && !props.multi) {
      action={type:'wiper',part};props.onSelect([part.id]);
    } else if(locked && part && ['spst','spdt','button'].includes(part.kind)) {
      action={type:'live',part};
      props.onSelect([part.id]);
      if(part.kind==='button') props.onLive(part.id,{closed:1});
    } else if(part && !locked) {
      const ids=selection.includes(part.id)?selection:(props.multi?[...selection,part.id]:[part.id]);
      action={type:'move',part,ids};
      if(!props.multi&&!selection.includes(part.id)) props.onSelect(ids);
    } else if(part || wireId || contact?.kind==='wire') {
      const id=part?.id ?? wireId ?? contact!.id;
      action={type:'select-wire',id};
    } else action={type:!locked && props.multi?'marquee':'pan'};
    gesture.current={id:e.pointerId,action,screen,start:world,camera:view.current,moved:false};
  }

  function pointerMove(e:PointerEvent<SVGSVGElement>) {
    const screen=local(e.clientX,e.clientY);
    if(!pointerMap.current.has(e.pointerId)) {
      if(pending) {
        const p=worldAt(screen,view.current,size),to=findContact(p);
        setLink({from:pending.point,to:to?.point ?? p,target:!!to});
      }
      return;
    }
    pointerMap.current.set(e.pointerId,screen);
    if(pinch.current && pointerMap.current.size>=2) {
      const [a,b]=[...pointerMap.current.values()],old=pinch.current;
      updateCamera(anchoredZoom(old.camera,old.center,midpoint(a,b),length(a,b)/old.span,size));
      return;
    }
    const g=gesture.current;
    if(!g||g.id!==e.pointerId) return;
    if(length(g.screen,screen)>3) g.moved=true;
    if(!g.moved) return;
    const world=worldAt(screen,view.current,size),a=g.action;
    switch(a.type) {
      case 'pan': updateCamera({...g.camera,x:g.camera.x-(screen.x-g.screen.x)/g.camera.zoom,y:g.camera.y-(screen.y-g.screen.y)/g.camera.zoom});break;
      case 'marquee': setBox({a:g.start,b:world});break;
      case 'move': {
        const anchor=snapPoint({x:a.part.x+world.x-g.start.x,y:a.part.y+world.y-g.start.y},props.snap);
        changeDraft(translateGroup(circuit,a.ids,{x:anchor.x-a.part.x,y:anchor.y-a.part.y}));break;
      }
      case 'bend': {
        const at=snapPoint(world,props.snap), path=(a.style==='corner'?moveCorner:moveSegment)(a.path,a.at,at);
        changeDraft({...circuit,wires:circuit.wires.map(w=>w.id===a.id?{...w,bends:path.slice(1,-1)}:w)});break;
      }
      case 'route': {
        const target=findContact(world);
        setLink({from:a.start.point,to:target?.point ?? world,target:!!target});break;
      }
      case 'wiper': {
        const position=rotatePoint({x:world.x-a.part.x,y:world.y-a.part.y},-a.part.rotation);
        const fraction=Math.round(clamp((position.x+15)/30,0,1)*100)/100;
        if(locked) props.onLive(a.part.id,{position:fraction});
        else changeDraft({...circuit,parts:circuit.parts.map(p=>p.id===a.part.id?{...p,p:{...p.p,position:fraction}}:p)});
        break;
      }
    }
  }

  function pointerEnd(e:PointerEvent<SVGSVGElement>,cancelled=false) {
    if(!pointerMap.current.delete(e.pointerId)) return;
    const g=gesture.current;
    const wasPinch=!!pinch.current;
    if(pointerMap.current.size<2) pinch.current=null;
    if(wasPinch||!g||g.id!==e.pointerId) return;
    if(cancelled) {cancelGesture();setPending(null);return;}
    const world=worldAt(local(e.clientX,e.clientY),view.current,size),a=g.action;
    if(a.type==='place'&&tool&&tool!=='wire') {
      const p=snapPoint(world,props.snap),part=createPart(tool,p.x,p.y);
      props.onChange({...circuit,parts:[...circuit.parts,part]});props.onSelect([part.id]);props.onPlaced();
    } else if(a.type==='route') {
      const end=findContact(world);
      if(end && (end.id!==a.start.id || end.kind!==a.start.kind)) {
        const next=connectContacts(circuit,a.start,end);
        if(next!==circuit) {props.onChange(next);props.onSelect([next.wires.at(-1)!.id]);props.onPlaced();}
        setPending(null);
      } else if(!g.moved && !a.armed) setPending(a.start);
      else setPending(null);
    } else if(a.type==='move') {
      if(g.moved && draftRef.current) {props.onChange(draftRef.current);props.onSelect(a.ids);}
      else props.onSelect(props.multi?toggle(selection,a.part.id):[a.part.id]);
    } else if(a.type==='bend'||a.type==='wiper') {
      if(g.moved && draftRef.current) props.onChange(draftRef.current);
    } else if(a.type==='live') {
      if(a.part.kind==='button') props.onLive(a.part.id,{closed:0});
      else if(!g.moved) props.onLive(a.part.id,{closed:Number(a.part.p.closed)?0:1});
    } else if(a.type==='select-wire'&&!g.moved) props.onSelect(props.multi?toggle(selection,a.id):[a.id]);
    else if(a.type==='marquee'&&g.moved) props.onSelect([...new Set([...selection,...selectedInBox(circuit,geometry.routes,g.start,world)])]);
    else if((a.type==='pan'||a.type==='marquee')&&!g.moved) {props.onSelect([]);setPending(null);}
    gesture.current=null;changeDraft(null);setBox(null);setLink(null);
  }

  const pinned=new Map<string,number>();
  for(const w of shown.wires) {pinned.set(w.a,(pinned.get(w.a)??0)+1);pinned.set(w.b,(pinned.get(w.b)??0)+1);}
  const wireTone=(endpoint:string)=>{
    const volts=props.readings?.nodes[endpoint];
    return display.potentials && volts!==undefined?voltageColor(volts,magnitude):undefined;
  };
  return <svg ref={svg} className="ec-canvas" data-circuit-canvas="" data-zoom={camera.zoom}
    data-wiring={!!pending||tool==='wire'} aria-label="电路原理图画布" role="application" tabIndex={0}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={e=>pointerEnd(e)}
    onPointerCancel={e=>pointerEnd(e,true)} onLostPointerCapture={e=>pointerEnd(e,true)}
    onContextMenu={e=>e.preventDefault()}>
    <defs>
      <pattern id={pattern} width={GRID} height={GRID} patternUnits="userSpaceOnUse">
        <circle cx="0" cy="0" r="1.05" className="ec-grid-dot"/>
      </pattern>
    </defs>
    <g transform={`translate(${size.width/2} ${size.height/2}) scale(${camera.zoom}) translate(${-camera.x} ${-camera.y})`}>
      {props.grid && <rect x={camera.x-size.width/(2*camera.zoom)} y={camera.y-size.height/(2*camera.zoom)}
        width={size.width/camera.zoom} height={size.height/camera.zoom} fill={`url(#${pattern})`} pointerEvents="none"/>}
      {shown.wires.map(w=>{
        const d=asPath(geometry.routes.get(w.id) ?? []),flow=flows.get(w.id) ?? 0;
        return <g key={w.id} data-wire-id={w.id} className="ec-wire" style={{color:wireTone(w.a)}}>
          <path d={d} strokeWidth={Math.min(20,16/camera.zoom)} className="ec-wire-hit"/>
          {selection.includes(w.id) && <path d={d} className="ec-wire-selection"/>}
          <path d={d} className="ec-wire-line"/>
          {display.flow && Math.abs(flow)>1e-12 && <path d={d} className="ec-flow"
            style={{animationDuration:`${clamp(1.35-.18*Math.log10(Math.abs(flow)*1e3+1),.45,1.35)}s`,
              animationDirection:flow>0?'normal':'reverse',animationPlayState:props.running?'running':'paused'}}/>}
        </g>;
      })}
      {intersections.map((mark,i)=><g key={i} pointerEvents="none" transform={`translate(${mark.x} ${mark.y}) rotate(${mark.horizontal?0:90})`}>
        <path d="M-3.8 0H3.8" stroke="var(--ec-paper)" strokeWidth="6"/>
        <path d="M-4 0H4" className="ec-wire-line"/>
      </g>)}
      {shown.parts.map(part=>{
        const selected=selection.includes(part.id),reading=props.readings?.parts[part.id],pins=symbolPins(part.kind);
        const vertical=part.rotation%180!==0,small=part.kind==='ground'||part.kind==='junction';
        const tall=['npn','pnp','nmos','pmos','scope','spdt'].includes(part.kind);
        const name=display.ids?partLabel(part):'',value=display.nominal?nominal(part):'';
        const design=[name,value].filter(Boolean).join(' · ');
        const lines:string[]=[];
        if(reading && !small) {
          if(display.values) {
            if((display.voltage??true) && part.kind!=='ammeter') lines.push(metric(reading.voltage,'V'));
            if((display.current??true) && part.kind!=='voltmeter') lines.push(metric(reading.current,'A'));
            if(display.power??true) lines.push(metric(reading.power,'W'));
          } else if(part.kind==='ammeter'||part.kind==='voltmeter') lines.push(part.kind==='ammeter'?metric(reading.current,'A'):metric(reading.voltage,'V'));
          if(display.energy && reading.energy!==undefined) lines.push(metric(reading.energy,'J'));
        }
        const offset=small?15:tall?29:['resistor','inductor','capacitor','spst','button','pot'].includes(part.kind)?18:23;
        const side=vertical && !small;
        const labelX=side?offset+3:0,labelY=side?-3:(small?25:-offset);
        return <g key={part.id} data-part-id={part.id} data-kind={part.kind} data-selected={selected}
          className="ec-part" transform={`translate(${part.x} ${part.y})`}>
          <title>{labels[part.kind]} {partLabel(part)}</title>
          <g transform={`rotate(${part.rotation})`}>
            {selected && <rect className="ec-part-selection" x={small?-15:-26} y={small?-16:tall?-24:-19}
              width={small?30:52} height={small?33:tall?48:part.kind==='pot'?45:38} rx="5"/>}
            <rect x={small?-14:-24} y={small?-12:tall?-23:-18} width={small?28:48} height={small?26:tall?46:36}
              fill="transparent" className="ec-body-hit"/>
            <CircuitSymbol kind={part.kind} p={part.p} lit={Math.min(1,Math.abs(reading?.power??0)/.25)}
              width={72} height={72} x={-36} y={-36} rotation={part.rotation}/>
            {pins.map((p,i)=>{
              const key=part.id+':'+i,count=pinned.get(key) ?? 0;
              return <g key={i} className="ec-terminal" data-pin={key}>
                <title>{part.id} · {p.label||'节点'}</title>
                <circle cx={p.x} cy={p.y} r={Math.min(13,10/camera.zoom)} fill="transparent"/>
                {(count===0 || count>1 || selected || pending || tool==='wire') && <circle cx={p.x} cy={p.y}
                  className={count?'ec-pin-connected':'ec-pin-open'} r={part.kind==='junction'?3.7:count>1?3:2.5}/>}
              </g>;
            })}
          </g>
          {design && part.kind!=='junction' && <text className="ec-designator" x={labelX} y={labelY} textAnchor={side?'start':'middle'}>{design}</text>}
          {lines.length>0 && <g className="ec-measurements" textAnchor={side?'start':'middle'}>
            {(side?lines:[lines.slice(0,2).join(' · '),lines.slice(2).join(' · ')].filter(Boolean)).map((line,i)=>
              <text key={i} x={labelX} y={(side?labelY+12:part.kind==='pot'?44:offset+7)+i*10}>{line}</text>)}
          </g>}
        </g>;
      })}
      {(display.ids||display.potentials)&&nodeLabels.map(({pin,endpoint,label})=><text key={endpoint} x={pin.x+5} y={pin.y-5} className="ec-net-label">
        {[display.ids&&label, display.potentials&&props.readings&&engineering(props.readings.nodes[endpoint],'V')].filter(Boolean).join(' · ')}
      </text>)}
      {!locked && !pending && selection.length===1 && (geometry.routes.get(selection[0]) ?? []).map((p,i,ps)=>{
        const id=selection[0],next=ps[i+1],mid=next?midpoint(p,next):null;
        return <g key={i}>
          {mid && length(p,next)*camera.zoom>27 && <g data-wire-id={id} data-index={i} data-bend="segment" className="ec-wire-handle">
            <circle cx={mid.x} cy={mid.y} r={9/camera.zoom} fill="transparent"/>
            <circle cx={mid.x} cy={mid.y} r={2.8/camera.zoom} className="ec-segment-grip"/>
          </g>}
          {i>0 && i<ps.length-1 && <g data-wire-id={id} data-index={i} data-bend="corner" className="ec-wire-handle">
            <circle cx={p.x} cy={p.y} r={9/camera.zoom} fill="transparent"/>
            <rect x={p.x-3/camera.zoom} y={p.y-3/camera.zoom} width={6/camera.zoom} height={6/camera.zoom} rx={1/camera.zoom} className="ec-corner-grip"/>
          </g>}
        </g>;
      })}
      {(link||pending) && <g className="ec-route-preview">
        {link && <path d={asPath([link.from,{x:link.to.x,y:link.from.y},link.to])}/>}
        <circle cx={(link?.from ?? pending!.point).x} cy={(link?.from ?? pending!.point).y} r={5/camera.zoom}/>
        {link?.target && <circle cx={link.to.x} cy={link.to.y} r={6/camera.zoom}/>}
      </g>}
      {box && <rect className="ec-marquee" x={Math.min(box.a.x,box.b.x)} y={Math.min(box.a.y,box.b.y)}
        width={Math.abs(box.b.x-box.a.x)} height={Math.abs(box.b.y-box.a.y)}/>}
    </g>
  </svg>;
}
