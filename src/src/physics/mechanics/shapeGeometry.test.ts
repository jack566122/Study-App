import {describe, expect, it} from 'vitest';
import {createScene, isExperimentScene, objectPlacement, placeObject, updateObject} from './scene';
import {localToWorld, objectGeometry, objectOutline, rotatedBounds, worldToLocal} from './shapeGeometry';
import {modelContour} from './ModelSurface';

describe('mechanics geometry and magnetic placement', () => {
  it('shares one boundary description between rendering and collision construction for every model', () => {
    for (const kind of ['point', 'particle', 'circle', 'box', 'ramp', 'wall', 'platform', 'arc', 'arcPlatform'] as const) {
      const body = placeObject(kind, {x: 3, y: 4}, false, kind);
      const geometry = objectGeometry(body);
      expect(modelContour(body)).toEqual({path: geometry.path, bounds: geometry.bounds});
      if (geometry.kind === 'circle') {
        expect(geometry.radius).toBe(body.radius);
        expect(geometry.bounds.maxY).toBe(body.radius);
      } else expect(geometry.vertices).toEqual(objectOutline(body));
      if (geometry.arc) {
        expect(geometry.vertices).toContainEqual(geometry.arc.first);
        expect(geometry.vertices).toContainEqual(geometry.arc.last);
      }
    }
  });
  it('uses the same exact cardinal arc endpoints for the chain and rendered circular path', () => {
    const body = placeObject('arc', {x: 0, y: 0}, false, 'arc');
    const geometry = objectGeometry(body);
    expect(geometry.kind).toBe('chain');
    expect(geometry.loop).toBe(false);
    expect(geometry.arc?.first).toEqual({x: 0, y: 0});
    expect(geometry.arc?.last).toEqual({x: 2, y: 2});
    expect(geometry.vertices.at(-1)).toEqual({x: 2, y: 2});
    expect(geometry.path).toBe('M0 0A2 2 0 0 1 2 2');
  });
  it('uses exact quarter-turn rotation matrices for axis-aligned construction', () => {
    const body = {...placeObject('box', {x: 0, y: 0}, false, 'b'), angle: 90};
    expect(localToWorld(body, {x: 1, y: 0})).toEqual({x: 0, y: 1});
    expect(worldToLocal(body, {x: 0, y: 1})).toEqual({x: 1, y: 0});
    expect(localToWorld({...body, angle: -180}, {x: 1, y: 0})).toEqual({x: -1, y: 0});
  });
  it('includes analytic extrema when grounding a rotated arc between contour samples', () => {
    const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'a'), angle: 13};
    const centre = localToWorld(arc, {x: 0, y: arc.radius});
    expect(rotatedBounds(arc).maxX).toBeCloseTo(centre.x + arc.radius, 12);
    const flipped = {...arc, angle: 193};
    const flippedCentre = localToWorld(flipped, {x: 0, y: arc.radius});
    expect(rotatedBounds(flipped).minX).toBeCloseTo(flippedCentre.x - arc.radius, 12);
  });
  it('aligns square edges to a cell only when close enough', () => {
    expect(placeObject('box', {x: 2.46, y: 1.55}, true, 'b')).toMatchObject({x: 2.5, y: 1.5});
    expect(placeObject('box', {x: 2.18, y: 1.2}, true, 'b')).toMatchObject({x: 2.18, y: 1.2});
    expect(placeObject('box', {x: 2.46, y: 1.55}, false, 'b')).toMatchObject({x: 2.46, y: 1.55});
  });

  it('keeps the attraction radius consistent in screen pixels', () => {
    const box = placeObject('box', {x: 0, y: 3}, false, 'b');
    expect(objectPlacement(box, {x: 2.46, y: 3}, true, false, 100)).toMatchObject({x: 2.5});
    expect(objectPlacement(box, {x: 2.46, y: 3}, true, false, 400)).toMatchObject({x: 2.46});
    expect(updateObject(box, {x: 2.46, y: 1.55})).toMatchObject({x: 2.46, y: 1.55});
  });

  it('uses actual width and rotation to align a bounding edge', () => {
    const box = {...placeObject('box', {x: 0, y: 3}, false, 'b'), width: 1.5, angle: 90};
    expect(objectPlacement(box, {x: 2.46, y: 2.72}, true, false)).toMatchObject({x: 2.5, y: 2.75});
  });

  it('gives ramps a flat triangular base with a grounded placement', () => {
    const ramp = placeObject('ramp', {x: 0, y: 1.05}, true, 'r', true);
    expect(ramp).toMatchObject({angle: 0, width: 4, height: 2, y: 1});
    expect(objectOutline(ramp)).toEqual([{x: -2, y: -1}, {x: 2, y: -1}, {x: 2, y: 1}]);
    expect(rotatedBounds(ramp).minY + ramp.y).toBe(0);
    const atFloor = placeObject('ramp', {x: 0, y: 0}, true, 'floor', true);
    expect(rotatedBounds(atFloor).minY + atFloor.y).toBe(0);
  });

  it('builds a quarter-circle whose lower endpoint is tangent to the floor', () => {
    const arc = placeObject('arc', {x: 0, y: .05}, true, 'a', true);
    const points = objectOutline(arc);
    expect(arc).toMatchObject({arcAngle: 90, y: 0});
    expect(points[0]).toEqual({x: 0, y: 0});
    expect(points.at(-1)!.x).toBeCloseTo(2);
    expect(points.at(-1)!.y).toBeCloseTo(2);
    expect(points.length).toBe(46);
    const tiny = objectOutline({...arc, radius: .05, arcAngle: 10});
    expect(Math.hypot(tiny[1].x - tiny[0].x, tiny[1].y - tiny[0].y)).toBeGreaterThan(.005);
    expect(updateObject(arc, {arcAngle: 0})).toBeNull();
    expect(isExperimentScene({...createScene(), objects: [{...arc, arcAngle: 120}]})).toBe(true);
  });

  it('closes the default circular platform with a horizontal base and a perpendicular side', () => {
    const platform = placeObject('arcPlatform', {x: 0, y: .05}, true, 'p', true);
    expect(platform).toMatchObject({arcStart: 270, arcEnd: 360, y: 0, radius: 2});
    const points = objectOutline(platform);
    expect(points).toContainEqual({x: -1.25, y: 0});
    expect(points).toContainEqual({x: 1.25, y: 0});
    expect(points).toContainEqual({x: -1.25, y: .5});
    expect(points).toContainEqual({x: .75, y: 2.5});
    expect(points.some(p => Math.abs(p.x - (2 * Math.SQRT1_2 - 1.25)) < .025
      && Math.abs(p.y - (2.5 - 2 * Math.SQRT1_2)) < .025)).toBe(true);
    expect(rotatedBounds(platform).minY + platform.y).toBe(0);
    expect(rotatedBounds(platform).maxY).toBe(2.5);
    expect(points.filter(p => p.y === .5 && p.x < -1.25).length).toBe(0);
    expect(points.filter(p => p.x === .75 && p.y > 2.5).length).toBe(0);
  });

  it('adds symmetric half-grid sides to a semicircle and stores padding independently of zoom and radius', () => {
    const platform = placeObject('arcPlatform', {x: 0, y: 0}, false, 'p', true);
    const half = updateObject(platform, {arcStart: 180, arcEnd: 360})!;
    expect(half.arcPadding).toBe(.5);
    const points = objectOutline(half);
    expect(rotatedBounds(half)).toEqual({minX: -2.5, maxX: 2.5, minY: 0, maxY: 2.5});
    expect(points).toContainEqual({x: -2, y: 2.5});
    expect(points).toContainEqual({x: 2, y: 2.5});
    expect(points).toContainEqual({x: 0, y: .5});
    expect(updateObject(half, {radius: 3})!.arcPadding).toBe(.5);
    const tiny = placeObject('arcPlatform', {x: 0, y: 0}, false, 'tiny', true, 540);
    expect(tiny.arcPadding).toBe(.05);
    expect(objectOutline(tiny).some(p => Math.abs(p.x + .125) < 1e-12 && Math.abs(p.y - .05) < 1e-12)).toBe(true);
    expect(isExperimentScene({...createScene(), objects: [{...platform, arcPadding: -1}]})).toBe(false);
  });

  it('keeps the circular platform grounded when editing its shape or rotating the entire model', () => {
    const platform = placeObject('arcPlatform', {x: 0, y: 0}, true, 'p', true);
    const turned = updateObject(platform, {angle: -90}, true)!;
    expect(turned.angle).toBe(-90);
    expect(turned.arcStart).toBe(270);
    expect(turned.arcEnd).toBe(360);
    expect(turned.y + rotatedBounds(turned).minY).toBe(0);
    const wider = updateObject(turned, {arcStart: 220, arcEnd: 35, radius: 3}, true)!;
    const outline = objectOutline(wider);
    expect(wider.y + rotatedBounds(wider).minY).toBe(0);
    expect(outline.filter(point => point.y === 0).length).toBeGreaterThanOrEqual(2);
    expect(new Set(outline.map(p => `${p.x},${p.y}`)).size).toBe(outline.length);
    expect(isExperimentScene({...createScene(), objects: [wider]})).toBe(true);
    expect(updateObject(wider, {arcEnd: 220}, true)).toBeNull();
    expect(isExperimentScene({...createScene(), objects: [{...wider, arcEnd: 220}]})).toBe(false);
  });

  it('round-trips rotated local anchors and accepts old scene data', () => {
    const box = {...placeObject('box', {x: 3, y: 4}, false, 'b'), angle: 90};
    const world = localToWorld(box, {x: 1, y: 0});
    expect(world).toEqual({x: 3, y: 5});
    const local = worldToLocal(box, world);
    expect(local.x).toBeCloseTo(1);
    expect(local.y).toBeCloseTo(0);
    expect(isExperimentScene({...createScene(), objects: [box]})).toBe(true);
  });

  it('keeps custom padded contours free of crossing edges', () => {
    const platform = placeObject('arcPlatform', {x: 0, y: 0}, false, 'p');
    const cross = (a: {x: number; y: number}, b: {x: number; y: number}, c: {x: number; y: number}) =>
      (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    for (const start of [0, 35, 90, 180, 220, 270, 285]) {
      for (const sweep of [30, 90, 175, 180, 225, 300, 345]) {
        const points = objectOutline({...platform, arcStart: start, arcEnd: (start + sweep) % 360});
        for (let i = 0; i < points.length; i++) for (let j = i + 2; j < points.length; j++) {
          if (i === 0 && j === points.length - 1) continue;
          const a = points[i], b = points[(i + 1) % points.length], c = points[j], d = points[(j + 1) % points.length];
          expect(cross(a, b, c) * cross(a, b, d) < -1e-12 && cross(c, d, a) * cross(c, d, b) < -1e-12,
            `${start} + ${sweep}: edges ${i}, ${j}`).toBe(false);
        }
      }
    }
  });
});
