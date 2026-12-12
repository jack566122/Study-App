import {createPart, newId, type Circuit, type Kind, type Part, type Point, type Wire} from './model';

export const GRID = 16;
export const snapPoint = (p: Point, snap: boolean): Point => snap
  ? {x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID} : p;
const point = (x: number, y: number): Point => ({x, y});
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

interface Pin extends Point {dx: number; dy: number; label: string}
const pin = (x: number, y: number, dx: number, dy: number, label: string): Pin => ({x, y, dx, dy, label});
export function symbolPins(kind: Kind): Pin[] {
  switch (kind) {
    case 'junction': return [pin(0, 0, 0, 0, '')];
    case 'ground': return [pin(0, -16, 0, -1, '0 V')];
    case 'pot': return [pin(-32, 0, -1, 0, 'A'), pin(32, 0, 1, 0, 'B'), pin(0, 32, 0, 1, 'W')];
    case 'spdt': return [pin(-32, 0, -1, 0, 'C'), pin(32, -16, 1, 0, 'A'), pin(32, 16, 1, 0, 'B')];
    case 'scope': return [pin(-32, -16, -1, 0, 'CH1'), pin(-32, 16, -1, 0, 'CH2'), pin(32, 0, 1, 0, 'REF')];
    case 'npn': case 'pnp': return [pin(16, -32, 0, -1, 'C'), pin(-32, 0, -1, 0, 'B'), pin(16, 32, 0, 1, 'E')];
    case 'nmos': case 'pmos': return [pin(16, -32, 0, -1, 'D'), pin(-32, 0, -1, 0, 'G'), pin(16, 32, 0, 1, 'S')];
    case 'diode': case 'zener': return [pin(-32, 0, -1, 0, 'A'), pin(32, 0, 1, 0, 'K')];
    case 'voltage': case 'ac': case 'current': case 'signal': case 'voltmeter': case 'ammeter':
      return [pin(-32, 0, -1, 0, '+'), pin(32, 0, 1, 0, '−')];
    default: return [pin(-32, 0, -1, 0, '1'), pin(32, 0, 1, 0, '2')];
  }
}

export const rotatePoint = (p: Point, degrees: number): Point => {
  const rad = degrees * Math.PI / 180;
  const cos = +Math.cos(rad).toFixed(12), sin = +Math.sin(rad).toFixed(12);
  return point(p.x * cos - p.y * sin, p.x * sin + p.y * cos);
};
export function worldPins(part: Part) {
  return symbolPins(part.kind).map((p, index) => {
    const offset = rotatePoint(p, part.rotation), normal = rotatePoint(point(p.dx, p.dy), part.rotation);
    return {id: `${part.id}:${index}`, x: part.x + offset.x, y: part.y + offset.y, dx: normal.x, dy: normal.y, label: p.label};
  });
}
export type Terminal = ReturnType<typeof worldPins>[number];
export const terminalsOf = (circuit: Circuit) => new Map(circuit.parts.flatMap(worldPins).map(p => [p.id, p]));

// Remove redundant vertices without erasing a genuine reversal.
export function simplify(points: Point[]) {
  const result: Point[] = [];
  for (const p of points) {
    const b = result.at(-1);
    if (b && same(b, p)) continue;
    const a = result.at(-2);
    if (a && b && ((a.x === b.x && b.x === p.x && (b.y-a.y)*(p.y-b.y)>=0) ||
        (a.y === b.y && b.y === p.y && (b.x-a.x)*(p.x-b.x)>=0))) result.pop();
    result.push(point(p.x,p.y));
  }
  return result;
}

