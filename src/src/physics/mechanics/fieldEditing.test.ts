import {expect, it} from 'vitest';
import {createField, compileField} from './fields';
import {editField, finishFieldDrawing, resizeFieldGeometry} from './fieldEditing';
import {createScene, isExperimentScene, placeObject, updateObject} from './scene';
import {numberSceneItems} from './itemNumbers';
import {saveExperiment, loadExperiments} from './experimentFiles';

it('keeps the opposite edge fixed in rotated field resizing without creating a collider', () => {
  const field = {...createField('electricField', {x: 1, y: 2}, 'e'), angle: 90, width: 4, height: 2};
  const resized = editField(field, 'e', {x: 1, y: 4}, {x: 1, y: 5});
  expect(resized.width).toBe(5); expect(resized.height).toBe(2);
  expect(resized.y - resized.width / 2).toBe(field.y - field.width / 2);
  const moved = editField(resized, undefined, {x: 0, y: 0}, {x: 2, y: -1});
  expect(moved.x).toBe(resized.x + 2); expect(moved.y).toBe(resized.y - 1);
  expect(moved.width).toBe(5); expect(moved.angle).toBe(90);
});

it.each(['x^2+y^2<=1', 'X^2+Y^2<=1'])('moves, rotates and stretches the actual implicit region %s', expression => {
  const field = {...createField('forceField', {x: 0, y: 0}, 'f'), shape: 'mathematical' as const,
    conditions: [{id: 'c', operation: 'intersection' as const, expression}]};
  const sized = resizeFieldGeometry(field, 8, 3);
  expect(compileField(sized).contains({x: 1.9, y: 0})).toBe(true);
  expect(compileField(sized).contains({x: 0, y: 1.1})).toBe(false);
  const moved = {...sized, x: 3, angle: 90};
  expect(compileField(moved).contains({x: 3, y: 1.9})).toBe(true);
  expect(compileField(moved).contains({x: 4.1, y: 0})).toBe(false);
});

it('keeps a mathematical region valid after hundreds of independent resize gestures', () => {
  let field = {...createField('forceField', {x: 0, y: 0}, 'f'), shape: 'mathematical' as const,
    conditions: [{id: 'c', operation: 'intersection' as const, expression: 'X^2+(y/2)^2<=1'}]};
  for (let i = 0; i < 200; i++) field = resizeFieldGeometry(field, field.width * 1.01, field.height * 1.005) as typeof field;
  const compiled = compileField(field);
  expect(compiled.error).toBeUndefined();
  expect(compiled.contains({x: Math.pow(1.01,200) * .9, y: 0})).toBe(true);
  expect(compiled.contains({x: 0, y: 2 * Math.pow(1.005,200) * 1.1})).toBe(false);
});

it('turns a freehand polygon into the same exact region after translation and resize', () => {
  const drawn = finishFieldDrawing(createField('magneticField', {x: 0, y: 0}, 'b'), [{x: 2, y: 3}, {x: 4, y: 3}, {x: 3, y: 5}])!;
  expect(compileField(drawn).contains({x: 3, y: 4})).toBe(true);
  expect(compileField(drawn).contains({x: 2.1, y: 4.9})).toBe(false);
  expect(finishFieldDrawing(drawn, [{x: 0, y: 0}])).toBeNull();
});

it('round-trips fields, independent numbering and charge while accepting old uncharged scenes', () => {
  const scene = numberSceneItems({...createScene(), fields: [createField('electricField', {x: 2, y: 0}, 'e')],
    objects: [{...placeObject('particle', {x: 0, y: 2}, false, 'p'), charge: -.25}]});
  let value: string | null = null;
  const storage = {getItem: () => value, setItem: (_key: string, next: string) => {value = next;}};
  saveExperiment(storage, {id: 'test', name: '电场实验', scene});
  expect(loadExperiments(storage)[0].scene).toEqual(scene);
  expect(scene.fields![0].number).not.toBe(scene.objects[0].number);
  expect(isExperimentScene({...createScene(), objects: [placeObject('box', {x: 0, y: 1}, false, 'old')]})).toBe(true);
  expect(updateObject(scene.objects[0], {charge: 0})!.charge).toBe(0);
  expect(isExperimentScene({...scene, fields: [{...scene.fields![0], id: 'p'}]})).toBe(false);
  expect(isExperimentScene({...scene, fields: [{...scene.fields![0], number: Number.MAX_SAFE_INTEGER}]})).toBe(false);
});
