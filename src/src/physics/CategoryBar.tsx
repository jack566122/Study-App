import {useState, type ReactNode} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import {LiquidGlassButton} from '../components/LiquidGlass';
import './categoryBar.css';

type Props<T extends string> = {
  label: string;
  className: string;
  groups: {name: string; items: T[]}[];
  disabled: boolean;
  onSwitch: () => void;
  children: (item: T, index: number) => ReactNode;
};

export function CategoryBar<T extends string>({label, className, groups, disabled, onSwitch, children}: Props<T>) {
  const [page, setPage] = useState(0);
  const current = groups[page];
  function change(delta: number) {
    onSwitch();
    setPage(index => (index + delta + groups.length) % groups.length);
  }
  return <div className={`physics-category-bar ${className}`} role="group" aria-label={label}>
    <LiquidGlassButton aria-label="上一分类" disabled={disabled} onClick={() => change(-1)}>
      <ChevronLeft size={20}/>
    </LiquidGlassButton>
    <span className="physics-category-name" aria-live="polite">{current.name}</span>
    <div className="physics-category-items">{current.items.map(children)}</div>
    <LiquidGlassButton aria-label="下一分类" disabled={disabled} onClick={() => change(1)}>
      <ChevronRight size={20}/>
    </LiquidGlassButton>
  </div>;
}
