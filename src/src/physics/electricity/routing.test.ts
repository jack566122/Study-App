import {describe,expect,it} from 'vitest';
import {createPart,labels,pinCount,type Circuit,type Kind,type Part,type Point,type Wire} from './model';
import {circuitGeometry,closestContact,connectContacts,moveCorner,moveSegment,routeWire,symbolPins,terminalsOf,wireCurrents,worldPins} from './routing';

const component=(kind:Kind,id:string,x:number,y:number,rotation=0):Part=>({...createPart(kind,x,y,id),rotation});
const wire=(id:string,a:string,b:string,bends:Point[]=[]):Wire=>({id,a,b,bends});
const orthogonal=(ps:Point[])=>ps.every((p,i)=>!i||p.x===ps[i-1].x||p.y===ps[i-1].y);
const crossing:Circuit={
  parts:[component('resistor','L',-96,0),component('resistor','R',96,0),
    component('resistor','U',0,-96,90),component('resistor','D',0,96,90),component('pot','P',-96,96)],
  wires:[wire('h','L:1','R:0'),wire('v','U:1','D:0')]
};
describe('component terminals and orthogonal wire routes',()=>{
  it('uses the same terminal counts as the electrical model, and rotates around symbol centers',()=>{
    for(const kind of Object.keys(labels) as Kind[]) {
      expect(symbolPins(kind)).toHaveLength(pinCount(kind));
      for(const p of symbolPins(kind)) expect(p.x%16===0 && p.y%16===0).toBe(true);
    }
    const bjt=component('npn','Q',32,-32,90);
    expect(worldPins(bjt).map(p=>[p.label,p.x,p.y])).toEqual([['C',64,-16],['B',32,-64],['E',0,-16]]);
    expect(symbolPins('pot').map(p=>p.label)).toEqual(['A','B','W']);
    expect(symbolPins('scope').map(p=>p.label)).toEqual(['CH1','CH2','REF']);
  });
  it('recomputes both fixed and manual paths after translation and rotation',()=>{
    const a=component('resistor','a',0,0), b=component('resistor','b',112,32,90);
    for(const bends of [[],[{x:48,y:0},{x:48,y:-64},{x:112,y:-64}]]) {
      for(const [x,y,rotation] of [[0,0,0],[16,16,90],[-32,-64,180],[0,32,270]]) {
        const c:Circuit={parts:[{...a,x,y,rotation},b],wires:[wire('w','a:1','b:0',bends)]};
        const {pins,routes}=circuitGeometry(c), route=routes.get('w')!;
        expect(orthogonal(route)).toBe(true);
        expect(pins.get('a:1')).toMatchObject(route[0]);
        expect(pins.get('b:0')).toMatchObject(route.at(-1)!);
      }
    }
  });
  it('keeps crossings electrically independent and splits only the touched wire on branch creation',()=>{
    const {pins,routes}=circuitGeometry(crossing), p={x:0,y:0};
    expect(routes.get('h')).toEqual([{x:-64,y:0},{x:64,y:0}]);
    expect(routes.get('v')).toEqual([{x:0,y:-64},{x:0,y:64}]);
    const target=closestContact(p,pins,routes,3,true)!;
    const start=closestContact({x:-64,y:96},pins,routes,4,true)!;
    const result=connectContacts(crossing,start,target);
    expect(result.parts).toHaveLength(6);
    const junction=result.parts.at(-1)!;
    expect(junction).toMatchObject({kind:'junction',...p});
    expect(result.wires.filter(w=>[w.a,w.b].includes(junction.id+':0'))).toHaveLength(3);
    const untouched=target.id==='h'?'v':'h';
    expect(result.wires.find(w=>w.id===untouched)).toBe(crossing.wires.find(w=>w.id===untouched));
    expect(crossing.wires).toHaveLength(2);
  });
  it('gives terminals priority over wires and reuses endpoints and existing junctions',()=>{
    const {pins,routes}=circuitGeometry(crossing),pos={x:-63,y:1};
    const hit=closestContact(pos,pins,routes,4,true)!;
    expect(hit).toMatchObject({kind:'pin',id:'L:1'});
    expect(connectContacts(crossing,hit,{kind:'pin',id:'R:0',point:{x:64,y:0}})).toBe(crossing);
    const attached=connectContacts(crossing,{kind:'pin',id:'P:2',point:{x:-96,y:128}},
      {kind:'wire',id:'h',segment:0,point:{x:-64,y:0}});
    expect(attached.parts).toHaveLength(5);
    expect(attached.wires.at(-1)).toMatchObject({a:'P:2',b:'L:1'});
  });
  it('preserves the fixed lead positions while dragging a segment or an elbow',()=>{
    const ps=[{x:0,y:0},{x:64,y:0},{x:64,y:32},{x:96,y:32}];
    const check=(result:Point[])=>{
      expect(result[0]).toEqual(ps[0]);expect(result.at(-1)).toEqual(ps.at(-1));
      expect(orthogonal(result)).toBe(true);
    };
    for(let i=0;i<ps.length-1;i++) check(moveSegment(ps,i,{x:80,y:16}));
    for(let i=1;i<ps.length-1;i++) check(moveCorner(ps,i,{x:48,y:16}));
    const moved=moveSegment([{x:-64,y:0},{x:64,y:0}],0,{x:0,y:32});
    const w=wire('h','L:1','R:0',moved.slice(1,-1));
    expect(routeWire(w,terminalsOf(crossing))).toEqual(moved);
  });
});

describe('current direction on ideal wires',()=>{
  it('uses KCL across an explicit branch and respects the stored orientation of each wire',()=>{
    const c:Circuit={parts:[component('current','S',0,0),component('resistor','A',64,0),
      component('resistor','B',64,64),component('junction','J',32,0)],
      wires:[wire('s','S:0','J:0'),wire('a','A:0','J:0'),wire('b','J:0','B:0')]};
    const flows=wireCurrents(c,{S:{current:-3},A:{current:2},B:{current:1}});
    expect([...['s','a','b'].map(id=>flows.get(id))]).toEqual([3,-2,1]);
  });
  it('omits indeterminate ideal-wire loops and uses the reference for separate ground marks',()=>{
    const c:Circuit={parts:[component('ground','G1',0,0),component('ground','G2',0,64),
      component('resistor','A',64,0),component('resistor','B',64,64)],
      wires:[wire('p','A:0','G1:0'),wire('q','G2:0','B:0')]};
    const loads={A:{current:1},B:{current:-1}};
    expect(wireCurrents(c,loads).get('p')).toBe(-1);
    expect(wireCurrents(c,loads).get('q')).toBe(-1);
    c.wires.push(wire('parallel','G1:0','A:0'));
    const flows=wireCurrents(c,loads);
    expect(flows.has('p')).toBe(false);expect(flows.has('parallel')).toBe(false);
    expect(flows.get('q')).toBe(-1);
  });
});
