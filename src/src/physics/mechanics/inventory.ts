import {connectionLabels, type ConnectionKind} from './connections';
import {objectLabels, type ObjectKind} from './scene';
import {fieldLabels, type FieldKind} from './fields';

export type InventoryItem = ObjectKind | ConnectionKind | FieldKind;
export const inventoryLabels = {...objectLabels, ...connectionLabels, ...fieldLabels};
export const inventoryGroups: {name: string; items: InventoryItem[]}[] = [
  {name: '物体', items: ['particle', 'box', 'circle']},
  {name: '连接件', items: ['rope', 'rod', 'spring']},
  {name: '环境', items: ['ramp', 'wall', 'platform', 'arc', 'arcPlatform']},
  {name: '场', items: ['electricField', 'magneticField', 'forceField']},
];
export function isConnectionItem(item: InventoryItem): item is ConnectionKind {
  return Object.hasOwn(connectionLabels, item);
}
