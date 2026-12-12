import {describe, expect, it} from 'vitest';
import {placeObject} from './scene';
import {closestBodyPoint, placeInScene} from './placement';
import {gridSpacing, initialCamera, zoomView} from './view';
import {arcPlatformGeometry} from './arcPlatform';
import {createSnapContext, snapObject} from './geometrySnap';

describe('scale-aware magnetic placement', () => {
  it('uses the same analytic arc contact for click placement and direct dragging', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
    const centre = arcPlatformGeometry(arc).center, angle = -28 * Math.PI / 180;
    const ball = {...placeObject('circle', {x: 0, y: 0}, false, 'b'), radius: .2};
    const point = {x: centre.x + 1.81 * Math.cos(angle), y: centre.y + 1.81 * Math.sin(angle)};
    const placed = placeInScene(ball, point, true, false, 540, [arc]);
    const dragged = snapObject({...ball, ...point}, createSnapContext([arc], 'b', true, false, 540), null).object;
    expect(Math.hypot(placed.x - centre.x, placed.y - centre.y)).toBeCloseTo(1.8, 12);
    expect(placed.x).toBe(dragged.x); expect(placed.y).toBe(dragged.y);
  });
  it('finds exact arc attachment points between the sampled contour vertices', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
    const centre = arcPlatformGeometry(arc).center, angle = -29 * Math.PI / 180;
    const point = {x: centre.x + 1.7 * Math.cos(angle), y: centre.y + 1.7 * Math.sin(angle)};
    const closest = closestBodyPoint(arc, point);
    expect(Math.hypot(closest.x - centre.x, closest.y - centre.y)).toBeCloseTo(2, 12);
  });
  it('joins a half-grid rectangle to the circular platform landing without a height step', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, true, 'arc', true);
    const rectangle = {...placeObject('box', {x: 0, y: 0}, false, 'b'), width: 1, height: .5};
    const placed = placeInScene(rectangle, {x: -1.81, y: .25}, true, true, 54, [arc]);
    expect(placed.x + rectangle.width / 2).toBeCloseTo(-1.25, 12);
    expect(placed.y + rectangle.height / 2).toBeCloseTo(arc.arcPadding!, 12);
  });
  it('preserves the solved arc seam height instead of grounding the placed arc a second time', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc', true);
    const landing = {...placeObject('platform', {x: -1.75, y: .35}, false, 'landing'), width: 1, height: .5};
    const point = {x: .03, y: .03};
    const dragged = snapObject({...arc, ...point}, createSnapContext([landing], 'arc', true, true, 54), null).object;
    const placed = placeInScene(arc, point, true, true, 54, [landing]);
    expect(placed.y).toBe(dragged.y);
    expect(placed.x).toBe(dragged.x);
    expect(placed.y + arc.arcPadding!).toBe(landing.y + landing.height / 2);
  });
  it('keeps containment and attachment proximity scale independent', () => {
    const tiny = {...placeObject('box', {x: 0, y: 0}, false, 'tiny'), width: 1e-6, height: 1e-6};
    const point = closestBodyPoint(tiny, {x: .01, y: 0});
    expect(point.x).toBeCloseTo(.0000005, 12);
  });
  it('uses decimal 1/2/5 grid decades and zooms beyond old limits', () => {
    expect([54, 400, 2000, 8].map(gridSpacing)).toEqual([1, .1, .02, 5]);
    const view = zoomView(initialCamera, {width: 844, height: 390}, 100, {x: 422, y: 195});
    expect(view.scale).toBe(5400);
    expect(zoomView(initialCamera, {width: 844, height: 390}, .001, {x: 422, y: 195}).scale).toBeCloseTo(.054);
    const box = placeObject('box', {x: 0, y: 2}, false, 'b', false, 2000);
    expect(box.width).toBe(.02);
  });
  it('snaps a circle tangent to a triangular ramp, only within the magnetic radius', () => {
    const ramp = {...placeObject('ramp', {x: 0, y: 1}, false, 'r'), width: 4, height: 2};
    const ball = placeObject('circle', {x: 0, y: 0}, false, 'b');
    const y = 1 + ball.radius * Math.sqrt(1.25);
    const placed = placeInScene(ball, {x: 0, y: y + .08}, true, false, 54, [ramp]);
    expect((placed.y - .5 * placed.x - 1) / Math.sqrt(1.25)).toBeCloseTo(.5, 8);
    expect(placeInScene(ball, {x: 0, y: 3.23}, true, false, 54, [ramp]).y).toBe(3.23);
    expect(placeInScene(ball, {x: 0, y: y + .08}, false, false, 54, [ramp]).y).toBe(y + .08);
  });
  it('snaps box faces, round surfaces and rotated faces without remote teleportation', () => {
    const box = placeObject('box', {x: 0, y: 0}, false, 'a');
    const moving = placeObject('box', {x: 0, y: 0}, false, 'b');
    expect(placeInScene(moving, {x: .19, y: 1.06}, true, false, 54, [box]).y).toBeCloseTo(1);
    const ball = placeObject('circle', {x: 0, y: 0}, false, 'c');
    expect(placeInScene(ball, {x: 1.08, y: 0}, true, false, 54, [{...ball, id: 'other'}]).x).toBeCloseTo(1);
    const rotated = {...box, angle: 45};
    const result = placeInScene(ball, {x: 0, y: Math.SQRT1_2 + .5 + .06}, true, false, 54, [rotated]);
    expect(result.y).toBeCloseTo(Math.SQRT1_2 + .5);
  });
});
