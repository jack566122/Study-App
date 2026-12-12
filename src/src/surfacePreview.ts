import type { MathObject } from './model';

// Display-only sample for an empty 3D preview. Never inserted into a project.
export const emptySurfacePreview: MathObject[] = [{
  id: 'ui-empty-surface-preview', name: '预览示例',
  expression: 'sin(x)*cos(y)', color: '#587bea', visible: true,
}];
