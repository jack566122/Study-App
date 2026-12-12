import {describe, expect, it} from 'vitest';
import {colorShades, isModelColor, modelColor, modelPalette} from './modelColors';
import {createScene, isExperimentScene, placeObject} from './scene';
import {createConnection} from './connections';
import {loadExperiments, saveExperiment} from './experimentFiles';
import {createSimulation} from './simulation';

describe('soft model appearance', () => {
  it('uses a cohesive default palette and generates bounded highlights for any hex color', () => {
    expect(new Set(modelPalette.map(item => item.color)).size).toBe(8);
    expect(modelColor('box')).toBe(modelPalette[0].color);
    for (const color of [...modelPalette.map(item => item.color), '#000000', '#FFFFFF', '#20b183']) {
      expect(isModelColor(color)).toBe(true);
      for (const shade of Object.values(colorShades(color))) expect(isModelColor(shade)).toBe(true);
    }
    for (const bad of ['red', '#fff', '#12345678', 'url(test)', 123, null]) expect(isModelColor(bad)).toBe(false);
    expect(modelColor('circle', '#abC123')).toBe('#ABC123');
  });
  it('loads old scenes and preserves independent body/connection colors through save and reopen', () => {
    const scene = createScene();
    scene.objects = [placeObject('box', {x: 0, y: 3}, false, 'a'), placeObject('circle', {x: 2, y: 3}, false, 'b')];
    scene.connections = [createConnection('spring', {bodyId: 'a', x: 0, y: 0}, {bodyId: 'b', x: 0, y: 0}, scene.objects, 's')!];
    expect(isExperimentScene(scene)).toBe(true);
    scene.objects[0].color = '#7DBCF0'; scene.objects[1].color = '#123ABC'; scene.connections[0].color = '#B7A2E7';
    let raw: string | null = null;
    const storage = {getItem: () => raw, setItem: (_key: string, value: string) => {raw = value;}};
    saveExperiment(storage, {id: 'test', name: '配色', scene});
    expect(loadExperiments(storage)[0].scene.objects.map(item => item.color)).toEqual(['#7DBCF0', '#123ABC']);
    expect(loadExperiments(storage)[0].scene.connections![0].color).toBe('#B7A2E7');
    expect(isExperimentScene({...scene, objects: [{...scene.objects[0], color: '#XYZXYZ'}]})).toBe(false);
    expect(isExperimentScene({...scene, connections: [{...scene.connections[0], color: 'red'}]})).toBe(false);
  });
  it('does not change any simulated motion or inertia when appearance metadata changes', () => {
    const body = {...placeObject('box', {x: 0, y: 4}, false, 'a'), angularVelocity: 35, vx: 2};
    const scene = {...createScene(), objects: [body]};
    const control = createSimulation(scene), colored = createSimulation({...scene, objects: [{...body, color: '#F2D17D'}]});
    for (let i = 0; i < 240; i++) {control.step(); colored.step();}
    expect(colored.read('a')).toEqual(control.read('a'));
    expect(colored.time).toBe(control.time);
  });
});
