import {expect, it} from 'vitest';
import {placeObject, type ExperimentObject} from './scene';
import {boundaryFrame, buildContinuousBoundary} from './continuousBoundary';
import {localToWorld} from './shapeGeometry';

const entry = (definition: ExperimentObject, fixed = true) => ({definition, fixed});
const platform = (id: string, x: number, y: number, width = 2, height = 1) => ({...placeObject('platform', {x, y}, false, id), width, height});

it('builds one continuous exterior and keeps material spans across a coplanar seam', () => {
  const first = {...platform('a', -1, -.5), friction: .2}, second = {...platform('b', 1, -.5), friction: .8};
  const boundary = buildContinuousBoundary([entry(first), entry(second)]);
  expect(boundary.edges).toHaveLength(4);
  const top = boundary.runs.find(edge => edge.normal.y === 1)!;
  expect(top.a).toEqual({x: 2, y: 0}); expect(top.b).toEqual({x: -2, y: 0});
  expect(top.length).toBe(4);
  expect(top.spans.map(span => [span.owner.id, span.owner.friction, span.from, span.to])).toEqual([
    ['b', .8, 0, .5], ['a', .2, .5, 1],
  ]);
  expect(boundary.chains).toHaveLength(1); expect(boundary.chains[0].closed).toBe(true);
});

it('joins a line to the true concave arc with a shared endpoint and normal', () => {
  const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
  const landing = platform('landing', -1.75, .25, 1, .5);
  const boundary = buildContinuousBoundary([entry(arc), entry(landing)]);
  const curved = boundary.edges.find(edge => edge.kind === 'arc')!;
  expect(curved.kind).toBe('arc');
  if (curved.kind !== 'arc') throw new Error('missing arc');
  expect(curved.sweep).toBeLessThan(0); expect(curved.normalSide).toBe(-1);
  expect(boundaryFrame(curved, 1).point).toEqual({x: -1.25, y: .5});
  expect(boundaryFrame(curved, 1).normal).toEqual({x: 0, y: 1});
  const join = boundary.joins.find(join => join.smooth && join.point.x === -1.25 && join.point.y === .5);
  expect(join).toBeDefined(); expect(join!.normal).toEqual({x: 0, y: 1});
  expect(boundary.edges.some(edge => edge.kind === 'line' && edge.a.x === -1.25 && edge.b.x === -1.25)).toBe(false);
});

it('builds smooth arc-to-arc adjacency without sampling the circular surface', () => {
  const first = {...placeObject('arc', {x: 0, y: 0}, false, 'first'), arcAngle: 45};
  const second = {...first, id: 'second', angle: 45, x: Math.SQRT2, y: 2 - Math.SQRT2};
  const boundary = buildContinuousBoundary([entry(first), entry(second)]);
  expect(boundary.edges).toHaveLength(2);
  expect(boundary.joins).toHaveLength(1); expect(boundary.joins[0].smooth).toBe(true);
  expect(boundary.edges.every(edge => edge.kind === 'arc' && edge.twoSided)).toBe(true);
});

it('retains an exposed step and never smooths its corner', () => {
  const boundary = buildContinuousBoundary([entry(platform('low', -1, -.5)), entry(platform('high', 1, -.4, 2, 1.2))]);
  const step = boundary.runs.find(edge => edge.a.x === 0 && edge.b.x === 0)!;
  expect(step).toBeDefined(); expect(step.length).toBeCloseTo(.2, 14);
  const stepJoins = boundary.joins.filter(join => join.first.edgeId === step.id || join.second.edgeId === step.id);
  expect(stepJoins).toHaveLength(2); expect(stepJoins.every(join => !join.smooth)).toBe(true);
});

it('does not weld a real gap or include dynamic bodies in the static outline', () => {
  const first = platform('a', -1, -.5), second = platform('b', 1.000001, -.5);
  const boundary = buildContinuousBoundary([entry(first), entry(second)]);
  expect(boundary.edges).toHaveLength(8); expect(boundary.chains).toHaveLength(2);
  expect(buildContinuousBoundary([entry(first), entry(second, false)]).edges).toHaveLength(4);
  expect(buildContinuousBoundary([entry(first), entry({...second, x: 1 + 1e-12})]).chains).toHaveLength(2);
});

it('uses directed rigid transforms for rotated line-to-arc adjacency', () => {
  const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
  const landing = platform('landing', -1.75, .25, 1, .5);
  const entries = [arc, landing].map(object => entry({...object, ...localToWorld({x: 0, y: 0, angle: 90}, object), angle: 90}));
  const boundary = buildContinuousBoundary(entries);
  const join = boundary.joins.find(join => join.smooth && join.point.x === -.5 && join.point.y === -1.25)!;
  expect(join).toBeDefined(); expect(join.normal).toEqual({x: -1, y: 0});
});

it('keeps a rotated coplanar run continuous without axis-aligned assumptions', () => {
  const definitions = [platform('a', -1, -.5), platform('b', 1, -.5)].map(object =>
    ({...object, ...localToWorld({x: 0, y: 0, angle: 13}, object), angle: 13}));
  const boundary = buildContinuousBoundary(definitions.map(object => entry(object)));
  expect(boundary.edges).toHaveLength(4);
  expect(boundary.chains).toHaveLength(1); expect(boundary.chains[0].closed).toBe(true);
  expect(boundary.runs.filter(run => run.spans.length === 2)).toHaveLength(2);
  for (const run of boundary.runs) {
    expect(run.level).toBeCloseTo(run.b.x * run.normal.x + run.b.y * run.normal.y, 13);
    expect(run.tangent.x * run.normal.x + run.tangent.y * run.normal.y).toBeCloseTo(0, 14);
  }
});

it('keeps a fixed circular solid as an analytic closed convex boundary', () => {
  const circle = placeObject('circle', {x: 2, y: 3}, false, 'circle');
  const boundary = buildContinuousBoundary([entry(circle)]);
  expect(boundary.edges).toHaveLength(1); expect(boundary.chains[0].closed).toBe(true);
  const edge = boundary.edges[0];
  expect(edge.kind === 'arc' && edge.normalSide).toBe(1);
  expect(boundaryFrame(edge, .25).point).toEqual({x: 2, y: 3.5});
  expect(boundaryFrame(edge, .25).normal).toEqual({x: 0, y: 1});
});
