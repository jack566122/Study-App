import type {ReactNode, SVGProps} from 'react';
import type {Kind, Part} from './model';

type SymbolProps = Omit<SVGProps<SVGSVGElement>, 'viewBox'> & {
  kind: Kind;
  p?: Part['p'];
  lit?: number;
  rotation?: number;
};
const path = (d: string) => <path d={d}/>;
const solid = (d: string) => <path d={d} stroke="none" fill="currentColor"/>;
const dot = (cx: number, cy: number) => <circle cx={cx} cy={cy} r="1.75" fill="var(--ec-paper, #fff)"/>;
const pinLabels = (items: [string,number,number][]) => <g stroke="none" fill="currentColor" fontSize="5.8" fontWeight="650" textAnchor="middle">
  {items.map(([text,x,y])=><text key={text} x={x} y={y}>{text}</text>)}
</g>;

/** The same artwork and terminal coordinates are used in the hotbar and on the sheet. */
export function CircuitSymbol({kind,p={},lit=0,rotation=0,width=36,height=36,...svg}:SymbolProps) {
  const leads = path('M-32 0H-16 M16 0H32');
  const circle = <circle r="16" fill="var(--ec-paper, #fff)"/>;
  const closed = Number(p.closed ?? 0) !== 0;
  let body:ReactNode;
  switch(kind) {
    case 'voltage': body=<>{leads}{circle}{path('M-11 0H-3 M-7 -4V4 M4 0H11')}</>;break;
    case 'current': body=<>{leads}{circle}{path('M-9 0H4')}{solid('M10 0L2 -4V4Z')}</>;break;
    case 'ac': body=<>{leads}{circle}{path('M-11 0Q-6 -13 0 0T11 0')}</>;break;
    case 'signal': {
      const wave=String(p.wave ?? 'sine');
      const trace = wave==='square'?'M-11 5H-8V-5H0V5H8V-5H11':
        wave==='triangle'?'M-11 3L-6 -5 1 5 7 -5 11 2':'M-11 0Q-6 -13 0 0T11 0';
      body=<>{leads}<rect x="-16" y="-14" width="32" height="28" rx="2" fill="var(--ec-paper, #fff)"/>{path(trace)}</>;
      break;
    }
    case 'resistor': body=<>{leads}<rect x="-16" y="-6" width="32" height="12" fill="var(--ec-paper, #fff)"/></>;break;
    case 'capacitor': body=path('M-32 0H-4 M4 0H32 M-4 -14V14 M4 -14V14');break;
    case 'inductor': body=path('M-32 0H-20 C-20 -14 -10 -14 -10 0 C-10 -14 0 -14 0 0 C0 -14 10 -14 10 0 C10 -14 20 -14 20 0 H32');break;
    case 'pot': {
      const tip = -15 + Math.min(1,Math.max(0,Number(p.position ?? .5))) * 30;
      body=<>{leads}<rect x="-16" y="-6" width="32" height="12" fill="var(--ec-paper, #fff)"/>
        {path(`M0 32V24H${tip}V12`)}{solid(`M${tip} 6.3 l-3.1 7 h6.2Z`)}
        <path data-wiper="" d={`M${tip} 8V20H0V24`} fill="none" stroke="transparent" strokeWidth="12" className="ec-wiper-hit"/>
      </>;break;
    }
    case 'diode': case 'zener':
      body=<>{path('M-32 0H-9 M9 0H32')}<path d="M-9 -10L9 0 -9 10Z" fill="var(--ec-paper, #fff)"/>
        {path(kind==='zener'?'M5 -13L9 -10V10L13 13':'M9 -10V10')}</>;break;
    case 'npn': case 'pnp':
      body=<><circle r="20" fill="var(--ec-paper, #fff)"/>{path('M-32 0H-6 M-6 -12V12 M-6 -5L16 -20V-32 M-6 5L16 20V32')}
        <path d="M-6 -12V12" strokeWidth="2.9"/>
        {solid(kind==='npn'?'M14.8 19.3L6.5 17.9 10.4 12.4Z':'M-.5 8.7L7.8 10.2 3.9 15.7Z')}
        {pinLabels([['C',24,-20],['E',24,24]])}</>;break;
    case 'nmos': case 'pmos':
      body=<>{path('M-32 0H-11 M-11 -13V13 M-5 -14V-7 M-5 -3V3 M-5 7V14 M-5 -11H16V-32 M-5 11H16V32 M16 11V0H-2')}
        {solid(kind==='nmos'?'M-3 0L5 -4V4Z':'M12 0L4 -4V4Z')}{pinLabels([['D',23,-21],['S',23,26]])}</>;break;
    case 'ammeter': case 'voltmeter':
      body=<>{leads}{circle}<g transform={`rotate(${-rotation})`}>
        <text y="5.8" textAnchor="middle" fontSize="17" fontWeight="600" stroke="none" fill="currentColor">{kind==='ammeter'?'A':'V'}</text>
      </g></>;break;
    case 'scope':
      body=<>{path('M-32 -16H-19 M-32 16H-19 M19 0H32')}
        <rect x="-19" y="-20" width="38" height="40" rx="2" fill="var(--ec-paper, #fff)"/>
        {path('M-13 0H-8L-4 -9 2 8 6 -3 9 0H13')}
        {pinLabels([['1',-13,-11],['2',-13,15],['⊥',12,15]])}</>;break;
    case 'spst':
      body=<>{path('M-32 0H-14 M14 0H32')}{path(closed?'M-14 0H14':'M-14 0L11 -14')}{dot(-14,0)}{dot(14,0)}</>;break;
    case 'spdt':
      body=<>{path('M-32 0H-13 M14 -16H32 M14 16H32')}{path(closed?'M-13 0L14 16':'M-13 0L14 -16')}
        {dot(-13,0)}{dot(14,-16)}{dot(14,16)}</>;break;
    case 'button':
      body=<>{path('M-32 0H-12 M12 0H32')}{path(closed?'M-13 0H13 M0 0V-9 M-6 -9H6':'M-13 -6H13 M0 -6V-15 M-6 -15H6')}
        {dot(-12,0)}{dot(12,0)}</>;break;
    case 'lamp':
      body=<>{leads}<circle r="16" fill={lit>0?`hsl(45 100% ${94-33*Math.min(1,lit)}%)`:'var(--ec-paper, #fff)'}/>
        {lit>.15 && <circle r="19.4" fill="none" stroke="#eaaa33" strokeOpacity={Math.min(.45,lit*.45)} strokeWidth="2.7"/>}
        {path('M-11.3 -11.3L11.3 11.3 M-11.3 11.3L11.3 -11.3')}</>;break;
    case 'ground': body=path('M0 -16V3 M-13 3H13 M-8.5 8H8.5 M-4 13H4');break;
    case 'junction': body=<circle r="4.2" stroke="none" fill="currentColor"/>;break;
  }
  return <svg {...svg} width={width} height={height} viewBox="-36 -36 72 72" overflow="visible" fill="none"
    stroke="currentColor" strokeWidth="1.95" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{body}</svg>;
}
