import type {ObjectKind} from './scene';
import type {ConnectionKind} from './connections';

export const modelPalette = [
  {name: '晴空蓝', color: '#7DBCF0'},
  {name: '薄荷绿', color: '#7DCEB1'},
  {name: '奶油黄', color: '#F2D17D'},
  {name: '浅雾紫', color: '#B7A2E7'},
  {name: '珊瑚粉', color: '#EFA4AC'},
  {name: '清泉青', color: '#76C9D6'},
  {name: '杏子橙', color: '#EDB28B'},
  {name: '云朵白', color: '#E4EBF5'},
] as const;

const defaults: Record<ObjectKind | ConnectionKind, string> = {
  point: '#B7A2E7', particle: '#F2D17D', circle: '#7DBCF0', box: '#7DBCF0',
  ramp: '#7DCEB1', arcPlatform: '#7DCEB1', arc: '#76C9D6', platform: '#76C9D6', wall: '#B7A2E7',
  rope: '#EDB28B', rod: '#B7A2E7', spring: '#7DBCF0',
};

export const isModelColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
export const modelColor = (kind: ObjectKind | ConnectionKind, color?: string) => isModelColor(color) ? color.toUpperCase() : defaults[kind];

/** Mix in sRGB, retaining a hue-related edge/shade for every custom base color. */
export function mixColor(color: string, other: string, amount: number) {
  const channel = (offset: number) => Math.round(parseInt(color.slice(offset, offset + 2), 16) * (1 - amount)
    + parseInt(other.slice(offset, offset + 2), 16) * amount).toString(16).padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`.toUpperCase();
}

export function colorShades(color: string) {
  return {base: color, light: mixColor(color, '#FFFFFF', .19), shade: mixColor(color, '#24364D', .13),
    rim: mixColor(color, '#24364D', .26), glow: mixColor(color, '#FFFFFF', .46)};
}
