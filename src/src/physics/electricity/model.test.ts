import {describe, expect, it} from 'vitest';
import {copySelection, deleteSelection, exampleCircuit, parseCircuit, partLabel, rotateSelection} from './model';

describe('electrical editor topology', () => {
  it('copies only internal connections and gives duplicates distinct designators', () => {
    const scene = exampleCircuit('divider');
    const original = scene.parts.slice(0, 2).map(p => p.id);
    const {circuit, selected} = copySelection(scene, original);
    expect(selected).toHaveLength(2);
    expect(circuit.wires).toHaveLength(scene.wires.length + 1);
    expect(new Set(circuit.parts.map(partLabel)).size).toBe(circuit.parts.length);
    const wire = circuit.wires.at(-1)!;
    expect(selected).toContain(wire.a.split(':')[0]);
    expect(selected).toContain(wire.b.split(':')[0]);
    expect(deleteSelection(circuit, selected)).toEqual(scene);
  });
  it('rotates a group around its centre, including authored routes', () => {
    const scene = exampleCircuit('rc');
    const ids = scene.parts.map(p => p.id);
    let circuit = scene;
    for (let i = 0; i < 4; i++) circuit = rotateSelection(circuit, ids);
    expect(circuit).toEqual(scene);
  });
  it('round-trips actual pin identities and rejects dangling or nonexistent pins', () => {
    const circuit = exampleCircuit('filter');
    expect(parseCircuit(JSON.stringify(circuit))).toEqual(circuit);
    expect(() => parseCircuit(JSON.stringify({...circuit, wires:[{...circuit.wires[0], b:'absent:0'}]}))).toThrow();
    expect(() => parseCircuit(JSON.stringify({...circuit, wires:[{...circuit.wires[0], b:circuit.parts[0].id+':9'}]}))).toThrow();
  });
});
