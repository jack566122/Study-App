import { source, sourceSlope } from './devices';
import { Union } from './solverTopology';
import type { Branch } from './solverSystem';

export interface Equation { row:number; terms:[number,number][]; rhs:number }
type Edge={to:number;branch:Branch;sign:number};
const normalized=(id:number,ground:number)=>id<0?ground:id;

/** Differentiate redundant voltage constraints around capacitor/voltage-source loops. */
export function capacitorLoops(branches:Branch[],ground:number,time:number):Equation[] {
  const voltage=branches.filter(b=>b.index>=0 && !b.gain.re && !b.gain.im);
  voltage.sort((a,b)=>Number(a.device.part.kind==='capacitor')-Number(b.device.part.kind==='capacitor'));
  const forest=new Union(ground+1), paths:Edge[][]=Array.from({length:ground+1},()=>[]);
  const equations:Equation[]=[];
  for(const branch of voltage) {
    const a=normalized(branch.device.nodes[branch.a],ground), b=normalized(branch.device.nodes[branch.b],ground);
    if(forest.root(a)!==forest.root(b)) {
      forest.join(a,b);
      paths[a].push({to:b,branch,sign:1});paths[b].push({to:a,branch,sign:-1});
      continue;
    }
    if(branch.device.part.kind!=='capacitor') throw new Error('理想电压支路构成闭环，支路电流无法唯一确定');
    const parent=new Map<number,Edge>(), queue=[b];
    parent.set(b,{to:b,branch,sign:1});
    for(let i=0;!parent.has(a)&&i<queue.length;i++) for(const edge of paths[queue[i]]) {
      if(parent.has(edge.to)) continue;
      parent.set(edge.to,{...edge,to:queue[i]});queue.push(edge.to);
    }
    // Traverse the chord a→b, then follow the tree from b→a.
    const eq:Equation={row:branch.index,terms:[[branch.index,1/Number(branch.device.part.p.value)]],rhs:0};
    let node=a;
    while(node!==b) {
      const edge=parent.get(node)!, p=edge.branch.device.part;
      if(p.kind==='capacitor') eq.terms.push([edge.branch.index,edge.sign/Number(p.p.value)]);
      else if(source(p)) eq.rhs-=edge.sign*sourceSlope(p,time);
      node=edge.to;
    }
    equations.push(eq);
  }
  return equations;
}

/** Across an inductor/current-source cutset differentiate the sum of outgoing currents. */
export function inductorCutset(branches:Branch[],components:Union,ground:number,node:number,time:number):Equation|undefined {
  const island=components.root(node);
  const eq:Equation={row:node,terms:[],rhs:0};
  for(const branch of branches) {
    const p=branch.device.part;
    if(p.kind!=='inductor' && p.kind!=='current') continue;
    const a=branch.device.nodes[branch.a], b=branch.device.nodes[branch.b];
    const sign=Number(components.root(normalized(a,ground))===island)-Number(components.root(normalized(b,ground))===island);
    if(!sign) continue;
    if(p.kind==='current') eq.rhs-=sign*sourceSlope(p,time);
    else {
      const gain=sign/Number(p.p.value);
      if(a>=0) eq.terms.push([a,gain]);
      if(b>=0) eq.terms.push([b,-gain]);
    }
  }
  return eq.terms.length?eq:undefined;
}
