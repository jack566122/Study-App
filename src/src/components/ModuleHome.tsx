import {Atom,Box,CircuitBoard,FolderOpen,Languages,Settings2,Sigma,Sparkles} from 'lucide-react';
import {useState,type ReactNode} from 'react';
import {modules, type ModuleId} from '../moduleCatalog';
import {LiquidGlassButton} from './LiquidGlass';

const marks: Record<ModuleId, {tone: string; drawing: ReactNode}> = {
  functions: {tone: 'coral', drawing: <>
    <path className="module-home-icon-guide" d="M3 15.5h20M12 4v18m0-18-2 2m2-2 2 2"/>
    <path d="M3 16c3.5-8 6.5-5.8 9-.5s5.7 5.9 11-6"/>
  </>},
  scientific: {tone: 'rose', drawing: <>
    <rect className="module-home-icon-guide" x="3.5" y="3.5" width="19" height="19" rx="4"/>
    <path d="M7 9h5m-2.5-2.5v5M15 9h4m-11.5 6.5 4 4m0-4-4 4m7.5-3.5h4m-4 3h4"/>
  </>},
  calculus: {tone: 'violet', drawing: <>
    <path className="module-home-icon-guide" d="M4 8h5m8 10h5"/>
    <path d="M17.6 4.5c-2.4-2.5-4.3.6-4.6 4.3l-1 8.1c-.4 4.1-1.9 7.2-4.7 4.9"/>
  </>},
  equations: {tone: 'blue', drawing: <>
    <path d="M4 10c3-1.3 3.3.1 4.2 3.4l.7 2.1c.9 2.7 2.4 2.6 3.8.7m-.9-6.5c-.5-.5-1.4-.4-2.2.8l-4 6.5c-.7 1-1.7 1-2.2.4"/>
    <path className="module-home-icon-guide" d="M16 11.5h6.5m-6.5 4h6.5"/>
  </>},
  geometry: {tone: 'azure', drawing: <>
    <path d="m12.2 6.9-6.9 12m1.5 1.6h12.4m1.5-1.6-6.9-12"/>
    <path className="module-home-icon-guide" d="m9.2 20.5 4.8-7.7"/>
    <circle cx="13" cy="5.5" r="1.6"/><circle cx="5" cy="20.5" r="1.6"/><circle cx="21" cy="20.5" r="1.6"/>
  </>},
  complex: {tone: 'mint', drawing: <>
    <path className="module-home-icon-guide" d="M7 4v15h15M7 19h13V8h-6" strokeDasharray="1.25 2.25"/>
    <path d="m7 19 7-11m-4.1 1 4.1-1 .5 4.2"/>
    <circle cx="7" cy="19" r="1.4" fill="currentColor" stroke="none"/>
  </>},
  sequences: {tone: 'amber', drawing: <>
    <path className="module-home-icon-guide" d="M4 5v16h18M8.5 17v4m5-8v8m5-14v14"/>
    <circle cx="8.5" cy="17" r="1.35" fill="currentColor" stroke="none"/>
    <circle cx="13.5" cy="13" r="1.35" fill="currentColor" stroke="none"/>
    <circle cx="18.5" cy="7" r="1.35" fill="currentColor" stroke="none"/>
  </>},
  expansion: {tone: 'iris', drawing: <>
    <path d="M20 7v-2H6l8 8-8 8h14v-2"/>
    <path className="module-home-icon-guide" d="M4 13h4m10 0h4"/>
  </>},
  transforms: {tone: 'teal', drawing: <>
    <path d="M3 8h2c2 0 2-3 4-3s2 6 4 6 2-6 4-6 2 3 4 3h2"/>
    <path className="module-home-icon-guide" d="M3 21h20"/>
    <path d="M7 21v-2m4 2v-4m4 4v-7m4 7v-3"/>
  </>},
};

type ModuleHomeProps = {
  hidden: boolean;
  onChoose: (module: ModuleId) => void;
  onMechanics: () => void;
  onElectricity: () => void;
  onProjects: () => void;
  onSettings: () => void;
};

export function ModuleHome({hidden, onChoose, onMechanics, onElectricity, onProjects, onSettings}: ModuleHomeProps) {
  const [subject,setSubject]=useState('数学');
  const subjects=[{name:'数学',Icon:Sigma},{name:'物理',Icon:Atom},{name:'英语',Icon:Languages},{name:'AI',Icon:Sparkles}];
  const SubjectIcon=subjects.find(item=>item.name===subject)!.Icon;
  return <main className="module-home" aria-label="慧学 首页" hidden={hidden}>
    <div className="module-home-content">
      <header className="module-home-header">
        <h1>慧学</h1>
        <div className="module-home-actions">
          <LiquidGlassButton aria-label="项目管理" title="项目管理" onClick={onProjects}><FolderOpen size={20}/></LiquidGlassButton>
          <LiquidGlassButton aria-label="设置" title="设置" onClick={onSettings}><Settings2 size={21}/></LiquidGlassButton>
        </div>
      </header>
      <nav className="module-home-grid" aria-label="数学模块" hidden={subject!=='数学'}>
        {modules.map(({value, label}) => {
          const mark = marks[value];
          return <button key={value} type="button" data-module={value} data-tone={mark.tone} className="module-home-card" onClick={() => onChoose(value)}>
            <span className="module-home-icon" aria-hidden="true">
              <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
                {mark.drawing}
              </svg>
            </span>
            <strong>{label}</strong>
          </button>;
        })}
      </nav>
      {subject==='物理'&&<nav className="module-home-grid" aria-label="物理模块">
        <button type="button" data-module="mechanics" data-tone="azure" className="module-home-card" onClick={onMechanics}>
          <span className="module-home-icon" aria-hidden="true"><Box size={26} strokeWidth={1.45}/></span>
          <strong>力学</strong>
        </button>
        <button type="button" data-module="electricity" data-tone="mint" className="module-home-card" onClick={onElectricity}>
          <span className="module-home-icon" aria-hidden="true"><CircuitBoard size={26} strokeWidth={1.45}/></span>
          <strong>电学</strong>
        </button>
      </nav>}
      {(subject==='英语'||subject==='AI')&&<section className="home-subject-placeholder" aria-label={`${subject}预留页面`}>
        <span className="home-subject-symbol"><SubjectIcon size={34} strokeWidth={1.35}/></span>
        <h2>{subject}</h2><p>功能即将加入</p>
      </section>}
    </div>
    <nav className="home-subject-dock" aria-label="学科导航">
      {subjects.map(({name,Icon})=><button key={name} type="button" aria-pressed={subject===name} onClick={()=>setSubject(name)}>
        <Icon size={22} strokeWidth={1.65} aria-hidden="true"/><span>{name}</span>
      </button>)}
    </nav>
  </main>;
}
