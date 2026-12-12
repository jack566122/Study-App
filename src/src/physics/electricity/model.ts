export const labels = {
  voltage:'直流电压源', current:'直流电流源', ac:'交流电源', signal:'函数信号源',
  resistor:'电阻', capacitor:'电容', inductor:'电感', pot:'滑动变阻器', lamp:'灯泡',
  diode:'二极管', zener:'稳压二极管', npn:'NPN 三极管', pnp:'PNP 三极管', nmos:'NMOS', pmos:'PMOS',
  ammeter:'电流表', voltmeter:'电压表', scope:'双通道示波器', spst:'单刀单掷开关', spdt:'单刀双掷开关',
  button:'按键', ground:'接地端', junction:'连接节点',
} as const;
export type Kind = keyof typeof labels;
export type Tool = Kind | 'wire';
export type Point = {x:number; y:number};
export type Part = Point & {id:string; kind:Kind; rotation:number; p:Record<string,number|string>};
export type Wire = {id:string; a:string; b:string; bends:Point[]};
export type Circuit = {parts:Part[]; wires:Wire[]};
export const groups:{name:string; items:Tool[]}[] = [
  {name:'电源', items:['voltage','current','ac','signal']},
  {name:'无源元件', items:['resistor','capacitor','inductor','pot','lamp']},
  {name:'半导体', items:['diode','zener','npn','pnp','nmos','pmos']},
  {name:'测量仪器', items:['ammeter','voltmeter','scope']},
  {name:'开关与连接', items:['spst','spdt','button','wire','junction','ground']},
];
const prefixes:Record<Kind,string> = {
  voltage:'V',current:'I',ac:'VS',signal:'SG',resistor:'R',capacitor:'C',inductor:'L',pot:'RV',lamp:'HL',
  diode:'D',zener:'ZD',npn:'Q',pnp:'Q',nmos:'M',pmos:'M',ammeter:'AM',voltmeter:'VM',scope:'OSC',
  spst:'S',spdt:'S',button:'SB',ground:'GND',junction:'J',
};
export const isSource = (kind:Kind) => ['voltage','current','ac','signal'].includes(kind);
export const toolLabel = (item:Tool) => item === 'wire' ? '导线' : labels[item];
export const partLabel = (part:Part) => part.id;
export const emptyCircuit = ():Circuit => ({parts:[], wires:[]});
export const newId = () => 'w-' + crypto.randomUUID();
export function pinCount(kind:Kind) {
  if (kind === 'ground' || kind === 'junction') return 1;
  return ['pot','scope','spdt','npn','pnp','nmos','pmos'].includes(kind) ? 3 : 2;
}
const counters = new Map<string,bigint>();
function reserveId(id:string) {
  const match = /^([A-Z]+)(\d+)$/.exec(id);
  if (match && BigInt(match[2])>(counters.get(match[1])??0n)) counters.set(match[1],BigInt(match[2]));
}
export function createPart(kind:Kind,x:number,y:number,id?:string):Part {
  const prefix = prefixes[kind];
  const p:Part['p'] = {};
  if (isSource(kind)) {
    Object.assign(p,{value:kind==='current' ? 0.01 : 5, frequency:50,offset:0,phase:0,duty:0.5,
      wave:kind==='ac'?'sine':kind==='signal'?'custom':'dc',expression:'5*sin(2*pi*50*t)',acAmplitude:1});
  } else {
    switch (kind) {
      case 'resistor': case 'pot': p.value=1000; if(kind==='pot') p.position=0.5; break;
      case 'lamp': p.value=60; break;
      case 'capacitor': p.value=0.0001; p.initial=0; break;
      case 'inductor': p.value=0.1; p.initial=0; break;
      case 'diode': p.value=1e-12; p.ideality=1; break;
      case 'zener': p.value=5.1; p.is=1e-12; p.ideality=1; break;
      case 'npn': case 'pnp': p.value=100; p.is=1e-14; break;
      case 'nmos': case 'pmos': p.value=0.001; p.threshold=1; break;
      case 'spst': case 'spdt': case 'button': p.closed=0; break;
    }
  }
  const part = {kind,x,y,id:id ?? prefix + ((counters.get(prefix) ?? 0n)+1n),rotation:0,p};
  reserveId(part.id);
  return part;
}
export type Example = 'divider'|'rc'|'filter';
export const exampleNames:Record<Example,string>={divider:'直流分压',rc:'RC 充电',filter:'RC 低通滤波'};
/** Examples use exactly the same pin identities as hand-wired experiments. */
export function exampleCircuit(type:Example):Circuit {
  const source=createPart(type==='filter'?'ac':'voltage',-112,0,'V1');
  source.rotation=90; source.p.value=6;
  const resistor=createPart('resistor',0,-64,'R1');
  const load=createPart(type==='divider'?'resistor':'capacitor',112,0,type==='divider'?'R2':'C1');
  load.rotation=90; load.p.value=type==='divider'?2000:0.0001;
  const ground=createPart('ground',-112,80,'GND1');
  const wire=(a:string,b:string,bends:Point[]=[]):Wire=>({id:newId(),a,b,bends});
  const wires=[wire(source.id+':0','R1:0',[{x:-112,y:-64}]),
    wire('R1:1',load.id+':0',[{x:112,y:-64}]),wire(load.id+':1','GND1:0',[{x:112,y:64}]),
    wire('GND1:0',source.id+':1')];
  return {parts:[source,resistor,load,ground],wires};
}