function candidates(a: Point, b: Point): Point[][] {
  if (a.x === b.x || a.y === b.y) return [[a,b]];
  // Outward rounding keeps half-grid ties between neighboring pins on the grid.
  const mid = snapPoint(point((a.x+b.x)/2, (a.y+b.y)/2), true);
  return [[a, point(b.x,a.y), b], [a, point(a.x,b.y), b],
    [a,point(mid.x,a.y),point(mid.x,b.y),b], [a,point(a.x,mid.y),point(b.x,mid.y),b]];
}
function routeCost(ps: Point[], a: Terminal, b: Terminal) {
  const points = simplify(ps);
  const first = points[1], last = points.at(-2);
  if (!first || !last) return 0;
  const wrongExit = (p: Point, t: Terminal) => (p.x-t.x)*t.dx+(p.y-t.y)*t.dy<0;
  let cost = (points.length-2)*3 + (wrongExit(first,a)?1e4:0) + (wrongExit(last,b)?1e4:0);
  for (let i=1; i<points.length; i++) cost += distance(points[i-1],points[i]);
  return cost;
}
export function routeWire(wire: Wire, terminals: Map<string,Terminal>): Point[] {
  const a = terminals.get(wire.a), b = terminals.get(wire.b);
  if (!a || !b) return [];
  if (wire.bends.length) {
    const anchors = [a,...wire.bends,b];
    const result: Point[] = [a];
    for (let i=1; i<anchors.length; i++) {
      const prev = anchors[i-1], next = anchors[i];
      if (prev.x !== next.x && prev.y !== next.y) {
        const followX = i === 1 ? a.dy === 0 : i === anchors.length-1 ? b.dx === 0 : result.at(-2)?.x === prev.x;
        result.push(followX ? point(next.x,prev.y) : point(prev.x,next.y));
      }
      result.push(next);
    }
    return simplify(result);
  }
  const out = (t: Terminal) => point(t.x+t.dx*GRID,t.y+t.dy*GRID);
  const ac = out(a), bc=out(b);
  const paths = [...candidates(a,b), ...candidates(ac,bc).map(p=>[a,...p,b])];
  // Ports facing away sometimes require a detour even when their y or x matches.
  if (a.dy === 0 && b.dy === 0) {
    const y = Math.min(a.y,b.y)-GRID*2;
    paths.push([a,ac,point(ac.x,y),point(bc.x,y),bc,b]);
  } else if (a.dx === 0 && b.dx === 0) {
    const x = Math.min(a.x,b.x)-GRID*2;
    paths.push([a,ac,point(x,ac.y),point(x,bc.y),bc,b]);
  }
  let best = paths[0], cost = Infinity;
  for (const p of paths) {
    const trimmed = simplify(p);
    let score = routeCost(trimmed,a,b);
    for (let i=2;i<trimmed.length;i++) {
      const [u,v,w]=trimmed.slice(i-2,i+1);
      if ((v.x-u.x)*(w.x-v.x)+(v.y-u.y)*(w.y-v.y)<0) score+=2e4;
    }
    if (score < cost) {cost=score;best=trimmed;}
  }
  return simplify(best);
}

export type Contact = {kind:'pin'; id:string; point:Point} |
  {kind:'wire'; id:string; segment:number; point:Point};
export type Routes = Map<string,Point[]>;
export function circuitGeometry(circuit: Circuit) {
  const pins=terminalsOf(circuit);
  const routes:Routes=new Map(circuit.wires.map(w=>[w.id,routeWire(w,pins)]));
  return {pins,routes};
}
export function closestContact(p:Point, pins:Map<string,Terminal>, routes:Routes, tolerance:number, snap:boolean):Contact|null {
  let found:Contact|null=null, best=tolerance;
  for (const terminal of pins.values()) {
    const d=distance(p,terminal);
    if(d<=best) {best=d;found={kind:'pin',id:terminal.id,point:terminal};}
  }
  if (found) return found;
  for (const [id,ps] of routes) {
    for (let i=0;i<ps.length-1;i++) {
      const a=ps[i], b=ps[i+1], horizontal=a.y===b.y;
      const clamp=(v:number,m:number,n:number)=>Math.max(Math.min(m,n),Math.min(Math.max(m,n),v));
      const projected=horizontal?point(clamp(p.x,a.x,b.x),a.y):point(a.x,clamp(p.y,a.y,b.y));
      const d=distance(p,projected);
      if(d<=best) {
        const rounded=snapPoint(projected,snap);
        const position=horizontal?point(clamp(rounded.x,a.x,b.x),a.y):point(a.x,clamp(rounded.y,a.y,b.y));
        best=d;found={kind:'wire',id,segment:i,point:position};
      }
    }
  }
  return found;
}

