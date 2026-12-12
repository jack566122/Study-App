import {describe, expect, it} from 'vitest';
import {compileReadout, evaluateReadout, type BodyMeasurement} from './telemetry';
import {createScene, isExperimentScene, placeObject} from './scene';
import {createSimulation, SIMULATION_STEP} from './simulation';
import {createConnection, createHangingConnection} from './connections';
import {numberSceneItems} from './itemNumbers';
import {loadExperiments, saveExperiment} from './experimentFiles';

describe('mechanics readouts', () => {
  const body: BodyMeasurement = {id: 'a', number: 1, x: 2.35, y: 4, vx: 3, vy: 4, ax: 0, ay: -9.81};
  const measurements = new Map([[1, body], [2, {...body, id: 'b', number: 2, x: 1, y: 2, vx: 0, vy: 0}]]);
  const read = (expression: string) => evaluateReadout(compileReadout(expression), measurements);

  it('evaluates physical quantities, arithmetic precedence, negative values and derived units', () => {
    expect(read('v(1)')).toEqual({value: 5, unit: 'm/s'});
    expect(read('a(1)')).toEqual({value: 9.81, unit: 'm/s²'});
    expect(read('x(1)-x(2)')).toEqual({value: 1.35, unit: 'm'});
    expect(read('2×(y(1)+y(2))÷3')).toEqual({value: 4, unit: 'm'});
    expect(read('-v(1)*v(1)')).toEqual({value: -25, unit: 'm²/s²'});
    expect(read('1+2*3')).toEqual({value: 7, unit: ''});
  });

  it('rejects malformed or unsafe expressions and handles missing bodies and zero division', () => {
    for (const expression of ['', 'v()', 'v(-1)', 'v(1+1)', 'v(1', 'x(1);alert(1)', 'sin(1)', '1..2', '2x(1)']) {
      expect(() => read(expression)).toThrow();
    }
    expect(() => read('x(99)')).toThrow('物体 #99');
    expect(() => read('v(1)/v(2)')).toThrow('除数为 0');
    expect(() => read('x(1)+v(1)')).toThrow('单位须一致');
    expect(() => compileReadout('('.repeat(30) + '1' + ')'.repeat(30))).toThrow('嵌套');
    const pending = new Map([[1, {...body, ax: null, ay: null}]]);
    expect(() => evaluateReadout(compileReadout('a(1)'), pending)).toThrow('等待下一物理步');
    expect(() => evaluateReadout(compileReadout('a(1)+a(99)'), pending)).toThrow('物体 #99');
  });

  it('records acceleration from each actual fixed step including collision impulses and clock resets', () => {
    const particle = {...placeObject('particle', {x: 0, y: 3}, false, 'a'), number: 1};
    const run = createSimulation({...createScene(), ground: false, objects: [particle]});
    expect(run.measurements()[0].ay).toBeNull();
    run.advance(10 * SIMULATION_STEP, 1);
    const sample = run.measurements()[0];
    expect(sample.ay).toBeCloseTo(-9.81, 9);
    expect(sample.vy).toBeCloseTo(-.8175, 9);
    expect(run.measurements()[0]).toEqual(sample);
    run.resetTime(); expect(run.measurements()[0]).toEqual(sample);
    run.replaceObject({...run.snapshot()[0], vy: 2});
    expect(run.measurements()[0].ay).toBeNull();
    run.step(); expect(run.measurements()[0].ay).toBeCloseTo(-9.81, 9);

    const falling = createSimulation({...createScene(), objects: [{...particle, y: 1.3, vy: -3, restitution: 0}], groundRestitution: 0});
    let hit = false;
    for (let i = 0; i < 120; i++) {
      const before = falling.read('a')!.vy;
      falling.step();
      const sample = falling.measurements()[0];
      expect(sample.ay).toBeCloseTo((sample.vy - before) / SIMULATION_STEP, 8);
      if (sample.ay! > 50) hit = true;
    }
    expect(hit).toBe(true);
    expect(falling.measurements()[0].ay).toBe(0);
  });

  it('reports zero net acceleration for a suspended body supported against gravity', () => {
    const particle = {...placeObject('particle', {x: 0, y: 3}, false, 'a'), number: 1};
    const connection = createConnection('rod', {bodyId: null, x: 0, y: 5}, {bodyId: 'a', x: 0, y: 0}, [particle], 'r')!;
    const run = createSimulation({...createScene(), ground: false, objects: [particle], connections: [connection]});
    for (let i = 0; i < 120; i++) run.step();
    const sample = run.measurements()[0];
    expect(sample.ay).toBeCloseTo(0, 8);
    expect(sample.vy).toBeCloseTo(0, 8);
    expect(evaluateReadout(compileReadout('a(1)'), new Map([[1, sample]])).value).toBeCloseTo(0, 8);
  });
});

describe('stable item numbers', () => {
  it('migrates old objects and connectors, preserves holes and the next unused number through persistence', () => {
    const original = {...createScene(), objects: [placeObject('box', {x: 0, y: 2}, false, 'b')],
      connections: [createHangingConnection('rod', {x: 0, y: 4}, 1, 'r')]};
    const migrated = numberSceneItems(original);
    expect(migrated.objects[0].number).toBe(1);
    expect(migrated.connections![0].number).toBe(2);
    expect(migrated.nextItemNumber).toBe(3);
    expect(original.objects[0].number).toBeUndefined();
    const deleted = {...migrated, objects: [], readouts: ['v(1)', 'x(1)']};
    const values = new Map<string, string>();
    const storage = {getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }};
    saveExperiment(storage, {id: 'a', name: '编号', scene: deleted});
    const restored = loadExperiments(storage)[0].scene;
    expect(restored.nextItemNumber).toBe(3);
    expect(restored.readouts).toEqual(['v(1)', 'x(1)']);
    expect(restored.connections![0].number).toBe(2);
    expect(isExperimentScene({...migrated, nextItemNumber: 2})).toBe(false);
    expect(isExperimentScene({...migrated, connections: [{...migrated.connections![0], number: 1}]})).toBe(false);
  });
});
