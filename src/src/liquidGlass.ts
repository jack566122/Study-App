import type { ThemeId } from './theme';

// Material only: dimensions, spacing and hit areas remain owned by workspace.css.
const common = { glassBlur: '3px', glassSaturation: '1.08', glassPressScale: '.97', glassReleaseDuration: '180ms' };
export const liquidGlassMaterials: Record<ThemeId, Record<string, string>> = {
  minimal: { ...common, glassTint: 'rgba(255,255,255,.08)', glassPressedTint: 'rgba(255,255,255,.27)', glassEdge: 'rgba(255,255,255,.78)', glassGloss: 'rgba(255,255,255,.27)', glassRim: 'rgba(87,108,143,.16)', glassIcon: '#34415D', glassActiveTint: 'rgba(83,96,239,.06)', glassShadow: '0 3px 12px rgba(38,58,89,.04)' },
  cyber: { ...common, glassBlur: '2px', glassTint: 'rgba(25,54,85,.10)', glassPressedTint: 'rgba(35,67,101,.20)', glassEdge: 'rgba(124,236,255,.72)', glassGloss: 'rgba(146,213,255,.28)', glassRim: 'rgba(98,89,196,.20)', glassIcon: '#F0FCFF', glassActiveTint: 'rgba(68,154,255,.08)', glassShadow: '0 3px 12px rgba(0,9,27,.10)' },
  jelly: { ...common, glassTint: 'rgba(252,249,255,.06)', glassPressedTint: 'rgba(246,239,255,.16)', glassEdge: 'rgba(255,255,255,.85)', glassGloss: 'rgba(255,255,255,.30)', glassRim: 'rgba(144,118,193,.18)', glassIcon: '#514177', glassActiveTint: 'rgba(153,116,246,.06)', glassShadow: '0 3px 12px rgba(104,76,151,.04)' },
};
