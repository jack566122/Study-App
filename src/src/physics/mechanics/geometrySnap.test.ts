import {describe, expect, it} from 'vitest';
import {createSnapContext, geometryFeatures, objectsOverlap, snapGeometryPoint, snapObject, snapResize} from './geometrySnap';
import {objectHandles} from './objectEditing';
import {placeObject} from './scene';
import {localToWorld} from './shapeGeometry';
import {arcPlatformGeometry} from './arcPlatform';

const box = (id: string, x: number, y: number) => placeObject('box', {x, y}, false, id);
describe('real-geometry magnetic editing', () => {
  it.each(['box', 'circle', 'particle'] as const)('keeps %s on the ground while its free horizontal axis snaps to the grid', kind => {
    const body = {...placeObject(kind, {x: .57, y: .5}, false, 'moving'), radius: .5};
    const ctx = createSnapContext([], body.id, true, true, 54);
    const result = snapObject(body, ctx, null);
    expect(result.object.x).toBe(.5);
    expect(result.object.y).toBe(.5);
    expect(snapObject({...body, x: .76}, ctx, result.lock).object.x).toBe(.76);
    expect(snapObject(body, {...ctx, enabled: false}, null).object).toEqual(body);
  });
  it('snaps the free axis at the current grid scale without lifting a non-grid-height body', () => {
    const body = {...box('moving', .057, .037), width: .1, height: .074};
    const result = snapObject(body, createSnapContext([], body.id, true, true, 540), null);
    expect(result.object.x).toBe(.05);
    expect(result.object.y).toBe(.037);
  });
  it('retains precise non-grid face contact while snapping the free axis', () => {
    const support = {...box('support', 0, .12), width: 5, height: .5};
    const body = box('moving', .57, .87);
    const result = snapObject(body, createSnapContext([support], body.id, true, false, 54), null);
    expect(result.object.x).toBe(.5);
    expect(result.object.y).toBe(.87);
  });
  it('mates faces and retains contact while sliding, with a larger release radius', () => {
    const support = {...box('support', 0, 0), width: 5};
    const body = box('moving', .2, 1.1);
    const ctx = createSnapContext([support], body.id, true, false, 54);
    const result = snapObject(body, ctx, null);
    expect(result.object.y).toBeCloseTo(1); expect(result.guides.length).toBeGreaterThan(0);
    const held = snapObject({...body, x: .8, y: 1.25}, ctx, result.lock);
    expect(held.object.y).toBeCloseTo(1); expect(held.object.x).toBe(.8);
    expect(snapObject({...body, y: 1.4}, ctx, result.lock).lock).toBeNull();
    expect(snapObject(body, {...ctx, enabled: false}, result.lock).object).toEqual(body);
  });
  it('scales attraction in pixels rather than metres', () => {
    const body = box('b', 0, .54);
    expect(snapObject(body, createSnapContext([], 'b', true, true, 54), null).object.y).toBe(.5);
    expect(snapObject(body, createSnapContext([], 'b', true, true, 540), null).lock).toBeNull();
  });
  it('uses the sloping face rather than the ramp bounding box for circle tangency', () => {
    const ramp = placeObject('ramp', {x: 0, y: 1}, false, 'r');
    const ball = placeObject('circle', {x: 0, y: 1 + .5 * Math.sqrt(1.25) + .05}, false, 'b');
    const result = snapObject(ball, createSnapContext([ramp], 'b', true, false, 54), null);
    expect((result.object.y - .5 * result.object.x - 1) / Math.sqrt(1.25)).toBeCloseTo(.5, 7);
    expect(objectsOverlap(result.object, ramp)).toBe(false);
  });
  it('matches arc endpoints and exact tangents to a half-height platform in either direction', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const landing = {...box('p', -1.75, .25), height: .5};
    const moved = snapObject({...arc, x: .06, y: .03, angle: 2}, createSnapContext([landing], 'a', true, true, 54), null);
    const a = geometryFeatures(moved.object).ports[0];
    expect(a.point.x).toBeCloseTo(-1.25, 7); expect(a.point.y).toBeCloseTo(.5, 7);
    expect(moved.object.angle).toBeCloseTo(0, 7);
    const p = snapObject({...landing, x: -1.8, y: .28}, createSnapContext([arc], 'p', true, true, 54), null);
    expect(p.object.x).toBeCloseTo(-1.75, 7); expect(p.object.y).toBeCloseTo(.25, 7);
    expect(objectsOverlap(p.object, arc)).toBe(false);
  });
  it.each([0, 90, 180, 270])('prefers the exact arc seam over an already touching end cap at %s degrees', angle => {
    const arc = {...placeObject('arcPlatform', {x: 0, y: 4}, false, 'a'), angle};
    const landing = {...box('p', -1.75, .25), height: .5};
    const rotate = (x: number, y: number) => localToWorld(arc, {x, y});
    const target = {...landing, ...rotate(landing.x, landing.y), angle};
    // Side faces already touch. The top is eight pixels short of the tangent.
    const raw = {...target, ...rotate(landing.x, landing.y - 8 / 54)};
    const ctx = createSnapContext([arc], 'p', true, false, 54);
    const result = snapObject(raw, ctx, null);
    expect(result.lock).toContain('mating:');
    expect(result.object.x).toBeCloseTo(target.x, 12);
    expect(result.object.y).toBeCloseTo(target.y, 12);
    expect(objectsOverlap(result.object, arc)).toBe(false);
    const retained = snapObject({...target, ...rotate(landing.x - 5 / 54, landing.y - 12 / 54)}, ctx, result.lock);
    expect(retained.object.x).toBeCloseTo(target.x, 12);
    expect(retained.object.y).toBeCloseTo(target.y, 12);
    expect(snapObject(raw, {...ctx, enabled: false}, result.lock).object).toEqual(raw);
    const arcRaw = {...arc, ...localToWorld({x: 0, y: 0, angle}, {x: 0, y: 8 / 54})};
    arcRaw.y += 4;
    const reverse = snapObject(arcRaw, createSnapContext([target], 'a', true, false, 54), null);
    expect(reverse.lock).toContain('port:');
    expect(reverse.object.x).toBeCloseTo(arc.x, 12);
    expect(reverse.object.y).toBeCloseTo(arc.y, 12);
  });
  it.each([54, 540])('locks the vertical arc endpoint to a block edge at scale %s', scale => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const port = geometryFeatures(arc).ports[1];
    const target = {...box('b', port.point.x + .25, port.point.y + .5), width: .5};
    const raw = {...target, x: target.x + 8 / scale};
    const ctx = createSnapContext([arc], 'b', true, true, scale);
    const result = snapObject(raw, ctx, null);
    expect(result.lock).toContain('mating:');
    expect(result.object.x).toBe(target.x);
    expect(result.object.y).toBe(target.y);
    expect(result.guides.some(guide => guide.kind === 'tangent')).toBe(true);
    expect(objectsOverlap(result.object, arc)).toBe(false);
    const retained = snapObject({...target, x: target.x + 12 / scale, y: target.y + 5 / scale}, ctx, result.lock);
    expect(retained.object.x).toBe(target.x);
    expect(retained.object.y).toBe(target.y);
    const released = snapObject({...target, x: target.x + 22 / scale, y: target.y + 22 / scale}, ctx, result.lock);
    expect(released.lock).toBeNull();
    const reverse = snapObject({...arc, x: -8 / scale}, createSnapContext([target], 'a', true, true, scale), null);
    expect(reverse.lock).toContain('port:');
    expect(reverse.object.x).toBe(arc.x);
    expect(reverse.object.y).toBe(arc.y);
  });
  it('snaps a resizing edge without moving its opposite side', () => {
    const moving = box('b', 0, 2), wall = {...box('w', 2, 2), height: 4};
    const handle = objectHandles(moving, 54).find(h => h.id === 'e')!;
    const result = snapResize(moving, handle, {x: .5, y: 2}, {x: 1.43, y: 2}, createSnapContext([wall], 'b', true, false, 54), null);
    expect(result.object.x + result.object.width / 2).toBeCloseTo(1.5);
    expect(result.object.x - result.object.width / 2).toBeCloseTo(-.5);
  });
  it.each([54, 540])('snaps a grounded block upper edge to the horizontal arc tangent while resizing at scale %s', scale => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const body = box('b', -1.75, .5);
    const handle = objectHandles(body, scale).find(h => h.id === 'n')!;
    const context = createSnapContext([arc], body.id, true, true, scale);
    const from = {x: body.x, y: 1}, to = {x: body.x, y: .5 + 5 / scale};
    const result = snapResize(body, handle, from, to, context, null);
    expect(result.lock).toContain('resize-port:');
    expect(result.object.height).toBe(.5);
    expect(result.object.y).toBe(.25);
    expect(result.object.x).toBe(body.x);
    expect(result.object.y - result.object.height / 2).toBe(0);
    expect(objectsOverlap(result.object, arc)).toBe(false);
    expect(result.guides.some(guide => guide.kind === 'tangent')).toBe(true);
    const retained = snapResize(body, handle, from, {x: body.x, y: .5 + 12 / scale}, context, result.lock);
    expect(retained.object.height).toBe(.5);
    const disabled = snapResize(body, handle, from, to, {...context, enabled: false}, result.lock);
    expect(disabled.object.height).toBeCloseTo(to.y, 12);
    const released = snapResize(body, handle, from, {x: body.x, y: .5 + 22 / scale}, context, result.lock);
    expect(released.lock).toBeNull();
    expect(released.object.height).toBeCloseTo(.5 + 22 / scale, 12);
  });
  it('snaps a vertical seam during side resizing and preserves the opposite side', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const body = box('b', 2, 3);
    const handle = objectHandles(body, 54).find(h => h.id === 'w')!;
    const result = snapResize(body, handle, {x: 1.5, y: 3}, {x: .83, y: 3}, createSnapContext([arc], 'b', true, true, 54), null);
    expect(result.lock).toContain('resize-port:');
    expect(result.object.x - result.object.width / 2).toBe(.75);
    expect(result.object.x + result.object.width / 2).toBe(2.5);
    expect(result.object.y).toBe(body.y);
    expect(result.object.height).toBe(body.height);
    expect(objectsOverlap(result.object, arc)).toBe(false);
  });
  it('does not pretend to join a resized top to a remote tangent line', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const body = box('b', -2.25, .5);
    const handle = objectHandles(body, 54).find(h => h.id === 'n')!;
    const result = snapResize(body, handle, {x: body.x, y: 1}, {x: body.x, y: .57}, createSnapContext([arc], 'b', true, true, 54), null);
    expect(result.lock).toBeNull();
    expect(result.object.height).toBeCloseTo(.57, 12);
  });
  it('does not confuse a concave arc void with solid material or accept an overlapping snap', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const ball = {...placeObject('particle', {x: -.8, y: 2}, false, 'b'), radius: .1};
    expect(objectsOverlap(arc, ball)).toBe(false);
    const occupied = box('a', 0, 0);
    expect(objectsOverlap(occupied, {...occupied, id: 'b'})).toBe(true);
    expect(objectsOverlap(occupied, box('c', 0, 1))).toBe(false);
  });
  it('aligns a near-parallel face during rotation', () => {
    const b = {...box('b', 0, .54), angle: 2};
    const snapped = snapObject(b, createSnapContext([], 'b', true, true, 54), null, true);
    expect(snapped.object.angle).toBeCloseTo(0); expect(snapped.object.y).toBeCloseTo(.5);
    const p = localToWorld(snapped.object, {x: -.5, y: -.5}); expect(p.y).toBeCloseTo(0);
  });
  it('keeps a grounded ball in contact when its radius is edited from the top', () => {
    const b = placeObject('circle', {x: 0, y: .5}, false, 'b');
    const h = objectHandles(b, 54).find(h => h.id === 'n')!;
    const result = snapResize(b, h, {x: 0, y: 1}, {x: 0, y: 1.4}, createSnapContext([], 'b', true, true, 54), null);
    expect(result.object.radius).toBeCloseTo(.7);
    expect(result.object.y).toBeCloseTo(.7);
    expect(result.guides.length).toBeGreaterThan(0);
  });
  it('snaps connector points to actual ramp faces without attaching a simulated joint', () => {
    const ramp = placeObject('ramp', {x: 0, y: 1}, false, 'r');
    const result = snapGeometryPoint({x: 0, y: 1.05}, createSnapContext([ramp], '', true, false, 54), null);
    expect(result.point.y - result.point.x * .5).toBeCloseTo(1);
    expect(result.guides.length).toBeGreaterThan(0);
  });
  it('snaps connection points to the exact arc between its sampled vertices', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const centre = arcPlatformGeometry(arc).center, angle = -29 * Math.PI / 180;
    const point = {x: centre.x + 1.99 * Math.cos(angle), y: centre.y + 1.99 * Math.sin(angle)};
    const result = snapGeometryPoint(point, createSnapContext([arc], '', true, false, 540), null);
    expect(Math.hypot(result.point.x - centre.x, result.point.y - centre.y)).toBeCloseTo(2, 12);
    expect(result.guides[0].kind).toBe('tangent');
  });
  it('snaps circle radius to a plane independently of the grabbed radial direction', () => {
    const b = placeObject('circle', {x: 0, y: .8}, false, 'b');
    const h = objectHandles(b, 54).find(h => h.id === 'e')!;
    const result = snapResize(b, h, {x: .5, y: .8}, {x: .77, y: .8}, createSnapContext([], 'b', true, true, 54), null);
    expect(result.object.radius).toBeCloseTo(.8);
    expect(result.object.y).toBe(.8);
  });
  it('retains an existing arc-to-platform endpoint while resizing the circular surface', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const landing = {...box('p', -1.75, .25), height: .5};
    const handle = objectHandles(arc, 54).find(h => h.id === 'radius')!;
    const from = localToWorld(arc, handle.point);
    const result = snapResize(arc, handle, from, {x: from.x + .15, y: from.y + .1}, createSnapContext([landing], 'a', true, true, 54), null);
    const port = geometryFeatures(result.object).ports[0];
    expect(port.point.x).toBeCloseTo(-1.25, 7); expect(port.point.y).toBeCloseTo(.5, 7);
    expect(result.object.radius).not.toBe(arc.radius);
  });
  it('aligns adjacent upper edges while retaining side contact and release hysteresis', () => {
    const support = box('a', 0, 2);
    const moving = {...box('b', 1.06, 2.08), height: .6};
    const ctx = createSnapContext([support], 'b', true, false, 54);
    const result = snapObject(moving, ctx, null);
    expect(result.object.x).toBeCloseTo(1, 10);
    expect(result.object.y + result.object.height / 2).toBeCloseTo(2.5, 10);
    expect(result.guides.some(guide => guide.kind === 'alignment')).toBe(true);
    const held = snapObject({...moving, x: 1.15, y: 2.42}, ctx, result.lock);
    expect(held.object.x).toBeCloseTo(1, 10);
    expect(held.object.y + held.object.height / 2).toBeCloseTo(2.5, 10);
    const released = snapObject({...moving, x: 1.5, y: 2.8}, ctx, result.lock);
    expect(released.lock).toBeNull();
    expect(released.object.x).toBe(1.5);
  });
  it.each([30, -23, 135])('shares a rotated top-face baseline while preserving side contact at %s degrees', angle => {
    const support = {...box('a', 0, 3), angle};
    const moving = {...box('b', 0, 0), ...localToWorld(support, {x: 1.05, y: .28}), angle, height: .6};
    const result = snapObject(moving, createSnapContext([support], 'b', true, false, 54), null);
    const expected = localToWorld(support, {x: 1, y: .2});
    expect(result.object.x).toBeCloseTo(expected.x, 13);
    expect(result.object.y).toBeCloseTo(expected.y, 13);
    expect(result.guides.some(guide => guide.kind === 'alignment')).toBe(true);
    expect(objectsOverlap(result.object, support)).toBe(false);
  });
  it('reconstructs an aligned centre from the shared plane instead of accumulating correction deltas', () => {
    const support = {...box('a', 0, .35), height: .3};
    const moving = {...box('b', 1.04, .26), height: .6};
    const result = snapObject(moving, createSnapContext([support], 'b', true, false, 54), null);
    expect(result.object.y).toBe(.2);
    expect(result.object.y + result.object.height / 2).toBe(support.y + support.height / 2);
  });
  it('aligns a resizing upper edge with an adjacent upper edge without moving the bottom', () => {
    const moving = box('b', 1, 2), support = {...box('a', 0, 2.25), height: 1.5};
    const handle = objectHandles(moving, 54).find(h => h.id === 'n')!;
    const result = snapResize(moving, handle, {x: 1, y: 2.5}, {x: 1, y: 2.92}, createSnapContext([support], 'b', true, false, 54), null);
    expect(result.object.y + result.object.height / 2).toBeCloseTo(3, 10);
    expect(result.object.y - result.object.height / 2).toBeCloseTo(1.5, 10);
    expect(result.object.x).toBe(1);
  });
  it('does not use the fixed lower edge as a target while resizing the upper edge', () => {
    const moving = box('b', 1, 2), support = box('a', 0, 2.02);
    const handle = objectHandles(moving, 54).find(h => h.id === 'n')!;
    const result = snapResize(moving, handle, {x: 1, y: 2.5}, {x: 1, y: 2.9}, createSnapContext([support], 'b', true, false, 54), null);
    expect(result.object.y + result.object.height / 2).toBeCloseTo(2.9, 10);
    expect(result.object.y - result.object.height / 2).toBeCloseTo(1.5, 10);
    expect(result.lock).toBeNull();
  });
  it.each([54, 540])('locks a circle to the vertical arc tangent at scale %s', scale => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
    const centre = arcPlatformGeometry(arc).center;
    const radius = .2, exact = {x: centre.x + arc.radius - radius, y: centre.y};
    const ball = {...placeObject('circle', {x: exact.x - 3 / scale, y: exact.y - 5 / scale}, false, 'b'), radius};
    const ctx = createSnapContext([arc], 'b', true, false, scale);
    const result = snapObject(ball, ctx, null);
    expect(result.object.x).toBeCloseTo(exact.x, 10);
    expect(result.object.y).toBeCloseTo(exact.y, 10);
    expect(objectsOverlap(result.object, arc)).toBe(false);
    const held = snapObject({...ball, y: exact.y - 12 / scale}, ctx, result.lock);
    expect(held.object.y).toBeCloseTo(exact.y, 10);
    const released = snapObject({...ball, y: exact.y - 23 / scale}, ctx, result.lock);
    expect(released.object.y).toBeLessThan(exact.y - 18 / scale);
    expect(snapObject(ball, {...ctx, enabled: false}, result.lock).object).toEqual(ball);
  });
  it('uses analytic tangency between special positions rather than a chain chord', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
    const centre = arcPlatformGeometry(arc).center, angle = -28 * Math.PI / 180;
    const ball = {...placeObject('circle', {x: centre.x + 1.83 * Math.cos(angle), y: centre.y + 1.83 * Math.sin(angle)}, false, 'b'), radius: .2};
    const result = snapObject(ball, createSnapContext([arc], 'b', true, false, 540), null);
    // At this scale a 3 cm gap is outside attraction range.
    expect(result.lock).toBeNull();
    const close = {...ball, x: centre.x + 1.81 * Math.cos(angle), y: centre.y + 1.81 * Math.sin(angle)};
    const snapped = snapObject(close, createSnapContext([arc], 'b', true, false, 540), null);
    expect(Math.hypot(snapped.object.x - centre.x, snapped.object.y - centre.y)).toBeCloseTo(1.8, 11);
    expect(objectsOverlap(snapped.object, arc)).toBe(false);
  });
  it('locks the horizontal tangent and arc midpoint, and works when moving the arc', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'arc');
    const centre = arcPlatformGeometry(arc).center;
    for (const angle of [-Math.PI / 2, -Math.PI / 4]) {
      const exact = {x: centre.x + 1.8 * Math.cos(angle), y: centre.y + 1.8 * Math.sin(angle)};
      const ball = {...placeObject('circle', {x: exact.x + .04, y: exact.y + .04}, false, 'b'), radius: .2};
      const result = snapObject(ball, createSnapContext([arc], 'b', true, false, 54), null);
      expect(result.object.x).toBeCloseTo(exact.x, 10);
      expect(result.object.y).toBeCloseTo(exact.y, 10);
      const fixed = {...ball, ...exact};
      const moved = snapObject({...arc, x: .04, y: .04}, createSnapContext([fixed], 'arc', true, false, 54), null);
      expect(moved.object.x).toBeCloseTo(0, 10);
      expect(moved.object.y).toBeCloseTo(0, 10);
    }
  });
  it('only exposes cardinal tangencies that belong to a rotated partial arc', () => {
    const arc = {...placeObject('arc', {x: 0, y: 0}, false, 'arc'), arcAngle: 60, angle: 20};
    const centre = localToWorld(arc, {x: 0, y: arc.radius});
    const exact = {x: centre.x + 1.8 / Math.sqrt(2), y: centre.y - 1.8 / Math.sqrt(2)};
    const ball = {...placeObject('circle', {x: centre.x + 1.8, y: centre.y}, false, 'b'), radius: .2};
    const result = snapObject(ball, createSnapContext([arc], 'b', true, false, 540), null);
    expect(result.lock).toBeNull();
    const near = {...ball, x: exact.x + .003, y: exact.y + .002};
    const snapped = snapObject(near, createSnapContext([arc], 'b', true, false, 540), null);
    expect(Math.hypot(snapped.object.x - centre.x, snapped.object.y - centre.y)).toBeCloseTo(1.8, 10);
  });
  it('aligns lower edges and releases the alignment while keeping a sliding face contact', () => {
    const support = box('a', 0, 2), moving = {...box('b', 1.05, 1.85), height: .6};
    const ctx = createSnapContext([support], 'b', true, false, 54);
    const snapped = snapObject(moving, ctx, null);
    expect(snapped.object.y - .3).toBeCloseTo(1.5, 10);
    const sliding = snapObject({...moving, y: 2.65}, ctx, snapped.lock);
    expect(sliding.object.x).toBeCloseTo(1, 10);
    // The old object-edge alignment releases, leaving magnetic grid placement
    // free to align the upper edge to y=3 while side contact stays at x=1.
    expect(sliding.object.y).toBe(2.7);
  });
  it('snaps circle radius to the analytic arc without moving its centre', () => {
    const arc = placeObject('arcPlatform', {x: 0, y: 0}, false, 'a');
    const centre = arcPlatformGeometry(arc).center;
    const body = {...placeObject('circle', {x: centre.x + 1.7 * Math.SQRT1_2, y: centre.y - 1.7 * Math.SQRT1_2}, false, 'b'), radius: .2};
    const handle = objectHandles(body, 54).find(h => h.id === 'e')!;
    const from = localToWorld(body, handle.point);
    const snapped = snapResize(body, handle, from, {x: from.x + .08, y: from.y}, createSnapContext([arc], 'b', true, false, 54), null);
    expect(snapped.object.radius).toBeCloseTo(.3, 10);
    expect(snapped.object.x).toBe(body.x); expect(snapped.object.y).toBe(body.y);
    expect(objectsOverlap(snapped.object, arc)).toBe(false);
  });
});
