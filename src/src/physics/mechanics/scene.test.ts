import {describe, expect, it} from 'vitest';
import {createScene, isExperimentScene, placeObject, updateObject, worldGravity} from './scene';
import {loadExperiments, saveExperiment} from './experimentFiles';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

describe('mechanics scene', () => {
  it('preserves optional per-body force views and validates their shared display scale', () => {
    const storage = memoryStorage();
    const scene = {...createScene(), objects: [placeObject('box', {x: 0, y: 2}, false, 'b')],
      forceScale: 7.5, forceAnalysis: {b: {enabled: true, resultant: false, values: true, leverArm: false}}};
    saveExperiment(storage, {id: 'forces', name: '受力分析', scene});
    expect(loadExperiments(storage)[0].scene).toMatchObject({forceScale: 7.5, forceAnalysis: scene.forceAnalysis});
    expect(isExperimentScene(createScene())).toBe(true);
    expect(isExperimentScene({...scene, forceScale: 0})).toBe(false);
    expect(isExperimentScene({...scene, forceAnalysis: {b: {enabled: 'true', resultant: false}}})).toBe(false);
    expect(isExperimentScene({...scene, forceAnalysis: {b: {enabled: true, resultant: false}}})).toBe(true);
    expect(isExperimentScene({...scene, forceAnalysis: {b: {enabled: true, resultant: false, values: 'true'}}})).toBe(false);
  });
  it('gives particle balls the same default dimensions and material parameters as rigid balls at every grid scale', () => {
    for (const scale of [8, 54, 400, 2000]) {
      const particle = placeObject('particle', {x: 0, y: 3}, false, 'p', false, scale);
      const circle = placeObject('circle', {x: 0, y: 3}, false, 'c', false, scale);
      expect({...particle, id: 'c', kind: 'circle'}).toEqual(circle);
    }
  });
  it('preserves disabled gravity and its parameters in saved experiments', () => {
    const scene = {...createScene(), gravityEnabled: false, gravity: 4.5, gravityAngle: 30};
    const storage = memoryStorage();
    saveExperiment(storage, {id: 'g', name: '重力开关', scene});
    const reopened = loadExperiments(storage)[0].scene;
    expect(reopened).toMatchObject({gravityEnabled: false, gravity: 4.5, gravityAngle: 30});
    expect(worldGravity(reopened)).toEqual({x: 0, y: 0});
    const {gravityEnabled: _enabled, ...legacy} = createScene();
    expect(isExperimentScene(legacy)).toBe(true);
    expect(worldGravity(legacy)).toEqual({x: 0, y: -9.81});
    expect(isExperimentScene({...scene, gravityEnabled: 'false'})).toBe(false);
  });
  it('persists ground material parameters and accepts older scenes without them', () => {
    const storage = memoryStorage();
    const scene = {...createScene(), groundFriction: .25, groundRestitution: .6};
    saveExperiment(storage, {id: 'material', name: '材质参数', scene});
    expect(loadExperiments(storage)[0].scene).toMatchObject({groundFriction: .25, groundRestitution: .6});
    expect(isExperimentScene(createScene())).toBe(true);
    expect(isExperimentScene({...scene, groundFriction: -1})).toBe(false);
    expect(isExperimentScene({...scene, groundRestitution: 1.1})).toBe(false);
  });
  it('starts at standard downward gravity and preserves unsnapped decimal coordinates', () => {
    const scene = createScene();
    expect(worldGravity(scene)).toEqual({x: 0, y: -9.81});
    const box = placeObject('box', {x: 2.35, y: 1.2}, true, 'b');
    expect(box).toMatchObject({x: 2.35, y: 1.2, width: 1, height: 1});
    expect(placeObject('box', {x: 2.35, y: 1.2}, false, 'u')).toMatchObject({x: 2.35, y: 1.2});
    expect(updateObject(box, {x: 2.35, y: 1.2, width: 1.5})).toMatchObject({x: 2.35, y: 1.2, width: 1.5});
  });

  it('rejects settings that could produce invalid collision geometry', () => {
    const ball = placeObject('circle', {x: 0, y: 2}, false, 'c');
    expect(updateObject(ball, {radius: 0})).toBeNull();
    expect(updateObject(ball, {mass: NaN})).toBeNull();
    expect(updateObject(ball, {restitution: 1.1})).toBeNull();
  });

  it('can reopen two separate experiments with exact edit parameters', () => {
    const storage = memoryStorage();
    const first = createScene();
    first.objects = [placeObject('box', {x: 2.35, y: 1.2}, false, 'b')];
    saveExperiment(storage, {id: 'a', name: '下落实验', scene: first});
    saveExperiment(storage, {id: 's', name: '斜面实验', scene: createScene()});
    first.objects[0].x = 99;
    const reopened = loadExperiments(storage);
    expect(reopened.map(experiment => experiment.name)).toEqual(['斜面实验', '下落实验']);
    expect(reopened[1].scene.objects[0]).toMatchObject({x: 2.35, y: 1.2});
  });
});