export function connectContacts(circuit:Circuit, start:Contact, end:Contact):Circuit {
  if (start.kind===end.kind && start.id===end.id) return circuit;
  const next:Circuit={...circuit,parts:[...circuit.parts],wires:[...circuit.wires]};
  const {routes}=circuitGeometry(circuit);
  function resolve(c:Contact) {
    if(c.kind==='pin') return c.id;
    const ps=routes.get(c.id), index=next.wires.findIndex(w=>w.id===c.id);
    if(!ps || index<0 || c.segment>=ps.length-1) return null;
    const wire=next.wires[index];
    if(same(c.point,ps[0])) return wire.a;
    if(same(c.point,ps[ps.length-1])) return wire.b;
    const junction=createPart('junction',c.point.x,c.point.y);
    next.parts.push(junction);
    const ref=`${junction.id}:0`;
    const first=simplify([...ps.slice(0,c.segment+1),c.point]);
    const second=simplify([c.point,...ps.slice(c.segment+1)]);
    next.wires.splice(index,1,{...wire,b:ref,bends:first.slice(1,-1)},
      {id:newId(),a:ref,b:wire.b,bends:second.slice(1,-1)});
    return ref;
  }
  const a=resolve(start),b=resolve(end);
  if(!a || !b || a===b || next.wires.some(w=>w.a===a && w.b===b || w.a===b && w.b===a)) return circuit;
  next.wires.push({id:newId(),a,b,bends:[]});
  return next;
}

// Keep both terminals fixed and insert an orthogonal return when an end segment moves.
export function moveSegment(ps:Point[],index:number,p:Point):Point[] {
  const a=ps[index],b=ps[index+1];
  if(!a||!b) return ps;
  const horizontal=a.y===b.y;
  const shifted=(q:Point)=>horizontal?point(q.x,p.y):point(p.x,q.y);
  const before=ps.slice(0,index), after=ps.slice(index+2);
  if(index===0) before.push(a);
  if(index===ps.length-2) after.unshift(b);
  return simplify([...before,shifted(a),shifted(b),...after]);
}

export function moveCorner(ps:Point[],index:number,p:Point):Point[] {
  const a=ps[index-1],b=ps[index],c=ps[index+1];
  if(!a||!b||!c) return ps;
  const previous=a.y===b.y?point(a.x,p.y):point(p.x,a.y);
  const next=b.y===c.y?point(c.x,p.y):point(p.x,c.y);
  return simplify([...ps.slice(0,index-1),...(index===1?[a]:[]),previous,p,next,
    ...(index===ps.length-2?[c]:[]),...ps.slice(index+2)]);
}

type PartCurrent = {current:number;pinCurrents?:number[]};
/** A bridge's current is fixed by the sum of terminal currents on one side. Ideal-wire
 * loops have no unique current distribution, so those edges receive no flow markers. */
export function wireCurrents(circuit:Circuit, readings:Record<string,PartCurrent>) {
  type Edge = {id:string; to:string; sign:number};
  const edges=new Map<string,Edge[]>(), loads=new Map<string,number>(), flows=new Map<string,number>();
  const edge=(a:string,b:string,id:string) => {
    if(!edges.has(a)) edges.set(a,[]);
    if(!edges.has(b)) edges.set(b,[]);
    edges.get(a)!.push({id,to:b,sign:1});edges.get(b)!.push({id,to:a,sign:-1});
  };
  for(const wire of circuit.wires) edge(wire.a,wire.b,wire.id);
  for(const p of circuit.parts) {
    const reading=readings[p.id];
    if(p.kind==='ground') edge('@ground',p.id+':0','@'+p.id);
    if(!reading) continue;
    const currents=reading.pinCurrents ?? [reading.current,-reading.current];
    currents.forEach((i,index)=>loads.set(p.id+':'+index,i));
  }
  const visited=new Map<string,number>();
  let clock=0;
  function walk(node:string,parentEdge:string):{low:number;current:number} {
    const entered=++clock;
    visited.set(node,entered);
    let low=entered, current=loads.get(node) ?? 0;
    for(const e of edges.get(node) ?? []) {
      if(e.id===parentEdge) continue;
      const stamp=visited.get(e.to);
      if(stamp!==undefined) {low=Math.min(low,stamp);continue;}
      const child=walk(e.to,e.id);
      low=Math.min(low,child.low);
      current+=child.current;
      if(child.low>entered && !e.id.startsWith('@')) flows.set(e.id,e.sign*child.current);
    }
    return {low,current};
  }
  if(edges.has('@ground')) walk('@ground','');
  for(const node of edges.keys()) if(!visited.has(node)) walk(node,'');
  return flows;
}
