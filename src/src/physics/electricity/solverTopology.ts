import { pinCount, type Circuit, type Part } from './model';

export class Union {
  private parents: number[];
  constructor(size:number) { this.parents = Array.from({length:size},(_,i)=>i); }
  root(i:number):number {
    while (this.parents[i] !== i) {
      this.parents[i] = this.parents[this.parents[i]];
      i = this.parents[i];
    }
    return i;
  }
  join(a:number,b:number) { this.parents[this.root(a)] = this.root(b); }
}
export interface Device { part:Part; nodes:number[] }
export interface Network { devices:Device[]; count:number; names:string[]; warnings:string[] }
export function compileNetwork(scene:Circuit,requireReference=true):Network {
  if (requireReference&&!scene.parts.some(p=>p.kind==='ground')) throw new Error('请添加参考地，并将它接入电路');
  const pins = new Map<string, number>();
  for (const p of scene.parts) for(let k=0;k<pinCount(p.kind);k++) {
    const name = p.id+':'+k;
    if (pins.has(name)) throw new Error('元件编号重复：' + p.id);
    pins.set(name,pins.size);
  }
  const ground = pins.size, sets = new Union(ground+1), wired = new Set<number>();
  for (const w of scene.wires) {
    const a=pins.get(w.a), b=pins.get(w.b);
    if (a===undefined || b===undefined) throw new Error('导线 ' + w.id + ' 连接到不存在的端子');
    sets.join(a,b); wired.add(a); wired.add(b);
  }
  for (const p of scene.parts) if(p.kind==='ground') sets.join(pins.get(p.id+':0')!,ground);
  const roots = new Map<number,number>(), names:string[]=[], warnings:string[]=[];
  const devices=scene.parts.map(part=>{
    const nodes = Array.from({length:pinCount(part.kind)},(_,k)=>{
      const name=part.id+':'+k, pin=pins.get(name)!, root=sets.root(pin);
      if (root===sets.root(ground)) return -1;
      if (!wired.has(pin)) {
        warnings.push(name + ' 端子未接线');
        const unusedThrow = part.kind==='spdt' && k===(Number(part.p.closed) ? 1 : 2);
        if (['scope','voltmeter','junction'].includes(part.kind) || unusedThrow ||
          (['spst','button'].includes(part.kind) && !Number(part.p.closed))) return -2;
      }
      if (!roots.has(root)) { roots.set(root,roots.size); names.push(name); }
      return roots.get(root)!;
    });
    if (['spst','button'].includes(part.kind) && !Number(part.p.closed)) warnings.push(part.id + ' 已断开，支路开路');
    if(['resistor','lamp','diode','zener','capacitor'].includes(part.kind) && nodes[0]===nodes[1])
      warnings.push(part.id+' 的两端已被导线短接');
    return {part,nodes};
  });
  return {devices,count:roots.size,names,warnings};
}
