import {expect, it} from 'vitest';
import {inventoryGroups, inventoryLabels} from './inventory';

it('offers each placeable mechanics model once, excluding legacy points', () => {
  const items = inventoryGroups.flatMap(group => group.items);
  expect(items.sort()).toEqual(Object.keys(inventoryLabels).filter(item => item !== 'point').sort());
});
