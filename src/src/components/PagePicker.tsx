import { ThemeSelect } from './ThemeSelect';
import { viewNames, type View } from '../model';
const shortNames: Record<View, string> = { '2d': '2D', polar:'极坐标', '3d': '3D', integral: '定积分', region: '二重积分', taylor: '泰勒', fourier: '傅里叶' };
export function PagePicker({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return <div className="workspace-page-picker header-page-picker"><ThemeSelect appearance="glass" label="选择页面" value={view} onChange={value => onChange(value as View)} options={Object.keys(viewNames).map(value => ({ value, label: shortNames[value as View] }))} /></div>;
}