export function deleteSelection(circuit:Circuit, ids:string[]):Circuit {
  const selected=new Set(ids);
  return {parts:circuit.parts.filter(p=>!selected.has(p.id)),
    wires:circuit.wires.filter(w=>!selected.has(w.id)&&!selected.has(w.a.split(':')[0])&&!selected.has(w.b.split(':')[0]))};
}
export function copySelection(circuit:Circuit, ids:string[]) {
  const copies=new Map<string,Part>();
  for(const p of circuit.parts.filter(part=>ids.includes(part.id))) {
    const copy=createPart(p.kind,p.x+32,p.y+32);
    copies.set(p.id,{...copy,p:{...p.p},rotation:p.rotation});
  }
  const wires:Wire[]=[];
  for(const wire of circuit.wires) {
    const [a,ai]=wire.a.split(':'), [b,bi]=wire.b.split(':');
    if(copies.has(a)&&copies.has(b)) wires.push({id:newId(),a:copies.get(a)!.id+':'+ai,b:copies.get(b)!.id+':'+bi,
      bends:wire.bends.map(p=>({x:p.x+32,y:p.y+32}))});
  }
  return {circuit:{parts:[...circuit.parts,...copies.values()],wires:[...circuit.wires,...wires]}, selected:[...copies.values()].map(p=>p.id)};
}
export function rotateSelection(circuit:Circuit, ids:string[]):Circuit {
  const parts=circuit.parts.filter(part=>ids.includes(part.id));
  if (!parts.length) return circuit;
  const xs=parts.map(p=>p.x), ys=parts.map(p=>p.y);
  const cx=(Math.min(...xs)+Math.max(...xs))/2, cy=(Math.min(...ys)+Math.max(...ys))/2;
  const turn=(p:Point)=>({x:cx-(p.y-cy),y:cy+(p.x-cx)});
  return {parts:circuit.parts.map(p=>ids.includes(p.id)?{...p,...turn(p),rotation:(p.rotation+90)%360}:p),
    wires:circuit.wires.map(w=>ids.includes(w.a.split(':')[0])&&ids.includes(w.b.split(':')[0])?{...w,bends:w.bends.map(turn)}:w)};
}
export function parseCircuit(raw:string):Circuit {
  const obj = JSON.parse(raw);
  const invalid=()=>{throw new Error('电路文件中的元件、端子或导线数据无效');};
  const point=(pt:Point)=>pt && Number.isFinite(pt.x) && Number.isFinite(pt.y);
  if(!obj || !Array.isArray(obj.parts)||!Array.isArray(obj.wires)) invalid();
  const result:Circuit={parts:[],wires:[]}, ids=new Set<string>(), pins=new Set<string>();
  const register=(id:unknown)=>{
    if(typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(id)||ids.has(id)||Object.hasOwn(Object.prototype,id)) invalid();
    ids.add(id as string);
  };
  for(const part of obj.parts) {
    if(!point(part)||!Object.hasOwn(labels,part.kind)||![0,90,180,270].includes(part.rotation)||
      !part.p||typeof part.p!=='object'||Array.isArray(part.p)||!Object.values(part.p).every(v=>typeof v==='string'||Number.isFinite(v))) invalid();
    register(part.id);
    for(let i=0;i<pinCount(part.kind);i++) pins.add(part.id+':'+i);
    result.parts.push(part);
  }
  for(const wire of obj.wires) {
    if(!wire||!pins.has(wire.a)||!pins.has(wire.b)||wire.a===wire.b||!Array.isArray(wire.bends)||!wire.bends.every(point)) invalid();
    register(wire.id); result.wires.push(wire);
  }
  for(const id of ids) reserveId(id);
  result.parts=result.parts.map(p=>({...p,p:{...createPart(p.kind,p.x,p.y,p.id).p,...p.p}}));
  return result;
}
