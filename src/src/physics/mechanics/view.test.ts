import {describe, expect, it} from 'vitest';
import {gridSpacing, screenToWorld, worldToScreen, zoomView} from './view';

describe('mechanics viewport', () => {
  it('uses meters with positive Y upward, independent of pixel scale', () => {
    const view = {x: 1, y: 2, scale: 50};
    const size = {width: 400, height: 300};
    expect(worldToScreen({x: 2, y: 3}, view, size)).toEqual({x: 250, y: 100});
    expect(screenToWorld({x: 250, y: 100}, {...view, scale: 100}, size)).toEqual({x: 1.5, y: 2.5});
    expect(gridSpacing(view.scale)).toBe(1);
  });

  it('anchors wheel zoom at the pointer and pinch zoom at the moving midpoint', () => {
    const view = {x: 1, y: 2, scale: 50};
    const size = {width: 400, height: 300};
    const anchor = {x: 100, y: 60};
    const destination = {x: 130, y: 70};
    const next = zoomView(view, size, 2, anchor, destination);
    expect(next.scale).toBe(100);
    expect(screenToWorld(destination, next, size)).toEqual(screenToWorld(anchor, view, size));
  });
});
